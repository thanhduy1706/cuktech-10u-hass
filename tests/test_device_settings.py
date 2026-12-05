"""Source-backed device settings, offline; never connects to a charger."""
from __future__ import annotations

import importlib
import json
from pathlib import Path
import sys
from time import monotonic
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock

ROOT = Path(__file__).resolve().parents[1] / "custom_components/cuktech_10u"
PACKAGE = "_cuktech_settings_test"
package = ModuleType(PACKAGE)
package.__path__ = [str(ROOT)]
sys.modules[PACKAGE] = package
client = importlib.import_module(f"{PACKAGE}.client")
coordinator_module = importlib.import_module(f"{PACKAGE}.coordinator")
select = importlib.import_module(f"{PACKAGE}.select")
const = importlib.import_module(f"{PACKAGE}.const")

EXPECTED = {"1 minute": 5, "5 minutes": 1, "10 minutes": 2, "30 minutes": 3, "Always on": 4}


class DeviceSettingsTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.coordinator = coordinator_module.Cuktech10UCoordinator.__new__(coordinator_module.Cuktech10UCoordinator)
        self.coordinator.address = "02:00:00:00:00:01"
        self.coordinator.connected = True
        self.coordinator.refresh_interval = 5
        self.coordinator.data = client.CuktechUpdate(address=self.coordinator.address)
        self.transport = AsyncMock()
        self.coordinator._client = SimpleNamespace(async_set_uint8_property=self.transport)

    def screen(self, value=4, fresh=True):
        self.coordinator.data.properties["screen_save_time"] = value
        self.coordinator.data.property_sample_monotonic["screen_save_time"] = monotonic() - (0 if fresh else 60)
        return select.Cuktech10UScreenTimeoutSelect(self.coordinator)

    async def test_screen_all_options_read_and_write_exact_source_values(self):
        entity = self.screen()
        self.assertEqual(const.SCREEN_TIMEOUT_OPTIONS, EXPECTED)
        self.assertEqual(entity.options, list(EXPECTED))
        for label, value in EXPECTED.items():
            self.coordinator.data.properties["screen_save_time"] = value
            self.assertEqual(entity.current_option, label)
            self.transport.reset_mock()
            await entity.async_select_option(label)
            self.transport.assert_awaited_once_with(6, value)
        self.assertEqual(entity.unique_id, "020000000001_screen_timeout")
        self.assertEqual(entity.translation_key, "screen_timeout")
        self.assertEqual(entity.entity_category.value, "config")

    async def test_screen_invalid_readback_is_unknown(self):
        entity = self.screen()
        for value in (0, 6, -1, 255, True, False, None, "4", 4.0, [], {}):
            self.coordinator.data.properties["screen_save_time"] = value
            self.assertIsNone(entity.current_option)

    async def test_screen_stale_disconnected_missing_are_unavailable(self):
        entity = self.screen(fresh=False)
        self.assertFalse(entity.available)
        self.assertIsNone(entity.current_option)
        entity = self.screen()
        self.coordinator.connected = False
        self.assertFalse(entity.available)
        self.assertIsNone(entity.current_option)
        self.coordinator.data = None
        self.assertIsNone(entity.current_option)

    async def test_screen_invalid_options_never_write(self):
        entity = self.screen()
        for value in ("always on", "0", "", None, True, 4, [], {}):
            with self.assertRaises(ValueError):
                await entity.async_select_option(value)
        self.transport.assert_not_awaited()

    async def test_screen_failure_does_not_optimistically_change_state(self):
        entity = self.screen(1)
        self.transport.side_effect = RuntimeError("offline")
        with self.assertRaises(RuntimeError):
            await entity.async_select_option("Always on")
        self.assertEqual(entity.current_option, "5 minutes")

    async def test_setup_adds_scene_and_screen_without_duplicate_scene(self):
        add = Mock()
        await select.async_setup_entry(SimpleNamespace(data={const.DOMAIN: {"test": self.coordinator}}), SimpleNamespace(entry_id="test"), add)
        entities = add.call_args.args[0]
        self.assertEqual(len(entities), 2)
        self.assertEqual(sum(isinstance(e, select.Cuktech10USceneModeSelect) for e in entities), 1)
        self.assertEqual(sum(isinstance(e, select.Cuktech10UScreenTimeoutSelect) for e in entities), 1)

    async def test_screen_translation_exists_without_remapping_protocol_labels(self):
        for path in (ROOT / "strings.json", *sorted((ROOT / "translations").glob("*.json"))):
            setting = json.loads(path.read_text())["entity"]["select"]["screen_timeout"]
            self.assertTrue(setting["name"])
            self.assertNotIn("state", setting)

    async def test_usb_low_current_rejects_invalid_readback(self):
        for value in (2, -1, True, False, "1", 1.0, None, [], {}):
            self.coordinator.data.properties["usb_a_low_current"] = value
            self.assertIsNone(self.coordinator.is_usb_a_low_current_enabled())
        for value in (0, 1):
            self.coordinator.data.properties["usb_a_low_current"] = value
            self.assertEqual(self.coordinator.is_usb_a_low_current_enabled(), bool(value))

    async def test_usb_low_current_rejects_non_boolean_request(self):
        for value in (0, 1, "yes", None, [], {}):
            with self.assertRaises(ValueError):
                await self.coordinator.async_set_usb_a_low_current(value)
        self.transport.assert_not_awaited()
        await self.coordinator.async_set_usb_a_low_current(True)
        self.transport.assert_awaited_once_with(15, 1, marker=bytes.fromhex("0100"))
