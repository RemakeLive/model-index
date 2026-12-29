"""Fixed 24-prompt IFEval pilot. Only --fetch downloads the locked public inputs."""
import argparse
import concurrent.futures
from contextlib import contextmanager
import hashlib
import http.client
from importlib.metadata import version
import json
from pathlib import Path
import random
import shutil
import sys
import tarfile
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'cpu'))
import run as cpu

LOCK = json.loads((HERE / 'pins.json').read_text())
MODELS = [*cpu.PINS['models'], LOCK['reference']]
PROTOCOL = dict(seed=42, temperature=0, outputTokens=256, contextPerSlot=1024,
                threads=3, slots=8, gpuLayers=0, cachePrompt=False, ignoreEos=False,
                template=cpu.SETTINGS['template'], system=None, langdetectSeed=0,
                selection='model-index/ifeval/v1:', size=24, maxUtf8Bytes=320,
                minWordBound=100, minSentenceBound=10, forceKey=2785, exclude=[1122, 1129])


def require(condition, error):
    if not condition:
        raise ValueError(error)


def select(rows):
    p = PROTOCOL
    def eligible(r):
        return (r['key'] not in p['exclude'] and len(r['prompt'].encode()) <= p['maxUtf8Bytes']
                and all(k.get('relation') != 'at least' or
                        (k.get('num_sentences', 0) <= p['minSentenceBound']
                         and k.get('num_words', 0) <= p['minWordBound']) for k in r['kwargs']))

    def order(r):
        return (r['key'] != p['forceKey'],
                hashlib.sha256((p['selection'] + str(r['key'])).encode()).hexdigest())
    pool = sorted(filter(eligible, rows), key=order)
    require(len(pool) == 429 and pool[0]['key'] == 2785, 'Source population changed')
    return pool[:p['size']]


def check_inputs(official, hf):
    require(len(official) == len(hf) == len({x['key'] for x in official}) == 541, 'Source size')
    require([a['key'] for a,b in zip(official,hf) if a != b] == [2785], 'Unexpected HF mismatch')
    old = next(v for v in hf if v['key'] == 2785)
    fixed = next(v for v in official if v['key'] == 2785)
    require(old['kwargs'][1]['num_placeholders'] == 3 and
            dict(old, prompt=old['prompt'].replace('at least one placeholder', 'at least 3 placeholders'))
            == fixed, 'Wrong correction for 2785')


def score(ev, item, answer):
    random.seed(item['key'])
    result = ev.test_instruction_following_strict(ev.InputExample(**item), {item['prompt']: answer})
    return dict(strict=result.follow_all_instructions, flags=result.follow_instruction_list)


def controls(ev, item):
    trials = [('*A* [a] *B* [b] *C* [c]', [True, True]),
              ('*A* [a] *B* *C*', [True, False]), ('incorrect', [False, False])]
    out = []
    for answer, expected in trials:
        actual = score(ev, item, answer)
        require(item['key'] == 2785 and actual == dict(strict=all(expected), flags=expected),
                'Control failed')
        out.append(dict(answer=answer, **actual))
    return out


def prepare(cache, work, fetch):
    packages = {}
    for line in (HERE / 'requirements.txt').read_text().splitlines():
        name, expected = line.split('==')
        packages[name] = version(name)
        require(packages[name] == expected, 'Version mismatch for ' + name)
    for name, pin in LOCK['sources'].items():
        path = cache / name
        path.parent.mkdir(exist_ok=True, parents=True)
        cpu.artifact(path, pin['url'], pin['sha256'], fetch)
        if name.endswith('.py'):
            (work / name).parent.mkdir(exist_ok=True)
            shutil.copyfile(path, work / name)
    with zipfile.ZipFile(cache / 'punkt_tab.zip') as archive:
        for name in archive.namelist():
            if name.startswith('punkt_tab/english/'):
                archive.extract(name, work / 'tokenizers')
    (work / 'instruction_following_eval/__init__.py').touch()
    sys.path.insert(0, str(work))
    import langdetect
    import nltk
    from instruction_following_eval import evaluation_lib as ev
    nltk.data.path[:] = [str(work)]
    require(len(nltk.sent_tokenize('One sentence. Second sentence.')) == 2, 'Tokenizer missing')
    langdetect.DetectorFactory.seed = PROTOCOL['langdetectSeed']
    require((cache / 'official.jsonl').read_bytes() == (cache / 'fixed.jsonl').read_bytes(),
            'Corrected data changed')
    def read(name):
        return [json.loads(line) for line in (cache / name).read_text().splitlines()]
    official = read('official.jsonl')
    check_inputs(official, read('hf.jsonl'))
    items = select(official)
    return ev, items, controls(ev, items[0]), packages


def summarize(rows):
    scored = [r for r in rows if not r.get('error')]
    flags = [v for r in scored for v in r['flags']]
    return dict(attempted=len(rows), errors=len(rows)-len(scored), prompts=len(scored),
                promptPass=sum(row['strict'] for row in scored), instructions=len(flags),
                instructionPass=sum(flags), capHits=sum(r['stop'] == 'limit' for r in scored),
                empty=sum(not r['answer'].strip() for r in scored))


@contextmanager
def backend(exe, model):
    # Supply independent server parameters in this process. The CPU speed runner is unchanged.
    p = PROTOCOL
    previous = cpu.SETTINGS
    cpu.SETTINGS = dict(threads=p['threads'], slots=p['slots'], context=p['contextPerSlot']*p['slots'],
                        gpuLayers=p['gpuLayers'])
    try:
        with cpu.serve(exe, model) as server:
            yield server
    finally:
        cpu.SETTINGS = previous


def request(port, item):
    p = PROTOCOL
    body = dict(prompt=p['template'].format(item['prompt']), n_predict=p['outputTokens'],
                temperature=p['temperature'], seed=p['seed'], cache_prompt=p['cachePrompt'],
                stream=False, ignore_eos=p['ignoreEos'])
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=600)
    started = cpu.now()
    try:
        conn.request('POST', '/completion', json.dumps(body).encode(), {'Content-Type':'application/json'})
        response = conn.getresponse()
        require(response.status == 200, 'HTTP ' + str(response.status))
        msg = json.load(response)
        timing = msg['timings']
        require(not msg['truncated'] and timing['cache_n'] == 0, 'Cached or truncated prompt')
        require(msg['stop'] and msg['stop_type'] in ('limit','eos','word'), 'Bad termination')
        require(timing['prompt_n'] == msg['tokens_evaluated'] and
                timing['predicted_n'] == msg['tokens_predicted'] and
                0 <= msg['tokens_predicted'] <= p['outputTokens'] and
                0 < msg['tokens_evaluated'] <= p['contextPerSlot'] - p['outputTokens'],
                'Context or counter mismatch')
        require(isinstance(msg['content'], str), 'Missing response')
        return dict(key=item['key'], startedAt=started, finishedAt=cpu.now(), answer=msg['content'],
                    stop=msg['stop_type'], inputTokens=msg['tokens_evaluated'],
                    outputTokens=msg['tokens_predicted'])
    except (OSError, http.client.HTTPException, ValueError, TypeError, KeyError) as exc:
        return dict(key=item['key'], startedAt=started, finishedAt=cpu.now(),
                    error=type(exc).__name__ + ': ' + str(exc)[:100])
    finally:
        conn.close()


def generate(weights, work, fetch, report, ev, output):
    engine = report['engine']
    weights.mkdir(exist_ok=True, parents=True)
    binary = cpu.artifact(weights/'binary.tar.gz', engine['url'], engine['sha256'], fetch)
    with tarfile.open(binary) as tar:
        tar.extractall(work, filter='data')
    exe = work / 'llama-b7700/llama-server'
    for pin in MODELS:
        path = cpu.artifact(weights / pin['file'],
                            'https://huggingface.co/{repo}/resolve/{revision}/{file}'.format(**pin),
                            pin['sha256'], fetch)
        print(cpu.now(), path.name, flush=True)
        rows = []
        with backend(exe, path) as (port, build, library):
            with concurrent.futures.ThreadPoolExecutor(max_workers=PROTOCOL['slots']) as pool:
                for item, row in zip(report['items'],pool.map(lambda q: request(port,q),report['items']),strict=True):
                    if 'error' not in row:
                        row.update(score(ev,item,row['answer']))
                    rows.append(row)
                    print(cpu.now(), row['key'], row.get('error') or (row['stop'], row['outputTokens'], row['flags']),flush=True)
        model = dict(weights=pin,build=build,backend=library,rows=rows,summary=summarize(rows))
        print(model['summary'],flush=True)
        report['runs'].append(model)
        report['finishedAt'] = cpu.now()
        out = output if len(report['runs']) == len(MODELS) else output.with_suffix('.partial')
        out.write_text(json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + '\n')


def verify(report, metadata, ev):
    for k, v in metadata.items():
        require(report[k] == v, 'Changed ' + k)
    for run, model in zip(report['runs'], MODELS, strict=True):
        require(run['weights'] == model and cpu.PINS['engine']['version'] in run['build'], 'Model drift')
        for item, row in zip(report['items'], run['rows'], strict=True):
            require(item['key'] == row['key'], 'Wrong subset')
            if 'error' in row:
                require(row['error'] and not any(k in row for k in ('flags','strict','answer')), 'Scored error')
                continue
            expected = score(ev,item,row['answer'])
            require(row['flags'] == expected['flags'] and row['strict'] == expected['strict'], 'Wrong verdict')
        require(run['summary'] == summarize(run['rows']), 'Wrong totals')
        print(model['file'],run['summary'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache',type=Path,required=True)
    parser.add_argument('--weights',type=Path)
    parser.add_argument('--fetch',action='store_true')
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--out', type=Path)
    action.add_argument('--verify',type=Path)
    args = parser.parse_args()
    if args.out and (args.out.exists() or not args.weights):
        parser.error('Provide --weights and a fresh --out path')
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder)
        ev, items, checks, packages = prepare(args.cache, work, args.fetch)
        meta = dict(version=1, suite='IFEval', leaderboardComparable=False, sources=LOCK['sources'],
                    protocol=PROTOCOL, runnerSha256=cpu.digest(HERE/'pilot.py'),
                    serverHelperSha256=cpu.digest(Path(cpu.__file__)), engine=cpu.PINS['engine'],
                    packages=packages, items=items, controls=checks)
        print('Scorer controls passed',checks,flush=True)
        if args.out:
            report = dict(**meta, machine=cpu.machine(), startedAt=cpu.now(), runs=[])
            generate(args.weights,work,args.fetch,report,ev,args.out)
        else:
            report = json.loads(args.verify.read_text())
        verify(report,meta,ev)


if __name__ == '__main__':
    main()
