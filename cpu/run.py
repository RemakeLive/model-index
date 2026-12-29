"""Python 3.12+, Linux x86_64. No network beyond localhost unless --fetch is explicit."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import http.client
import json
import math
import os
from pathlib import Path
import platform
import shutil
import socket
import statistics
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request

HERE = Path(__file__).resolve().parent
PINS = json.loads((HERE / 'pins.json').read_text())
CHECKS = json.loads((HERE / 'prompts.json').read_text())
SETTINGS = dict(threads=1, context=1024, slots=1, gpuLayers=0, seed=42, temperature=0,
                cachePrompt=False, outputTokens=32, repetitions=24, warmups=2,
                prompt='Describe how rain forms, from evaporation to precipitation. Explain the process in five detailed paragraphs.',
                template='<|im_start|>user\n{}<|im_end|>\n<|im_start|>assistant\n')


def now():
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def artifact(path, url, expected, fetch):
    if fetch and not path.exists():
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as target:
            with urllib.request.urlopen(url, timeout=180) as response:
                shutil.copyfileobj(response, target)
        temp = Path(target.name)
        if digest(temp) != expected:
            temp.unlink()
            raise ValueError('Download digest mismatch: ' + path.name)
        temp.replace(path)
    if digest(path) != expected:
        raise ValueError('Artifact digest mismatch: ' + path.name)
    return path.resolve()


def machine():
    def limit(name):
        path = Path('/sys/fs/cgroup') / name
        return path.read_text().strip() if path.exists() else 'unknown'
    cpu = next(line.split(':', 1)[1].strip() for line in Path('/proc/cpuinfo').read_text().splitlines()
               if line.startswith('model name'))
    return dict(cpu=cpu, logicalCPUs=os.cpu_count(), cpuMax=limit('cpu.max'),
                memoryMax=limit('memory.max'), os=platform.system(), kernel=platform.release(),
                arch=platform.machine(), python=platform.python_version())


@contextmanager
def serve(executable, model):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    s = SETTINGS
    args = [str(executable), '--host', '127.0.0.1', '--port', str(port), '--model', str(model),
            '-t', str(s['threads']), '-tb', str(s['threads']), '-c', str(s['context']),
            '-np', str(s['slots']), '-ngl', str(s['gpuLayers']), '--no-warmup', '--cache-ram', '0']
    with tempfile.TemporaryFile() as log:
        proc = subprocess.Popen(args, stdout=log, stderr=log, env={'PATH': os.defpath})
        try:
            for _ in range(600):
                if proc.poll() is not None:
                    raise RuntimeError('llama-server exited before becoming ready')
                conn = http.client.HTTPConnection('127.0.0.1', port, timeout=10)
                try:
                    conn.request('GET', '/health')
                    if conn.getresponse().status == 200:
                        break
                except ConnectionRefusedError:
                    pass
                finally:
                    conn.close()
                time.sleep(0.1)
            else:
                raise TimeoutError('Model failed to load')
            log.seek(0)
            lines = log.read().decode(errors='replace').splitlines()
            build = next(x for x in lines if x.startswith('build: '))
            backend = next(x.split('/')[-1] for x in lines if 'loaded CPU backend' in x)
            if PINS['engine']['version'] not in build:
                raise RuntimeError('Unexpected llama.cpp build')
            yield port, build, backend
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()


def completion(port, question, speed):
    s = SETTINGS
    payload = json.dumps(dict(prompt=s['template'].format(question), stream=True,
                              temperature=s['temperature'], seed=s['seed'], return_tokens=True,
                              n_predict=s['outputTokens'], ignore_eos=speed,
                              cache_prompt=s['cachePrompt'])).encode()
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=120)
    try:
        started = now()
        begin = time.perf_counter_ns()
        conn.request('POST', '/completion', payload, {'Content-Type': 'application/json'})
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError('Completion status %d' % response.status)
        return parse_stream(response, started, begin, speed)
    finally:
        conn.close()


def parse_stream(lines, started, begin, speed, clock=time.perf_counter_ns):
    first = last = None
    output = []
    ids = []
    for line in lines:
        if not line.startswith(b'data: '):
            continue
        tick = clock()
        msg = json.loads(line[6:])
        output.append(msg['content'])
        if msg['tokens']:
            if first is None:
                first = tick
            last = tick
            ids.extend(msg['tokens'])
        if msg['stop']:
            break
    else:
        raise ValueError('Incomplete generation')
    timing = msg['timings']
    count = msg['tokens_predicted']
    if msg['truncated'] or timing['cache_n'] != 0 or timing['prompt_n'] != msg['tokens_evaluated']:
        raise ValueError('Truncated or cached prompt')
    result = dict(startedAt=started, inputTokens=timing['prompt_n'], outputTokens=count,
                  stop=msg['stop_type'])
    if not speed:
        return dict(**result, answer=''.join(output))
    if (count != SETTINGS['outputTokens'] or count != len(ids) or count != timing['predicted_n']
            or first is None or last <= first or first <= begin or timing['predicted_ms'] <= 0):
        raise ValueError('Invalid counters or stream timing')
    return dict(**result, ttftMs=(first - begin) / 1e6, decodeMs=(last - first) / 1e6,
                tokensPerSecond=(count - 1) * 1e9 / (last - first),
                serverPromptMs=timing['prompt_ms'], serverPredictedMs=timing['predicted_ms'],
                tokenHash=hashlib.sha256(json.dumps(ids).encode()).hexdigest())


def stats(values):
    xs = sorted(values)
    if not xs or not all(math.isfinite(x) and x > 0 for x in xs):
        raise ValueError('Missing or invalid observations')
    center = statistics.median(xs)
    return dict(median=center, mad=statistics.median(abs(v - center) for v in xs),
                p05=xs[math.ceil(len(xs)*0.05)-1], p95=xs[math.ceil(len(xs)*0.95)-1])


def run(cache, fetch):
    cache.mkdir(parents=True, exist_ok=True)
    engine = PINS['engine']
    archive = artifact(cache / 'binary.tar.gz', engine['url'], engine['sha256'], fetch)
    files = [artifact(cache / pin['file'], 'https://huggingface.co/{repo}/resolve/{revision}/{file}'.format(**pin),
                      pin['sha256'], fetch) for pin in PINS['models']]
    report = dict(version=1, startedAt=now(), machine=machine(), engine=engine, protocol=SETTINGS,
                  runnerSha256=digest(HERE / 'run.py'), checks=CHECKS, runs=[])
    with tempfile.TemporaryDirectory() as folder:
        with tarfile.open(archive) as tar:
            tar.extractall(folder, filter='data')
        executable = Path(folder) / 'llama-b7700' / 'llama-server'
        for pin, file in zip(PINS['models'], files, strict=True):
            print(now(), file.name, file=sys.stderr, flush=True)
            with serve(executable, file) as (port, build, backend):
                def collect(n):
                    return [completion(port, SETTINGS['prompt'], True) for _ in range(n)]
                warmups = collect(SETTINGS['warmups'])
                samples = collect(SETTINGS['repetitions'])
                summary = {k: stats([row[k] for row in samples]) for k in ('ttftMs', 'tokensPerSecond')}
                print(summary, file=sys.stderr, flush=True)
                checks = [completion(port, p['text'], False) for p in CHECKS]
                for row, prompt in zip(checks, CHECKS, strict=True):
                    row['match'] = row['answer'].strip() == prompt['answer']
                report['runs'].append(dict(weights=pin, build=build, backend=backend,
                                           warmups=warmups, samples=samples, summary=summary, checks=checks))
    report['finishedAt'] = now()
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--fetch', action='store_true', help='Download missing pinned artifacts only')
    args = parser.parse_args()
    print(json.dumps(run(args.cache, args.fetch), indent=2, allow_nan=False))
