"""Local structure/schema checks, not a HACS install or approval."""
import ast
import json
from pathlib import Path
import unittest
import voluptuous as vol
from awesomeversion import AwesomeVersion
from homeassistant.helpers.config_validation import url as url_validator

ROOT = Path(__file__).resolve().parents[1]

class OfflinePackagingTests(unittest.TestCase):
    def test_metadata_against_saved_hacs_schema(self):
        source = (ROOT / 'tests/fixtures/hacs_schemas.py.txt').read_text()
        wanted = {'HACS_MANIFEST_JSON_SCHEMA', 'INTEGRATION_MANIFEST_JSON_SCHEMA'}
        nodes = [node for node in ast.parse(source).body if isinstance(node, ast.Assign)
                 and any(isinstance(t, ast.Name) and t.id in wanted for t in node.targets)]
        self.assertEqual(len(nodes), 2)
        namespace = dict(vol=vol, AwesomeVersion=AwesomeVersion, url_validator=url_validator,
                         _country_validator=lambda value: value)
        exec(compile(ast.Module(body=nodes, type_ignores=[]), '<saved HACS schemas>', 'exec'), namespace)
        # No country key used: this tests actual upstream schema assignments without importing HACS.
        namespace['HACS_MANIFEST_JSON_SCHEMA'](json.loads((ROOT/'hacs.json').read_text()))
        manifest = json.loads((ROOT/'custom_components/cuktech_10u/manifest.json').read_text())
        namespace['INTEGRATION_MANIFEST_JSON_SCHEMA'](manifest)
        self.assertEqual(manifest['domain'], 'cuktech_10u')
        self.assertEqual(manifest['requirements'], [])

    def test_minimal_private_package_roundtrips(self):
        import tempfile
        import zipfile
        from offline_package import build
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'private-candidate.zip'
            expected = build(path)
            with zipfile.ZipFile(path) as package:
                self.assertEqual(package.namelist(), expected)
                self.assertIsNone(package.testzip())
                for name in expected:
                    self.assertEqual(package.read(name), (ROOT/name).read_bytes())
                self.assertIn('custom_components/cuktech_10u/UPSTREAM-NOTICE.md', expected)
                self.assertTrue(all(name.startswith('custom_components/cuktech_10u/') for name in expected))
                self.assertFalse(any('__pycache__' in name or name.startswith('tests/') for name in expected))
