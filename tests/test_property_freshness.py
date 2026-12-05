"""Synthetic receipt-time freshness; never communicates with a charger."""
import importlib
import unittest
from unittest.mock import Mock, patch
import test_energy_safety as energy_tests
from test_energy_safety import reading
from test_scene_english import PACKAGE, client_module as client, coordinator_module as coordinator
sensor = importlib.import_module(f'{PACKAGE}.sensor')


class PropertyFreshnessTests(unittest.IsolatedAsyncioTestCase):
    frame = energy_tests.EnergySafetyTests.frame

    def setUp(self):
        energy_tests.EnergySafetyTests.setUp(self)
        self.c._client = Mock()
        self.live = sensor.Cuktech10USensor(self.c, sensor.SENSOR_DESCRIPTIONS[1])

    def test_connected_silent_port_expires_without_unrelated_refresh(self):
        self.frame(100)
        with patch.object(coordinator, 'monotonic', return_value=105):
            self.assertTrue(self.live.available)
        with patch.object(coordinator, 'monotonic', return_value=111):
            self.c._async_handle_update(client.CuktechUpdate(self.c.address, properties={'scene_mode': 2}))
            self.assertFalse(self.live.available)
            self.assertIsNone(self.live.native_value)

    def test_identical_fresh_reading_is_new_observation(self):
        self.frame(100)
        self.frame(109)
        with patch.object(coordinator, 'monotonic', return_value=115):
            self.assertTrue(self.live.available)
            self.assertEqual(self.live.native_value, 100)
            self.assertEqual(self.c.data.property_sample_monotonic['port:c1'], 109)
            self.assertEqual(self.c.data.property_sample_ts['port:c1'], '109')

    def test_property_only_parser_has_no_fabricated_total(self):
        parsed = client.parse_miot_payload(self.c.address, bytes.fromhex('9320000000000205000000011001'))
        self.assertIsNotNone(parsed)
        self.assertIsNone(parsed.total_power_w)

    def test_other_service_cannot_refresh_known_property(self):
        parsed = client.parse_miot_payload(self.c.address, bytes.fromhex('9320000000000305000000011001'))
        self.assertIsNotNone(parsed)
        self.assertNotIn('scene_mode', parsed.properties)
        self.assertEqual(parsed.properties['siid_3_piid_5'], 1)

    def test_partial_total_is_unknown_not_zero_or_mixed_sum(self):
        self.frame(100)
        total = sensor.Cuktech10USensor(self.c, sensor.SENSOR_DESCRIPTIONS[0])
        with patch.object(coordinator, 'monotonic', return_value=100):
            self.assertFalse(total.available)
            self.assertIsNone(total.native_value)

    def test_receipt_attributes_are_property_specific(self):
        self.frame(100)
        with patch.object(coordinator, "monotonic", return_value=105):
            self.c._async_handle_update(client.CuktechUpdate(self.c.address, properties={'scene_mode': 2}, ts='105'))
            self.assertEqual(self.live.extra_state_attributes['last_sample'], '100')
            self.assertTrue(self.live.extra_state_attributes['sample_fresh'])

    def test_scene_and_supply_attributes_use_their_own_receipts(self):
        binary = importlib.import_module(f'{PACKAGE}.binary_sensor')
        select = importlib.import_module(f'{PACKAGE}.select')
        self.frame(100)
        with patch.object(coordinator, 'monotonic', return_value=101):
            self.c._async_handle_update(client.CuktechUpdate(self.c.address, properties={'scene_mode': 2}, ts='scene101'))
            scene = select.Cuktech10USceneModeSelect(self.c)
            supply = binary.Cuktech10UBinarySensor(self.c, binary.BINARY_SENSOR_DESCRIPTIONS[0])
            self.assertEqual(scene.extra_state_attributes['last_sample'], 'scene101')
            self.assertEqual(supply.extra_state_attributes['last_sample'], '100')

    def test_disconnect_reconnect_does_not_revalidate_cache(self):
        self.frame(100)
        with patch.object(coordinator, 'monotonic', return_value=101):
            self.c._async_handle_status(False)
            self.c._async_handle_status(True)
            self.assertFalse(self.live.available)

    def test_silent_timer_notifies_listeners_without_new_sample(self):
        from unittest.mock import Mock
        self.frame(100)
        before = dict(self.c.data.property_sample_monotonic)
        self.c.async_update_listeners = Mock()
        with patch.object(coordinator, 'monotonic', return_value=111):
            self.c._async_expire_telemetry(None)
        self.c.async_update_listeners.assert_called_once()
        self.assertEqual(before, self.c.data.property_sample_monotonic)
        self.assertEqual(self.e._last_power_w, 100)  # listener mocked, no invented samples

    def test_silent_expiry_clears_energy_anchor_but_fresh_duplicate_does_not(self):
        self.frame(100)
        with patch.object(sensor, 'monotonic', return_value=105):
            self.e._handle_coordinator_update()
            self.assertEqual(self.e._last_sample_monotonic, 100)
        with patch.object(sensor, 'monotonic', return_value=111):
            self.e._handle_coordinator_update()
            self.assertIsNone(self.e._last_sample_monotonic)
        self.assertEqual(self.e.native_value, 0)

    def test_switch_select_and_supply_each_require_own_property(self):
        switch = importlib.import_module(f'{PACKAGE}.switch')
        binary = importlib.import_module(f'{PACKAGE}.binary_sensor')
        select = importlib.import_module(f'{PACKAGE}.select')
        self.frame(100)
        sw = switch.Cuktech10UPortSwitch(self.c, switch.SWITCH_DESCRIPTIONS[0])
        supply = binary.Cuktech10UBinarySensor(self.c, binary.BINARY_SENSOR_DESCRIPTIONS[0])
        scene = select.Cuktech10USceneModeSelect(self.c)
        with patch.object(coordinator, 'monotonic', return_value=100):
            self.assertFalse(sw.available)
            self.assertTrue(supply.available)
            self.assertFalse(scene.available)
            self.c._async_handle_update(client.CuktechUpdate(self.c.address, properties={'scene_mode': 2, 'port_ctl': 0}))
            self.assertTrue(sw.available)
            self.assertFalse(sw.is_on)
            self.assertTrue(scene.available)
        with patch.object(coordinator, 'monotonic', return_value=111):
            self.c._async_handle_update(client.CuktechUpdate(self.c.address, properties={'scene_mode': 2}))
            self.assertFalse(sw.available)
            self.assertIsNone(sw.is_on)
            self.assertFalse(supply.available)
            self.assertIsNone(supply.is_on)
            self.assertTrue(scene.available)

    def test_fresh_four_port_total_expires_and_partial_invalidates(self):
        self.c._async_handle_update  # exercise the real merge, not synthetic merged samples
        with patch.object(coordinator, 'monotonic', return_value=100):
            self.c._async_handle_update(client.CuktechUpdate(self.c.address, ports={p: reading(25) for p in ('c1','c2','c3','a')}))
            total = sensor.Cuktech10USensor(self.c, sensor.SENSOR_DESCRIPTIONS[0])
            self.assertTrue(total.available)
            self.assertEqual(total.native_value, 100)
        self.frame(105, 50)
        with patch.object(coordinator, 'monotonic', return_value=105):
            self.assertFalse(total.available)
            self.assertIsNone(total.native_value)
