import json
from pathlib import Path
import tempfile
import unittest
from run import artifact, parse_stream, stats


class Runner(unittest.TestCase):
    def test_verified_cache_only(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'weights'
            with self.assertRaises(FileNotFoundError):
                artifact(path, '', '', False)
            path.write_bytes(b'bad')
            with self.assertRaises(ValueError):
                artifact(path, '', 'abc', False)

    def test_statistics(self):
        self.assertEqual(stats(list(range(20, 0, -1))), dict(median=10.5, mad=5, p05=1, p95=19))
        for invalid in [[], [1, 0], [float('nan')]]:
            with self.assertRaises(ValueError):
                stats(invalid)

    def stream(self, cached=0, count=32):
        rows = [dict(tokens=[i], content='word', stop=False) for i in range(count)]
        rows.append(dict(tokens=[], content='', stop=True, truncated=False, stop_type='limit',
                         tokens_predicted=count, tokens_evaluated=6,
                         timings=dict(prompt_n=6, cache_n=cached, prompt_ms=50, predicted_ms=310,
                                      predicted_n=count)))
        return [b'data: ' + json.dumps(row).encode() for row in rows]

    def parse(self, rows):
        clock = iter(range(100000001, 500000001, 10000000))
        return parse_stream(rows, 'test', 1, True, lambda: next(clock))

    def test_separate_prefill_and_output(self):
        row = self.parse(self.stream())
        self.assertEqual(row['ttftMs'], 100)
        self.assertEqual(row['decodeMs'], 310)
        self.assertEqual(row['tokensPerSecond'], 100)

    def test_reject_cache_truncated_and_cutoff(self):
        for rows in [self.stream(cached=1), self.stream(count=31), self.stream()[:-1]]:
            with self.assertRaises(ValueError):
                self.parse(rows)
