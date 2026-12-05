"""Release safety regressions; no BLE, real config, or persistent HA state."""
import importlib
import importlib.util
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock

from test_scene_english import PACKAGE, ROOT, client_module, coordinator_module

switch = importlib.import_module(f"{PACKAGE}.switch")
tokens = importlib.import_module(f"{PACKAGE}.token_import")
spec = importlib.util.spec_from_file_location(f"{PACKAGE}.lifecycle", ROOT / '__init__.py')
lifecycle = importlib.util.module_from_spec(spec)
lifecycle.__package__ = PACKAGE
spec.loader.exec_module(lifecycle)


class ReleaseSafetyTests(unittest.IsolatedAsyncioTestCase):
    def test_token_selection_label_does_not_expose_secret(self):
        secret = '0123456789abcdef01234567'  # Deliberately synthetic fixture.
        candidate = tokens.ImportedToken('fixture', 'charger', secret, '/unused')
        self.assertNotIn(secret, candidate.label)

    def test_missing_port_mask_is_unknown_not_all_on(self):
        c = coordinator_module.Cuktech10UCoordinator.__new__(coordinator_module.Cuktech10UCoordinator)
        c.address = '02:00:00:00:00:01'
        c.connected = True
        c.refresh_interval = 5
        c.data = client_module.CuktechUpdate(c.address)
        entity = switch.Cuktech10UPortSwitch(c, switch.SWITCH_DESCRIPTIONS[0])
        self.assertIsNone(entity.is_on)

    async def test_failed_platform_unload_keeps_running_coordinator(self):
        c = SimpleNamespace(async_stop=AsyncMock())
        hass = SimpleNamespace(data={'cuktech_10u': {'fixture': c}}, config_entries=SimpleNamespace(async_unload_platforms=AsyncMock(return_value=False)))
        self.assertFalse(await lifecycle.async_unload_entry(hass, SimpleNamespace(entry_id='fixture')))
        self.assertIs(hass.data['cuktech_10u']['fixture'], c)
        c.async_stop.assert_not_awaited()

    async def test_successful_unload_stops_coordinator(self):
        c = SimpleNamespace(async_stop=AsyncMock())
        hass = SimpleNamespace(data={'cuktech_10u': {'fixture': c}}, config_entries=SimpleNamespace(async_unload_platforms=AsyncMock(return_value=True)))
        self.assertTrue(await lifecycle.async_unload_entry(hass, SimpleNamespace(entry_id='fixture')))
        self.assertNotIn('fixture', hass.data['cuktech_10u'])
        c.async_stop.assert_awaited_once()

    def test_unknown_protocol_properties_are_preserved_by_parser(self):
        header = bytes.fromhex('932000000000')
        payload = header + b''.join(bytes((2, p, 0, 0, 0, 1, 0x10, p)) for p in (7, 17, 18, 21))
        parsed = client_module.parse_miot_payload('02:00:00:00:00:01', payload)
        self.assertIsNotNone(parsed)
        self.assertFalse(parsed.ports)
        self.assertEqual(len(parsed.properties), 4)
        self.assertEqual(list(parsed.properties.values()), [7, 17, 18, 21])
