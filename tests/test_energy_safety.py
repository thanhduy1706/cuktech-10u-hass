"""Synthetic offline energy regressions; real HA classes, no device I/O."""
from dataclasses import replace
import importlib
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from test_scene_english import PACKAGE, client_module, coordinator_module
sensor = importlib.import_module(f"{PACKAGE}.sensor")


def reading(watts):
    return client_module.PortReading("0x0", "00", True, 1, "0x00", 1, watts, watts)


class EnergySafetyTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.c = coordinator_module.Cuktech10UCoordinator.__new__(coordinator_module.Cuktech10UCoordinator)
        self.c.address = "02:00:00:00:00:01"
        self.c.connected = True
        self.c.refresh_interval = 5
        self.c._expected_port_mask = None
        self.c._expected_port_mask_until = 0
        self.c.data = None
        self.c.async_set_updated_data = lambda data: setattr(self.c, "data", data)
        self.c.async_update_listeners = lambda: None
        self.e = sensor.Cuktech10UEnergySensor(self.c, sensor.ENERGY_DESCRIPTIONS[1])
        self.e.async_write_ha_state = lambda: None

    def frame(self, when, watts=100, ports=True):
        update = client_module.CuktechUpdate(self.c.address, ports={"c1": reading(watts)} if ports else {}, ts=str(when))
        with patch.object(coordinator_module, "monotonic", return_value=when), patch.object(sensor, "monotonic", return_value=when):
            self.c._async_handle_update(update)
            self.e._handle_coordinator_update()

    def test_unrelated_properties_do_not_integrate_cached_power(self):
        self.frame(0)
        self.frame(5, ports=False)
        self.assertEqual(self.e.native_value, 0)
        self.frame(10)
        self.assertAlmostEqual(self.e.native_value, 100 * 10 / 3600000, places=6)

    def test_sampling_gap_is_not_bridged(self):
        self.frame(0)
        self.frame(3600)
        self.assertEqual(self.e.native_value, 0)
        self.frame(3605)
        self.assertAlmostEqual(self.e.native_value, 100 * 5 / 3600000, places=6)

    def test_disconnect_does_not_extrapolate_energy(self):
        self.frame(0)
        self.c.connected = False
        with patch.object(sensor, "monotonic", return_value=3600):
            self.e._handle_coordinator_update()
        self.assertEqual(self.e.native_value, 0)
        self.c.connected = True
        self.frame(3605)
        self.assertEqual(self.e.native_value, 0)

    def test_idle_invalid_and_recovery_do_not_bridge(self):
        self.frame(0)
        self.frame(5, 0)
        self.frame(10)
        self.assertEqual(self.e.native_value, 0)
        self.frame(15, float("nan"))
        self.frame(20)
        self.assertEqual(self.e.native_value, 0)
        self.frame(25)
        self.assertGreater(self.e.native_value, 0)

    def test_total_requires_coherent_four_port_frame(self):
        total = sensor.Cuktech10UEnergySensor(self.c, sensor.ENERGY_DESCRIPTIONS[0])
        total.async_write_ha_state = lambda: None
        self.frame(0)
        with patch.object(sensor, "monotonic", return_value=0):
            total._handle_coordinator_update()
        self.assertIsNone(total.native_value)

    def test_full_total_frames_integrate_and_partial_does_not_seed(self):
        total = sensor.Cuktech10UEnergySensor(self.c, sensor.ENERGY_DESCRIPTIONS[0])
        total.async_write_ha_state = lambda: None
        for when in (0, 5):
            update = client_module.CuktechUpdate(self.c.address, ports={p: reading(25) for p in ('c1', 'c2', 'c3', 'a')}, total_power_w=100)
            with patch.object(coordinator_module, 'monotonic', return_value=when), patch.object(sensor, 'monotonic', return_value=when):
                self.c._async_handle_update(update)
                total._handle_coordinator_update()
        self.assertAlmostEqual(total.native_value, 500 / 3600000, places=6)
        self.frame(6, 1000)
        newly_added = sensor.Cuktech10UEnergySensor(self.c, sensor.ENERGY_DESCRIPTIONS[0])
        with patch.object(sensor, 'monotonic', return_value=6):
            newly_added._seed_sample()
        self.assertIsNone(newly_added.native_value)

    async def test_restore_valid_total_without_restart_gap(self):
        self.frame(0)
        with patch.object(sensor.CoordinatorEntity, "async_added_to_hass", new=AsyncMock()), patch.object(sensor.RestoreSensor, "async_get_last_sensor_data", new=AsyncMock(return_value=SimpleNamespace(native_value=1.25, native_unit_of_measurement="kWh"))), patch.object(sensor, "monotonic", return_value=3600):
            await self.e.async_added_to_hass()
        self.assertEqual(self.e.native_value, 1.25)
        self.frame(3605)
        self.assertEqual(self.e.native_value, 1.25)

    async def test_invalid_restored_values_are_rejected(self):
        for value in (None, "unknown", -1, float("nan"), float("inf")):
            with self.subTest(value=value):
                self.e._energy_kwh = None
                with patch.object(sensor.CoordinatorEntity, "async_added_to_hass", new=AsyncMock()), patch.object(sensor.RestoreSensor, "async_get_last_sensor_data", new=AsyncMock(return_value=SimpleNamespace(native_value=value, native_unit_of_measurement="kWh"))):
                    await self.e.async_added_to_hass()
                self.assertIsNone(self.e.native_value)

    async def test_unload_does_not_extrapolate(self):
        self.frame(0)
        with patch.object(sensor.CoordinatorEntity, "async_will_remove_from_hass", new=AsyncMock()), patch.object(sensor, "monotonic", return_value=3600):
            await self.e.async_will_remove_from_hass()
        self.assertEqual(self.e.native_value, 0)
    async def test_restored_energy_with_wrong_units_is_not_reinterpreted(self):
        for unit in ("Wh", None, "W"):
            with self.subTest(unit=unit):
                self.e._energy_kwh = None
                with patch.object(sensor.CoordinatorEntity, "async_added_to_hass", new=AsyncMock()), patch.object(sensor.RestoreSensor, "async_get_last_sensor_data", new=AsyncMock(return_value=SimpleNamespace(native_value=1250, native_unit_of_measurement=unit))):
                    await self.e.async_added_to_hass()
                self.assertIsNone(self.e.native_value)

    def test_incoherent_total_clears_previous_integration_anchor(self):
        total = sensor.Cuktech10UEnergySensor(self.c, sensor.ENERGY_DESCRIPTIONS[0])
        total.async_write_ha_state = lambda: None
        for when, ports in ((0, {p: reading(25) for p in ('c1','c2','c3','a')}), (2, {'c1': reading(25)}), (5, {p: reading(25) for p in ('c1','c2','c3','a')})):
            update = client_module.CuktechUpdate(self.c.address, ports=ports, total_power_w=100)
            with patch.object(coordinator_module, 'monotonic', return_value=when), patch.object(sensor, 'monotonic', return_value=when):
                self.c._async_handle_update(update)
                total._handle_coordinator_update()
        self.assertEqual(total.native_value, 0)
