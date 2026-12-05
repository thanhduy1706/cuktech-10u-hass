"""Offline staged-source tests using installed Home Assistant dependencies; no BLE I/O."""
from __future__ import annotations

import importlib
import json
from pathlib import Path
import sys
from types import ModuleType
import unittest
from unittest.mock import AsyncMock
from time import monotonic

# Load only integration modules under a private namespace, bypassing setup_entry.
# HA and BLE dependencies are the real packages already installed in HA Docker.
ROOT = Path(__file__).resolve().parents[1] / "custom_components/cuktech_10u"
PACKAGE = "_cuktech_scene_test"
package = ModuleType(PACKAGE)
package.__path__ = [str(ROOT)]
sys.modules[PACKAGE] = package
const = importlib.import_module(f"{PACKAGE}.const")
client_module = importlib.import_module(f"{PACKAGE}.client")
coordinator_module = importlib.import_module(f"{PACKAGE}.coordinator")
select_module = importlib.import_module(f"{PACKAGE}.select")

EXPECTED = {
    "AI Smart": 1,
    "Digital Ecosystem": 2,
    "Ultra-fast Single Charging": 3,
    "Balanced Output": 4,
}


class SceneEnglishTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        # Bypass the production initializer: it creates a real BLE client.
        self.coordinator = coordinator_module.Cuktech10UCoordinator.__new__(
            coordinator_module.Cuktech10UCoordinator
        )
        self.coordinator.address = "02:00:00:00:00:01"
        self.coordinator.connected = True
        self.coordinator.refresh_interval = 5
        self.coordinator.data = client_module.CuktechUpdate(
            address=self.coordinator.address,
            property_sample_monotonic={const.SCENE_MODE_PROPERTY: monotonic()}
        )

        async def transport_echo(piid, value):
            self.assertEqual(piid, 5)
            self.assertIs(type(value), int)
            # Simulate device telemetry at the transport boundary only.
            self.coordinator.data.properties[const.SCENE_MODE_PROPERTY] = value

        self.transport = AsyncMock(side_effect=transport_echo)
        self.coordinator._client = ModuleType("offline_transport")
        self.coordinator._client.async_set_uint8_property = self.transport
        self.entity = select_module.Cuktech10USceneModeSelect(self.coordinator)

    async def test_native_options_are_english_and_all_modes_roundtrip(self):
        self.assertEqual(self.entity.options, list(EXPECTED))
        self.assertEqual(const.SCENE_MODE_OPTIONS, EXPECTED)
        self.assertEqual(const.SCENE_MODE_VALUES, {v: k for k, v in EXPECTED.items()})
        for label, wire_value in EXPECTED.items():
            with self.subTest(label=label):
                self.transport.reset_mock()
                await self.entity.async_select_option(label)
                self.transport.assert_awaited_once_with(5, wire_value)
                self.assertEqual(self.entity.current_option, label)
        # Entity/translation identifiers must not change when labels change.
        self.assertEqual(self.entity.unique_id, "020000000001_scene_mode")
        self.assertEqual(self.entity.translation_key, "scene_mode")

    async def test_invalid_protocol_values_are_unknown_without_coercion(self):
        invalid_values = (0, 5, 255, -1, None, True, False, 1.9, 2.0, "1", "garbage", [], {})
        for value in invalid_values:
            with self.subTest(value=value):
                self.coordinator.data.properties[const.SCENE_MODE_PROPERTY] = value
                self.assertIsNone(self.entity.current_option)
        self.transport.assert_not_awaited()

    async def test_invalid_options_raise_value_error_without_transport_writes(self):
        invalid_options = ("AI智能", "not a scene", "ai smart", "AI Smart ", "1", "", None, 1, True, [], {})
        for option in invalid_options:
            with self.subTest(option=option):
                with self.assertRaises(ValueError):
                    await self.entity.async_select_option(option)
        self.transport.assert_not_awaited()
        self.assertEqual(self.coordinator.data.properties, {})

    async def test_translations_do_not_override_native_english_options(self):
        for path in (ROOT / "strings.json", *sorted((ROOT / "translations").glob("*.json"))):
            with self.subTest(path=path.name):
                scene = json.loads(path.read_text())["entity"]["select"]["scene_mode"]
                self.assertNotIn("state", scene)
                self.assertNotIn("options", scene)
        self.assertTrue(all(option.isascii() for option in self.entity.options))

    async def test_missing_telemetry_is_unknown(self):
        self.assertIsNone(self.entity.current_option)
        self.coordinator.data = None
        self.assertIsNone(self.entity.current_option)
        self.assertFalse(self.entity.available)
        self.transport.assert_not_awaited()

    async def test_transport_failure_propagates_without_optimistic_scene_change(self):
        self.coordinator.data.properties[const.SCENE_MODE_PROPERTY] = 4
        self.transport.side_effect = RuntimeError("offline transport failure")
        with self.assertRaisesRegex(RuntimeError, "offline transport failure"):
            await self.entity.async_select_option("AI Smart")
        self.transport.assert_awaited_once_with(5, 1)
        self.assertEqual(self.entity.current_option, "Balanced Output")


if __name__ == "__main__":
    unittest.main(verbosity=2)