from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.entity import EntityCategory
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, SCENE_MODE_OPTIONS, SCENE_MODE_PROPERTY, SCENE_MODE_VALUES
from .const import SCREEN_TIMEOUT_OPTIONS, SCREEN_TIMEOUT_PROPERTY, SCREEN_TIMEOUT_VALUES
from .coordinator import Cuktech10UCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coordinator: Cuktech10UCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([Cuktech10USceneModeSelect(coordinator), Cuktech10UScreenTimeoutSelect(coordinator)])


class Cuktech10USceneModeSelect(CoordinatorEntity[Cuktech10UCoordinator], SelectEntity):
    _attr_has_entity_name = True
    _attr_translation_key = "scene_mode"
    _attr_options = list(SCENE_MODE_OPTIONS)

    def __init__(self, coordinator: Cuktech10UCoordinator) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.address}_scene_mode".replace(":", "").lower()

    @property
    def device_info(self) -> DeviceInfo:
        return self.coordinator.device_info

    @property
    def available(self) -> bool:
        return self.coordinator.property_is_fresh(SCENE_MODE_PROPERTY)

    @property
    def extra_state_attributes(self) -> dict:
        return self.coordinator.property_state_attributes("scene_mode")

    @property
    def current_option(self) -> str | None:
        if not self.available:
            return None
        value = self.coordinator.data.properties.get(SCENE_MODE_PROPERTY)
        if type(value) is not int:
            return None
        return SCENE_MODE_VALUES.get(value)

    async def async_select_option(self, option: str) -> None:
        await self.coordinator.async_set_scene_mode(option)


class Cuktech10UScreenTimeoutSelect(CoordinatorEntity[Cuktech10UCoordinator], SelectEntity):
    """Device screen timeout; Always on is the source-defined value 4."""

    _attr_has_entity_name = True
    _attr_translation_key = "screen_timeout"
    _attr_entity_category = EntityCategory.CONFIG
    _attr_options = list(SCREEN_TIMEOUT_OPTIONS)

    def __init__(self, coordinator: Cuktech10UCoordinator) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.address}_screen_timeout".replace(":", "").lower()

    @property
    def device_info(self) -> DeviceInfo:
        return self.coordinator.device_info

    @property
    def available(self) -> bool:
        return self.coordinator.property_is_fresh(SCREEN_TIMEOUT_PROPERTY)

    @property
    def extra_state_attributes(self) -> dict:
        return self.coordinator.property_state_attributes(SCREEN_TIMEOUT_PROPERTY)

    @property
    def current_option(self) -> str | None:
        if not self.available:
            return None
        value = self.coordinator.data.properties.get(SCREEN_TIMEOUT_PROPERTY)
        return SCREEN_TIMEOUT_VALUES.get(value) if type(value) is int else None

    async def async_select_option(self, option: str) -> None:
        await self.coordinator.async_set_screen_timeout(option)