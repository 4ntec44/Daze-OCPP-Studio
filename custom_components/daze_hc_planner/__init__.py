"""Point d'entrée de l'intégration Daze OCPP Studio."""
from __future__ import annotations

import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import Event, HomeAssistant, ServiceCall
from homeassistant.helpers import entity_registry as er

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
    """Initialiser Daze OCPP Studio (pattern moderne entry.runtime_data)."""
    await async_load_tempo_cache(hass)

    ent_reg = er.async_get(hass)
    legacy_unique_ids = {
        f"{entry.entry_id}_hc_start_1",
        f"{entry.entry_id}_hc_end_1",
        f"{entry.entry_id}_hc_start_2",
        f"{entry.entry_id}_hc_end_2",
    }
    for reg_entry in er.async_entries_for_config_entry(ent_reg, entry.entry_id):
        if (
            reg_entry.platform == DOMAIN
            and reg_entry.domain == "time"
            and reg_entry.unique_id in legacy_unique_ids
        ):
            ent_reg.async_remove(reg_entry.entity_id)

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

    async def _on_ha_started(_event: Event | None = None) -> None:
        await coordinator.async_evaluate_and_apply(force=False)

    if hass.is_running:
        hass.async_create_task(_on_ha_started())
    else:
        entry.async_on_unload(
            hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, _on_ha_started)
        )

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
        coordinator = hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
        if isinstance(coordinator, DazeHcCoordinator):
            await coordinator.async_shutdown()

    active_entries = [
        v for v in hass.data.get(DOMAIN, {}).values() if isinstance(v, DazeHcCoordinator)
    ]
    if not active_entries:
        hass.services.async_remove(DOMAIN, SERVICE_REFRESH_PLAN)
        hass.services.async_remove(DOMAIN, SERVICE_CLEAR_OCPP_PROFILE)
        hass.services.async_remove(DOMAIN, SERVICE_APPLY_DAILY_SCHEDULE)

    return unload_ok


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Recharger l'intégration lorsque les options sont modifiées dans l'UI."""
    await hass.config_entries.async_reload(entry.entry_id)


def _iter_coordinators(
    hass: HomeAssistant,
    target_cpid: str | None = None,
    target_entry_id: str | None = None,
) -> list[DazeHcCoordinator]:
    """Retourne les coordinateurs actifs (filtrés optionnellement par cpid ou entry_id)."""
    wanted_cpid = target_cpid.strip().lower() if isinstance(target_cpid, str) and target_cpid.strip() else None
    wanted_entry = target_entry_id.strip() if isinstance(target_entry_id, str) and target_entry_id.strip() else None
    coords: list[DazeHcCoordinator] = []
    for value in hass.data.get(DOMAIN, {}).values():
        if not isinstance(value, DazeHcCoordinator):
            continue
        if wanted_entry and value.entry.entry_id != wanted_entry:
            continue
        if wanted_cpid and value.cpid.strip().lower() != wanted_cpid:
            continue
        coords.append(value)
    return coords


def _async_register_services(hass: HomeAssistant) -> None:
    """Enregistrer les services de diagnostic et de planification OCPP (multi-bornes)."""
    if hass.services.has_service(DOMAIN, SERVICE_REFRESH_PLAN):
        return

    async def handle_refresh_plan(call: ServiceCall) -> None:
        for coordinator in _iter_coordinators(
            hass, call.data.get("cpid"), call.data.get("entry_id")
        ):
            await coordinator.async_evaluate_and_apply(force=True)

    async def handle_clear_profile(call: ServiceCall) -> None:
        for coordinator in _iter_coordinators(
            hass, call.data.get("cpid"), call.data.get("entry_id")
        ):
            await coordinator.async_clear_ocpp_profiles()

    async def handle_apply_daily_schedule(call: ServiceCall) -> None:
        for coordinator in _iter_coordinators(
            hass, call.data.get("cpid"), call.data.get("entry_id")
        ):
            await coordinator.async_push_daily_tx_default_profile()

    hass.services.async_register(DOMAIN, SERVICE_REFRESH_PLAN, handle_refresh_plan)
    hass.services.async_register(DOMAIN, SERVICE_CLEAR_OCPP_PROFILE, handle_clear_profile)
    hass.services.async_register(
        DOMAIN, SERVICE_APPLY_DAILY_SCHEDULE, handle_apply_daily_schedule
    )
