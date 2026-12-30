"""Point d'entrée de l'intégration Daze Heures Creuses."""
from __future__ import annotations

import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall

from .const import (
    DEFAULT_ENABLE_SIDEBAR_PANEL,
    DEFAULT_PANEL_TITLE,
    DOMAIN,
    PLATFORMS,
    SERVICE_APPLY_DAILY_SCHEDULE,
    SERVICE_CLEAR_OCPP_PROFILE,
    SERVICE_REFRESH_PLAN,
)
from .coordinator import DazeHcCoordinator
from .panel import async_register_dashboard
from .tariff import async_load_tempo_cache

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Initialiser Daze Heures Creuses (pattern moderne entry.runtime_data)."""
    await async_load_tempo_cache(hass)

    coordinator = DazeHcCoordinator(hass, entry)
    await coordinator.async_setup()
    await coordinator.async_config_entry_first_refresh()

    entry.runtime_data = coordinator
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    merged_cfg = {**entry.data, **entry.options}
    panel_title = str(merged_cfg.get("panel_title", DEFAULT_PANEL_TITLE))
    enable_panel = bool(merged_cfg.get("enable_sidebar_panel", DEFAULT_ENABLE_SIDEBAR_PANEL))
    await async_register_dashboard(hass, panel_title, enable_panel)

    entry.async_on_unload(entry.add_update_listener(_async_update_listener))

    _async_register_services(hass)
    _LOGGER.info(
        "Intégration %s initialisée pour la borne OCPP '%s'",
        DOMAIN,
        coordinator.cpid,
    )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Décharger proprement l'intégration."""
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unload_ok:
        coordinator: DazeHcCoordinator = hass.data[DOMAIN].pop(entry.entry_id)
        await coordinator.async_shutdown()

    active_entries = [k for k in hass.data.get(DOMAIN, {}) if not k.startswith("_")]
    if not active_entries:
        hass.services.async_remove(DOMAIN, SERVICE_REFRESH_PLAN)
        hass.services.async_remove(DOMAIN, SERVICE_CLEAR_OCPP_PROFILE)
        hass.services.async_remove(DOMAIN, SERVICE_APPLY_DAILY_SCHEDULE)

    return unload_ok


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Recharger l'intégration lorsque les options sont modifiées dans l'UI."""
    await hass.config_entries.async_reload(entry.entry_id)


def _async_register_services(hass: HomeAssistant) -> None:
    """Enregistrer les services de diagnostic et de planification OCPP."""
    if hass.services.has_service(DOMAIN, SERVICE_REFRESH_PLAN):
        return

    async def handle_refresh_plan(call: ServiceCall) -> None:
        for coordinator in hass.data.get(DOMAIN, {}).values():
            await coordinator.async_evaluate_and_apply(force=True)

    async def handle_clear_profile(call: ServiceCall) -> None:
        for coordinator in hass.data.get(DOMAIN, {}).values():
            await coordinator.async_clear_ocpp_profiles()

    async def handle_apply_daily_schedule(call: ServiceCall) -> None:
        for coordinator in hass.data.get(DOMAIN, {}).values():
            await coordinator.async_push_daily_tx_default_profile()

    hass.services.async_register(DOMAIN, SERVICE_REFRESH_PLAN, handle_refresh_plan)
    hass.services.async_register(DOMAIN, SERVICE_CLEAR_OCPP_PROFILE, handle_clear_profile)
    hass.services.async_register(
        DOMAIN, SERVICE_APPLY_DAILY_SCHEDULE, handle_apply_daily_schedule
    )
