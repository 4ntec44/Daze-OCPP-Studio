"""Capteurs binaires natifs pour automatisations et diagnostics."""
from __future__ import annotations

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, MODE_PAUSED, OCPP_STATUS_FAULTED
from .coordinator import DazeHcCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coordinator: DazeHcCoordinator = entry.runtime_data
    async_add_entities(
        [
            DazeBinarySensor(coordinator, entry, "charging", "Charge en cours", BinarySensorDeviceClass.BATTERY_CHARGING),
            DazeBinarySensor(coordinator, entry, "paused", "Charge en pause"),
            DazeBinarySensor(coordinator, entry, "hc_active", "Heures Creuses actives"),
            DazeBinarySensor(coordinator, entry, "deadline_hp", "Complément HP imminent", category=EntityCategory.DIAGNOSTIC),
            DazeBinarySensor(coordinator, entry, "problem", "Problème OCPP détecté", BinarySensorDeviceClass.PROBLEM, EntityCategory.DIAGNOSTIC),
            DazeBinarySensor(coordinator, entry, "online", "Borne connectée", BinarySensorDeviceClass.CONNECTIVITY, EntityCategory.DIAGNOSTIC),
        ]
    )


class DazeBinarySensor(CoordinatorEntity[DazeHcCoordinator], BinarySensorEntity):
    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: DazeHcCoordinator,
        entry: ConfigEntry,
        key: str,
        name: str,
        device_class: BinarySensorDeviceClass | None = None,
        category: EntityCategory | None = None,
    ) -> None:
        super().__init__(coordinator)
        self._key = key
        self._attr_unique_id = f"{entry.entry_id}_bin_{key}"
        self._attr_name = name
        self._attr_device_class = device_class
        self._attr_entity_category = category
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
    def is_on(self) -> bool | None:
        data = self.coordinator.data
        if not data:
            return None
        if self._key == "charging":
            return bool(data.get("charging"))
        if self._key == "paused":
            return bool(data.get("plugged")) and not bool(data.get("should_charge")) and self.coordinator.mode != MODE_PAUSED
        if self._key == "hc_active":
            return bool(data.get("in_hc"))
        if self._key == "deadline_hp":
            return bool(data.get("deadline_hp_active"))
        if self._key == "problem":
            return data.get("ocpp_status") == OCPP_STATUS_FAULTED
        if self._key == "online":
            return data.get("ocpp_status") not in (None, "Inconnu", "unavailable", "unknown")
        return None
