"""Characterize command receipt vs telemetry; transport is synthetic only."""
from unittest.mock import AsyncMock, Mock, patch
import unittest
from types import SimpleNamespace
from test_scene_english import client_module as client, coordinator_module as module


class CommandContractTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.c = module.Cuktech10UCoordinator.__new__(module.Cuktech10UCoordinator)
        self.c.data = client.CuktechUpdate('02:00:00:00:00:01', properties={'port_ctl': 0})
        self.c.connected = True
        self.c.refresh_interval = 5
        self.c.data.property_sample_monotonic["port_ctl"] = module.monotonic()
        self.c.async_update_listeners = lambda: None
        self.c._expected_port_mask = None
        self.c._expected_port_mask_until = 0
        self.c.async_set_updated_data = lambda data: setattr(self.c, 'data', data)
        self.c._port_control_lock = __import__('asyncio').Lock()
        self.c._client = SimpleNamespace(async_set_port_mask=AsyncMock(), invalidate_controls=Mock())

    async def test_overlapping_commands_preserve_both_requested_bits(self):
        import asyncio
        entered, release = asyncio.Event(), asyncio.Event()
        async def delayed(mask, **kwargs):
            if mask == 1:
                entered.set()
                await release.wait()
        self.c._client.async_set_port_mask.side_effect = delayed
        first = asyncio.create_task(self.c.async_set_port_enabled('c1', True))
        await entered.wait()
        second = asyncio.create_task(self.c.async_set_port_enabled('c2', True))
        await asyncio.sleep(0)
        release.set()
        await asyncio.gather(first, second)
        self.assertEqual(self.c.data.properties['port_ctl'], 0)
        self.assertEqual(self.c.control_state_attributes['requested_port_ctl'], 3)
        self.assertEqual([call.args[0] for call in self.c._client.async_set_port_mask.await_args_list], [1, 3])

    async def test_missing_mask_rejects_command_without_enabling_other_ports(self):
        self.c.data = client.CuktechUpdate("02:00:00:00:00:01")
        with self.assertRaises(ValueError):
            await self.c.async_set_port_enabled("c1", False)
        self.c._client.async_set_port_mask.assert_not_awaited()

    async def test_pending_request_cannot_bypass_expired_property(self):
        self.c.data.property_sample_monotonic['port_ctl'] = 100
        with patch.object(module, 'monotonic', return_value=100):
            await self.c.async_set_port_enabled('c1', True)
        with patch.object(module, 'monotonic', return_value=111):
            with self.assertRaises(ValueError):
                await self.c.async_set_port_enabled('c2', True)
        self.assertEqual(self.c._client.async_set_port_mask.await_count, 1)

    def incoming(self, properties):
        self.c._async_handle_update(client.CuktechUpdate('02:00:00:00:00:01', properties=properties))

    async def test_transport_failure_does_not_change_output_state(self):
        self.c._client.async_set_port_mask.side_effect = RuntimeError('synthetic failure')
        with self.assertRaises(RuntimeError):
            await self.c.async_set_port_enabled('c1', True)
        self.assertEqual(self.c.data.properties['port_ctl'], 0)
        self.assertIsNone(self.c._expected_port_mask)

    async def test_success_does_not_replace_observed_telemetry(self):
        self.c.data.property_sample_monotonic['port_ctl'] = 100
        with patch.object(module, 'monotonic', return_value=100):
            await self.c.async_set_port_enabled('c1', True)
            self.assertEqual(self.c.data.properties['port_ctl'], 0)
            self.assertEqual(self.c._expected_port_mask_until, 115)
            self.incoming({'scene_mode': 2})
            self.assertEqual(self.c._expected_port_mask, 1)
            self.incoming({'port_ctl': 0})
            self.assertEqual(self.c.data.properties['port_ctl'], 0)
            self.assertIsNone(self.c._expected_port_mask)
            self.assertEqual(self.c.control_state_attributes['command_status'], 'observed_difference')
        with patch.object(module, 'monotonic', return_value=116):
            self.incoming({'port_ctl': 0})
        self.assertEqual(self.c.data.properties['port_ctl'], 0)
        self.assertIsNone(self.c._expected_port_mask)

    async def test_expiry_alone_is_not_readback(self):
        self.c.data.property_sample_monotonic['port_ctl'] = 100
        with patch.object(module, 'monotonic', return_value=100):
            await self.c.async_set_port_enabled('c1', True)
        with patch.object(module, 'monotonic', return_value=1000):
            self.incoming({'scene_mode': 2})
            self.assertEqual(self.c.control_state_attributes['command_status'], 'unconfirmed')
        # Expiry is not readback and does not manufacture a measured state.
        self.assertEqual(self.c.data.properties['port_ctl'], 0)
        self.assertEqual(self.c._expected_port_mask, 1)

    async def test_stale_read_modify_write_rejected_without_transport(self):
        self.c.data.property_sample_monotonic['port_ctl'] = 100
        with patch.object(module, 'monotonic', return_value=111):
            with self.assertRaises(ValueError):
                await self.c.async_set_port_enabled('c1', True)
        self.c._client.async_set_port_mask.assert_not_awaited()

    async def test_readback_match_is_not_a_physical_ack_and_disconnect_clears_pending(self):
        await self.c.async_set_port_enabled('c1', True)
        self.assertTrue(self.c.control_state_attributes['command_pending'])
        self.incoming({'port_ctl': 1})
        self.assertEqual(self.c.control_state_attributes['command_status'], 'observed_match')
        self.assertEqual(self.c.control_state_attributes['physical_acknowledgement'], 'not_available')
        await self.c.async_set_port_enabled('c2', True)
        self.c._async_handle_status(False)
        self.assertIsNone(self.c._expected_port_mask)
        self.assertEqual(self.c.control_state_attributes['command_status'], 'unconfirmed')
        self.c._async_handle_status(True)
        with self.assertRaises(ValueError):
            await self.c.async_set_port_enabled('c3', True)
        self.assertEqual(self.c._client.async_set_port_mask.await_count, 2)

    def test_unresolved_properties_stay_raw_without_protocol_names(self):
        self.incoming({str(p): p for p in (7, 17, 18, 21)})
        for p in (7, 17, 18, 21):
            self.assertEqual(self.c.data.properties[str(p)], p)
        self.assertFalse(self.c.data.power_sample_monotonic)