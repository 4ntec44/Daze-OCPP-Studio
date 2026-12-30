import { DazeIntegrationConfig, GeneratedFile } from '../types/config';

export function generateExtraHaFiles(
  config: DazeIntegrationConfig,
  domain: string,
  basePath: string,
): GeneratedFile[] {
  const cardTag = `${domain.replace(/_/g, '-')}-card`;
  const panelTag = `${domain.replace(/_/g, '-')}-panel`;

  const tariffPy = `"""Moteur de tarification dynamique (Fixe, HP/HC, EDF Tempo 06:00->06:00).

Conçu pour le pilotage local d'une borne Daze Home via OCPP 1.6.
"""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN

TEMPO_STORE_KEY = f"{DOMAIN}.tempo_colors"
TEMPO_STORE_VERSION = 1
CURRENCY_SYMBOLS = {"eur": "€", "chf": "CHF", "gbp": "£", "usd": "$", "jpy": "¥", "cny": "¥", "brl": "R$"}


@dataclass(frozen=True, slots=True)
class TariffResolution:
    """Tarif actif résolu à l'instant courant."""

    price: float
    currency_code: str
    currency_symbol: str
    mode: str
    period: str  # "hc" | "hp" | "fixed" | "external"
    is_off_peak: bool
    tempo_color: str | None


def parse_hhmm_optional(raw: Any) -> time | None:
    """Convertit 'HH:MM[:SS]' ou 'HHhMM' en datetime.time."""
    if isinstance(raw, time):
        return raw.replace(tzinfo=None)
    if not isinstance(raw, str):
        return None
    cleaned = raw.strip().lower().replace("h", ":")
    parts = cleaned.split(":")
    if len(parts) < 2 or len(parts) > 3:
        return None
    try:
        return time(
            hour=int(parts[0]),
            minute=int(parts[1]),
            second=int(parts[2]) if len(parts) > 2 and parts[2] else 0,
        )
    except ValueError:
        return None


def parse_entity_time(hass: HomeAssistant | None, entity_id: str | None) -> time | None:
    """Lit un horaire depuis input_datetime, time ou sensor Home Assistant."""
    if hass is None or not entity_id:
        return None
    state_obj = hass.states.get(entity_id)
    if state_obj is None:
        return None
    raw = state_obj.state
    if raw not in (None, "unknown", "unavailable", ""):
        direct = parse_hhmm_optional(raw)
        if direct is not None:
            return direct
        parsed_dt = dt_util.parse_datetime(str(raw))
        if parsed_dt is not None:
            return dt_util.as_local(parsed_dt).time().replace(tzinfo=None)
    attrs = state_obj.attributes or {}
    if isinstance(attrs.get("hour"), int) and isinstance(attrs.get("minute"), int):
        try:
            return time(int(attrs["hour"]), int(attrs["minute"]), int(attrs.get("second", 0)))
        except ValueError:
            return None
    return None


def resolve_configured_time(
    hass: HomeAssistant | None,
    cfg: Mapping[str, Any],
    *,
    time_key: str,
    entity_key: str,
    fallback: time,
) -> time:
    """Priorise l'entité Home Assistant liée, sinon la saisie manuelle."""
    ent_time = parse_entity_time(hass, cfg.get(entity_key))
    if ent_time is not None:
        return ent_time
    return parse_hhmm_optional(cfg.get(time_key)) or fallback


def is_time_in_window(now_t: time, start_t: time, end_t: time) -> bool:
    """Vérifie si now_t est dans [start_t, end_t[ (gère le passage à minuit)."""
    if start_t == end_t:
        return False
    if start_t < end_t:
        return start_t <= now_t < end_t
    return now_t >= start_t or now_t < end_t


def tempo_effective_date(now_dt: datetime) -> date:
    """La journée tarifaire EDF Tempo court de 06:00 à 05:59 le lendemain."""
    local_dt = dt_util.as_local(now_dt)
    if local_dt.hour < 6:
        return (local_dt - timedelta(days=1)).date()
    return local_dt.date()


def normalize_tempo_color(raw: Any) -> str | None:
    """Normalise un libellé de couleur Tempo (fr/en) en blue|white|red."""
    if not raw:
        return None
    val = str(raw).strip().lower()
    if any(k in val for k in ("blue", "bleu")):
        return "blue"
    if any(k in val for k in ("white", "blanc")):
        return "white"
    if any(k in val for k in ("red", "rouge")):
        return "red"
    return None


async def async_load_tempo_cache(hass: HomeAssistant) -> dict[str, str]:
    """Charge l'historique persistant des couleurs Tempo (.storage)."""
    store: Store[dict[str, str]] = Store(hass, TEMPO_STORE_VERSION, TEMPO_STORE_KEY)
    hass.data.setdefault(DOMAIN, {})["_tempo_store"] = store
    data = await store.async_load()
    cache = data if isinstance(data, dict) else {}
    hass.data[DOMAIN]["_tempo_cache"] = cache
    return cache


async def async_save_tempo_color(hass: HomeAssistant, day_key: str, color: str) -> None:
    """Persiste la couleur Tempo du jour (conservation 90 jours max)."""
    cache: dict[str, str] = hass.data.setdefault(DOMAIN, {}).setdefault("_tempo_cache", {})
    if cache.get(day_key) == color:
        return
    cache[day_key] = color
    if len(cache) > 90:
        for old_key in sorted(cache.keys())[:-90]:
            cache.pop(old_key, None)
    store: Store[dict[str, str]] | None = hass.data[DOMAIN].get("_tempo_store")
    if store is not None:
        await store.async_save(cache)


def resolve_tariff(
    hass: HomeAssistant,
    cfg: Mapping[str, Any],
    now_dt: datetime,
) -> TariffResolution:
    """Résout le tarif courant et l'état Heures Creuses."""
    currency_key = str(cfg.get("currency", "${config.currency.toLowerCase()}")).strip().lower()
    currency = currency_key.upper()
    symbol = CURRENCY_SYMBOLS.get(currency_key, currency)
    mode = str(cfg.get("tariff_mode", "${config.tariffMode}"))

    if mode == "fixed":
        return TariffResolution(
            price=float(cfg.get("price_fixed", ${config.priceFixed})),
            currency_code=currency,
            currency_symbol=symbol,
            mode="fixed",
            period="fixed",
            is_off_peak=True,
            tempo_color=None,
        )

    # Vérification capteur tarifaire externe prioritaire
    ext_ent = str(cfg.get("external_tariff_entity", "")).strip()
    is_hc = False
    if ext_ent:
        st = hass.states.get(ext_ent)
        if st and st.state not in ("unknown", "unavailable"):
            is_hc = st.state.strip().lower() in ("on", "true", "hc", "heures creuses", "off_peak")
            if mode == "external":
                price = float(cfg.get("price_hc", ${config.priceHc}) if is_hc else cfg.get("price_hp", ${config.priceHp}))
                return TariffResolution(
                    price=price,
                    currency_code=currency,
                    currency_symbol=symbol,
                    mode="external",
                    period="hc" if is_hc else "hp",
                    is_off_peak=is_hc,
                    tempo_color=None,
                )

    if not ext_ent:
        now_t = dt_util.as_local(now_dt).time()
        st1 = resolve_configured_time(
            hass, cfg, time_key="hc_start_1", entity_key="hc_start_1_entity", fallback=time(22, 0)
        )
        en1 = resolve_configured_time(
            hass, cfg, time_key="hc_end_1", entity_key="hc_end_1_entity", fallback=time(6, 0)
        )
        is_hc = is_time_in_window(now_t, st1, en1)
        if not is_hc and cfg.get("hc2_enabled", ${config.hc2Enabled ? 'True' : 'False'}) and (cfg.get("hc_start_2") or cfg.get("hc_start_2_entity")):
            st2 = resolve_configured_time(
                hass, cfg, time_key="hc_start_2", entity_key="hc_start_2_entity", fallback=time(12, 30)
            )
            en2 = resolve_configured_time(
                hass, cfg, time_key="hc_end_2", entity_key="hc_end_2_entity", fallback=time(14, 30)
            )
            is_hc = is_time_in_window(now_t, st2, en2)

    if mode == "tempo":
        color_ent = str(cfg.get("tempo_color_entity", "${config.tempoColorEntity}")).strip()
        day_key = tempo_effective_date(now_dt).isoformat()
        cache: dict[str, str] = hass.data.get(DOMAIN, {}).get("_tempo_cache", {})
        color = cache.get(day_key)
        if color_ent:
            c_state = hass.states.get(color_ent)
            if c_state and c_state.state not in ("unknown", "unavailable"):
                color = normalize_tempo_color(c_state.state) or color
        if not color:
            color = str(cfg.get("tempo_default_color", "${config.tempoDefaultColor}"))
        suffix = "hc" if is_hc else "hp"
        price = float(cfg.get(f"tempo_{color}_{suffix}", cfg.get("price_hc", ${config.priceHc})))
        return TariffResolution(
            price=price,
            currency_code=currency,
            currency_symbol=symbol,
            mode="tempo",
            period=suffix,
            is_off_peak=is_hc,
            tempo_color=color,
        )

    return TariffResolution(
        price=float(cfg.get("price_hc", ${config.priceHc}) if is_hc else cfg.get("price_hp", ${config.priceHp})),
        currency_code=currency,
        currency_symbol=symbol,
        mode="tou",
        period="hc" if is_hc else "hp",
        is_off_peak=is_hc,
        tempo_color=None,
    )
`;

  const binarySensorPy = `"""Capteurs binaires natifs pour automatisations et diagnostics."""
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
        self._attr_device_info = {
            "identifiers": {(DOMAIN, entry.entry_id)},
            "name": f"Daze HC ({coordinator.cpid})",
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
`;

  const panelPy = `"""Enregistrement du panneau latéral 4 onglets et de la carte Lovelace custom:${cardTag}."""
from __future__ import annotations

from datetime import time, timedelta
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.auth.permissions.const import POLICY_CONTROL
from homeassistant.components import frontend, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.panel_custom import async_register_panel
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized
from homeassistant.util import dt as dt_util

from .const import (
    CHARGE_MODES,
    CONF_CARD_COMPACT,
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
    CONF_SHOW_CHART,
    CONF_SHOW_DIAGNOSTICS,
    CONF_SHOW_HISTORY,
    CONF_SHOW_PHASES,
    CONF_SHOW_SESSION_STATS,
    CONF_TARGET_ENERGY_KWH,
    DOMAIN,
    MODE_PAUSED,
    OCPP_STATUS_CHARGING,
)

STATIC_URL = f"/{DOMAIN}_static"
PANEL_URL = f"{DOMAIN.replace('_', '-')}"
PANEL_JS = "${domain}-panel.js"
CARD_JS = "${domain}-card.js"
ASSET_VERSION = "0.0.3"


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


async def async_register_dashboard(hass: HomeAssistant, panel_title: str, enable_panel: bool) -> None:
    """Enregistre les fichiers JS statiques, la carte Lovelace et le panneau latéral."""
    flags = hass.data.setdefault(DOMAIN, {})
    frontend_dir = Path(__file__).parent / "frontend"

    if not flags.get("_static_registered") and frontend_dir.exists():
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL, str(frontend_dir), cache_headers=False)]
        )
        flags["_static_registered"] = True

    if not flags.get("_card_registered"):
        frontend.add_extra_js_url(hass, f"{STATIC_URL}/{CARD_JS}?v={ASSET_VERSION}")
        flags["_card_registered"] = True

    if enable_panel and not flags.get("_panel_registered"):
        await async_register_panel(
            hass,
            webcomponent_name="${panelTag}",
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
                    est_cost = round(delta_kwh * (price_hc if is_night else price_hp), 2)
                    sessions.append(
                        {
                            "date": start_local.strftime("%d/%m/%Y"),
                            "window": f"{start_local.strftime('%H:%M')} → {end_local.strftime('%H:%M')}",
                            "duration_min": dur_min,
                            "energy_kwh": delta_kwh,
                            "cost": est_cost,
                            "mode": "HC" if is_night else "HP",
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
                if unit == "w":
                    val /= 1000.0
                elif unit != "kw" and val > 50:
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
        coord = entry.runtime_data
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
                "price_hc": coord.price_hc,
                "price_hp": coord.price_hp,
                "tariff_mode": str(cfg.get("tariff_mode", "${config.tariffMode}")),
                "currency": str(cfg.get("currency", "${config.currency.toLowerCase()}")).upper(),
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
                    "panel_title": str(cfg.get(CONF_PANEL_TITLE, "${config.panelTitle}")),
                    "enable_sidebar_panel": bool(cfg.get(CONF_ENABLE_SIDEBAR_PANEL, ${config.enableSidebarPanel ? 'True' : 'False'})),
                    "card_compact": bool(cfg.get(CONF_CARD_COMPACT, ${config.cardCompact ? 'True' : 'False'})),
                    "show_chart": bool(cfg.get(CONF_SHOW_CHART, ${config.showDashboardChart ? 'True' : 'False'})),
                    "show_phases": bool(cfg.get(CONF_SHOW_PHASES, ${config.showDashboardPhases ? 'True' : 'False'})),
                    "show_history": bool(cfg.get(CONF_SHOW_HISTORY, ${config.showDashboardHistory ? 'True' : 'False'})),
                    "show_session_stats": bool(cfg.get(CONF_SHOW_SESSION_STATS, ${config.showSessionStats ? 'True' : 'False'})),
                    "show_diagnostics": bool(cfg.get(CONF_SHOW_DIAGNOSTICS, ${config.showDashboardDiagnostics ? 'True' : 'False'})),
                    "dashboard_theme": str(cfg.get(CONF_DASHBOARD_THEME, "${config.dashboardTheme}")),
                    "dashboard_language": str(cfg.get(CONF_DASHBOARD_LANGUAGE, "${config.dashboardLanguage}")),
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
        coord.mode = MODE_PAUSED
        await coord.async_save_state()
        await coord.async_evaluate_and_apply(force=True)
    elif act == "clear_profile":
        await coord.async_clear_ocpp_profiles()
    elif act == "refresh_plan":
        await coord.async_evaluate_and_apply(force=True)
    elif act == "apply_daily_schedule":
        await coord.async_push_daily_tx_default_profile()

    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/update_planner",
        vol.Required("entry_id"): str,
        vol.Optional("hc_start_1"): str,
        vol.Optional("hc_end_1"): str,
        vol.Optional("hc_start_2"): str,
        vol.Optional("hc_end_2"): str,
        vol.Optional("departure_time"): str,
        vol.Optional("mode"): vol.In(CHARGE_MODES),
        vol.Optional("hc_amps"): vol.Coerce(float),
        vol.Optional("hp_fallback_amps"): vol.Coerce(float),
        vol.Optional("target_energy_kwh"): vol.Coerce(float),
        vol.Optional("enabled"): bool,
        vol.Optional("allow_hp_fallback"): bool,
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
    new_options[CONF_HC2_ENABLED] = bool(coord.hc_start_2 and coord.hc_end_2)

    if "departure_time" in msg:
        parsed = _parse_hhmm(msg["departure_time"])
        if parsed is not None:
            coord.departure_time = parsed
            new_options[CONF_DEPARTURE_TIME] = parsed.strftime("%H:%M")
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
    if "enabled" in msg:
        coord.enabled = bool(msg["enabled"])
    if "allow_hp_fallback" in msg:
        coord.allow_hp_fallback = bool(msg["allow_hp_fallback"])

    await coord.async_save_state()
    await coord.async_evaluate_and_apply(force=True)
    hass.config_entries.async_update_entry(entry, options=new_options)
    connection.send_result(msg["id"], {"ok": True})
`;

  const cardJs = `/* Carte Lovelace recto-verso auto-enregistrée : custom:${cardTag} (7 langues) */
const DAZE_CARD_I18N = {
  fr: { flipBack: "Historique", flipFront: "Recto", start: "Démarrer", pause: "Pause", stop: "Arrêter", energy: "Énergie", tariff: "Tarif", note: "Ouvrez le panneau latéral pour l'historique 7 / 30 / 90 j et le planificateur." },
  en: { flipBack: "History", flipFront: "Front", start: "Start", pause: "Pause", stop: "Stop", energy: "Energy", tariff: "Rate", note: "Open the sidebar panel for the 7 / 30 / 90 day history and planner." },
  es: { flipBack: "Historial", flipFront: "Anverso", start: "Iniciar", pause: "Pausa", stop: "Detener", energy: "Energía", tariff: "Tarifa", note: "Abra el panel lateral para el historial de 7 / 30 / 90 días y el planificador." },
  it: { flipBack: "Cronologia", flipFront: "Fronte", start: "Avvia", pause: "Pausa", stop: "Ferma", energy: "Energia", tariff: "Tariffa", note: "Apri il pannello laterale per la cronologia 7 / 30 / 90 giorni e il pianificatore." },
  ja: { flipBack: "履歴", flipFront: "表面", start: "開始", pause: "一時停止", stop: "終了", energy: "電力量", tariff: "単価", note: "7 / 30 / 90 日間の履歴とスケジューラーはサイドバーパネルで確認できます。" },
  zh: { flipBack: "历史", flipFront: "正面", start: "开始", pause: "暂停", stop: "停止", energy: "电量", tariff: "电价", note: "请在侧边栏面板查看 7 / 30 / 90 天记录与计划器。" },
  pt: { flipBack: "Histórico", flipFront: "Frente", start: "Iniciar", pause: "Pausa", stop: "Parar", energy: "Energia", tariff: "Tarifa", note: "Abra o painel lateral para o histórico de 7 / 30 / 90 dias e o agendador." },
};

function dazeCardEsc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function dazeCardLang(hass) {
  const pref = "${config.dashboardLanguage}";
  const raw = pref !== "auto" ? pref : (hass?.language || "fr");
  const code = String(raw).toLowerCase().slice(0, 2);
  return DAZE_CARD_I18N[code] ? code : "fr";
}

class DazeHcCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._flipped = false;
    this._entryId = null;
    this._config = { title: "${config.panelTitle}", cpid: "${config.cpid}", compact: ${config.cardCompact} };
  }

  setConfig(cfg) {
    this._config = { ...this._config, ...cfg };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._entryLoaded && hass) {
      this._entryLoaded = true;
      hass.callWS({ type: "${domain}/get_state" }).then((res) => {
        const match = (res?.chargers || []).find((c) => c.cpid === this._config.cpid) || res?.chargers?.[0];
        if (match) {
          this._entryId = match.entry_id;
          this._charger = match;
          this._render();
        }
      }).catch(() => {});
    }
    this._render();
  }

  getCardSize() {
    return this._config.compact ? 3 : 4;
  }

  _callAction(action) {
    if (!this._hass || !this._entryId) return;
    this._hass.callWS({
      type: "${domain}/action",
      entry_id: this._entryId,
      action,
    }).catch(() => {});
  }

  _render() {
    if (!this._hass) return;
    const t = DAZE_CARD_I18N[dazeCardLang(this._hass)];
    const cpid = this._config.cpid || "${config.cpid}";
    const status = this._hass.states["sensor." + cpid + "_status_connector"]?.state ?? "—";
    const pObj = this._hass.states["sensor." + cpid + "_power_active_import"];
    const pRaw = Number(pObj?.state ?? 0);
    const pUnit = String(pObj?.attributes?.unit_of_measurement || "").toLowerCase();
    const powerKw = Number.isFinite(pRaw) ? (pUnit === "w" ? pRaw / 1000 : pUnit === "kw" ? pRaw : pRaw > 50 ? pRaw / 1000 : pRaw) : 0;
    const d = this._charger?.data || {};
    const amps = d.live_amps ?? 0;

    this.shadowRoot.innerHTML = \`
      <ha-card style="padding:16px;font-family:var(--paper-font-body1_-_font-family, system-ui, sans-serif);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;">
          <div>
            <div style="font-weight:700;font-size:15px;">\${dazeCardEsc(this._config.title)}</div>
            <div style="font-size:12px;opacity:.68;">\${dazeCardEsc(cpid)} · \${dazeCardEsc(status)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="text-align:right;font-family:ui-monospace,monospace;">
              <div style="font-size:18px;font-weight:700;color:#0f766e;">\${powerKw.toFixed(1)} kW</div>
              <div style="font-size:11px;opacity:.65;">\${Number(amps).toFixed(1)} A</div>
            </div>
            <button id="flip" style="border:1px solid var(--divider-color,#cbd5e1);background:transparent;color:inherit;border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer;">
              \${this._flipped ? t.flipFront : t.flipBack}
            </button>
          </div>
        </div>
        \${this._flipped ? \`
          <div style="font-size:12px;opacity:.8;padding:8px 0;">\${t.note}</div>
        \` : \`
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;padding:10px;border-radius:8px;background:var(--secondary-background-color,#f8fafc);font-size:12px;margin-bottom:10px;">
            <div><span style="opacity:.65;">\${t.energy}:</span> <strong style="font-family:ui-monospace,monospace;">\${Number(d.session_kwh ?? 0).toFixed(1)} kWh</strong></div>
            <div><span style="opacity:.65;">\${t.tariff}:</span> <strong style="font-family:ui-monospace,monospace;">\${Number(d.tariff_price ?? 0).toFixed(4)} \${dazeCardEsc(d.currency_symbol ?? "€")}/kWh</strong></div>
          </div>
          \${this._config.compact ? "" : \`
            <div style="display:flex;gap:8px;">
              <button id="btn-start" style="flex:1;background:#0f766e;color:#fff;border:none;border-radius:8px;padding:8px;font-size:12px;font-weight:600;cursor:pointer;">\${t.start}</button>
              <button id="btn-pause" style="flex:1;background:var(--secondary-background-color,#f1f5f9);color:inherit;border:none;border-radius:8px;padding:8px;font-size:12px;font-weight:600;cursor:pointer;">\${t.pause}</button>
              <button id="btn-stop" style="flex:1;background:var(--secondary-background-color,#f1f5f9);color:inherit;border:none;border-radius:8px;padding:8px;font-size:12px;font-weight:600;cursor:pointer;">\${t.stop}</button>
            </div>
          \`}
        \`}
      </ha-card>
    \`;

    this.shadowRoot.getElementById("flip")?.addEventListener("click", () => {
      this._flipped = !this._flipped;
      this._render();
    });
    this.shadowRoot.getElementById("btn-start")?.addEventListener("click", () => this._callAction("start"));
    this.shadowRoot.getElementById("btn-pause")?.addEventListener("click", () => this._callAction("pause"));
    this.shadowRoot.getElementById("btn-stop")?.addEventListener("click", () => this._callAction("stop"));
  }
}

if (!customElements.get("${cardTag}")) {
  customElements.define("${cardTag}", DazeHcCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "${cardTag}",
  name: "${config.panelTitle}",
  description: "Daze OCPP Studio double-sided card (FR/EN/ES/IT/JA/ZH/PT).",
});
`;

  const panelJs = `/* Panneau latéral Home Assistant 4 onglets : ${panelTag} (Aperçu, Historiques, Planificateur, Diagnostiques) */
const DAZE_PANEL_I18N = {
  fr: {
    overview: "Aperçu",
    history: "Historiques",
    planner: "Planificateur",
    diagnostics: "Diagnostiques",
    refresh: "Actualiser",
    session: "Session",
    target: "Consigne",
    savings: "Économie",
    start: "Démarrer",
    resume: "Reprendre",
    pauseHc: "Pause HC",
    stop: "Arrêter",
    clearProfile: "Purger profil OCPP",
    powerCurve: "Courbe de puissance (30 min)",
    current: "actuel",
    phase: "Phase",
    active: "Active",
    notWired: "Non câblé",
    nextHc: "Prochaine HC",
    tariff: "Tarif",
    empty: "Aucune borne Daze OCPP configurée.",
    waiting: "En attente",
    daysSuffix: "j",
    filterPlaceholder: "Filtrer (date, HC/HP)…",
    sessionsCount: "Sessions",
    totalEnergy: "Énergie totale",
    estimatedCost: "Coût estimé",
    noSessions: "Aucune session enregistrée sur cette période dans recorder.",
    date: "Date",
    window: "Plage horaire",
    mode: "Mode",
    duration: "Durée",
    energy: "Énergie",
    plannerTitle: "Planificateur Heures Creuses",
    plannerDesc: "Cliquez sur les créneaux de 30 min (vert = Heures Creuses) ou ajustez les horaires ci-dessous, puis enregistrez dans Home Assistant.",
    hc1: "Plage HC 1 (principale)",
    hc2: "Plage HC 2 (optionnelle)",
    departure: "Heure de départ",
    chargeMode: "Mode de charge",
    hcAmps: "Courant HC (A)",
    hpAmps: "Courant secours HP (A)",
    targetKwh: "Énergie cible (kWh)",
    enabled: "Planificateur actif",
    allowHp: "Autoriser complément HP avant départ",
    save: "Enregistrer dans Home Assistant",
    saved: "Planification enregistrée et appliquée.",
    pushDaily: "Envoyer TxDefaultProfile 24h",
    pushed: "Profil quotidien TxDefaultProfile envoyé à la borne.",
    diagTitle: "Diagnostiques OCPP",
    diagEntities: "Entités lbbrhzn/ocpp observées",
    diagConfig: "Paramètres de pilotage",
    forceRefresh: "Réévaluer maintenant",
    modes: { hc_only: "HC uniquement", hc_deadline: "HC + départ assuré", immediate: "Immédiate", paused: "Arrêt" },
    errAction: "Action refusée ou erreur WebSocket.",
    offPeakHours: "heures HC / 24h",
    maxPower: "Puissance max",
    estSavingsDay: "Économie / charge cible",
  },
  en: {
    overview: "Overview",
    history: "History",
    planner: "Planner",
    diagnostics: "Diagnostics",
    refresh: "Refresh",
    session: "Session",
    target: "Setpoint",
    savings: "Savings",
    start: "Start",
    resume: "Resume",
    pauseHc: "Pause off-peak",
    stop: "Stop",
    clearProfile: "Clear OCPP profile",
    powerCurve: "Power curve (30 min)",
    current: "current",
    phase: "Phase",
    active: "Active",
    notWired: "Not wired",
    nextHc: "Next off-peak",
    tariff: "Rate",
    empty: "No Daze OCPP charger configured.",
    waiting: "Idle",
    daysSuffix: "d",
    filterPlaceholder: "Filter (date, mode)…",
    sessionsCount: "Sessions",
    totalEnergy: "Total energy",
    estimatedCost: "Estimated cost",
    noSessions: "No completed sessions recorded for this period.",
    date: "Date",
    window: "Time window",
    mode: "Mode",
    duration: "Duration",
    energy: "Energy",
    plannerTitle: "Off-peak Planner",
    plannerDesc: "Click 30-min slots (teal = off-peak) or edit the times below, then save to Home Assistant.",
    hc1: "Off-peak window 1 (main)",
    hc2: "Off-peak window 2 (optional)",
    departure: "Departure time",
    chargeMode: "Charge mode",
    hcAmps: "Off-peak current (A)",
    hpAmps: "Peak fallback (A)",
    targetKwh: "Target energy (kWh)",
    enabled: "Scheduler enabled",
    allowHp: "Allow peak fallback before departure",
    save: "Save to Home Assistant",
    saved: "Schedule saved and applied.",
    pushDaily: "Send 24h TxDefaultProfile",
    pushed: "Daily TxDefaultProfile sent to charger.",
    diagTitle: "OCPP Diagnostics",
    diagEntities: "Observed lbbrhzn/ocpp entities",
    diagConfig: "Control parameters",
    forceRefresh: "Re-evaluate now",
    modes: { hc_only: "Off-peak only", hc_deadline: "Off-peak + deadline", immediate: "Immediate", paused: "Paused" },
    errAction: "Action denied or WebSocket error.",
    offPeakHours: "off-peak h / 24h",
    maxPower: "Max power",
    estSavingsDay: "Savings / target charge",
  },
  es: {
    overview: "Resumen", history: "Historial", planner: "Planificador", diagnostics: "Diagnósticos",
    refresh: "Actualizar", session: "Sesión", target: "Consigna", savings: "Ahorro",
    start: "Iniciar", resume: "Reanudar", pauseHc: "Pausa valle", stop: "Detener", clearProfile: "Limpiar perfil OCPP",
    powerCurve: "Curva de potencia (30 min)", current: "actual", phase: "Fase", active: "Activa", notWired: "Sin cable",
    nextHc: "Próximo valle", tariff: "Tarifa", empty: "No hay cargador Daze OCPP configurado.", waiting: "En espera",
    daysSuffix: "d", filterPlaceholder: "Filtrar…", sessionsCount: "Sesiones", totalEnergy: "Energía total", estimatedCost: "Coste est.",
    noSessions: "No hay sesiones registradas en este periodo.", date: "Fecha", window: "Franja", mode: "Modo", duration: "Duración", energy: "Energía",
    plannerTitle: "Planificador Horas Valle", plannerDesc: "Pulse los bloques de 30 min o edite los horarios y guarde en Home Assistant.",
    hc1: "Franja valle 1", hc2: "Franja valle 2 (opcional)", departure: "Hora de salida", chargeMode: "Modo de carga",
    hcAmps: "Corriente valle (A)", hpAmps: "Respaldo punta (A)", targetKwh: "Energía objetivo (kWh)", enabled: "Planificador activo",
    allowHp: "Permitir punta antes de salir", save: "Guardar en Home Assistant", saved: "Planificación guardada.",
    pushDaily: "Enviar TxDefaultProfile 24h", pushed: "Perfil diario enviado.", diagTitle: "Diagnósticos OCPP",
    diagEntities: "Entidades lbbrhzn/ocpp", diagConfig: "Parámetros", forceRefresh: "Reevaluar",
    modes: { hc_only: "Solo valle", hc_deadline: "Valle + salida", immediate: "Inmediata", paused: "Pausa" },
    errAction: "Acción rechazada.", offPeakHours: "h valle / 24h", maxPower: "Potencia máx.", estSavingsDay: "Ahorro / objetivo",
  },
  it: {
    overview: "Panoramica", history: "Cronologia", planner: "Pianificatore", diagnostics: "Diagnostica",
    refresh: "Aggiorna", session: "Sessione", target: "Setpoint", savings: "Risparmio",
    start: "Avvia", resume: "Riprendi", pauseHc: "Pausa", stop: "Ferma", clearProfile: "Azzera profilo OCPP",
    powerCurve: "Curva potenza (30 min)", current: "attuale", phase: "Fase", active: "Attiva", notWired: "Non cablata",
    nextHc: "Prossima F2/F3", tariff: "Tariffa", empty: "Nessuna wallbox Daze OCPP configurata.", waiting: "In attesa",
    daysSuffix: "gg", filterPlaceholder: "Filtra…", sessionsCount: "Sessioni", totalEnergy: "Energia totale", estimatedCost: "Costo st.",
    noSessions: "Nessuna sessione registrata in questo periodo.", date: "Data", window: "Fascia", mode: "Modalità", duration: "Durata", energy: "Energia",
    plannerTitle: "Pianificatore Fasce", plannerDesc: "Seleziona gli slot da 30 min o modifica gli orari e salva in Home Assistant.",
    hc1: "Fascia ridotta 1", hc2: "Fascia ridotta 2 (opzionale)", departure: "Partenza", chargeMode: "Modalità",
    hcAmps: "Corrente ridotta (A)", hpAmps: "Riserva piena (A)", targetKwh: "Energia target (kWh)", enabled: "Attivo",
    allowHp: "Consenti fascia piena prima della partenza", save: "Salva in Home Assistant", saved: "Pianificazione salvata.",
    pushDaily: "Invia TxDefaultProfile 24h", pushed: "Profilo giornaliero inviato.", diagTitle: "Diagnostica OCPP",
    diagEntities: "Entità lbbrhzn/ocpp", diagConfig: "Parametri", forceRefresh: "Rivaluta",
    modes: { hc_only: "Solo ridotta", hc_deadline: "Ridotta + partenza", immediate: "Immediata", paused: "Pausa" },
    errAction: "Azione rifiutata.", offPeakHours: "h ridotte / 24h", maxPower: "Potenza max", estSavingsDay: "Risparmio / target",
  },
  ja: {
    overview: "概要", history: "履歴", planner: "プランナー", diagnostics: "診断",
    refresh: "更新", session: "セッション", target: "設定値", savings: "節約額",
    start: "開始", resume: "再開", pauseHc: "一時停止", stop: "停止", clearProfile: "プロファイル消去",
    powerCurve: "電力カーブ (30分)", current: "現在", phase: "相", active: "有効", notWired: "未接続",
    nextHc: "次回割引", tariff: "単価", empty: "Daze OCPP 充電器が未設定です。", waiting: "待機中",
    daysSuffix: "日", filterPlaceholder: "絞り込み…", sessionsCount: "回数", totalEnergy: "合計電力量", estimatedCost: "推定費用",
    noSessions: "この期間の記録はありません。", date: "日付", window: "時間帯", mode: "モード", duration: "時間", energy: "電力量",
    plannerTitle: "夜間割引プランナー", plannerDesc: "30分枠をクリックまたは時刻を編集し、Home Assistant に保存します。",
    hc1: "割引時間帯 1", hc2: "割引時間帯 2（任意）", departure: "出発時刻", chargeMode: "充電モード",
    hcAmps: "割引電流 (A)", hpAmps: "通常補助 (A)", targetKwh: "目標電力量 (kWh)", enabled: "有効",
    allowHp: "出発前の通常補充電を許可", save: "Home Assistant に保存", saved: "保存しました。",
    pushDaily: "24時間 TxDefaultProfile を送信", pushed: "送信しました。", diagTitle: "OCPP 診断",
    diagEntities: "lbbrhzn/ocpp エンティティ", diagConfig: "制御設定", forceRefresh: "再評価",
    modes: { hc_only: "夜間のみ", hc_deadline: "夜間＋出発保証", immediate: "即時", paused: "停止" },
    errAction: "操作に失敗しました。", offPeakHours: "時間 / 24h", maxPower: "最大電力", estSavingsDay: "節約目安",
  },
  zh: {
    overview: "概览", history: "历史", planner: "计划器", diagnostics: "诊断",
    refresh: "刷新", session: "本次会话", target: "设定值", savings: "节省",
    start: "开始", resume: "继续", pauseHc: "暂停", stop: "停止", clearProfile: "清除配置",
    powerCurve: "功率曲线 (30分钟)", current: "当前", phase: "相位", active: "启用", notWired: "未接线",
    nextHc: "下次谷电", tariff: "电价", empty: "尚未配置 Daze OCPP 充电桩。", waiting: "待机中",
    daysSuffix: "天", filterPlaceholder: "筛选…", sessionsCount: "次数", totalEnergy: "总电量", estimatedCost: "预计费用",
    noSessions: "该时间段暂无充电记录。", date: "日期", window: "时段", mode: "模式", duration: "时长", energy: "电量",
    plannerTitle: "谷电计划器", plannerDesc: "点击 30 分钟时段或修改时间后保存到 Home Assistant。",
    hc1: "谷电时段 1", hc2: "谷电时段 2（可选）", departure: "出发时间", chargeMode: "充电模式",
    hcAmps: "谷电电流 (A)", hpAmps: "峰电补电 (A)", targetKwh: "目标电量 (kWh)", enabled: "启用计划器",
    allowHp: "允许出发前峰电补电", save: "保存到 Home Assistant", saved: "计划已保存并应用。",
    pushDaily: "发送 24h TxDefaultProfile", pushed: "已发送。", diagTitle: "OCPP 诊断",
    diagEntities: "lbbrhzn/ocpp 实体", diagConfig: "控制参数", forceRefresh: "重新评估",
    modes: { hc_only: "仅谷电", hc_deadline: "谷电+按时出发", immediate: "立即", paused: "暂停" },
    errAction: "操作失败。", offPeakHours: "小时 / 24h", maxPower: "最大功率", estSavingsDay: "预计节省",
  },
  pt: {
    overview: "Visão geral", history: "Histórico", planner: "Agendador", diagnostics: "Diagnósticos",
    refresh: "Atualizar", session: "Sessão", target: "Ajuste", savings: "Economia",
    start: "Iniciar", resume: "Retomar", pauseHc: "Pausa", stop: "Parar", clearProfile: "Limpar perfil OCPP",
    powerCurve: "Curva de potência (30 min)", current: "atual", phase: "Fase", active: "Ativa", notWired: "Não ligada",
    nextHc: "Próxima econ.", tariff: "Tarifa", empty: "Nenhum carregador Daze OCPP configurado.", waiting: "Aguardando",
    daysSuffix: "d", filterPlaceholder: "Filtrar…", sessionsCount: "Sessões", totalEnergy: "Energia total", estimatedCost: "Custo est.",
    noSessions: "Nenhuma sessão registrada neste período.", date: "Data", window: "Janela", mode: "Modo", duration: "Duração", energy: "Energia",
    plannerTitle: "Agendador Fora de Ponta", plannerDesc: "Clique nos blocos de 30 min ou ajuste os horários e salve no Home Assistant.",
    hc1: "Janela econômica 1", hc2: "Janela econômica 2 (opcional)", departure: "Hora de partida", chargeMode: "Modo",
    hcAmps: "Corrente econ. (A)", hpAmps: "Apoio ponta (A)", targetKwh: "Energia alvo (kWh)", enabled: "Ativo",
    allowHp: "Permitir ponta antes da partida", save: "Salvar no Home Assistant", saved: "Agendamento salvo.",
    pushDaily: "Enviar TxDefaultProfile 24h", pushed: "Perfil diário enviado.", diagTitle: "Diagnósticos OCPP",
    diagEntities: "Entidades lbbrhzn/ocpp", diagConfig: "Parâmetros", forceRefresh: "Reavaliar",
    modes: { hc_only: "Só fora de ponta", hc_deadline: "Econ. + partida", immediate: "Imediata", paused: "Pausa" },
    errAction: "Ação recusada.", offPeakHours: "h econ. / 24h", maxPower: "Potência máx.", estSavingsDay: "Economia / alvo",
  },
};

function dazeEsc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function dazePanelLang(hass, uiPref) {
  const pref = uiPref && uiPref !== "auto" ? uiPref : (hass?.language || "fr");
  const code = String(pref).toLowerCase().slice(0, 2);
  return DAZE_PANEL_I18N[code] ? code : "fr";
}

function dazeFormatDuration(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? \`\${h} h \${String(m).padStart(2, "0")}\` : \`\${m} min\`;
}

function dazeHhmmToSlot(hhmm) {
  if (!hhmm || typeof hhmm !== "string") return -1;
  const parts = hhmm.split(":");
  if (parts.length < 2) return -1;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return ((h * 2) + (m >= 30 ? 1 : 0)) % 48;
}

function dazeSlotToHhmm(slot) {
  const s = ((slot % 48) + 48) % 48;
  const h = Math.floor(s / 2);
  const m = (s % 2) * 30;
  return \`\${String(h).padStart(2, "0")}:\${String(m).padStart(2, "0")}\`;
}

function dazeBuildSlots(s1, e1, s2, e2) {
  const slots = new Array(48).fill(false);
  const mark = (a, b) => {
    const start = dazeHhmmToSlot(a);
    const end = dazeHhmmToSlot(b);
    if (start < 0 || end < 0 || start === end) return;
    let i = start;
    let guard = 0;
    while (i !== end && guard < 48) {
      slots[i] = true;
      i = (i + 1) % 48;
      guard++;
    }
  };
  mark(s1, e1);
  if (s2 && e2) mark(s2, e2);
  return slots;
}

function dazeDeriveWindows(slots) {
  const windows = [];
  const hasFalse = slots.some((v) => !v);
  if (!hasFalse) return [{ start: "00:00", end: "23:30" }];
  let i = 0;
  // Find first transition from false -> true
  let offset = 0;
  for (let k = 0; k < 48; k++) {
    if (!slots[(k + 47) % 48] && slots[k]) {
      offset = k;
      break;
    }
  }
  while (i < 48) {
    const idx = (offset + i) % 48;
    if (slots[idx]) {
      const startIdx = idx;
      let len = 0;
      while (i < 48 && slots[(offset + i) % 48]) {
        len++;
        i++;
      }
      const endIdx = (startIdx + len) % 48;
      windows.push({ start: dazeSlotToHhmm(startIdx), end: dazeSlotToHhmm(endIdx) });
    } else {
      i++;
    }
  }
  return windows;
}

function dazeBuildPolyline(points, maxKw) {
  const w = 320;
  const h = 84;
  const pad = 8;
  const usable = h - pad * 2;
  const list = points.length >= 2 ? points : [0, points[0] ?? 0];
  const denom = Math.max(1, maxKw);
  return list.map((v, idx) => {
    const x = (idx / (list.length - 1)) * w;
    const y = h - pad - Math.min(1, Math.max(0, v / denom)) * usable;
    return \`\${x.toFixed(1)},\${y.toFixed(1)}\`;
  }).join(" ");
}

class DazeHcPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._state = null;
    this._activeTab = "overview";
    this._selectedIdx = 0;
    this._historyDays = 30;
    this._historyQuery = "";
    this._historyData = { sessions: [], power_points: [], total_kwh: 0, total_cost: 0 };
    this._draft = null;
    this._notice = "";
    this._noticeKind = "ok";
    this._liveSamples = [];
  }

  connectedCallback() {
    this._timer = setInterval(() => {
      if (this._hass && this.isConnected && this._activeTab === "overview") {
        this._refresh(true);
      }
    }, 20000);
  }

  disconnectedCallback() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._loaded) {
      this._loaded = true;
      this._refresh(false);
    }
  }

  _currentCharger() {
    const list = this._state?.chargers || [];
    if (!list.length) return null;
    return list[Math.min(this._selectedIdx, list.length - 1)];
  }

  _syncDraft(c, force) {
    if (!c) return;
    if (!force && this._draft && this._draft.entry_id === c.entry_id) return;
    this._draft = {
      entry_id: c.entry_id,
      hc_start_1: c.hc_start_1 || "22:00",
      hc_end_1: c.hc_end_1 || "06:00",
      hc_start_2: c.hc_start_2 || "",
      hc_end_2: c.hc_end_2 || "",
      departure_time: c.departure_time || "07:30",
      mode: c.mode || "hc_deadline",
      hc_amps: Number(c.hc_amps ?? 16),
      hp_fallback_amps: Number(c.hp_fallback_amps ?? 10),
      target_energy_kwh: Number(c.target_energy_kwh ?? 30),
      enabled: Boolean(c.enabled),
      allow_hp_fallback: Boolean(c.allow_hp_fallback),
      slots: dazeBuildSlots(c.hc_start_1 || "22:00", c.hc_end_1 || "06:00", c.hc_start_2, c.hc_end_2),
    };
  }

  async _refresh(silent) {
    if (!this._hass) return;
    try {
      this._state = await this._hass.callWS({ type: "${domain}/get_state" });
      const c = this._currentCharger();
      if (c) {
        this._syncDraft(c, !silent && !this._draft);
        const p = Number(c.data?.power_kw ?? 0);
        this._liveSamples = [...this._liveSamples.slice(-23), p];
        if (!silent || this._activeTab === "history") {
          await this._loadHistory(c.entry_id, this._historyDays);
        }
      }
    } catch (e) {
      this._state = { chargers: [] };
    }
    this._render();
  }

  async _loadHistory(entryId, days) {
    if (!this._hass || !entryId) return;
    try {
      this._historyData = await this._hass.callWS({
        type: "${domain}/get_history",
        entry_id: entryId,
        days,
      });
    } catch (e) {
      this._historyData = { sessions: [], power_points: [], total_kwh: 0, total_cost: 0 };
    }
  }

  async _action(entryId, action, okMessage) {
    try {
      await this._hass.callWS({ type: "${domain}/action", entry_id: entryId, action });
      if (okMessage) this._flash(okMessage, "ok");
      await this._refresh(false);
    } catch (e) {
      const c = this._currentCharger();
      const t = DAZE_PANEL_I18N[dazePanelLang(this._hass, c?.ui?.dashboard_language)];
      this._flash(t.errAction, "err");
    }
  }

  async _savePlanner(c, t) {
    if (!this._draft) return;
    try {
      await this._hass.callWS({
        type: "${domain}/update_planner",
        entry_id: c.entry_id,
        hc_start_1: this._draft.hc_start_1,
        hc_end_1: this._draft.hc_end_1,
        hc_start_2: this._draft.hc_start_2,
        hc_end_2: this._draft.hc_end_2,
        departure_time: this._draft.departure_time,
        mode: this._draft.mode,
        hc_amps: Number(this._draft.hc_amps),
        hp_fallback_amps: Number(this._draft.hp_fallback_amps),
        target_energy_kwh: Number(this._draft.target_energy_kwh),
        enabled: Boolean(this._draft.enabled),
        allow_hp_fallback: Boolean(this._draft.allow_hp_fallback),
      });
      this._flash(t.saved, "ok");
      setTimeout(() => this._refresh(false), 1200);
    } catch (e) {
      this._flash(t.errAction, "err");
    }
  }

  _flash(msg, kind) {
    this._notice = msg;
    this._noticeKind = kind || "ok";
    this._render();
    if (this._noticeTimer) clearTimeout(this._noticeTimer);
    this._noticeTimer = setTimeout(() => {
      this._notice = "";
      this._render();
    }, 3500);
  }

  _isDark(ui) {
    const pref = ui?.dashboard_theme || "${config.dashboardTheme}";
    if (pref === "dark") return true;
    if (pref === "light") return false;
    return Boolean(this._hass?.themes?.darkMode);
  }

  _render() {
    const chargers = this._state?.chargers || [];
    const c = this._currentCharger();
    const ui = c?.ui || {};
    const t = DAZE_PANEL_I18N[dazePanelLang(this._hass, ui.dashboard_language)];
    const dark = this._isDark(ui);

    const bgPage = dark ? "#020617" : "#f8fafc";
    const bgCard = dark ? "#0f172a" : "#ffffff";
    const bgSub = dark ? "#1e293b" : "#f8fafc";
    const border = dark ? "#1e293b" : "#e2e8f0";
    const textMain = dark ? "#f8fafc" : "#0f172a";
    const textMuted = dark ? "#94a3b8" : "#64748b";
    const btnBg = dark ? "#1e293b" : "#f1f5f9";

    const css = \`
      <style>
        :host { display:block; background:\${bgPage}; min-height:100vh; color:\${textMain}; font-family:var(--paper-font-body1_-_font-family, system-ui, -apple-system, sans-serif); }
        * { box-sizing:border-box; }
        .wrap { max-width:1120px; margin:0 auto; padding:24px 20px 48px; }
        .tabbar { display:flex; flex-wrap:wrap; gap:6px; background:\${bgCard}; border:1px solid \${border}; border-radius:12px; padding:6px; margin-bottom:24px; }
        .tab { display:inline-flex; align-items:center; gap:7px; padding:9px 14px; border-radius:8px; border:none; background:transparent; color:\${textMuted}; font-size:12.5px; font-weight:600; cursor:pointer; white-space:nowrap; }
        .tab:hover { background:\${btnBg}; color:\${textMain}; }
        .tab.active { background:#0f766e; color:#fff; }
        .card { background:\${bgCard}; border:1px solid \${border}; border-radius:14px; overflow:hidden; margin-bottom:20px; }
        .card-hd { padding:16px 22px; border-bottom:1px solid \${border}; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; }
        .card-bd { padding:22px; }
        .brand { display:flex; align-items:center; gap:12px; }
        .brand img { width:38px; height:38px; border-radius:9px; object-fit:cover; }
        .title { font-size:17px; font-weight:700; margin:0; }
        .sub { font-size:12px; color:\${textMuted}; margin-top:2px; }
        .badge { font-size:11.5px; font-weight:600; padding:5px 10px; border-radius:7px; background:\${bgSub}; border:1px solid \${border}; color:\${textMuted}; font-family:ui-monospace,monospace; }
        .hero { display:flex; flex-wrap:wrap; align-items:center; gap:26px; }
        .gauge { position:relative; width:148px; height:148px; flex-shrink:0; display:flex; align-items:center; justify-content:center; }
        .gauge svg { width:100%; height:100%; transform:rotate(-90deg); }
        .gauge-txt { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; }
        .gauge-val { font-family:ui-monospace,monospace; font-size:25px; font-weight:700; }
        .gauge-max { font-size:11.5px; color:\${textMuted}; }
        .kpis { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:12px; width:100%; }
        .kpi { background:\${bgSub}; border:1px solid \${border}; border-radius:10px; padding:12px 14px; }
        .kpi-lbl { font-size:11.5px; color:\${textMuted}; }
        .kpi-val { font-family:ui-monospace,monospace; font-size:17px; font-weight:700; margin-top:4px; }
        .actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:16px; }
        .btn { display:inline-flex; align-items:center; gap:6px; border:1px solid transparent; border-radius:8px; padding:9px 14px; font-size:12.5px; font-weight:600; cursor:pointer; background:\${btnBg}; color:\${textMain}; }
        .btn:hover { filter:brightness(0.96); }
        .btn-primary { background:#0f766e; color:#fff; }
        .btn-warn { background:#d97706; color:#fff; }
        .btn-outline { background:transparent; border-color:\${border}; color:\${textMain}; }
        .chart-box { background:\${bgSub}; border:1px solid \${border}; border-radius:10px; padding:14px 16px; margin-top:20px; }
        .phases { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:12px; margin-top:16px; }
        .phase { background:\${bgSub}; border:1px solid \${border}; border-radius:10px; padding:12px 14px; }
        .row-between { display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12px; }
        .mono { font-family:ui-monospace,monospace; }
        .seg { display:inline-flex; background:\${bgSub}; border:1px solid \${border}; padding:3px; border-radius:9px; gap:2px; }
        .seg button { border:none; background:transparent; color:\${textMuted}; font-size:12px; font-weight:600; padding:6px 12px; border-radius:6px; cursor:pointer; }
        .seg button.active { background:\${bgCard}; color:\${textMain}; box-shadow:0 1px 2px rgba(0,0,0,.08); }
        input, select { background:\${bgSub}; border:1px solid \${border}; color:\${textMain}; border-radius:8px; padding:8px 10px; font-size:13px; width:100%; }
        input[type="checkbox"] { width:16px; height:16px; accent-color:#0f766e; }
        table { width:100%; border-collapse:collapse; font-size:12.5px; }
        th, td { text-align:left; padding:11px 14px; border-bottom:1px solid \${border}; }
        th { background:\${bgSub}; color:\${textMuted}; font-weight:600; font-size:11.5px; }
        tr:last-child td { border-bottom:none; }
        .slots { display:grid; grid-template-columns:repeat(24, minmax(0, 1fr)); gap:3px; margin-top:10px; }
        .slot { height:28px; border-radius:4px; border:1px solid \${border}; background:\${bgSub}; cursor:pointer; padding:0; }
        .slot.on { background:#0f766e; border-color:#0f766e; }
        .slot-hours { display:flex; justify-content:space-between; font-size:10px; color:\${textMuted}; margin-top:5px; font-family:ui-monospace,monospace; }
        .grid-2 { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:14px; }
        .grid-3 { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:14px; }
        .field label { display:block; font-size:11.5px; color:\${textMuted}; font-weight:600; margin-bottom:5px; }
        .notice { padding:10px 14px; border-radius:9px; font-size:12.5px; font-weight:600; margin-bottom:16px; }
        .notice.ok { background:#ccfbf1; color:#115e59; border:1px solid #99f6e4; }
        .notice.err { background:#fee2e2; color:#991b1b; border:1px solid #fecaca; }
        @media (max-width: 720px) {
          .kpis, .phases, .grid-2, .grid-3 { grid-template-columns:1fr; }
          .slots { grid-template-columns:repeat(12, minmax(0, 1fr)); }
        }
      </style>
    \`;

    if (!c) {
      this.shadowRoot.innerHTML = \`\${css}<div class="wrap"><div class="card"><div class="card-bd">\${dazeEsc(t.empty)}</div></div></div>\`;
      return;
    }

    const tabs = [
      { id: "overview", label: t.overview },
      ...(ui.show_history !== false ? [{ id: "history", label: t.history }] : []),
      { id: "scheduler", label: t.planner },
      ...(ui.show_diagnostics !== false ? [{ id: "diagnostics", label: t.diagnostics }] : []),
    ];
    if (!tabs.some((x) => x.id === this._activeTab)) this._activeTab = "overview";

    const d = c.data || {};
    const sym = d.currency_symbol || "€";
    const powerKw = Number(d.power_kw ?? 0);
    const maxKw = Math.max(0.1, Number(d.max_power_kw ?? 7.4));
    const ratio = Math.min(1, Math.max(0, powerKw / maxKw));
    const radius = 58;
    const circ = 2 * Math.PI * radius;
    const offset = circ * (1 - ratio);
    const gaugeColor = d.charging ? "#0d9488" : (!c.enabled && d.plugged) ? "#d97706" : (dark ? "#334155" : "#cbd5e1");
    const chartPoints = this._historyData.power_points?.length >= 2 ? this._historyData.power_points : this._liveSamples;

    let bodyHtml = "";

    if (this._activeTab === "overview") {
      const modeBtns = ["hc_only", "hc_deadline", "immediate", "paused"].map((m) => \`
        <button class="btn \${c.mode === m ? "btn-primary" : "btn-outline"}" data-mode="\${m}" style="padding:6px 10px;font-size:11.5px;">\${dazeEsc(t.modes[m])}</button>
      \`).join("");

      bodyHtml = \`
        <div class="card">
          <div class="card-hd">
            <div class="brand">
              <img src="/api/brands/integration/${domain}/icon.png" alt="Daze" onerror="this.style.display='none'" />
              <div>
                <h1 class="title">\${dazeEsc(ui.panel_title || "${config.panelTitle}")}</h1>
                <div class="sub">\${dazeEsc(c.cpid)} · \${dazeEsc(d.planner_state || d.ocpp_status || t.waiting)} · \${dazeEsc(Number(d.tariff_price ?? 0).toFixed(4))} \${dazeEsc(sym)}/kWh</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              \${chargers.length > 1 ? \`<select id="charger-sel" style="width:auto;">\${chargers.map((x, idx) => \`<option value="\${idx}" \${idx === this._selectedIdx ? "selected" : ""}>\${dazeEsc(x.cpid)}</option>\`).join("")}</select>\` : ""}
              <span class="badge">OCPP 1.6 · #\${dazeEsc(c.connector_id)}</span>
              <button class="btn btn-outline" id="btn-refresh">\${dazeEsc(t.refresh)}</button>
            </div>
          </div>
          <div class="card-bd">
            <div class="hero">
              <div class="gauge">
                <svg viewBox="0 0 140 140">
                  <circle cx="70" cy="70" r="\${radius}" fill="none" stroke="\${dark ? "#1e293b" : "#e2e8f0"}" stroke-width="10"></circle>
                  <circle cx="70" cy="70" r="\${radius}" fill="none" stroke="\${gaugeColor}" stroke-width="10" stroke-linecap="round" stroke-dasharray="\${circ.toFixed(2)}" stroke-dashoffset="\${offset.toFixed(2)}"></circle>
                </svg>
                <div class="gauge-txt">
                  <div class="gauge-val">\${powerKw.toFixed(1)}</div>
                  <div class="gauge-max">kW / \${maxKw.toFixed(1)}</div>
                </div>
              </div>
              <div style="flex:1;min-width:260px;">
                <div class="kpis">
                  <div class="kpi"><div class="kpi-lbl">\${dazeEsc(t.session)}</div><div class="kpi-val">\${Number(d.session_kwh ?? 0).toFixed(1)} kWh</div></div>
                  <div class="kpi"><div class="kpi-lbl">\${dazeEsc(t.target)}</div><div class="kpi-val">\${Number(d.target_amps ?? 0).toFixed(1)} A</div></div>
                  <div class="kpi"><div class="kpi-lbl">\${dazeEsc(t.nextHc)}</div><div class="kpi-val" style="font-size:14px;">\${dazeEsc(d.next_hc_start || "—")}</div></div>
                </div>
                <div class="actions">
                  <button class="btn \${d.charging || c.force_boost ? "btn-primary" : ""}" data-act="start">\${dazeEsc(c.enabled ? t.start : t.resume)}</button>
                  <button class="btn \${!c.enabled ? "btn-warn" : ""}" data-act="pause">\${dazeEsc(t.pauseHc)}</button>
                  <button class="btn" data-act="stop">\${dazeEsc(t.stop)}</button>
                  <button class="btn btn-outline" data-act="clear_profile">\${dazeEsc(t.clearProfile)}</button>
                </div>
                <div class="actions" style="margin-top:10px;">\${modeBtns}</div>
              </div>
            </div>

            \${ui.show_chart !== false ? \`
              <div class="chart-box">
                <div class="row-between" style="margin-bottom:8px;">
                  <strong>\${dazeEsc(t.powerCurve)}</strong>
                  <span class="mono" style="color:\${textMuted};">\${powerKw.toFixed(1)} kW \${dazeEsc(t.current)}</span>
                </div>
                <svg viewBox="0 0 320 84" style="width:100%;height:84px;" preserveAspectRatio="none">
                  <line x1="0" y1="22" x2="320" y2="22" stroke="\${border}" stroke-dasharray="3 3"></line>
                  <line x1="0" y1="50" x2="320" y2="50" stroke="\${border}" stroke-dasharray="3 3"></line>
                  <polyline fill="none" stroke="\${!c.enabled ? "#d97706" : "#0d9488"}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="\${dazeBuildPolyline(chartPoints, maxKw)}"></polyline>
                </svg>
              </div>
            \` : ""}

            \${ui.show_phases !== false ? \`
              <div class="phases">
                \${["L1", "L2", "L3"].map((ph, i) => {
                  const activePh = Number(c.phases) === 3 || i === 0;
                  const amps = activePh ? Number(d.live_amps ?? 0) : 0;
                  const volt = activePh ? Number(c.voltage ?? 230) : 0;
                  return \`
                    <div class="phase">
                      <div class="row-between"><strong>\${dazeEsc(t.phase)} \${ph}</strong><span style="color:\${textMuted};">\${dazeEsc(activePh ? t.active : t.notWired)}</span></div>
                      <div class="mono" style="font-size:15px;font-weight:700;margin-top:6px;">\${amps.toFixed(1)} A</div>
                      <div class="mono" style="font-size:11.5px;color:\${textMuted};">\${volt} V</div>
                    </div>
                  \`;
                }).join("")}
              </div>
            \` : ""}
          </div>
        </div>
      \`;
    } else if (this._activeTab === "history") {
      const q = this._historyQuery.trim().toLowerCase();
      const filtered = (this._historyData.sessions || []).filter((s) => !q || String(s.date).toLowerCase().includes(q) || String(s.mode).toLowerCase().includes(q));
      const sumKwh = filtered.reduce((a, s) => a + Number(s.energy_kwh || 0), 0);
      const sumCost = filtered.reduce((a, s) => a + Number(s.cost || 0), 0);
      bodyHtml = \`
        <div class="card">
          <div class="card-hd">
            <div class="seg">
              \${[7, 30, 90].map((days) => \`<button class="\${this._historyDays === days ? "active" : ""}" data-days="\${days}">\${days} \${dazeEsc(t.daysSuffix)}</button>\`).join("")}
            </div>
            <input id="hist-q" type="search" value="\${dazeEsc(this._historyQuery)}" placeholder="\${dazeEsc(t.filterPlaceholder)}" style="max-width:240px;" />
          </div>
          <div class="card-bd">
            <div class="kpis" style="margin-bottom:18px;">
              <div class="kpi"><div class="kpi-lbl">\${dazeEsc(t.sessionsCount)}</div><div class="kpi-val">\${filtered.length}</div></div>
              <div class="kpi"><div class="kpi-lbl">\${dazeEsc(t.totalEnergy)}</div><div class="kpi-val">\${sumKwh.toFixed(1)} kWh</div></div>
              <div class="kpi"><div class="kpi-lbl">\${dazeEsc(t.estimatedCost)}</div><div class="kpi-val">\${sumCost.toFixed(2)} \${dazeEsc(sym)}</div></div>
            </div>
            <div style="overflow-x:auto;border:1px solid \${border};border-radius:10px;">
              <table>
                <thead><tr><th>\${dazeEsc(t.date)}</th><th>\${dazeEsc(t.window)}</th><th>\${dazeEsc(t.mode)}</th><th>\${dazeEsc(t.duration)}</th><th>\${dazeEsc(t.energy)}</th><th>\${dazeEsc(t.estimatedCost)}</th></tr></thead>
                <tbody>
                  \${filtered.length === 0 ? \`<tr><td colspan="6" style="text-align:center;color:\${textMuted};padding:24px;">\${dazeEsc(t.noSessions)}</td></tr>\` : filtered.map((s) => \`
                    <tr>
                      <td><strong>\${dazeEsc(s.date)}</strong></td>
                      <td class="mono" style="color:\${textMuted};">\${dazeEsc(s.window)}</td>
                      <td>\${dazeEsc(s.mode)}</td>
                      <td class="mono">\${dazeEsc(dazeFormatDuration(s.duration_min))}</td>
                      <td class="mono"><strong>\${Number(s.energy_kwh).toFixed(1)} kWh</strong></td>
                      <td class="mono">\${Number(s.cost).toFixed(2)} \${dazeEsc(sym)}</td>
                    </tr>
                  \`).join("")}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      \`;
    } else if (this._activeTab === "scheduler") {
      this._syncDraft(c, false);
      const dr = this._draft;
      const hcSlotsCount = dr.slots.filter(Boolean).length;
      const hcHours = (hcSlotsCount * 0.5).toFixed(1);
      const hcPowerKw = ((Number(dr.hc_amps) * Number(c.voltage) * Number(c.phases)) / 1000).toFixed(1);
      const estSavings = (Number(dr.target_energy_kwh) * Math.max(0, Number(c.price_hp) - Number(c.price_hc))).toFixed(2);
      bodyHtml = \`
        <div class="card">
          <div class="card-hd">
            <div>
              <h2 class="title">\${dazeEsc(t.plannerTitle)}</h2>
              <div class="sub">\${dazeEsc(t.plannerDesc)}</div>
            </div>
            <span class="badge">\${hcHours} \${dazeEsc(t.offPeakHours)}</span>
          </div>
          <div class="card-bd">
            <div class="kpis" style="margin-bottom:18px;">
              <div class="kpi"><div class="kpi-lbl">\${dazeEsc(t.maxPower)}</div><div class="kpi-val">\${hcPowerKw} kW</div></div>
              <div class="kpi"><div class="kpi-lbl">\${dazeEsc(t.targetKwh)}</div><div class="kpi-val">\${Number(dr.target_energy_kwh).toFixed(1)} kWh</div></div>
              <div class="kpi"><div class="kpi-lbl">\${dazeEsc(t.estSavingsDay)}</div><div class="kpi-val">\${estSavings} \${dazeEsc(sym)}</div></div>
            </div>

            <div class="slots">
              \${dr.slots.map((on, i) => \`<button class="slot \${on ? "on" : ""}" data-slot="\${i}" title="\${dazeSlotToHhmm(i)}"></button>\`).join("")}
            </div>
            <div class="slot-hours"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:30</span></div>

            <div class="grid-2" style="margin-top:20px;">
              <div class="field"><label>\${dazeEsc(t.hc1)}</label><div style="display:flex;gap:8px;"><input type="time" id="pl-s1" value="\${dazeEsc(dr.hc_start_1)}" /><input type="time" id="pl-e1" value="\${dazeEsc(dr.hc_end_1)}" /></div></div>
              <div class="field"><label>\${dazeEsc(t.hc2)}</label><div style="display:flex;gap:8px;"><input type="time" id="pl-s2" value="\${dazeEsc(dr.hc_start_2)}" /><input type="time" id="pl-e2" value="\${dazeEsc(dr.hc_end_2)}" /></div></div>
            </div>

            <div class="grid-3" style="margin-top:16px;">
              <div class="field"><label>\${dazeEsc(t.departure)}</label><input type="time" id="pl-dep" value="\${dazeEsc(dr.departure_time)}" /></div>
              <div class="field"><label>\${dazeEsc(t.chargeMode)}</label><select id="pl-mode">\${["hc_only", "hc_deadline", "immediate", "paused"].map((m) => \`<option value="\${m}" \${dr.mode === m ? "selected" : ""}>\${dazeEsc(t.modes[m])}</option>\`).join("")}</select></div>
              <div class="field"><label>\${dazeEsc(t.targetKwh)}</label><input type="number" step="0.5" min="0" max="150" id="pl-kwh" value="\${dazeEsc(dr.target_energy_kwh)}" /></div>
            </div>

            <div class="grid-2" style="margin-top:16px;">
              <div class="field"><label>\${dazeEsc(t.hcAmps)} (\${c.min_amps}–\${c.max_amps} A)</label><input type="number" step="1" min="\${c.min_amps}" max="\${c.max_amps}" id="pl-hc-a" value="\${dazeEsc(dr.hc_amps)}" /></div>
              <div class="field"><label>\${dazeEsc(t.hpAmps)} (\${c.min_amps}–\${c.max_amps} A)</label><input type="number" step="1" min="\${c.min_amps}" max="\${c.max_amps}" id="pl-hp-a" value="\${dazeEsc(dr.hp_fallback_amps)}" /></div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:18px;margin-top:18px;font-size:12.5px;">
              <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" id="pl-en" \${dr.enabled ? "checked" : ""} /><span>\${dazeEsc(t.enabled)}</span></label>
              <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" id="pl-allow-hp" \${dr.allow_hp_fallback ? "checked" : ""} /><span>\${dazeEsc(t.allowHp)}</span></label>
            </div>

            <div class="actions" style="margin-top:22px;">
              <button class="btn btn-primary" id="btn-save-plan">\${dazeEsc(t.save)}</button>
              <button class="btn btn-outline" id="btn-push-daily">\${dazeEsc(t.pushDaily)}</button>
            </div>
          </div>
        </div>
      \`;
    } else {
      const entityRows = Object.entries(c.entities || {}).map(([k, info]) => \`
        <tr>
          <td><strong>\${dazeEsc(k)}</strong></td>
          <td class="mono" style="color:\${textMuted};">\${dazeEsc(info?.entity_id || "—")}</td>
          <td class="mono">\${dazeEsc(info?.state ?? "—")} \${dazeEsc(info?.unit || "")}</td>
        </tr>
      \`).join("");

      const cfgRows = [
        ["ChargePointID", c.cpid],
        ["Connecteur", "#" + c.connector_id],
        ["Stratégie OCPP", c.control_strategy],
        ["Tarif actif", \`\${c.tariff_mode.toUpperCase()} (\${Number(d.tariff_price ?? 0).toFixed(4)} \${sym}/kWh)\`],
        ["Installation", \`\${Number(c.phases) === 3 ? "Triphasé" : "Monophasé"} · \${c.voltage} V (\${c.min_amps}–\${c.max_amps} A)\`],
        ["TxDefaultProfile", c.use_tx_default_profile ? "Oui" : "Non"],
        ["Purge profil à l'arrêt", c.clear_profile_on_stop ? "Oui" : "Non"],
        ["Transaction ID", d.transaction_id || "—"],
      ].map(([l, v]) => \`<tr><td>\${dazeEsc(l)}</td><td class="mono">\${dazeEsc(v)}</td></tr>\`).join("");

      bodyHtml = \`
        <div class="card">
          <div class="card-hd">
            <div>
              <h2 class="title">\${dazeEsc(t.diagTitle)}</h2>
              <div class="sub">\${dazeEsc(c.cpid)} · \${dazeEsc(d.ocpp_status || "—")}</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-primary" data-act="refresh_plan">\${dazeEsc(t.forceRefresh)}</button>
              <button class="btn btn-outline" data-act="clear_profile">\${dazeEsc(t.clearProfile)}</button>
            </div>
          </div>
          <div class="card-bd">
            <h3 style="font-size:13px;margin:0 0 10px;">\${dazeEsc(t.diagConfig)}</h3>
            <div style="overflow-x:auto;border:1px solid \${border};border-radius:10px;margin-bottom:20px;">
              <table><tbody>\${cfgRows}</tbody></table>
            </div>
            <h3 style="font-size:13px;margin:0 0 10px;">\${dazeEsc(t.diagEntities)}</h3>
            <div style="overflow-x:auto;border:1px solid \${border};border-radius:10px;">
              <table><thead><tr><th>Clé</th><th>Entité HA</th><th>État</th></tr></thead><tbody>\${entityRows}</tbody></table>
            </div>
          </div>
        </div>
      \`;
    }

    this.shadowRoot.innerHTML = \`
      \${css}
      <div class="wrap">
        <div class="tabbar">
          \${tabs.map((tab) => \`<button class="tab \${this._activeTab === tab.id ? "active" : ""}" data-tab="\${tab.id}">\${dazeEsc(tab.label)}</button>\`).join("")}
        </div>
        \${this._notice ? \`<div class="notice \${this._noticeKind}">\${dazeEsc(this._notice)}</div>\` : ""}
        \${bodyHtml}
      </div>
    \`;

    // Bind tab switcher
    this.shadowRoot.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        this._activeTab = btn.dataset.tab;
        if (this._activeTab === "history") await this._loadHistory(c.entry_id, this._historyDays);
        if (this._activeTab === "scheduler") this._syncDraft(c, false);
        this._render();
      });
    });

    this.shadowRoot.getElementById("btn-refresh")?.addEventListener("click", () => this._refresh(false));
    this.shadowRoot.getElementById("charger-sel")?.addEventListener("change", async (e) => {
      this._selectedIdx = Number(e.target.value) || 0;
      this._draft = null;
      await this._refresh(false);
    });

    this.shadowRoot.querySelectorAll("[data-act]").forEach((btn) => {
      btn.addEventListener("click", () => this._action(c.entry_id, btn.dataset.act));
    });

    this.shadowRoot.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await this._hass.callWS({ type: "${domain}/update_planner", entry_id: c.entry_id, mode: btn.dataset.mode });
        setTimeout(() => this._refresh(false), 900);
      });
    });

    // History bindings
    this.shadowRoot.querySelectorAll("[data-days]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        this._historyDays = Number(btn.dataset.days);
        await this._loadHistory(c.entry_id, this._historyDays);
        this._render();
      });
    });
    this.shadowRoot.getElementById("hist-q")?.addEventListener("input", (e) => {
      this._historyQuery = e.target.value;
      this._render();
    });

    // Planner bindings
    if (this._activeTab === "scheduler" && this._draft) {
      this.shadowRoot.querySelectorAll("[data-slot]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.dataset.slot);
          this._draft.slots[i] = !this._draft.slots[i];
          const wins = dazeDeriveWindows(this._draft.slots);
          if (wins[0]) {
            this._draft.hc_start_1 = wins[0].start;
            this._draft.hc_end_1 = wins[0].end;
          }
          if (wins[1]) {
            this._draft.hc_start_2 = wins[1].start;
            this._draft.hc_end_2 = wins[1].end;
          } else {
            this._draft.hc_start_2 = "";
            this._draft.hc_end_2 = "";
          }
          this._render();
        });
      });

      const syncTimesToSlots = () => {
        this._draft.slots = dazeBuildSlots(this._draft.hc_start_1, this._draft.hc_end_1, this._draft.hc_start_2, this._draft.hc_end_2);
        this._render();
      };
      this.shadowRoot.getElementById("pl-s1")?.addEventListener("change", (e) => { this._draft.hc_start_1 = e.target.value; syncTimesToSlots(); });
      this.shadowRoot.getElementById("pl-e1")?.addEventListener("change", (e) => { this._draft.hc_end_1 = e.target.value; syncTimesToSlots(); });
      this.shadowRoot.getElementById("pl-s2")?.addEventListener("change", (e) => { this._draft.hc_start_2 = e.target.value; syncTimesToSlots(); });
      this.shadowRoot.getElementById("pl-e2")?.addEventListener("change", (e) => { this._draft.hc_end_2 = e.target.value; syncTimesToSlots(); });
      this.shadowRoot.getElementById("pl-dep")?.addEventListener("change", (e) => { this._draft.departure_time = e.target.value; });
      this.shadowRoot.getElementById("pl-mode")?.addEventListener("change", (e) => { this._draft.mode = e.target.value; });
      this.shadowRoot.getElementById("pl-kwh")?.addEventListener("input", (e) => { this._draft.target_energy_kwh = Number(e.target.value) || 0; });
      this.shadowRoot.getElementById("pl-hc-a")?.addEventListener("input", (e) => { this._draft.hc_amps = Number(e.target.value) || c.min_amps; });
      this.shadowRoot.getElementById("pl-hp-a")?.addEventListener("input", (e) => { this._draft.hp_fallback_amps = Number(e.target.value) || c.min_amps; });
      this.shadowRoot.getElementById("pl-en")?.addEventListener("change", (e) => { this._draft.enabled = e.target.checked; });
      this.shadowRoot.getElementById("pl-allow-hp")?.addEventListener("change", (e) => { this._draft.allow_hp_fallback = e.target.checked; });
      this.shadowRoot.getElementById("btn-save-plan")?.addEventListener("click", () => this._savePlanner(c, t));
      this.shadowRoot.getElementById("btn-push-daily")?.addEventListener("click", () => this._action(c.entry_id, "apply_daily_schedule", t.pushed));
    }
  }
}

if (!customElements.get("${panelTag}")) {
  customElements.define("${panelTag}", DazeHcPanel);
}
`;

  const iconsJson = JSON.stringify(
    {
      entity: {
        switch: {
          scheduler_enabled: { default: 'mdi:calendar-clock' },
          force_boost: { default: 'mdi:lightning-bolt' },
          allow_hp_fallback: { default: 'mdi:clock-alert-outline' },
        },
        sensor: {
          planner_state: { default: 'mdi:ev-station' },
          next_hc_start: { default: 'mdi:clock-start' },
          target_amps: { default: 'mdi:current-ac' },
          session_kwh: { default: 'mdi:battery-charging' },
          remaining_kwh: { default: 'mdi:battery-arrow-up' },
          estimated_savings_eur: { default: 'mdi:piggy-bank-outline' },
          active_tariff: { default: 'mdi:currency-eur' },
        },
        binary_sensor: {
          charging: { default: 'mdi:ev-plug-type2' },
          paused: { default: 'mdi:pause-circle-outline' },
          hc_active: { default: 'mdi:weather-night' },
          deadline_hp: { default: 'mdi:alert-outline' },
          problem: { default: 'mdi:alert-circle-outline' },
          online: { default: 'mdi:lan-connect' },
        },
      },
    },
    null,
    2,
  );

  return [
    {
      path: `${basePath}/tariff.py`,
      filename: 'tariff.py',
      language: 'python',
      category: 'core',
      description: 'Moteur tarifaire dynamique (Fixe, HP/HC, EDF Tempo 06:00→06:00, .storage)',
      content: tariffPy,
    },
    {
      path: `${basePath}/binary_sensor.py`,
      filename: 'binary_sensor.py',
      language: 'python',
      category: 'platforms',
      description: '6 capteurs binaires natifs (charge, pause, HC active, problème, en ligne)',
      content: binarySensorPy,
    },
    {
      path: `${basePath}/panel.py`,
      filename: 'panel.py',
      language: 'python',
      category: 'core',
      description: 'Panneau latéral, WebSocket multi-bornes (POLICY_CONTROL) et carte Lovelace',
      content: panelPy,
    },
    {
      path: `${basePath}/frontend/${domain}-card.js`,
      filename: `${domain}-card.js`,
      language: 'javascript',
      category: 'frontend',
      description: `Carte Lovelace recto-verso auto-enregistrée custom:${cardTag}`,
      content: cardJs,
    },
    {
      path: `${basePath}/frontend/${domain}-panel.js`,
      filename: `${domain}-panel.js`,
      language: 'javascript',
      category: 'frontend',
      description: 'Interface du panneau latéral dédié dans Home Assistant',
      content: panelJs,
    },
    {
      path: `${basePath}/icons.json`,
      filename: 'icons.json',
      language: 'json',
      category: 'translations',
      description: 'Icônes MDI natives pour toutes les entités de l’intégration',
      content: iconsJson,
    },
  ];
}
