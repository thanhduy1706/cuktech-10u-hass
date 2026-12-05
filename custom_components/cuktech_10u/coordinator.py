from __future__ import annotations

import asyncio
from dataclasses import replace
from datetime import timedelta
import logging
from time import monotonic

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.device_registry import CONNECTION_BLUETOOTH, DeviceInfo
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator
from homeassistant.helpers.event import async_track_time_interval

from .client import Cuktech10UClient, CuktechUpdate, PortReading
from .const import (
    CONF_ADDRESS,
    CONF_FIRMWARE_VERSION,
    CONF_REFRESH_INTERVAL,
    CONF_TOKEN,
    DEFAULT_REFRESH_INTERVAL,
    DEVICE_NAME,
    DOMAIN,
    PORT_BITS,
    SCENE_MODE_OPTIONS,
    USB_A_LOW_CURRENT_PROPERTY,
)

_LOGGER = logging.getLogger(__name__)
_PORT_MASK_EXPECTED_TTL = 15.0


class Cuktech10UCoordinator(DataUpdateCoordinator[CuktechUpdate]):
    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        super().__init__(
            hass,
            _LOGGER,
            name=f"{DOMAIN}_{entry.entry_id}",
        )
        self.entry = entry
        self.address: str = entry.data[CONF_ADDRESS].upper()
        self.refresh_interval: int = int(entry.options.get(CONF_REFRESH_INTERVAL, DEFAULT_REFRESH_INTERVAL))
        self.connected = False
        self._device_registry = dr.async_get(hass)
        device = self._device_registry.async_get_device_by_identifier((DOMAIN, self.address), self.entry.entry_id)
        self.firmware_version: str | None = (
            device.sw_version if device and device.sw_version else entry.data.get(CONF_FIRMWARE_VERSION)
        )
        self._stop_event: asyncio.Event | None = None
        self._task: asyncio.Task[None] | None = None
        self._expected_port_mask: int | None = None
        self._expected_port_mask_until = 0.0
        self._requested_port_mask: int | None = None
        self._port_command_status = "idle"
        self._port_control_lock = asyncio.Lock()
        self._cancel_freshness = None

        self._client = Cuktech10UClient(
            hass=hass,
            address=self.address,
            token_hex=entry.data[CONF_TOKEN],
            refresh_interval=self.refresh_interval,
            update_callback=self._async_handle_update,
            status_callback=self._async_handle_status,
            firmware_callback=self._async_handle_firmware_version,
        )

    async def async_start(self) -> None:
        if self._task and not self._task.done():
            return
        self._cancel_freshness = async_track_time_interval(self.hass, self._async_expire_telemetry, timedelta(seconds=1))
        self._stop_event = asyncio.Event()
        self._task = self.hass.async_create_background_task(
            self._client.async_run(self._stop_event),
            f"{DOMAIN} BLE client {self.address}",
        )
        self._task.add_done_callback(self._handle_task_done)

    async def async_stop(self) -> None:
        # Detach owned resources before cleanup so retry/unload cannot cancel
        # them twice, including when one cleanup operation raises.
        cancel_freshness, task, stop_event = self._cancel_freshness, self._task, self._stop_event
        self._cancel_freshness = None
        self._task = None
        self._stop_event = None
        try:
            if cancel_freshness:
                cancel_freshness()
        finally:
            try:
                self._async_handle_status(False)
            finally:
                if stop_event:
                    stop_event.set()
                if task:
                    task.cancel()
                    try:
                        await task
                    except asyncio.CancelledError:
                        pass

    async def async_set_port_enabled(self, port: str, enabled: bool) -> None:
        async with self._port_control_lock:
            bit = PORT_BITS[port]
            current_mask = self._current_port_mask()
            new_mask = (current_mask | bit) if enabled else (current_mask & ~bit)
            _LOGGER.debug(
                "Setting CUKTECH port %s enabled=%s current_mask=0x%x new_mask=0x%x",
                port,
                enabled,
                current_mask,
                new_mask,
            )
            # Transport acceptance is not physical acknowledgement, but a failed
            # transport must not leave a newly fabricated output state behind.
            observed_mask = self.data.properties.get("port_ctl")
            observed_at = self.data.property_sample_monotonic.get("port_ctl")
            deadline = monotonic() + _PORT_MASK_EXPECTED_TTL
            if self._expected_port_mask is not None and monotonic() < self._expected_port_mask_until:
                deadline = min(deadline, self._expected_port_mask_until)

            def dispatch_valid() -> bool:
                return (self.property_is_fresh("port_ctl") and self.data is not None
                        and self.data.properties.get("port_ctl") == observed_mask
                        and self.data.property_sample_monotonic.get("port_ctl") == observed_at)

            await self._client.async_set_port_mask(new_mask, dispatch_valid=dispatch_valid, valid_until=deadline)
            self._expected_port_mask = new_mask
            self._expected_port_mask_until = deadline
            self._requested_port_mask = new_mask
            self._port_command_status = "pending"
            self.async_update_listeners()

    async def async_set_usb_a_low_current(self, enabled: bool) -> None:
        if type(enabled) is not bool:
            raise ValueError("USB-A low-current setting must be boolean")
        await self._client.async_set_uint8_property(15, 1 if enabled else 0, marker=bytes.fromhex("0100"))

    async def async_set_screen_timeout(self, option: str) -> None:
        from .const import SCREEN_TIMEOUT_OPTIONS

        if not isinstance(option, str) or option not in SCREEN_TIMEOUT_OPTIONS:
            raise ValueError(f"Invalid screen timeout option: {option!r}")
        await self._client.async_set_uint8_property(6, SCREEN_TIMEOUT_OPTIONS[option])

    async def async_set_scene_mode(self, option: str) -> None:
        if not isinstance(option, str) or option not in SCENE_MODE_OPTIONS:
            raise ValueError(f"Invalid charging scene option: {option!r}")
        await self._client.async_set_uint8_property(5, SCENE_MODE_OPTIONS[option])

    def is_usb_a_low_current_enabled(self) -> bool | None:
        if self.data is None or USB_A_LOW_CURRENT_PROPERTY not in self.data.properties:
            return None
        value = self.data.properties[USB_A_LOW_CURRENT_PROPERTY]
        return bool(value) if type(value) is int and value in (0, 1) else None

    def _current_port_mask(self) -> int:
        if not self.property_is_fresh("port_ctl"):
            raise ValueError("Port control state is stale; wait for device telemetry")
        if self._expected_port_mask is not None and monotonic() < self._expected_port_mask_until:
            return self._expected_port_mask
        current_mask = self.data.properties.get("port_ctl") if self.data else None
        if (not isinstance(current_mask, int) or isinstance(current_mask, bool)
                or not 0 <= current_mask <= 0x0F):
            raise ValueError("Port control state is unknown; wait for device telemetry")
        return current_mask

    @property
    def control_state_attributes(self) -> dict:
        status = getattr(self, "_port_command_status", "idle")
        if status == "pending" and monotonic() >= self._expected_port_mask_until:
            status = "unconfirmed"
        return {
            "command_status": status,
            "command_pending": status == "pending",
            "requested_port_ctl": getattr(self, "_requested_port_mask", None),
            "physical_acknowledgement": "not_available",
            **self.property_state_attributes("port_ctl"),
        }

    def property_state_attributes(self, key: str) -> dict:
        return {
            "last_sample": self.data.property_sample_ts.get(key) if self.data else None,
            "sample_fresh": self.property_is_fresh(key),
            "freshness_timeout_seconds": max(10.0, 2.0 * self.refresh_interval),
        }

    @property
    def device_info(self) -> DeviceInfo:
        return DeviceInfo(
            identifiers={(DOMAIN, self.address)},
            connections={(CONNECTION_BLUETOOTH, self.address)},
            manufacturer="CUKTECH",
            model="10 Ultra",
            name=self.entry.title or DEVICE_NAME,
            sw_version=self.firmware_version,
        )

    @property
    def available(self) -> bool:
        return self.connected and self.data is not None

    def property_is_fresh(self, key: str) -> bool:
        if not self.available:
            return False
        received = self.data.property_sample_monotonic.get(key)
        return received is not None and 0 <= monotonic() - received <= max(10.0, 2.0 * self.refresh_interval)

    @callback
    def _async_expire_telemetry(self, _now) -> None:
        # Notify state consumers even on a connected-but-silent BLE link.
        # This is NOT a telemetry update and must not advance sample timestamps.
        self.async_update_listeners()

    @callback
    def _async_handle_status(self, connected: bool) -> None:
        if self.connected == connected:
            return
        self.connected = connected
        if not connected:
            self._client.invalidate_controls()
            self._expected_port_mask = None
            self._expected_port_mask_until = 0.0
            if getattr(self, "_port_command_status", "idle") == "pending":
                self._port_command_status = "unconfirmed"
        if not connected and self.data is not None:
            self.data = replace(self.data, property_sample_monotonic={}, property_sample_ts={}, power_sample_monotonic={})
        self.async_update_listeners()

    @callback
    def _async_handle_firmware_version(self, firmware_version: str) -> None:
        device = self._device_registry.async_get_device_by_identifier((DOMAIN, self.address), self.entry.entry_id)
        if device and device.sw_version != firmware_version:
            self._device_registry.async_update_device(device.id, sw_version=firmware_version)
        if self.firmware_version == firmware_version:
            return
        self.firmware_version = firmware_version
        self.async_update_listeners()

    @callback
    def _async_handle_update(self, update: CuktechUpdate) -> None:
        sample_times = dict(self.data.power_sample_monotonic) if self.data else {}
        received = monotonic()
        for port in update.ports:
            sample_times[port] = received
        # Do not integrate a sum assembled from different-aged port observations.
        if set(update.ports) == {"c1", "c2", "c3", "a"}:
            sample_times["total"] = received
        elif update.ports:
            # A partial frame changes the merged sum without a coherent total.
            sample_times.pop("total", None)
        property_times = dict(self.data.property_sample_monotonic) if self.data else {}
        property_ts = dict(self.data.property_sample_ts) if self.data else {}
        observed = set(update.properties) | {f"port:{port}" for port in update.ports}
        if set(update.ports) == {"c1", "c2", "c3", "a"}:
            observed.add("total")
        elif update.ports:
            property_times.pop("total", None)
            property_ts.pop("total", None)
        for key in observed:
            property_times[key] = received
            property_ts[key] = update.ts
        update = replace(update, power_sample_monotonic=sample_times,
                         property_sample_monotonic=property_times, property_sample_ts=property_ts)
        if self.data is None:
            total = round(sum(port.power_est_w for port in update.ports.values()), 3) if "total" in observed else None
            self.async_set_updated_data(replace(update, total_power_w=total))
            return

        ports: dict[str, PortReading] = dict(self.data.ports)
        ports.update(update.ports)
        properties = dict(self.data.properties)
        update_properties = dict(update.properties)
        if "port_ctl" in update_properties:
            incoming_mask = update_properties["port_ctl"]
            # Readback is authoritative even when it contradicts a request.
            # Matching a property value is not a protocol/physical acknowledgement.
            requested = getattr(self, "_requested_port_mask", None)
            if requested is not None:
                self._port_command_status = "observed_match" if incoming_mask == requested else "observed_difference"
            self._expected_port_mask = None
            self._expected_port_mask_until = 0.0
        properties.update(update_properties)
        total = round(sum(port.power_est_w for port in ports.values()), 3) if "total" in property_times else None
        merged = replace(
            update,
            ports=ports,
            properties=properties,
            total_power_w=total,
        )
        self.async_set_updated_data(merged)

    async def _async_update_data(self) -> CuktechUpdate:
        if self.data is None:
            raise RuntimeError("No CUKTECH data received yet")
        return self.data

    @callback
    def _handle_task_done(self, task: asyncio.Task[None]) -> None:
        if task.cancelled():
            return
        if exc := task.exception():
            _LOGGER.error(
                "CUKTECH background task stopped unexpectedly: %s",
                exc,
                exc_info=(type(exc), exc, exc.__traceback__),
            )