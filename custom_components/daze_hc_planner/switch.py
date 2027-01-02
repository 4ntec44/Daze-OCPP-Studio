"""Entités interrupteurs pour Daze OCPP Studio."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, MODE_HC_DEADLINE, MODE_PAUSED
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
            DazeTempoAllowRedHpSwitch(coordinator, entry),
        ]
    )


class _BaseDazeSwitch(CoordinatorEntity[DazeHcCoordinator], SwitchEntity, RestoreEntity):
    _attr_has_entity_name = True
    _coord_attr: str = ""

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry, key: str, name: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_{key}"
        self._attr_name = name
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

    async def async_added_to_hass(self) -> None:
        """Restaure l'état précédent (on/off) lors d'une mise à jour ou redémarrage."""
        await super().async_added_to_hass()
        if not self._coord_attr or self._coord_attr in self.coordinator.persisted_keys:
            return
        last_state = await self.async_get_last_state()
        if last_state is not None and last_state.state in ("on", "off"):
            setattr(self.coordinator, self._coord_attr, last_state.state == "on")
            await self.coordinator.async_save_state()
            self.async_write_ha_state()

    @property
    def is_on(self) -> bool:
        return bool(getattr(self.coordinator, self._coord_attr))

    async def async_turn_on(self, **kwargs: Any) -> None:
        setattr(self.coordinator, self._coord_attr, True)
        if self._coord_attr == "force_boost":
            self.coordinator.enabled = True
            if self.coordinator.mode == MODE_PAUSED:
                self.coordinator.mode = (
                    self.coordinator.mode_before_pause or MODE_HC_DEADLINE
                )
        await self.coordinator.async_save_state()
        await self.coordinator.async_evaluate_and_apply(force=True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        setattr(self.coordinator, self._coord_attr, False)
        await self.coordinator.async_save_state()
        await self.coordinator.async_evaluate_and_apply(force=True)


class DazeSchedulerEnabledSwitch(_BaseDazeSwitch):
    """Active ou met en pause la planification automatique Heures Creuses."""

    _coord_attr = "enabled"

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator, entry, "scheduler_enabled", "Planificateur Heures Creuses")


class DazeBoostSwitch(_BaseDazeSwitch):
    """Force une charge immédiate sans attendre les Heures Creuses (off par défaut)."""

    _coord_attr = "force_boost"

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator, entry, "force_boost", "Charge forcée immédiate")


class DazeHpFallbackSwitch(_BaseDazeSwitch):
    """Autorise le complément en Heures Pleines si l'heure de départ approche (off par défaut)."""

    _coord_attr = "allow_hp_fallback"

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator, entry, "allow_hp_fallback", "Autoriser complément HP")


class DazeTempoAllowRedHpSwitch(_BaseDazeSwitch):
    """Autorise la charge en Heures Pleines les jours Tempo Rouge (off par défaut)."""

    _coord_attr = "tempo_allow_red_hp"

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator, entry, "tempo_allow_red_hp", "Autoriser HP jours Rouges")
