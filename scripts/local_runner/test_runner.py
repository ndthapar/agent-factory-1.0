import importlib.util
import json
import multiprocessing
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
import unittest

spec = importlib.util.spec_from_file_location('runner', Path(__file__).with_name('runner.py'))
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.repo = self.root / 'repo'
        self.repo.mkdir()
        (self.repo / 'value.py').write_text('value = 0\n')
        (self.repo / 'check.py').write_text('from value import value\nassert value == 1\n')
        (self.repo / '.gitignore').write_text('__pycache__/\n')
        for args in [('init',), ('add', '.'), ('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'baseline')]:
            subprocess.run(['git', *args], cwd=self.repo, check=True, capture_output=True)
        self.assignment = {'id': 'job', 'repository': str(self.repo), 'base': runner.git(self.repo, 'rev-parse', 'HEAD').decode().strip(), 'prompt': 'Make value equal 1', 'allowed_files': ['value.py'], 'checks': [[sys.executable, '-B', 'check.py']]}
        self.evidence = self.root / 'evidence'
        self.good = [sys.executable, '-c', "from pathlib import Path; Path('value.py').write_text('value = 1\\n')"]
        review_file = self.evidence / 'job'
        self.review = [sys.executable, '-c', f"from pathlib import Path; (max(Path({str(review_file)!r}).glob('attempt-*'), key=lambda p: int(p.name.split('-')[1])) / 'review.json').write_text('{{\"verdict\":\"approved\",\"findings\":[]}}')"]

    def tearDown(self):
        self.temp.cleanup()

    def run_job(self, worker=None, reviewer=None, resume=False):
        return runner.execute(self.assignment, self.evidence, resume, worker or self.good, reviewer or self.review)

    def test_success_repeat_and_changed_input(self):
        result = self.run_job()
        self.assertEqual(result['state'], 'verified')
        self.assertEqual(self.run_job(worker=['missing-tool'])['history'], result['history'])
        self.assignment['prompt'] = 'Different assignment'
        with self.assertRaisesRegex(ValueError, 'different assignment'):
            self.run_job()

    def test_failed_check(self):
        result = self.run_job([sys.executable, '-c', "from pathlib import Path; Path('value.py').write_text('value = 2\\n')"])
        self.assertEqual(result['state'], 'failed')
        self.assertEqual(result['checks'][0]['exit'], 1)

    def test_zero_exit_no_deliverable(self):
        self.assertEqual(self.run_job([sys.executable, '-c', 'pass'])['state'], 'failed')

    def test_missing_tool(self):
        result = self.run_job(['/nonexistent/worker'])
        self.assertEqual(result['state'], 'blocked')
        self.assertIn('No such file', result['reason'])

    def test_denied_tool(self):
        tool = self.root / 'denied'
        tool.write_text('denied')
        result = self.run_job([str(tool)])
        self.assertEqual(result['state'], 'blocked')
        self.assertIn('Permission denied', result['reason'])

    def test_unauthorized_edits(self):
        result = self.run_job([sys.executable, '-c', "from pathlib import Path; Path('check.py').write_text('pass'); Path('value.py').write_text('value=1')"])
        self.assertEqual(result['state'], 'failed')
        self.assertIn('check.py', result['changed_files'])

    def test_review_missing_or_findings(self):
        self.assertEqual(self.run_job(reviewer=[sys.executable, '-c', 'pass'])['state'], 'blocked')
        review_file = self.evidence / 'job'
        reviewer = [sys.executable, '-c', f"from pathlib import Path; (max(Path({str(review_file)!r}).glob('attempt-*'), key=lambda p: int(p.name.split('-')[1])) / 'review.json').write_text('{{\"verdict\":\"changes_required\",\"findings\":[\"bug\"]}}')"]
        self.assertEqual(self.run_job(reviewer=reviewer, resume=True)['state'], 'failed')

    def test_new_files_in_patch(self):
        self.assignment['allowed_files'].append('new.txt')
        worker = [sys.executable, '-c', "from pathlib import Path; Path('value.py').write_text('value=1'); Path('new.txt').write_text('deliverable')"]
        self.assertEqual(self.run_job(worker)['state'], 'verified')
        self.assertIn('deliverable', next((self.evidence / 'job').glob('attempt-*/candidate.patch')).read_text())

    def test_candidate_mutation_rejected_on_repeat(self):
        result = self.run_job()
        (Path(result['checkout']) / 'value.py').write_text('value=2')
        with self.assertRaisesRegex(ValueError, 'candidate changed'):
            self.run_job()

    def test_trusted_input_contents_bind_identity(self):
        source = self.root / 'trusted.txt'
        source.write_text('original')
        self.assignment['trusted_files'] = {'trusted.txt': str(source)}
        self.assertEqual(self.run_job()['state'], 'verified')
        source.write_text('changed')
        with self.assertRaisesRegex(ValueError, 'different assignment'):
            self.run_job()

    def test_missing_evidence_rejected(self):
        self.run_job()
        next((self.evidence / 'job').glob('attempt-*/candidate.patch')).unlink()
        with self.assertRaisesRegex(ValueError, 'evidence missing'):
            self.run_job()

    def test_trusted_overlay_not_in_deliverable_patch(self):
        source = self.root / 'check.py'
        source.write_text('from value import value\nassert value == 1\n# fixed acceptance\n')
        self.assignment['trusted_files'] = {'check.py': str(source)}
        self.assertEqual(self.run_job()['state'], 'verified')
        self.assertNotIn('fixed acceptance', next((self.evidence / 'job').glob('attempt-*/candidate.patch')).read_text())

    def test_ignored_trusted_file_is_protected(self):
        source = self.root / 'trusted.py'
        source.write_text('assert True')
        self.assignment['trusted_files'] = {'__pycache__/trusted.py': str(source)}
        worker = [sys.executable, '-c', "from pathlib import Path; Path('value.py').write_text('value=1'); Path('__pycache__/trusted.py').write_text('pass')"]
        self.assertEqual(self.run_job(worker)['state'], 'failed')

    def test_background_descendant_cleaned(self):
        worker = [sys.executable, '-c', "import subprocess,sys; from pathlib import Path; Path('value.py').write_text('value=1'); subprocess.Popen([sys.executable,'-c', 'import time; from pathlib import Path; time.sleep(1); Path(\"late.txt\").write_text(\"bad\")'],close_fds=True)"]
        result = self.run_job(worker)
        self.assertEqual(result['state'], 'verified')
        time.sleep(1.1)
        self.assertFalse((Path(result['checkout']) / 'late.txt').exists())

    def test_duplicate_interrupt_and_resume(self):
        worker = [sys.executable, '-c', "from pathlib import Path; import time,signal; signal.signal(signal.SIGTERM,signal.SIG_IGN); Path('value.py').write_text('value=1'); time.sleep(120)"]
        def run_child():
            signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
            self.run_job(worker)
        context = multiprocessing.get_context('fork')
        process = context.Process(target=run_child)
        process.start()
        receipt = self.evidence / 'job/receipt.json'
        try:
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline:
                if receipt.exists():
                    state = json.loads(receipt.read_text())
                    path = Path(state['checkout']) / 'value.py'
                    if state['state'] == 'working' and path.exists() and path.read_text() == 'value=1':
                        break
                time.sleep(.02)
            else:
                self.fail('worker did not start')
            self.assertEqual(self.run_job()['state'], 'busy')
            os.kill(process.pid, signal.SIGTERM)
            process.join(10)
            self.assertFalse(process.is_alive())
            state = json.loads(receipt.read_text())
            self.assertEqual(state['state'], 'interrupted')
            self.assertEqual(self.run_job()['state'], 'interrupted')
            self.assertEqual(self.run_job(worker=['missing-tool'], resume=True)['state'], 'verified')
        finally:
            if process.is_alive():
                process.terminate()
                process.join()


if __name__ == '__main__':
    unittest.main(verbosity=2)
