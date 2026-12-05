"""Private independent review reproductions. All BLE/HA service boundaries fake."""
import asyncio
import importlib
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch
import unittest

sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parent))
from test_scene_english import client_module as cm, coordinator_module as co
from test_release_safety import lifecycle

class DispatchCaptured(Exception):
    pass

class IndependentReview(unittest.IsolatedAsyncioTestCase):
    async def test_expired_disconnected_port_request_never_reaches_next_session_dispatch(self):
        c = co.Cuktech10UCoordinator.__new__(co.Cuktech10UCoordinator)
        c.address = '02:00:00:00:00:01'
        c.connected = True
        c.refresh_interval = 5
        c.data = cm.CuktechUpdate(c.address, properties={'port_ctl': 0}, property_sample_monotonic={'port_ctl':100})
        c._expected_port_mask = None
        c._requested_port_mask = None
        c._expected_port_mask_until = 0
        c._port_command_status = 'idle'
        c._port_control_lock = asyncio.Lock()
        c.async_update_listeners = Mock()
        client = cm.Cuktech10UClient(None, c.address, '00'*12, 5, lambda _:None, c._async_handle_status, lambda _:None)
        c._client = client
        with patch.object(co, 'monotonic', return_value=100), patch.object(cm, 'monotonic', return_value=100):
            await c.async_set_port_enabled('c1', True)
        c._async_handle_status(False)
        with patch.object(co, 'monotonic', return_value=1000):
            self.assertFalse(c.control_state_attributes['command_pending'])
            self.assertFalse(c.property_is_fresh('port_ctl'))
            # Transport queue contents must no longer imply actionable intent.
            # Reconnection executes the actual production session queue loop.
            # Only GATT, authentication and send boundary are replaced.
            fake = SimpleNamespace(is_connected=True, start_notify=AsyncMock(), stop_notify=AsyncMock(), disconnect=AsyncMock())
            client._async_get_ble_device = AsyncMock(return_value=object())
            client._async_read_firmware_version = AsyncMock()
            client._async_login = AsyncMock()
            client._async_send_get_properties = AsyncMock()
            captured = []
            async def capture(*args):
                captured.append(args[-1])
                raise DispatchCaptured()
            client._async_send_control_command = capture
            with patch.object(cm, 'establish_connection', AsyncMock(return_value=fake)), patch.object(cm, '_char_by_uuid', return_value=object()):
                try:
                    await asyncio.wait_for(client._async_run_session(asyncio.Event()), 0.5)
                except asyncio.TimeoutError:
                    pass
                except DispatchCaptured:
                    pass
            self.assertEqual(captured, [], 'stale full-mask command reached actual session dispatch')

    async def test_forward_setup_exception_cleans_actual_background_task_and_timer(self):
        hass = SimpleNamespace(data={}, config_entries=SimpleNamespace(async_forward_entry_setups=AsyncMock(side_effect=RuntimeError('synthetic platform setup failure')), async_unload_platforms=AsyncMock(return_value=True)))
        hass.async_create_background_task = lambda coro, name: asyncio.create_task(coro, name=name)
        c = co.Cuktech10UCoordinator.__new__(co.Cuktech10UCoordinator)
        c.hass = hass
        c.address = '02:00:00:00:00:01'
        c._task = None
        c._stop_event = None
        c._cancel_freshness = None
        c.connected = False
        c.data = None
        c.async_update_listeners = Mock()
        async def blocked(stop):
            await stop.wait()
        c._client = SimpleNamespace(async_run=blocked, invalidate_controls=Mock())
        cancel_timer = Mock()
        entry = SimpleNamespace(entry_id='fixture')
        with patch.object(co, 'Cuktech10UCoordinator', return_value=c), patch.object(co, 'async_track_time_interval', return_value=cancel_timer):
            with self.assertRaisesRegex(RuntimeError, 'synthetic platform setup failure'):
                await lifecycle.async_setup_entry(hass, entry)
        await asyncio.sleep(0)
        try:
            self.assertIsNone(c._task, 'failed setup retained background task')
            cancel_timer.assert_called_once()
            self.assertNotIn('fixture', hass.data['cuktech_10u'])
            hass.config_entries.async_unload_platforms.assert_awaited_once()
        finally:
            await c.async_stop()  # idempotent test-owned cleanup, even on RED
        cancel_timer.assert_called_once()

if __name__ == '__main__':
    unittest.main(verbosity=2)
