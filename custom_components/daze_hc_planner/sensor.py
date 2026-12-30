"""Capteurs d'état et de suivi économique pour Daze OCPP Studio."""
from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CURRENCY_EURO, UnitOfElectricCurrent, UnitOfEnergy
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
            DazeSimpleSensor(coordinator, entry, "planner_state", "Statut planificateur"),
            DazeSimpleSensor(coordinator, entry, "next_hc_start", "Prochaine fenêtre HC"),
            DazeSimpleSensor(
                coordinator,
                entry,
                "target_amps",
                "Consigne courant OCPP",
                unit=UnitOfElectricCurrent.AMPERE,
            ),
            DazeSimpleSensor(
                coordinator,
                entry,
                "session_kwh",
                "Énergie session",
                unit=UnitOfEnergy.KILO_WATT_HOUR,
                device_class=SensorDeviceClass.ENERGY,
                state_class=SensorStateClass.TOTAL_INCREASING,
            ),
            DazeSimpleSensor(
                coordinator,
                entry,
                "remaining_kwh",
                "Énergie restante cible",
                unit=UnitOfEnergy.KILO_WATT_HOUR,
            ),
            DazeSimpleSensor(
                coordinator,
                entry,
                "estimated_savings_eur",
                "Économie estimée session",
                unit=CURRENCY_EURO,
            ),
        ]
    )


class DazeSimpleSensor(CoordinatorEntity[DazeHcCoordinator], SensorEntity):
    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: DazeHcCoordinator,
        entry: ConfigEntry,
        data_key: str,
        name: str,
        unit: str | None = None,
        device_class: SensorDeviceClass | None = None,
        state_class: SensorStateClass | None = None,
    ) -> None:
        super().__init__(coordinator)
        self._data_key = data_key
        self._attr_unique_id = f"{entry.entry_id}_{data_key}"
        self._attr_name = name
        self._attr_native_unit_of_measurement = unit
        self._attr_device_class = device_class
        self._attr_state_class = state_class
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
    def native_value(self) -> Any:
        if not self.coordinator.data:
            return None
        return self.coordinator.data.get(self._data_key)

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        if self._data_key != "planner_state" or not self.coordinator.data:
            return None
        return {
            "cpid": self.coordinator.cpid,
            "ocpp_status": self.coordinator.data.get("ocpp_status"),
            "in_hc": self.coordinator.data.get("in_hc"),
            "transaction_id": self.coordinator.data.get("transaction_id"),
            "deadline_hp_active": self.coordinator.data.get("deadline_hp_active"),
            "tempo_color": self.coordinator.data.get("tempo_color"),
            "tempo_tomorrow_color": self.coordinator.data.get("tempo_tomorrow_color"),
            "red_hp_blocked": self.coordinator.data.get("red_hp_blocked"),
        }
