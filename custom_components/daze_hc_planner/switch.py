"""Entités interrupteurs pour Daze Heures Creuses."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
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
            DazeSchedulerEnabledSwitch(coordinator, entry),
            DazeBoostSwitch(coordinator, entry),
            DazeHpFallbackSwitch(coordinator, entry),
        ]
    )


class _BaseDazeSwitch(CoordinatorEntity[DazeHcCoordinator], SwitchEntity):
    _attr_has_entity_name = True

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry, key: str, name: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_{key}"
        self._attr_name = name
        self._attr_device_info = {
            "identifiers": {(DOMAIN, entry.entry_id)},
            "name": f"Daze HC ({coordinator.cpid})",
            "manufacturer": "Daze",
            "model": "Dazebox Home (OCPP 1.6)",
        }


class DazeSchedulerEnabledSwitch(_BaseDazeSwitch):
    """Active ou met en pause la planification automatique Heures Creuses."""

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator, entry, "scheduler_enabled", "Planificateur Heures Creuses")

    @property
    def is_on(self) -> bool:
        return self.coordinator.enabled

    async def async_turn_on(self, **kwargs: Any) -> None:
        self.coordinator.enabled = True
        await self.coordinator.async_evaluate_and_apply(force=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        self.coordinator.enabled = False
        await self.coordinator.async_evaluate_and_apply(force=True)


class DazeBoostSwitch(_BaseDazeSwitch):
    """Force une charge immédiate sans attendre les Heures Creuses."""

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator, entry, "force_boost", "Charge forcée immédiate")

    @property
    def is_on(self) -> bool:
        return self.coordinator.force_boost

    async def async_turn_on(self, **kwargs: Any) -> None:
        self.coordinator.force_boost = True
        await self.coordinator.async_evaluate_and_apply(force=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        self.coordinator.force_boost = False
        await self.coordinator.async_evaluate_and_apply(force=True)


class DazeHpFallbackSwitch(_BaseDazeSwitch):
    """Autorise le complément en Heures Pleines si l'heure de départ approche."""

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator, entry, "allow_hp_fallback", "Autoriser complément HP")

    @property
    def is_on(self) -> bool:
        return self.coordinator.allow_hp_fallback

    async def async_turn_on(self, **kwargs: Any) -> None:
        self.coordinator.allow_hp_fallback = True
        await self.coordinator.async_evaluate_and_apply(force=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        self.coordinator.allow_hp_fallback = False
        await self.coordinator.async_evaluate_and_apply(force=True)
