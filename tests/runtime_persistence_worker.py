"""Real HA/SQLite/restore-store worker; synthetic samples, never BLE."""
import asyncio
import importlib
import json
import logging
from pathlib import Path
import sqlite3
import sys
from types import SimpleNamespace
from unittest.mock import PropertyMock, patch

from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from homeassistant.helpers.entity_component import EntityComponent
from homeassistant.helpers.restore_state import async_get as async_get_restore_data
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator
from homeassistant.components.recorder import get_instance
from test_scene_english import PACKAGE, client_module as client, coordinator_module as coordinator
from test_energy_safety import reading
sensor = importlib.import_module(f'{PACKAGE}.sensor')

async def run(mode, directory):
    hass = HomeAssistant(str(directory))
    from homeassistant import loader, config_entries
    loader.async_setup(hass)
    hass.config_entries = config_entries.ConfigEntries(hass, {})
    from homeassistant.bootstrap import async_load_base_functionality
    from homeassistant.helpers.recorder import async_initialize_recorder
    assert await async_load_base_functionality(hass)
    async_initialize_recorder(hass)
    hass.config.time_zone = 'UTC'
    database = directory/'recorder.sqlite'
    assert await async_setup_component(hass, 'recorder', {'recorder': {
        'db_url': f'sqlite:///{database}', 'commit_interval': 0, 'auto_purge': False,
    }})
    c = coordinator.Cuktech10UCoordinator.__new__(coordinator.Cuktech10UCoordinator)
    DataUpdateCoordinator.__init__(c, hass, logging.getLogger(__name__), name='offline-real-runtime', config_entry=None)
    c.address = '02:00:00:00:00:01'
    c.entry = SimpleNamespace(title='Synthetic offline fixture')
    c.connected = True
    c.refresh_interval = 5
    c.firmware_version = None
    c._expected_port_mask = None
    c._expected_port_mask_until = 0
    entity = sensor.Cuktech10UEnergySensor(c, sensor.ENERGY_DESCRIPTIONS[1])
    entity.entity_id = 'sensor.offline_c1_energy'
    component = EntityComponent(logging.getLogger(__name__), 'sensor', hass)
    if mode == 'write':
        with patch.object(coordinator, 'monotonic', return_value=100):
            c._async_handle_update(client.CuktechUpdate(c.address, ports={'c1': reading(100)}, ts='synthetic100'))
    # Fixture omits device registration/config-flow; recorder and restore store are real.
    with patch.object(sensor, 'monotonic', return_value=100), patch.object(type(c), 'device_info', new_callable=PropertyMock, return_value=None):
        await component.async_add_entities([entity])
    await hass.async_start()
    await hass.async_block_till_done()
    if mode == 'write':
        with patch.object(coordinator, 'monotonic', return_value=105), patch.object(sensor, 'monotonic', return_value=105):
            c._async_handle_update(client.CuktechUpdate(c.address, ports={'c1': reading(100)}, ts='synthetic105'))
        await hass.async_block_till_done()
    restored_value = entity.native_value
    restart_baseline = entity._last_sample_monotonic
    if mode == 'read':
        with patch.object(coordinator, 'monotonic', return_value=500), patch.object(sensor, 'monotonic', return_value=500):
            c._async_handle_update(client.CuktechUpdate(c.address, ports={'c1': reading(100)}, ts='synthetic500'))
        await hass.async_block_till_done()
    value = entity.native_value
    state = hass.states.get(entity.entity_id)
    baseline_sample = entity._last_sample_monotonic
    live = sensor.Cuktech10USensor(c, sensor.SENSOR_DESCRIPTIONS[1])
    live.entity_id = 'sensor.offline_c1_power'
    from datetime import timedelta
    from homeassistant.helpers.event import async_track_time_interval
    with patch.object(coordinator, 'monotonic', return_value=baseline_sample) as receipt_clock, patch.object(sensor, 'monotonic', return_value=baseline_sample) as energy_clock, patch.object(type(c), 'device_info', new_callable=PropertyMock, return_value=None):
        await component.async_add_entities([live])
        await hass.async_block_till_done()
        assert hass.states.get(live.entity_id).state == '100'
        cancel = async_track_time_interval(hass, c._async_expire_telemetry, timedelta(seconds=1))
        receipt_clock.return_value = baseline_sample + 11
        energy_clock.return_value = baseline_sample + 11
        await asyncio.sleep(1.25)
        await hass.async_block_till_done()
        cancel()
        silent_state = hass.states.get(live.entity_id).state
        assert silent_state == 'unavailable', silent_state
        assert entity._last_sample_monotonic is None
    await async_get_restore_data(hass).async_dump_states()
    await get_instance(hass).async_block_till_done()
    await hass.async_stop()
    with sqlite3.connect(database) as db:
        recorded = db.execute('SELECT state FROM states JOIN states_meta USING(metadata_id) WHERE states_meta.entity_id=? ORDER BY state_id', (entity.entity_id,)).fetchall()
    print(json.dumps({'mode': mode, 'native_value': value, 'state': state.state if state else None,
                      'recorded_states': [r[0] for r in recorded],
                      'baseline_sample': baseline_sample, 'startup_baseline': restart_baseline, 'silent_power_state': silent_state,
                      'startup_value': restored_value,
                      'restore_file_exists': (directory/'.storage/core.restore_state').is_file()}))

if __name__ == '__main__':
    asyncio.run(run(sys.argv[1], Path(sys.argv[2])))
