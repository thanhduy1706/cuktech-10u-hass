from __future__ import annotations

import asyncio
import logging
from typing import TYPE_CHECKING

_LOGGER = logging.getLogger(__name__)

from .const import DOMAIN, PLATFORMS

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry
    from homeassistant.core import HomeAssistant
    from .coordinator import Cuktech10UCoordinator


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    from .coordinator import Cuktech10UCoordinator

    if entry.entry_id in hass.data.get(DOMAIN, {}):
        raise RuntimeError("CUKTECH entry is already set up")
    coordinator = Cuktech10UCoordinator(hass, entry)
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = coordinator

    forwarding_started = False
    try:
        await coordinator.async_start()
        forwarding_started = True
        await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
        entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    except (Exception, asyncio.CancelledError):
        # Roll back only this attempt; cleanup failures must not hide its error.
        if forwarding_started and hass.data.get(DOMAIN, {}).get(entry.entry_id) is coordinator:
            try:
                await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
            except (Exception, asyncio.CancelledError):
                _LOGGER.exception("Failed to roll back partial CUKTECH platforms")
        try:
            await coordinator.async_stop()
        except (Exception, asyncio.CancelledError):
            _LOGGER.exception("Failed to stop CUKTECH after setup failure")
        finally:
            owned = hass.data.get(DOMAIN, {})
            if owned.get(entry.entry_id) is coordinator:
                owned.pop(entry.entry_id)
        raise
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if not unload_ok:
        return False
    coordinator: Cuktech10UCoordinator | None = hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
    if coordinator:
        await coordinator.async_stop()
    return unload_ok


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)