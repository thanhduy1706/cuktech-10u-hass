"""Exercise the integration options flow without BLE I/O or HA runtime."""
import ast
import asyncio
from pathlib import Path
from types import SimpleNamespace
import unittest

ROOT=Path(__file__).resolve().parents[1] / "custom_components/cuktech_10u"

class PollingOptions(unittest.TestCase):
    def flow(self):
        tree=ast.parse((ROOT/'config_flow.py').read_text())
        cls=next((n for n in tree.body if isinstance(n,ast.ClassDef) and n.name=='Cuktech10UOptionsFlow'),None)
        self.assertIsNotNone(cls,'A supported options flow is required to enable read-only telemetry polling')
        import voluptuous as vol
        class Base:
            config_entry=SimpleNamespace(options={'refresh_interval':0})
            def async_show_form(self,**kwargs):return kwargs
            def async_create_entry(self,**kwargs):return kwargs
        ns={'config_entries':SimpleNamespace(OptionsFlow=Base),'vol':vol,'CONF_REFRESH_INTERVAL':'refresh_interval','DEFAULT_REFRESH_INTERVAL':10,'Any':object}
        exec(compile(ast.Module(body=[cls],type_ignores=[]),'<options-flow>','exec'),ns)
        return ns['Cuktech10UOptionsFlow']()
    def test_form_converts_disabled_polling_to_safe_default(self):
        f=self.flow();r=asyncio.run(f.async_step_init());self.assertEqual(r['step_id'],'init')
        self.assertEqual(r['data_schema']({}),{'refresh_interval':10})
    def test_valid_interval_is_persisted_without_transport_controls(self):
        f=self.flow();self.assertEqual(asyncio.run(f.async_step_init({'refresh_interval':10})),{'title':'','data':{'refresh_interval':10}})
    def test_invalid_interval_not_saved(self):
        for value in (0,-1,1,301,'10',True,None):
            with self.subTest(value=value):
                result=asyncio.run(self.flow().async_step_init({'refresh_interval':value}))
                self.assertIn('refresh_interval',result['errors'])

if __name__=='__main__':unittest.main(verbosity=2)