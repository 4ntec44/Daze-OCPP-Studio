"""Entités numériques réglables (ampérages HC/HP et cible énergie kWh)."""
from __future__ import annotations

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import UnitOfElectricCurrent, UnitOfEnergy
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
            DazeAmpsNumber(coordinator, entry, "hc_amps", "Courant charge HC", is_hc=True),
            DazeAmpsNumber(coordinator, entry, "hp_fallback_amps", "Courant secours HP", is_hc=False),
            DazeTargetEnergyNumber(coordinator, entry),
        ]
    )


class _BaseDazeNumber(CoordinatorEntity[DazeHcCoordinator], NumberEntity):
    _attr_has_entity_name = True
    _attr_mode = NumberMode.SLIDER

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


class DazeAmpsNumber(_BaseDazeNumber):
    _attr_native_unit_of_measurement = UnitOfElectricCurrent.AMPERE
    _attr_native_step = 1.0

    def __init__(
        self,
        coordinator: DazeHcCoordinator,
        entry: ConfigEntry,
        key: str,
        name: str,
        is_hc: bool,
    ) -> None:
        super().__init__(coordinator, entry, key, name)
        self._is_hc = is_hc
        self._attr_native_min_value = float(coordinator.min_amps)
        self._attr_native_max_value = float(coordinator.max_amps)

    @property
    def native_value(self) -> float:
        return self.coordinator.hc_amps if self._is_hc else self.coordinator.hp_fallback_amps

    async def async_set_native_value(self, value: float) -> None:
        if self._is_hc:
            self.coordinator.hc_amps = value
        else:
            self.coordinator.hp_fallback_amps = value
        await self.coordinator.async_evaluate_and_apply(force=True)


class DazeTargetEnergyNumber(_BaseDazeNumber):
    _attr_native_unit_of_measurement = UnitOfEnergy.KILO_WATT_HOUR
    _attr_native_min_value = 0.0
    _attr_native_max_value = 120.0
    _attr_native_step = 1.0

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator, entry, "target_energy_kwh", "Énergie cible session")

    @property
    def native_value(self) -> float:
        return self.coordinator.target_energy_kwh

    async def async_set_native_value(self, value: float) -> None:
        self.coordinator.target_energy_kwh = value
        await self.coordinator.async_evaluate_and_apply(force=True)
