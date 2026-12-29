from copy import deepcopy
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from pilot import HERE, MODELS, PROTOCOL, check_inputs, controls, prepare, request, score, select, summarize, verify


class PilotTest(unittest.TestCase):
    def test_runner_error_and_capped_pass_are_different(self):
        rows = [dict(error='timeout'), dict(answer='  ', flags=[False], strict=False, stop='eos'),
                dict(answer='cut short', flags=[True,True], strict=True, stop='limit')]
        self.assertEqual(summarize(rows),dict(attempted=3,errors=1,prompts=2,promptPass=1,
                                              instructions=3,instructionPass=2,capHits=1,empty=1))
        self.assertEqual(summarize([rows[0]])['prompts'],0)

    @patch('pilot.http.client.HTTPConnection')
    def test_network_failure_is_not_an_answer(self, connection):
        connection.return_value.request.side_effect = TimeoutError('timed out')
        row = request(9876,dict(key=1,prompt='Test'))
        connection.assert_called_once_with('127.0.0.1',9876,timeout=600)
        self.assertIn('TimeoutError',row['error'])
        self.assertNotIn('answer',row)
        self.assertNotIn('strict',row)
        connection.return_value.close.assert_called_once()

    @patch('pilot.http.client.HTTPConnection')
    def test_cache_prompt_and_sampling_contract(self, connection):
        response = connection.return_value.getresponse.return_value
        response.status = 200
        msg = dict(timings=dict(cache_n=0,prompt_n=10,predicted_n=256),stop=True,stop_type='limit',
                   tokens_evaluated=10,tokens_predicted=256,truncated=False,content='  verbatim\n')
        response.read.return_value = json.dumps(msg).encode()
        row = request(9876,dict(key=2,prompt='Question'))
        self.assertEqual(row['answer'],'  verbatim\n')
        self.assertEqual(row['stop'],'limit')
        body = json.loads(connection.return_value.request.call_args.args[2])
        self.assertEqual(body,dict(prompt='<|im_start|>user\nQuestion<|im_end|>\n<|im_start|>assistant\n',
                                    n_predict=256,temperature=0,seed=42,cache_prompt=False,
                                    stream=False,ignore_eos=False))
        msg['timings']['cache_n'] = 10
        response.read.return_value = json.dumps(msg).encode()
        self.assertIn('error',request(9876,dict(key=2,prompt='Question')))


@unittest.skipUnless(os.environ.get('IFEVAL_CACHE'), 'Requires verified upstream scorer cache')
class OfficialTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cache = Path(os.environ['IFEVAL_CACHE'])
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.ev, cls.items, cls.trials, _ = prepare(cls.cache, Path(cls.temp.name), False)

    def test_key_2785_on_upstream_code(self):
        self.assertEqual(self.items[0]['key'],2785)
        self.assertEqual([c['flags'] for c in self.trials],[[True,True],[True,False],[False,False]])
        self.assertEqual(score(self.ev,self.items[0],''),dict(strict=False,flags=[False,False]))
        with self.assertRaises(ValueError):
            controls(self.ev,self.items[1])

    def test_subset_stable_and_other_mirror_drift_rejected(self):
        official = list(map(json.loads,(self.cache/'official.jsonl').read_text().splitlines()))
        hf = list(map(json.loads,(self.cache/'hf.jsonl').read_text().splitlines()))
        check_inputs(official,hf)
        self.assertEqual(select(reversed(official)),self.items)
        self.assertEqual(len(self.items),24)
        self.assertEqual(sum(len(i['kwargs']) for i in self.items),36)
        hf[0]['prompt'] += 'x'
        with self.assertRaises(ValueError):
            check_inputs(official,hf)

    def test_replay_raw_responses(self):
        report = json.loads((HERE.parent/'public/api/v1/ifeval.json').read_text())
        meta = dict(items=self.items,controls=self.trials,protocol=PROTOCOL)
        self.assertEqual(len(report['runs']),len(MODELS))
        verify(report,meta,self.ev)
        tampered = deepcopy(report)
        tampered['runs'][0]['rows'][0]['flags'][0] ^= True
        with self.assertRaises(ValueError):
            verify(tampered,meta,self.ev)


if __name__ == '__main__':
    unittest.main()
