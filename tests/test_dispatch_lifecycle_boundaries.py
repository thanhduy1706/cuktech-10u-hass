"""Production queue/serialization/lifecycle with synthetic BLE only; no hardware."""
import asyncio
from contextlib import AsyncExitStack
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch
import unittest
from test_scene_english import client_module as cm, coordinator_module as co
from test_release_safety import lifecycle


class DispatchBoundaries(unittest.IsolatedAsyncioTestCase):
    async def exercise(self, mode):
        now = [100.0]
        writes = []
        ready, release, second = asyncio.Event(), asyncio.Event(), asyncio.Event()
        stop = asyncio.Event()
        session_state = {}
        c = co.Cuktech10UCoordinator.__new__(co.Cuktech10UCoordinator)
        c.address, c.connected, c.refresh_interval = '02:00:00:00:00:01', False, 5
        c.data = None
        c._expected_port_mask, c._expected_port_mask_until = None, 0
        c._port_control_lock = asyncio.Lock()
        c._port_command_status = 'idle'
        c.async_update_listeners = Mock()
        c.async_set_updated_data = lambda data: setattr(c, 'data', data)
        client = cm.Cuktech10UClient(None, c.address, '00'*12, 5, c._async_handle_update, c._async_handle_status, lambda _: None)
        c._client = client
        fake = SimpleNamespace(is_connected=True, start_notify=AsyncMock(), stop_notify=AsyncMock(), disconnect=AsyncMock())
        client._async_get_ble_device = AsyncMock(return_value=object())
        client._async_read_firmware_version = AsyncMock()
        client._async_login = AsyncMock()
        async def initial(*args):
            c._async_handle_update(cm.CuktechUpdate(c.address, properties={'port_ctl': 0}))
            ready.set()
        client._async_send_get_properties = initial
        original = client._async_send_control_command
        async def delayed(send, state, command):
            session_state.update(state)
            second.set()
            if mode in ('before_send_expiry', 'before_send_disconnect', 'before_send_changed'):
                await release.wait()  # after dequeue/validation, before frame dispatch
            await original(send, state, command)
        client._async_send_control_command = delayed
        async def vendor(write, state, frame):
            writes.append(frame.hex())  # actual production control frame, no GATT
            if len(writes) == 1 and mode == 'busy_second_expires':
                second.set()
                await release.wait()
            if (mode == 'fresh' and len(writes) == 2) or mode == 'ambiguous':
                stop.set()
                if mode == 'ambiguous':
                    raise RuntimeError('ambiguous synthetic write')
        if not mode.startswith('gatt_'):
            client._async_send_vendor_frame = vendor
        async def gatt_write(client, char, value, name):
            writes.append(value.hex())
            if value == bytes.fromhex('000000000100'):
                session_state['vendor_ready_event'].set()
                if mode == 'gatt_expiry':
                    now[0] = 115
                elif mode == 'gatt_disconnect':
                    c._async_handle_status(False)
            else:
                session_state['vendor_done_event'].set()

        with patch.object(cm, '_async_write_char', side_effect=gatt_write), patch.object(cm, '_encrypt_vendor_frame', side_effect=lambda keys, counter, plaintext: plaintext), patch.object(cm, 'monotonic', side_effect=lambda: now[0]), patch.object(co, 'monotonic', side_effect=lambda: now[0]), patch.object(cm, 'establish_connection', AsyncMock(return_value=fake)), patch.object(cm, '_char_by_uuid', return_value=object()):
            task = asyncio.create_task(client._async_run_session(stop))
            try:
                await asyncio.wait_for(ready.wait(), 2)
                await c.async_set_port_enabled('c1', True)
                await asyncio.wait_for(second.wait(), 2)
                if mode == 'busy_second_expires':
                    await c.async_set_port_enabled('c2', True)
                    now[0] = 116
                elif mode == 'before_send_expiry':
                    now[0] = 115  # exact request deadline; also beyond mask freshness
                elif mode == 'before_send_disconnect':
                    c._async_handle_status(False)
                    c._async_handle_status(True)  # cached observation remains invalid
                elif mode == 'before_send_changed':
                    now[0] = 101
                    c._async_handle_update(cm.CuktechUpdate(c.address, properties={'port_ctl': 8}))
                release.set()
                if mode == 'fresh':
                    # Stop after the serialized property frame; interrupt readback wait.
                    await asyncio.sleep(.02)
                elif mode != 'ambiguous':
                    await asyncio.sleep(.15)
                if mode == 'ambiguous':
                    with self.assertRaisesRegex(RuntimeError, 'ambiguous synthetic write'):
                        await task
                else:
                    self.assertEqual(c.data.properties['port_ctl'], 8 if mode == 'before_send_changed' else 0)
            finally:
                task.cancel()
                try:
                    await task
                except (asyncio.CancelledError, RuntimeError):
                    pass
            self.assertTrue(client._control_queue.empty())
            self.assertFalse(c.connected)
            fake.disconnect.assert_awaited_once()
        return writes

    async def test_fresh_valid_dispatch_serializes_precontrol_and_exact_mask(self):
        frames = await self.exercise('fresh')
        self.assertEqual(len(frames), 2)
        self.assertTrue(frames[1].endswith('1001'), frames)

    async def test_expiry_after_dequeue_before_actual_send_writes_nothing(self):
        self.assertEqual(await self.exercise('before_send_expiry'), [])

    async def test_disconnect_after_dequeue_before_send_writes_nothing(self):
        self.assertEqual(await self.exercise('before_send_disconnect'), [])

    async def test_new_authoritative_mask_rejects_old_full_mask_without_recompute(self):
        self.assertEqual(await self.exercise('before_send_changed'), [])

    async def test_busy_first_partial_send_and_queued_second_expire_without_replay(self):
        self.assertEqual(len(await self.exercise('busy_second_expires')), 1)

    async def test_ambiguous_write_is_not_requeued(self):
        self.assertEqual(len(await self.exercise('ambiguous')), 1)

    async def test_expiry_during_vendor_handshake_never_writes_control_payload(self):
        self.assertEqual(await self.exercise('gatt_expiry'), ['000000000100'])

    async def test_disconnect_during_vendor_handshake_never_writes_control_payload(self):
        self.assertEqual(await self.exercise('gatt_disconnect'), ['000000000100'])

    async def test_raw_full_mask_cannot_bypass_authoritative_dispatch_guard(self):
        client = cm.Cuktech10UClient(None, '02:00:00:00:00:01', '00'*12, 5, Mock(), Mock(), Mock())
        with self.assertRaises(ValueError):
            await client.async_set_uint8_property(16, 1)
        self.assertTrue(client._control_queue.empty())
        for mask in (-1, 16, True):
            with self.assertRaises(ValueError):
                await client.async_set_port_mask(mask, dispatch_valid=lambda: True, valid_until=cm.monotonic()+5)


class SetupBoundaries(unittest.IsolatedAsyncioTestCase):
    def fixture(self):
        hass = SimpleNamespace(data={'cuktech_10u': {'unrelated': object()}}, config_entries=SimpleNamespace(async_forward_entry_setups=AsyncMock(), async_unload_platforms=AsyncMock(return_value=True)))
        hass.async_create_background_task = lambda coro, name: asyncio.create_task(coro, name=name)
        c = co.Cuktech10UCoordinator.__new__(co.Cuktech10UCoordinator)
        c.hass, c.address, c.connected, c.data = hass, '02:00:00:00:00:01', True, None
        c._task, c._stop_event, c._cancel_freshness = None, None, None
        c.async_update_listeners = Mock()
        cleanup = Mock()
        entered = asyncio.Event()
        async def run(stop):
            entered.set()
            try:
                await stop.wait()
            finally:
                cleanup()
        c._client = SimpleNamespace(async_run=run, invalidate_controls=Mock())
        entry = SimpleNamespace(entry_id='fixture', async_on_unload=Mock(), add_update_listener=Mock())
        return hass, c, entry, cleanup, entered

    async def exercise_failure(self, mode):
        hass, c, entry, cleanup, entered = self.fixture()
        timer = Mock()
        if mode == 'timer_error':
            timer.side_effect = RuntimeError('timer cleanup failed')
        replacement = object()
        unrelated = hass.data['cuktech_10u']['unrelated']
        async def forward(*args):
            await entered.wait()
            if mode == 'replacement':
                hass.data['cuktech_10u']['fixture'] = replacement
            if mode == 'cancel':
                raise asyncio.CancelledError()
            raise RuntimeError('primary forwarding failure')
        hass.config_entries.async_forward_entry_setups.side_effect = forward
        if mode == 'cleanup_error':
            hass.config_entries.async_unload_platforms.side_effect = RuntimeError('secondary cleanup failure')
        with patch.object(co, 'Cuktech10UCoordinator', return_value=c), patch.object(co, 'async_track_time_interval', return_value=timer):
            with self.assertRaises(asyncio.CancelledError if mode == 'cancel' else RuntimeError) as caught:
                await lifecycle.async_setup_entry(hass, entry)
        if mode != 'cancel':
            self.assertEqual(str(caught.exception), 'primary forwarding failure')
        self.assertIsNone(c._task)
        self.assertIsNone(c._stop_event)
        self.assertIsNone(c._cancel_freshness)
        cleanup.assert_called_once()
        timer.assert_called_once()
        entry.add_update_listener.assert_not_called()
        self.assertIs(hass.data['cuktech_10u']['unrelated'], unrelated)
        if mode == 'replacement':
            self.assertIs(hass.data['cuktech_10u']['fixture'], replacement)
            hass.config_entries.async_unload_platforms.assert_not_awaited()
        else:
            self.assertNotIn('fixture', hass.data['cuktech_10u'])
            hass.config_entries.async_unload_platforms.assert_awaited_once()
        await c.async_stop()
        cleanup.assert_called_once()
        timer.assert_called_once()

    async def test_forwarding_cancellation_rolls_back_task_timer_and_transport(self):
        await self.exercise_failure('cancel')

    async def test_timer_cleanup_failure_still_cancels_transport_and_keeps_primary_error(self):
        await self.exercise_failure('timer_error')

    async def test_duplicate_setup_does_not_allocate_or_stop_existing_resources(self):
        hass, c, entry, cleanup, entered = self.fixture()
        hass.data['cuktech_10u'][entry.entry_id] = c
        with patch.object(co, 'Cuktech10UCoordinator') as factory:
            with self.assertRaisesRegex(RuntimeError, 'already set up'):
                await lifecycle.async_setup_entry(hass, entry)
        factory.assert_not_called()
        self.assertIs(hass.data['cuktech_10u'][entry.entry_id], c)
        hass.config_entries.async_forward_entry_setups.assert_not_awaited()

    async def test_partial_platform_cleanup_failure_does_not_mask_primary(self):
        await self.exercise_failure('cleanup_error')

    async def test_failed_attempt_does_not_remove_or_unload_replacement_resources(self):
        await self.exercise_failure('replacement')

    async def test_start_partial_failure_cancels_registered_timer_without_platform_unload(self):
        hass, c, entry, cleanup, entered = self.fixture()
        timer = Mock()
        def fail_create(coro, name):
            coro.close()
            raise RuntimeError('task creation failure')
        hass.async_create_background_task = fail_create
        with patch.object(co, 'Cuktech10UCoordinator', return_value=c), patch.object(co, 'async_track_time_interval', return_value=timer):
            with self.assertRaisesRegex(RuntimeError, 'task creation failure'):
                await lifecycle.async_setup_entry(hass, entry)
        timer.assert_called_once()
        self.assertIsNone(c._stop_event)
        self.assertNotIn('fixture', hass.data['cuktech_10u'])
        hass.config_entries.async_unload_platforms.assert_not_awaited()

    async def test_setup_retry_and_successful_unload_clean_once(self):
        hass, c, entry, cleanup, entered = self.fixture()
        timer = Mock()
        async def forward(*args):
            await entered.wait()
        hass.config_entries.async_forward_entry_setups.side_effect = forward
        with patch.object(co, 'Cuktech10UCoordinator', return_value=c), patch.object(co, 'async_track_time_interval', return_value=timer):
            self.assertTrue(await lifecycle.async_setup_entry(hass, entry))
        entry.add_update_listener.assert_called_once()
        self.assertTrue(await lifecycle.async_unload_entry(hass, entry))
        cleanup.assert_called_once()
        timer.assert_called_once()


class RegistryBoundaries(unittest.IsolatedAsyncioTestCase):
    async def test_entry_scoped_initial_and_firmware_lookup(self):
        registry = Mock()
        registry.async_get_device_by_identifier.return_value = SimpleNamespace(id='owned-device', sw_version='1.0')
        hass = SimpleNamespace()
        entry = SimpleNamespace(entry_id='owned-entry', data={'address': '02:00:00:00:00:01', 'token': '00'*12}, options={})
        # Real DataUpdateCoordinator init only needs a real core instance.
        from homeassistant.core import HomeAssistant
        from tempfile import TemporaryDirectory
        with TemporaryDirectory() as config:
            hass = HomeAssistant(config)
            with patch.object(co.dr, 'async_get', return_value=registry), patch.object(co.DataUpdateCoordinator, '__init__', return_value=None):
                c = co.Cuktech10UCoordinator(hass, entry)
            c.async_update_listeners = Mock()
            self.assertEqual(c.firmware_version, '1.0')
            c._async_handle_firmware_version('2.0')
        self.assertEqual(registry.async_get_device_by_identifier.call_count, 2)
        registry.async_get_device_by_identifier.assert_called_with(('cuktech_10u', '02:00:00:00:00:01'), 'owned-entry')
        registry.async_get_device.assert_not_called()
        registry.async_update_device.assert_called_once_with('owned-device', sw_version='2.0')
