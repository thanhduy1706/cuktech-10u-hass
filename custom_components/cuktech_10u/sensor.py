from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from math import isfinite
from time import monotonic
from typing import Any

from homeassistant.components.sensor import (
    RestoreSensor,
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import (
    UnitOfElectricCurrent,
    UnitOfElectricPotential,
    UnitOfEnergy,
    UnitOfPower,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .client import CuktechUpdate
from .const import DOMAIN
from .coordinator import Cuktech10UCoordinator


@dataclass(frozen=True, kw_only=True)
class CuktechSensorEntityDescription(SensorEntityDescription):
    value_fn: Callable[[CuktechUpdate], float | int | str | None]
    attr_fn: Callable[[CuktechUpdate], dict[str, Any]] | None = None


def _port_value(port: str, field: str) -> Callable[[CuktechUpdate], float | int | str | None]:
    def _value(data: CuktechUpdate) -> float | int | str | None:
        reading = data.ports.get(port)
        return getattr(reading, field, None) if reading else None

    return _value


def _port_attrs(port: str) -> Callable[[CuktechUpdate], dict[str, Any]]:
    def _attrs(data: CuktechUpdate) -> dict[str, Any]:
        reading = data.ports.get(port)
        if not reading:
            return {}
        return {
            "raw_hex": reading.raw_hex,
            "bytes_le": reading.bytes_le,
            "active": reading.active,
            "state_byte": reading.state_byte,
            "protocol_byte": reading.protocol_byte,
        }

    return _attrs


SENSOR_DESCRIPTIONS: tuple[CuktechSensorEntityDescription, ...] = (
    CuktechSensorEntityDescription(
        key="total_power",
        translation_key="total_power",
        device_class=SensorDeviceClass.POWER,
        native_unit_of_measurement=UnitOfPower.WATT,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda data: data.total_power_w,
    ),
)

for _port in ("c1", "c2", "c3", "a"):
    SENSOR_DESCRIPTIONS += (
        CuktechSensorEntityDescription(
            key=f"{_port}_power",
            translation_key=f"{_port}_power",
            device_class=SensorDeviceClass.POWER,
            native_unit_of_measurement=UnitOfPower.WATT,
            state_class=SensorStateClass.MEASUREMENT,
            suggested_display_precision=2,
            value_fn=_port_value(_port, "power_est_w"),
            attr_fn=_port_attrs(_port),
        ),
        CuktechSensorEntityDescription(
            key=f"{_port}_voltage",
            translation_key=f"{_port}_voltage",
            device_class=SensorDeviceClass.VOLTAGE,
            native_unit_of_measurement=UnitOfElectricPotential.VOLT,
            state_class=SensorStateClass.MEASUREMENT,
            suggested_display_precision=1,
            value_fn=_port_value(_port, "voltage_est_v"),
            attr_fn=_port_attrs(_port),
        ),
        CuktechSensorEntityDescription(
            key=f"{_port}_current",
            translation_key=f"{_port}_current",
            device_class=SensorDeviceClass.CURRENT,
            native_unit_of_measurement=UnitOfElectricCurrent.AMPERE,
            state_class=SensorStateClass.MEASUREMENT,
            suggested_display_precision=1,
            value_fn=_port_value(_port, "current_est_a"),
            attr_fn=_port_attrs(_port),
        ),
    )


ENERGY_DESCRIPTIONS: tuple[CuktechSensorEntityDescription, ...] = (
    CuktechSensorEntityDescription(
        key="total_energy",
        translation_key="total_energy",
        device_class=SensorDeviceClass.ENERGY,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        state_class=SensorStateClass.TOTAL,
        suggested_display_precision=3,
        value_fn=lambda data: data.total_power_w,
    ),
)

for _port in ("c1", "c2", "c3", "a"):
    ENERGY_DESCRIPTIONS += (
        CuktechSensorEntityDescription(
            key=f"{_port}_energy",
            translation_key=f"{_port}_energy",
            device_class=SensorDeviceClass.ENERGY,
            native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
            state_class=SensorStateClass.TOTAL,
            suggested_display_precision=3,
            value_fn=_port_value(_port, "power_est_w"),
        ),
    )


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coordinator: Cuktech10UCoordinator = hass.data[DOMAIN][entry.entry_id]
    sensor_descriptions = {
        description.key: description for description in SENSOR_DESCRIPTIONS
    }
    energy_descriptions = {
        description.key: description for description in ENERGY_DESCRIPTIONS
    }
    # Keep each cumulative energy entity directly below its source power entity.
    entities: list[SensorEntity] = [
        Cuktech10USensor(coordinator, sensor_descriptions["total_power"]),
        Cuktech10UEnergySensor(coordinator, energy_descriptions["total_energy"]),
    ]
    for port in ("c1", "c2", "c3", "a"):
        entities.extend(
            (
                Cuktech10USensor(coordinator, sensor_descriptions[f"{port}_power"]),
                Cuktech10UEnergySensor(
                    coordinator, energy_descriptions[f"{port}_energy"]
                ),
                Cuktech10USensor(coordinator, sensor_descriptions[f"{port}_voltage"]),
                Cuktech10USensor(coordinator, sensor_descriptions[f"{port}_current"]),
            )
        )
    async_add_entities(entities)


class Cuktech10USensor(CoordinatorEntity[Cuktech10UCoordinator], SensorEntity):
    entity_description: CuktechSensorEntityDescription
    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: Cuktech10UCoordinator,
        description: CuktechSensorEntityDescription,
    ) -> None:
        super().__init__(coordinator)
        self.entity_description = description
        self._attr_unique_id = f"{coordinator.address}_{description.key}".replace(
            ":", ""
        ).lower()

    @property
    def device_info(self) -> DeviceInfo:
        return self.coordinator.device_info

    @property
    def available(self) -> bool:
        key = self.entity_description.key
        sample_key = "total" if key == "total_power" else f"port:{key.split('_')[0]}"
        return self.coordinator.property_is_fresh(sample_key)

    @property
    def native_value(self) -> float | int | str | None:
        if not self.available:
            return None
        return self.entity_description.value_fn(self.coordinator.data)

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        if self.coordinator.data is None:
            return None
        attrs = (
            self.entity_description.attr_fn(self.coordinator.data)
            if self.entity_description.attr_fn is not None
            else {}
        )
        attrs["connected"] = self.coordinator.connected
        attrs["last_update"] = self.coordinator.data.ts
        key = self.entity_description.key
        attrs.update(self.coordinator.property_state_attributes("total" if key == "total_power" else f"port:{key.split('_')[0]}"))
        return attrs


class Cuktech10UEnergySensor(CoordinatorEntity[Cuktech10UCoordinator], RestoreSensor):
    """Estimated cumulative output energy derived from charger power readings."""

    entity_description: CuktechSensorEntityDescription
    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: Cuktech10UCoordinator,
        description: CuktechSensorEntityDescription,
    ) -> None:
        super().__init__(coordinator)
        self.entity_description = description
        self._attr_unique_id = f"{coordinator.address}_{description.key}".replace(
            ":", ""
        ).lower()
        self._energy_kwh: float | None = None
        self._last_power_w: float | None = None
        self._last_sample_monotonic: float | None = None
        self._last_update_ts: float | None = None

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()

        if ((last_sensor_data := await self.async_get_last_sensor_data()) is not None
                and last_sensor_data.native_unit_of_measurement == UnitOfEnergy.KILO_WATT_HOUR):
            try:
                restored_energy = float(last_sensor_data.native_value)
            except (TypeError, ValueError):
                pass
            else:
                if isfinite(restored_energy) and restored_energy >= 0:
                    self._energy_kwh = restored_energy

        self._seed_sample()

    async def async_will_remove_from_hass(self) -> None:
        # No observation exists for the interval after the last power frame.
        self._clear_sample()
        await super().async_will_remove_from_hass()

    @property
    def device_info(self) -> DeviceInfo:
        return self.coordinator.device_info

    @property
    def available(self) -> bool:
        return self._energy_kwh is not None

    @property
    def native_value(self) -> float | None:
        if self._energy_kwh is None:
            return None
        return round(self._energy_kwh, 6)

    @callback
    def _handle_coordinator_update(self) -> None:
        if not self.coordinator.available:
            self._clear_sample()
        else:
            self._consume_power_sample()
        super()._handle_coordinator_update()

    def _consume_power_sample(self) -> None:
        data = self.coordinator.data
        key = self.entity_description.key.removesuffix("_energy")
        sample_time = data.power_sample_monotonic.get(key) if data else None
        if sample_time is None:
            self._clear_sample()
            return
        max_gap = max(10.0, 2.0 * self.coordinator.refresh_interval)
        age = monotonic() - sample_time
        if not 0 <= age <= max_gap:
            self._clear_sample()
            return
        if sample_time == self._last_update_ts:
            return
        self._last_update_ts = sample_time
        power_w = self._current_power_w()
        if (power_w is not None and power_w > 0
                and self._last_power_w is not None and self._last_power_w > 0
                and self._last_sample_monotonic is not None):
            elapsed = sample_time - self._last_sample_monotonic
            if 0 < elapsed <= max_gap:
                self._energy_kwh = (self._energy_kwh or 0.0) + (
                    (self._last_power_w + power_w) / 2 * elapsed / 3_600_000
                )
        if power_w is not None and self._energy_kwh is None:
            self._energy_kwh = 0.0
        self._last_power_w = power_w
        self._last_sample_monotonic = sample_time if power_w is not None else None

    def _seed_sample(self) -> None:
        self._clear_sample()
        self._last_update_ts = None
        if self.coordinator.available:
            self._consume_power_sample()

    def _clear_sample(self) -> None:
        self._last_power_w = None
        self._last_sample_monotonic = None

    def _current_power_w(self) -> float | None:
        if self.coordinator.data is None:
            return None
        value = self.entity_description.value_fn(self.coordinator.data)
        if not isinstance(value, int | float):
            return None
        power_w = float(value)
        return max(0.0, power_w) if isfinite(power_w) else None