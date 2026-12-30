"""Sélecteur de mode de charge pour Daze OCPP Studio."""
from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import CHARGE_MODES, DOMAIN
from .coordinator import DazeHcCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coordinator: DazeHcCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([DazeChargeModeSelect(coordinator, entry)])


class DazeChargeModeSelect(CoordinatorEntity[DazeHcCoordinator], SelectEntity):
    """Sélectionne la politique de planification active."""

    _attr_has_entity_name = True
    _attr_name = "Mode de charge"
    _attr_options = CHARGE_MODES
    _attr_translation_key = "charge_mode"

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_charge_mode"
        device_label = (
            f"Daze HC ({coordinator.cpid})"
            if coordinator.connector_id == 1
            else f"Daze HC ({coordinator.cpid} #{coordinator.connector_id})"
        )
        self._attr_device_info = {
            "identifiers": {(DOMAIN, entry.entry_id)},
            "name": device_label,
            "manufacturer": "Daze",
            "model": "Dazebox Home (OCPP 1.6)",
        }

    @property
    def current_option(self) -> str:
        return self.coordinator.mode

    async def async_select_option(self, option: str) -> None:
        self.coordinator.mode = option
        await self.coordinator.async_save_state()
        await self.coordinator.async_evaluate_and_apply(force=True)
