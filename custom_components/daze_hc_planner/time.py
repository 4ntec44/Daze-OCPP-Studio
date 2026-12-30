"""Entités horaires (plage HC principale et heure de départ véhicule)."""
from __future__ import annotations

from datetime import time

from homeassistant.components.time import TimeEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import DazeHcCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coordinator: DazeHcCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities(
        [
            DazeTimeEntity(coordinator, entry, "hc_start_1", "Début Heures Creuses"),
            DazeTimeEntity(coordinator, entry, "hc_end_1", "Fin Heures Creuses"),
            DazeTimeEntity(coordinator, entry, "departure_time", "Heure de départ véhicule"),
        ]
    )


class DazeTimeEntity(CoordinatorEntity[DazeHcCoordinator], TimeEntity):
    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: DazeHcCoordinator,
        entry: ConfigEntry,
        attr_name: str,
        name: str,
    ) -> None:
        super().__init__(coordinator)
        self._attr_key = attr_name
        self._attr_unique_id = f"{entry.entry_id}_{attr_name}"
        self._attr_name = name
        self._attr_device_info = {
            "identifiers": {(DOMAIN, entry.entry_id)},
            "name": f"Daze HC ({coordinator.cpid})",
            "manufacturer": "Daze",
            "model": "Dazebox Home (OCPP 1.6)",
        }

    @property
    def native_value(self) -> time:
        return getattr(self.coordinator, self._attr_key)

    async def async_set_value(self, value: time) -> None:
        setattr(self.coordinator, self._attr_key, value)
        await self.coordinator.async_evaluate_and_apply(force=True)
