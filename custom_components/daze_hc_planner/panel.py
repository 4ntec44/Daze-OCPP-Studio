"""Enregistrement du panneau latéral 4 onglets et de la carte Lovelace custom:daze-hc-planner-card."""
from __future__ import annotations

import logging
from datetime import time, timedelta
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_CONTROL
from homeassistant.components import frontend, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.panel_custom import async_register_panel
from homeassistant.const import EVENT_HOMEASSISTANT_STARTED
from homeassistant.core import Event, HomeAssistant
from homeassistant.exceptions import Unauthorized
from homeassistant.util import dt as dt_util

from .const import (
    CHARGE_MODES,
    CONF_BATTERY_CAPACITY_KWH,
    CONF_CARD_COMPACT,
    CONF_CHARGING_EFFICIENCY,
    CONF_CURRENT_SOC,
    CONF_DASHBOARD_LANGUAGE,
    CONF_DASHBOARD_THEME,
    CONF_DEPARTURE_TIME,
    CONF_ENABLE_SIDEBAR_PANEL,
    CONF_HC2_ENABLED,
    CONF_HC_AMPS,
    CONF_HC_END_1,
    CONF_HC_END_2,
    CONF_HC_START_1,
    CONF_HC_START_2,
    CONF_HP_FALLBACK_AMPS,
    CONF_PANEL_TITLE,
    CONF_PHASES,
    CONF_PLUG_IN_TIME,
    CONF_PRICE_FIXED,
    CONF_PRICE_HC,
    CONF_PRICE_HP,
    CONF_SHOW_CHART,
    CONF_SHOW_DIAGNOSTICS,
    CONF_SHOW_HISTORY,
    CONF_SHOW_PHASES,
    CONF_SHOW_SESSION_STATS,
    CONF_TARGET_ENERGY_KWH,
    CONF_TARGET_SOC,
    CONF_TARIFF_MODE,
    CONF_TEMPO_BLUE_HC,
    CONF_TEMPO_BLUE_HP,
    CONF_TEMPO_DEFAULT_COLOR,
    CONF_TEMPO_RED_HC,
    CONF_TEMPO_RED_HP,
    CONF_TEMPO_WHITE_HC,
    CONF_TEMPO_WHITE_HP,
    CONF_VOLTAGE,
    DEFAULT_TEMPO_BLUE_HC,
    DEFAULT_TEMPO_BLUE_HP,
    DEFAULT_TEMPO_DEFAULT_COLOR,
    DEFAULT_TEMPO_RED_HC,
    DEFAULT_TEMPO_RED_HP,
    DEFAULT_TEMPO_WHITE_HC,
    DEFAULT_TEMPO_WHITE_HP,
    DOMAIN,
    MODE_HC_DEADLINE,
    MODE_PAUSED,
    OCPP_STATUS_CHARGING,
)
from .tariff import tempo_effective_date

_LOGGER = logging.getLogger(__name__)

STATIC_URL = f"/{DOMAIN}_static"
PANEL_URL = f"{DOMAIN.replace('_', '-')}"
PANEL_JS = "daze_hc_planner-panel.js"
CARD_JS = "daze_hc_planner-card.js"
ASSET_VERSION = "0.0.9"


def _parse_hhmm(raw: Any) -> time | None:
    """Convertit HH:MM[:SS] en datetime.time ou retourne None."""
    if not isinstance(raw, str):
        return None
    val = raw.strip()
    if not val:
        return None
    parts = val.split(":")
    if len(parts) < 2:
        return None
    try:
        return time(int(parts[0]), int(parts[1]))
    except ValueError:
        return None


def _entity_snapshot(hass: HomeAssistant, entity_id: str | None) -> dict[str, Any]:
    """Retourne l'état courant et l'unité d'une entité HA."""
    if not entity_id:
        return {"entity_id": None, "state": "—", "unit": ""}
    st = hass.states.get(entity_id)
    if st is None:
        return {"entity_id": entity_id, "state": "unavailable", "unit": ""}
    return {
        "entity_id": entity_id,
        "state": st.state,
        "unit": str(st.attributes.get("unit_of_measurement", "")),
    }


def _power_kw_from_state(hass: HomeAssistant, power_entity: str | None, fallback_raw: float) -> float:
    """Normalise la puissance en kW selon unit_of_measurement (W ou kW)."""
    if power_entity:
        st = hass.states.get(power_entity)
        if st is not None and st.state not in ("unknown", "unavailable", ""):
            try:
                val = float(st.state)
                unit = str(st.attributes.get("unit_of_measurement", "")).lower()
                if unit == "w":
                    return round(val / 1000.0, 2)
                if unit == "kw":
                    return round(val, 2)
                return round(val / 1000.0 if val > 50 else val, 2)
            except ValueError:
                pass
    return round(fallback_raw / 1000.0 if fallback_raw > 50 else fallback_raw, 2)


def _format_hhmm(val: time | None) -> str:
    return val.strftime("%H:%M") if val is not None else ""


async def _async_ensure_lovelace_resource(hass: HomeAssistant, card_url: str) -> bool:
    """Enregistre ou met à jour la carte Lovelace comme ressource module (mode storage)."""
    lovelace = hass.data.get("lovelace")
    if lovelace is None:
        return False
    resources = (
        lovelace.get("resources")
        if isinstance(lovelace, dict)
        else getattr(lovelace, "resources", None)
    )
    if resources is None or not hasattr(resources, "async_create_item"):
        return False
    try:
        if not getattr(resources, "loaded", True) and hasattr(resources, "async_load"):
            await resources.async_load()
        base_url = f"{STATIC_URL}/{CARD_JS}"
        items = list(resources.async_items()) if hasattr(resources, "async_items") else []
        for item in items:
            url = str(item.get("url", ""))
            if url.split("?", 1)[0] == base_url:
                if url == card_url:
                    return True
                if hasattr(resources, "async_update_item"):
                    await resources.async_update_item(
                        item["id"], {"res_type": "module", "url": card_url}
                    )
                    return True
                return False
        await resources.async_create_item({"res_type": "module", "url": card_url})
        return True
    except Exception as err:  # noqa: BLE001
        _LOGGER.warning("Impossible d'enregistrer la ressource Lovelace %s : %s", card_url, err)
        return False


async def async_register_dashboard(hass: HomeAssistant, panel_title: str, enable_panel: bool) -> None:
    """Enregistre les fichiers JS statiques, la carte Lovelace et le panneau latéral."""
    flags = hass.data.setdefault(DOMAIN, {})
    frontend_dir = Path(__file__).parent / "frontend"

    if not flags.get("_static_registered") and frontend_dir.exists():
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL, str(frontend_dir), cache_headers=False)]
        )
        flags["_static_registered"] = True

    card_url = f"{STATIC_URL}/{CARD_JS}?v={ASSET_VERSION}"
    if flags.get("_card_registered_version") != ASSET_VERSION:
        frontend.add_extra_js_url(hass, card_url)
        flags["_card_registered_version"] = ASSET_VERSION

    if flags.get("_lovelace_resource_version") != ASSET_VERSION:
        if await _async_ensure_lovelace_resource(hass, card_url):
            flags["_lovelace_resource_version"] = ASSET_VERSION
        elif not hass.is_running and not flags.get("_lovelace_listener_registered"):

            async def _on_ha_started(_event: Event) -> None:
                flags["_lovelace_listener_registered"] = False
                if await _async_ensure_lovelace_resource(hass, card_url):
                    flags["_lovelace_resource_version"] = ASSET_VERSION

            hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STARTED, _on_ha_started)
            flags["_lovelace_listener_registered"] = True

    if enable_panel and not flags.get("_panel_registered"):
        await async_register_panel(
            hass,
            webcomponent_name="daze-hc-planner-panel",
            frontend_url_path=PANEL_URL,
            sidebar_title=panel_title,
            sidebar_icon="mdi:ev-station",
            module_url=f"{STATIC_URL}/{PANEL_JS}?v={ASSET_VERSION}",
            require_admin=False,
        )
        flags["_panel_registered"] = True

    if not flags.get("_ws_registered"):
        websocket_api.async_register_command(hass, ws_get_state)
        websocket_api.async_register_command(hass, ws_get_history)
        websocket_api.async_register_command(hass, ws_send_action)
        websocket_api.async_register_command(hass, ws_update_planner)
        flags["_ws_registered"] = True


def _fetch_recorder_history(
    hass: HomeAssistant,
    status_entity: str | None,
    energy_entity: str | None,
    power_entity: str | None,
    days: int,
    price_hc: float,
    price_hp: float,
    tariff_mode: str = "tou",
    tempo_prices: dict[str, dict[str, float]] | None = None,
    tempo_cache: dict[str, str] | None = None,
    tempo_default_color: str = "blue",
) -> dict[str, Any]:
    """Lit les transitions de session et la courbe de puissance 30 min depuis recorder."""
    try:
        from homeassistant.components.recorder import history as rec_history
    except ImportError:
        return {"sessions": [], "power_points": [], "total_kwh": 0.0, "total_cost": 0.0}

    end_dt = dt_util.utcnow()
    start_dt = end_dt - timedelta(days=days)
    entity_ids = [eid for eid in (status_entity, energy_entity) if eid]
    sessions: list[dict[str, Any]] = []

    if entity_ids:
        states_map = rec_history.get_significant_states(
            hass, start_dt, end_dt, entity_ids, include_start_time_state=True, significant_changes_only=True
        )
        status_states = states_map.get(status_entity or "", [])
        energy_states = states_map.get(energy_entity or "", [])

        energy_series: list[tuple[float, float]] = []
        for st in energy_states:
            try:
                energy_series.append((st.last_changed.timestamp(), float(st.state)))
            except (ValueError, AttributeError):
                continue

        def _energy_at(ts: float) -> float | None:
            latest = None
            for e_ts, e_val in energy_series:
                if e_ts <= ts:
                    latest = e_val
                else:
                    break
            return latest

        active_start = None
        active_start_kwh: float | None = None
        for st in status_states:
            ts = st.last_changed.timestamp()
            if st.state == OCPP_STATUS_CHARGING and active_start is None:
                active_start = st.last_changed
                active_start_kwh = _energy_at(ts)
            elif st.state != OCPP_STATUS_CHARGING and active_start is not None:
                dur_min = max(1, int((st.last_changed - active_start).total_seconds() // 60))
                end_kwh = _energy_at(ts)
                delta_kwh = 0.0
                if active_start_kwh is not None and end_kwh is not None:
                    delta_kwh = max(0.0, round(end_kwh - active_start_kwh, 2))
                if dur_min >= 2 or delta_kwh >= 0.1:
                    start_local = dt_util.as_local(active_start)
                    end_local = dt_util.as_local(st.last_changed)
                    is_night = start_local.hour >= 22 or start_local.hour < 6
                    if tariff_mode == "tempo":
                        day_key = tempo_effective_date(start_local).isoformat()
                        t_col = (tempo_cache or {}).get(day_key, tempo_default_color)
                        rates = (tempo_prices or {}).get(t_col, {"hc": price_hc, "hp": price_hp})
                        sess_price = rates["hc"] if is_night else rates["hp"]
                        col_label = {"blue": "Bleu", "white": "Blanc", "red": "Rouge"}.get(t_col, t_col)
                        mode_label = f"Tempo {col_label} {'HC' if is_night else 'HP'}"
                    else:
                        sess_price = price_hc if is_night else price_hp
                        mode_label = "HC" if is_night else "HP"
                    est_cost = round(delta_kwh * sess_price, 2)
                    sessions.append(
                        {
                            "date": start_local.strftime("%d/%m/%Y"),
                            "window": f"{start_local.strftime('%H:%M')} → {end_local.strftime('%H:%M')}",
                            "duration_min": dur_min,
                            "energy_kwh": delta_kwh,
                            "cost": est_cost,
                            "mode": mode_label,
                        }
                    )
                active_start = None
                active_start_kwh = None

    power_points: list[float] = []
    if power_entity:
        p_start = end_dt - timedelta(minutes=30)
        p_map = rec_history.get_significant_states(
            hass, p_start, end_dt, [power_entity], include_start_time_state=True, significant_changes_only=False
        )
        raw_p = p_map.get(power_entity, [])
        for st in raw_p[-24:]:
            try:
                val = float(st.state)
                unit = str(st.attributes.get("unit_of_measurement", "")).lower()
                if unit == "w" or (unit != "kw" and val > 50):
                    val /= 1000.0
                power_points.append(round(max(0.0, val), 2))
            except (ValueError, AttributeError):
                continue

    sessions.reverse()
    total_kwh = round(sum(s["energy_kwh"] for s in sessions), 2)
    total_cost = round(sum(s["cost"] for s in sessions), 2)
    return {
        "sessions": sessions[:50],
        "power_points": power_points,
        "total_kwh": total_kwh,
        "total_cost": total_cost,
    }


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/get_state"})
@websocket_api.async_response
async def ws_get_state(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Retourne l'état agrégé complet de toutes les bornes Daze OCPP configurées."""
    chargers = []
    for entry in hass.config_entries.async_entries(DOMAIN):
        coord = getattr(entry, "runtime_data", None)
        if coord is None:
            continue
        cfg = {**entry.data, **entry.options}
        data = dict(coord.data or {})
        power_eid = coord.entities.get("power")
        power_kw = _power_kw_from_state(hass, power_eid, float(data.get("power_raw", 0.0)))
        max_power_kw = round((coord.max_amps * coord.voltage * coord.phases) / 1000.0, 2)
        live_amps = round((power_kw * 1000.0) / max(1, coord.voltage * coord.phases), 1) if power_kw > 0 else 0.0
        data["power_kw"] = power_kw
        data["max_power_kw"] = max_power_kw
        data["live_amps"] = live_amps

        entity_states = {key: _entity_snapshot(hass, eid) for key, eid in coord.entities.items()}
        chargers.append(
            {
                "entry_id": entry.entry_id,
                "title": entry.title,
                "cpid": coord.cpid,
                "connector_id": coord.connector_id,
                "control_strategy": coord.control_strategy,
                "use_tx_default_profile": coord.use_tx_default_profile,
                "clear_profile_on_stop": coord.clear_profile_on_stop,
                "phases": coord.phases,
                "voltage": coord.voltage,
                "min_amps": coord.min_amps,
                "max_amps": coord.max_amps,
                "hc_amps": coord.hc_amps,
                "hp_fallback_amps": coord.hp_fallback_amps,
                "target_energy_kwh": coord.target_energy_kwh,
                "battery_capacity_kwh": coord.battery_capacity_kwh,
                "current_soc": coord.current_soc,
                "target_soc": coord.target_soc,
                "plug_in_time": coord.plug_in_time,
                "charging_efficiency": coord.charging_efficiency,
                "price_hc": coord.price_hc,
                "price_hp": coord.price_hp,
                "price_fixed": float(cfg.get(CONF_PRICE_FIXED, 0.2016)),
                "tariff_mode": str(cfg.get(CONF_TARIFF_MODE, "tou")),
                "currency": str(cfg.get("currency", "eur")).upper(),
                "tempo_color_entity": coord.tempo_color_entity,
                "tempo_tomorrow_color_entity": coord.tempo_tomorrow_color_entity,
                "tempo_default_color": str(cfg.get(CONF_TEMPO_DEFAULT_COLOR, DEFAULT_TEMPO_DEFAULT_COLOR)),
                "tempo_blue_hc": float(cfg.get(CONF_TEMPO_BLUE_HC, DEFAULT_TEMPO_BLUE_HC)),
                "tempo_blue_hp": float(cfg.get(CONF_TEMPO_BLUE_HP, DEFAULT_TEMPO_BLUE_HP)),
                "tempo_white_hc": float(cfg.get(CONF_TEMPO_WHITE_HC, DEFAULT_TEMPO_WHITE_HC)),
                "tempo_white_hp": float(cfg.get(CONF_TEMPO_WHITE_HP, DEFAULT_TEMPO_WHITE_HP)),
                "tempo_red_hc": float(cfg.get(CONF_TEMPO_RED_HC, DEFAULT_TEMPO_RED_HC)),
                "tempo_red_hp": float(cfg.get(CONF_TEMPO_RED_HP, DEFAULT_TEMPO_RED_HP)),
                "tempo_allow_red_hp": coord.tempo_allow_red_hp,
                "hc_start_1": _format_hhmm(coord.hc_start_1),
                "hc_end_1": _format_hhmm(coord.hc_end_1),
                "hc_start_2": _format_hhmm(coord.hc_start_2),
                "hc_end_2": _format_hhmm(coord.hc_end_2),
                "departure_time": _format_hhmm(coord.departure_time),
                "mode": coord.mode,
                "enabled": coord.enabled,
                "force_boost": coord.force_boost,
                "allow_hp_fallback": coord.allow_hp_fallback,
                "data": data,
                "entities": entity_states,
                "ui": {
                    "panel_title": str(cfg.get(CONF_PANEL_TITLE, "Daze Home OCPP")),
                    "enable_sidebar_panel": bool(cfg.get(CONF_ENABLE_SIDEBAR_PANEL, True)),
                    "card_compact": bool(cfg.get(CONF_CARD_COMPACT, False)),
                    "show_chart": bool(cfg.get(CONF_SHOW_CHART, True)),
                    "show_phases": bool(cfg.get(CONF_SHOW_PHASES, True)),
                    "show_history": bool(cfg.get(CONF_SHOW_HISTORY, True)),
                    "show_session_stats": bool(cfg.get(CONF_SHOW_SESSION_STATS, True)),
                    "show_diagnostics": bool(cfg.get(CONF_SHOW_DIAGNOSTICS, True)),
                    "dashboard_theme": str(cfg.get(CONF_DASHBOARD_THEME, "auto")),
                    "dashboard_language": str(cfg.get(CONF_DASHBOARD_LANGUAGE, "auto")),
                },
            }
        )
    connection.send_result(msg["id"], {"chargers": chargers})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/get_history",
        vol.Required("entry_id"): str,
        vol.Optional("days", default=30): vol.In([7, 30, 90]),
    }
)
@websocket_api.async_response
async def ws_get_history(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Retourne l'historique réel des sessions (7/30/90 j) et la courbe 30 min depuis recorder."""
    entry = hass.config_entries.async_get_entry(msg["entry_id"])
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Entrée introuvable")
        return

    coord = entry.runtime_data
    cfg = {**entry.data, **entry.options}
    tariff_mode = str(cfg.get(CONF_TARIFF_MODE, "tou"))
    tempo_cache_snapshot = dict(hass.data.get(DOMAIN, {}).get("_tempo_cache", {}))
    tempo_prices = {
        "blue": {
            "hc": float(cfg.get(CONF_TEMPO_BLUE_HC, DEFAULT_TEMPO_BLUE_HC)),
            "hp": float(cfg.get(CONF_TEMPO_BLUE_HP, DEFAULT_TEMPO_BLUE_HP)),
        },
        "white": {
            "hc": float(cfg.get(CONF_TEMPO_WHITE_HC, DEFAULT_TEMPO_WHITE_HC)),
            "hp": float(cfg.get(CONF_TEMPO_WHITE_HP, DEFAULT_TEMPO_WHITE_HP)),
        },
        "red": {
            "hc": float(cfg.get(CONF_TEMPO_RED_HC, DEFAULT_TEMPO_RED_HC)),
            "hp": float(cfg.get(CONF_TEMPO_RED_HP, DEFAULT_TEMPO_RED_HP)),
        },
    }
    tempo_default = str(cfg.get(CONF_TEMPO_DEFAULT_COLOR, DEFAULT_TEMPO_DEFAULT_COLOR))
    try:
        from homeassistant.components import recorder

        result = await recorder.get_instance(hass).async_add_executor_job(
            _fetch_recorder_history,
            hass,
            coord.entities.get("status"),
            coord.entities.get("energy"),
            coord.entities.get("power"),
            int(msg["days"]),
            float(coord.price_hc),
            float(coord.price_hp),
            tariff_mode,
            tempo_prices,
            tempo_cache_snapshot,
            tempo_default,
        )
    except Exception:
        result = {"sessions": [], "power_points": [], "total_kwh": 0.0, "total_cost": 0.0}
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/action",
        vol.Required("entry_id"): str,
        vol.Required("action"): vol.In(
            ["start", "resume", "pause", "stop", "clear_profile", "refresh_plan", "apply_daily_schedule"]
        ),
    }
)
@websocket_api.async_response
async def ws_send_action(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Exécute une commande de contrôle vérifiée par POLICY_CONTROL."""
    if not connection.user or not connection.user.permissions.check_entity("switch.all", POLICY_CONTROL):
        raise Unauthorized(context=connection.context(msg))

    entry = hass.config_entries.async_get_entry(msg["entry_id"])
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Entrée introuvable")
        return

    coord = entry.runtime_data
    act = msg["action"]
    if act in ("start", "resume"):
        if coord.mode == MODE_PAUSED:
            coord.mode = coord.mode_before_pause or MODE_HC_DEADLINE
        coord.force_boost = True
        coord.enabled = True
        await coord.async_save_state()
        await coord.async_evaluate_and_apply(force=True)
    elif act == "pause":
        coord.force_boost = False
        coord.enabled = False
        await coord.async_save_state()
        await coord.async_evaluate_and_apply(force=True)
    elif act == "stop":
        coord.force_boost = False
        if coord.mode != MODE_PAUSED:
            coord.mode_before_pause = coord.mode
        coord.mode = MODE_PAUSED
        await coord.async_save_state()
        await coord.async_evaluate_and_apply(force=True)
    elif act == "clear_profile":
        await coord.async_clear_ocpp_profiles()
    elif act == "refresh_plan":
        await coord.async_evaluate_and_apply(force=True)
    elif act == "apply_daily_schedule":
        await coord.async_push_daily_tx_default_profile()

    data = coord.data or {}
    connection.send_result(
        msg["id"],
        {
            "ok": True,
            "should_charge": data.get("should_charge"),
            "planner_state": data.get("planner_state"),
            "plugged": data.get("plugged"),
            "red_hp_blocked": data.get("red_hp_blocked"),
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/update_planner",
        vol.Required("entry_id"): str,
        vol.Optional("hc_start_1"): str,
        vol.Optional("hc_end_1"): str,
        vol.Optional("hc_start_2"): str,
        vol.Optional("hc_end_2"): str,
        vol.Optional("departure_time"): str,
        vol.Optional("plug_in_time"): str,
        vol.Optional("mode"): vol.In(CHARGE_MODES),
        vol.Optional("hc_amps"): vol.Coerce(float),
        vol.Optional("hp_fallback_amps"): vol.Coerce(float),
        vol.Optional("target_energy_kwh"): vol.Coerce(float),
        vol.Optional("battery_capacity_kwh"): vol.Coerce(float),
        vol.Optional("current_soc"): vol.Coerce(int),
        vol.Optional("target_soc"): vol.Coerce(int),
        vol.Optional("charging_efficiency"): vol.Coerce(float),
        vol.Optional("price_hc"): vol.Coerce(float),
        vol.Optional("price_hp"): vol.Coerce(float),
        vol.Optional("price_fixed"): vol.Coerce(float),
        vol.Optional("tariff_mode"): vol.In(["tou", "tempo", "fixed", "external"]),
        vol.Optional("phases"): vol.In([1, 3]),
        vol.Optional("voltage"): vol.Coerce(int),
        vol.Optional("enabled"): bool,
        vol.Optional("allow_hp_fallback"): bool,
        vol.Optional("tempo_allow_red_hp"): bool,
        vol.Optional("tempo_default_color"): vol.In(["blue", "white", "red"]),
        vol.Optional("tempo_blue_hc"): vol.Coerce(float),
        vol.Optional("tempo_blue_hp"): vol.Coerce(float),
        vol.Optional("tempo_white_hc"): vol.Coerce(float),
        vol.Optional("tempo_white_hp"): vol.Coerce(float),
        vol.Optional("tempo_red_hc"): vol.Coerce(float),
        vol.Optional("tempo_red_hp"): vol.Coerce(float),
    }
)
@websocket_api.async_response
async def ws_update_planner(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Enregistre les plages Heures Creuses et consignes du planificateur depuis le panneau HA."""
    if not connection.user or not connection.user.permissions.check_entity("switch.all", POLICY_CONTROL):
        raise Unauthorized(context=connection.context(msg))

    entry = hass.config_entries.async_get_entry(msg["entry_id"])
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Entrée introuvable")
        return

    coord = entry.runtime_data
    new_options = dict(entry.options)

    if "hc_start_1" in msg:
        parsed = _parse_hhmm(msg["hc_start_1"])
        if parsed is not None:
            coord.hc_start_1 = parsed
            new_options[CONF_HC_START_1] = parsed.strftime("%H:%M")
    if "hc_end_1" in msg:
        parsed = _parse_hhmm(msg["hc_end_1"])
        if parsed is not None:
            coord.hc_end_1 = parsed
            new_options[CONF_HC_END_1] = parsed.strftime("%H:%M")
    if "hc_start_2" in msg:
        parsed = _parse_hhmm(msg["hc_start_2"])
        coord.hc_start_2 = parsed
        new_options[CONF_HC_START_2] = parsed.strftime("%H:%M") if parsed else ""
    if "hc_end_2" in msg:
        parsed = _parse_hhmm(msg["hc_end_2"])
        coord.hc_end_2 = parsed
        new_options[CONF_HC_END_2] = parsed.strftime("%H:%M") if parsed else ""
    if any(k in msg for k in ("hc_start_1", "hc_end_1", "hc_start_2", "hc_end_2")):
        new_options[CONF_HC2_ENABLED] = bool(coord.hc_start_2 and coord.hc_end_2)

    if "departure_time" in msg:
        parsed = _parse_hhmm(msg["departure_time"])
        if parsed is not None:
            coord.departure_time = parsed
            new_options[CONF_DEPARTURE_TIME] = parsed.strftime("%H:%M")
    if "plug_in_time" in msg:
        parsed = _parse_hhmm(msg["plug_in_time"])
        if parsed is not None:
            plug_str = parsed.strftime("%H:%M")
            coord.plug_in_time = plug_str
            new_options[CONF_PLUG_IN_TIME] = plug_str
    if "mode" in msg:
        coord.mode = msg["mode"]
    if "hc_amps" in msg:
        clamped = max(float(coord.min_amps), min(float(coord.max_amps), float(msg["hc_amps"])))
        coord.hc_amps = clamped
        new_options[CONF_HC_AMPS] = int(clamped)
    if "hp_fallback_amps" in msg:
        clamped = max(float(coord.min_amps), min(float(coord.max_amps), float(msg["hp_fallback_amps"])))
        coord.hp_fallback_amps = clamped
        new_options[CONF_HP_FALLBACK_AMPS] = int(clamped)
    if "target_energy_kwh" in msg:
        target = max(0.0, min(150.0, float(msg["target_energy_kwh"])))
        coord.target_energy_kwh = target
        new_options[CONF_TARGET_ENERGY_KWH] = round(target, 1)
    if "battery_capacity_kwh" in msg:
        cap = max(10.0, min(200.0, float(msg["battery_capacity_kwh"])))
        coord.battery_capacity_kwh = round(cap, 1)
        new_options[CONF_BATTERY_CAPACITY_KWH] = coord.battery_capacity_kwh
    if "current_soc" in msg:
        soc = max(0, min(99, int(msg["current_soc"])))
        coord.current_soc = soc
        new_options[CONF_CURRENT_SOC] = soc
    if "target_soc" in msg:
        tsoc = max(1, min(100, int(msg["target_soc"])))
        coord.target_soc = tsoc
        new_options[CONF_TARGET_SOC] = tsoc
    if "charging_efficiency" in msg:
        eff = max(0.5, min(1.0, float(msg["charging_efficiency"])))
        coord.charging_efficiency = round(eff, 2)
        new_options[CONF_CHARGING_EFFICIENCY] = coord.charging_efficiency
    if "price_hc" in msg:
        coord.price_hc = max(0.0, float(msg["price_hc"]))
        new_options[CONF_PRICE_HC] = coord.price_hc
    if "price_hp" in msg:
        coord.price_hp = max(0.0, float(msg["price_hp"]))
        new_options[CONF_PRICE_HP] = coord.price_hp
    if "price_fixed" in msg:
        new_options[CONF_PRICE_FIXED] = max(0.0, float(msg["price_fixed"]))
    if "tariff_mode" in msg:
        new_options[CONF_TARIFF_MODE] = msg["tariff_mode"]
    if "phases" in msg:
        coord.phases = 3 if int(msg["phases"]) == 3 else 1
        new_options[CONF_PHASES] = coord.phases
    if "voltage" in msg:
        volt = max(100, min(480, int(msg["voltage"])))
        coord.voltage = volt
        new_options[CONF_VOLTAGE] = volt
    if "tempo_default_color" in msg:
        new_options[CONF_TEMPO_DEFAULT_COLOR] = msg["tempo_default_color"]
    for t_key, conf_key in (
        ("tempo_blue_hc", CONF_TEMPO_BLUE_HC),
        ("tempo_blue_hp", CONF_TEMPO_BLUE_HP),
        ("tempo_white_hc", CONF_TEMPO_WHITE_HC),
        ("tempo_white_hp", CONF_TEMPO_WHITE_HP),
        ("tempo_red_hc", CONF_TEMPO_RED_HC),
        ("tempo_red_hp", CONF_TEMPO_RED_HP),
    ):
        if t_key in msg:
            new_options[conf_key] = max(0.0, float(msg[t_key]))
    if "enabled" in msg:
        coord.enabled = bool(msg["enabled"])
    if "allow_hp_fallback" in msg:
        coord.allow_hp_fallback = bool(msg["allow_hp_fallback"])
    if "tempo_allow_red_hp" in msg:
        coord.tempo_allow_red_hp = bool(msg["tempo_allow_red_hp"])

    await coord.async_save_state()
    await coord.async_evaluate_and_apply(force=True)
    if new_options != dict(entry.options):
        hass.config_entries.async_update_entry(entry, options=new_options)
    connection.send_result(msg["id"], {"ok": True})
