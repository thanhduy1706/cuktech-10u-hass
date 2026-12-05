"""Two separate HA processes, actual SQLite recorder and restore storage."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

class RuntimePersistenceTests(unittest.TestCase):
    def test_actual_recorder_and_restore_across_process_restart(self):
        worker = Path(__file__).with_name('runtime_persistence_worker.py')
        with tempfile.TemporaryDirectory(prefix='cuktech-real-ha-') as directory:
            results = []
            for mode in ('write', 'read'):
                result = subprocess.run([sys.executable, str(worker), mode, directory],
                                        capture_output=True, text=True, timeout=50, check=False,
                                        env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                data = json.loads(result.stdout.strip().splitlines()[-1])
                results.append(data)
                print('REAL_HA_RUNTIME ' + json.dumps(data, sort_keys=True), flush=True)
            first, restarted = results
            self.assertEqual(first['silent_power_state'], 'unavailable')
            self.assertEqual(restarted['silent_power_state'], 'unavailable')
            expected = round(100 * 5 / 3_600_000, 6)
            self.assertEqual(first['native_value'], expected)
            self.assertIn(str(expected), first['recorded_states'])
            self.assertTrue(first['restore_file_exists'])
            self.assertTrue(restarted['restore_file_exists'])
            self.assertEqual(restarted['startup_value'], expected)
            self.assertIsNone(restarted['startup_baseline'])
            self.assertEqual(restarted['native_value'], expected, 'First post-restart sample must not integrate downtime')
            self.assertEqual(restarted['baseline_sample'], 500)
            self.assertEqual(restarted['state'], str(expected))
            self.assertGreaterEqual(restarted['recorded_states'].count(str(expected)), 2)
