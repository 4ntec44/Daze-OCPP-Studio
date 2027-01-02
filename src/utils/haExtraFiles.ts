import { DazeIntegrationConfig, GeneratedFile } from '../types/config';
import { CARD_I18N_MAP, EXTRA_DIAG_KEYS, EXTRA_PANEL_LOCALES } from './haPanelI18n';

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
    hc_price: float
    hp_price: float
    currency_code: str
    currency_symbol: str
    mode: str
    period: str  # "hc" | "hp" | "fixed" | "external"
    is_off_peak: bool
    tempo_color: str | None
    tempo_tomorrow_color: str | None = None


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
        p_fixed = float(cfg.get("price_fixed", ${config.priceFixed}))
        return TariffResolution(
            price=p_fixed,
            hc_price=p_fixed,
            hp_price=p_fixed,
            currency_code=currency,
            currency_symbol=symbol,
            mode="fixed",
            period="fixed",
            is_off_peak=True,
            tempo_color=None,
        )

    p_hc = float(cfg.get("price_hc", ${config.priceHc}))
    p_hp = float(cfg.get("price_hp", ${config.priceHp}))

    # Vérification capteur tarifaire externe prioritaire
    ext_ent = str(cfg.get("external_tariff_entity", "")).strip()
    is_hc = False
    if ext_ent:
        st = hass.states.get(ext_ent)
        if st and st.state not in ("unknown", "unavailable"):
            is_hc = st.state.strip().lower() in ("on", "true", "hc", "heures creuses", "off_peak")
            if mode == "external":
                price = p_hc if is_hc else p_hp
                return TariffResolution(
                    price=price,
                    hc_price=p_hc,
                    hp_price=p_hp,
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
        tomorrow_ent = str(cfg.get("tempo_tomorrow_color_entity", "${config.tempoTomorrowColorEntity}")).strip()
        day_key = tempo_effective_date(now_dt).isoformat()
        cache: dict[str, str] = hass.data.get(DOMAIN, {}).get("_tempo_cache", {})
        color = cache.get(day_key)
        if color_ent:
            c_state = hass.states.get(color_ent)
            if c_state and c_state.state not in ("unknown", "unavailable"):
                color = normalize_tempo_color(c_state.state) or color
        if not color:
            color = str(cfg.get("tempo_default_color", "${config.tempoDefaultColor}"))

        tomorrow_color = None
        if tomorrow_ent:
            t_state = hass.states.get(tomorrow_ent)
            if t_state and t_state.state not in ("unknown", "unavailable"):
                tomorrow_color = normalize_tempo_color(t_state.state)

        t_hc = float(cfg.get(f"tempo_{color}_hc", p_hc))
        t_hp = float(cfg.get(f"tempo_{color}_hp", p_hp))
        price = t_hc if is_hc else t_hp
        return TariffResolution(
            price=price,
            hc_price=t_hc,
            hp_price=t_hp,
            currency_code=currency,
            currency_symbol=symbol,
            mode="tempo",
            period="hc" if is_hc else "hp",
            is_off_peak=is_hc,
            tempo_color=color,
            tempo_tomorrow_color=tomorrow_color,
        )

    return TariffResolution(
        price=p_hc if is_hc else p_hp,
        hc_price=p_hc,
        hp_price=p_hp,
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
`;

  const panelPy = `"""Enregistrement du panneau latéral 4 onglets et de la carte Lovelace custom:${cardTag}."""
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
PANEL_JS = "${domain}-panel.js"
CARD_JS = "${domain}-card.js"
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
                "price_fixed": float(cfg.get(CONF_PRICE_FIXED, ${config.priceFixed})),
                "tariff_mode": str(cfg.get(CONF_TARIFF_MODE, "${config.tariffMode}")),
                "currency": str(cfg.get("currency", "${config.currency.toLowerCase()}")).upper(),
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
    cfg = {**entry.data, **entry.options}
    tariff_mode = str(cfg.get(CONF_TARIFF_MODE, "${config.tariffMode}"))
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
`;

  const cardJs = `/* Carte Lovelace recto-verso auto-enregistrée : custom:${cardTag} (15 langues) */
const DAZE_CARD_I18N = ${JSON.stringify(CARD_I18N_MAP, null, 2)};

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

  static getStubConfig() {
    return { title: "${config.panelTitle}", cpid: "${config.cpid}" };
  }

  setConfig(cfg) {
    this._config = { ...this._config, ...cfg };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    const now = Date.now();
    if (hass && (!this._lastFetchTs || now - this._lastFetchTs > 15000)) {
      this._lastFetchTs = now;
      hass.callWS({ type: "${domain}/get_state" }).then((res) => {
        const list = res?.chargers || [];
        const match =
          list.find((c) => {
            if (c.cpid !== this._config.cpid) return false;
            if (this._config.connector_id && Number(c.connector_id) !== Number(this._config.connector_id)) return false;
            return true;
          }) || list[0];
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
    const c = this._charger;
    const cpid = c?.cpid || this._config.cpid || "${config.cpid}";
    const d = c?.data || {};
    const status = d.ocpp_status || this._hass.states[c?.entities?.status?.entity_id || ("sensor." + cpid + "_status_connector")]?.state || "—";
    const pEid = c?.entities?.power?.entity_id || ("sensor." + cpid + "_power_active_import");
    const pObj = this._hass.states[pEid];
    const pRaw = Number(pObj?.state ?? 0);
    const pUnit = String(pObj?.attributes?.unit_of_measurement || "").toLowerCase();
    const powerKw = d.power_kw !== undefined ? Number(d.power_kw) : (Number.isFinite(pRaw) ? (pUnit === "w" ? pRaw / 1000 : pUnit === "kw" ? pRaw : pRaw > 50 ? pRaw / 1000 : pRaw) : 0);
    const amps = d.live_amps ?? 0;

    const tempoCol = c?.tariff_mode === "tempo" ? (d.tempo_color || c.tempo_default_color || "blue") : null;
    const tempoPalette = {
      blue: "background:#dbeafe;color:#1d4ed8;",
      white: "background:#f1f5f9;color:#334155;",
      red: "background:#fee2e2;color:#b91c1c;",
    };
    const tempoBadge = tempoCol
      ? \`<span style="display:inline-block;padding:2px 7px;border-radius:5px;font-size:10.5px;font-weight:700;\${tempoPalette[tempoCol] || tempoPalette.blue}">\${dazeCardEsc(t.tempoColors[tempoCol] || tempoCol)}</span>\`
      : "";
    const redBlockBadge = d.red_hp_blocked
      ? \`<span style="display:inline-block;padding:2px 7px;border-radius:5px;font-size:10.5px;font-weight:700;background:#ffe4e6;color:#be123c;">\${dazeCardEsc(t.redHpBlocked)}</span>\`
      : "";

    const cardDir = dazeCardLang(this._hass) === "ar" ? "rtl" : "ltr";
    this.shadowRoot.innerHTML = \`
      <ha-card dir="\${cardDir}" style="padding:16px;font-family:var(--paper-font-body1_-_font-family, system-ui, sans-serif);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;">
          <div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span style="font-weight:700;font-size:15px;">\${dazeCardEsc(this._config.title)}</span>
              \${tempoBadge}
              \${redBlockBadge}
            </div>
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
              <button id="btn-start" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;background:#0f766e;color:#fff;border:none;border-radius:8px;padding:8px;font-size:12px;font-weight:600;cursor:pointer;"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg><span>\${t.start}</span></button>
              <button id="btn-pause" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;background:var(--secondary-background-color,#f1f5f9);color:inherit;border:none;border-radius:8px;padding:8px;font-size:12px;font-weight:600;cursor:pointer;"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg><span>\${t.pause}</span></button>
              <button id="btn-stop" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;background:var(--secondary-background-color,#f1f5f9);color:inherit;border:none;border-radius:8px;padding:8px;font-size:12px;font-weight:600;cursor:pointer;"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"></rect></svg><span>\${t.stop}</span></button>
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
if (!window.customCards.some((c) => c.type === "${cardTag}")) {
  window.customCards.push({
    type: "${cardTag}",
    name: "${config.panelTitle}",
    description: "Daze OCPP Studio double-sided card (15 languages).",
    preview: true,
  });
}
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
    pauseHc: "Pause",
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
    fleetTitle: "Flotte",
    fleetTotal: "Total flotte",
    plannerEyebrow: "Simulation locale · Tarifs TTC éditables · Profil OCPP SetChargingProfile",
    plannerTitle: "Planificateur Heures Creuses et simulateur de charge",
    plannerDesc: "Définissez vos créneaux Heures Creuses et simulez une session de recharge. Enregistrez ensuite les horaires, tarifs et intensités directement dans Home Assistant.",
    kpiEnergyTitle: "Énergie à prélever (pertes incl.)",
    kpiBatterySub: "batterie",
    kpiDurationTitle: "Durée estimée de charge",
    kpiHcPowerSub: "en HC",
    kpiCostTitle: "Coût estimé planifié",
    kpiCostSubPrefix: "vs",
    kpiCostSubSuffix: "en HP immédiate",
    kpiSavingsTitle: "Économie par session",
    kpiSavingsSub: "% d’écart tarifaire",
    sec01Title: "01. Frise interactive 24 heures (cliquer-glisser pour modifier les HC)",
    hcWindowLabel: "h en Heures Creuses",
    noHcWindow: "Aucun créneau HC",
    tariffRowHint: "Tarif (cliquer ou glisser : vert = HC, gris = HP)",
    simRowHint: "Plan de charge simulé (présence",
    legendHc: "Créneau HC",
    legendChargeHc: "Charge HC",
    legendFallbackHp: "Secours HP",
    legendWait: "Attente / HP",
    statusShortfall: "Manque",
    statusBefore: "avant",
    statusUseDeadline: "(passer en « HC + départ assuré »)",
    statusReached: "Cible atteinte · Charge de",
    statusTo: "à",
    statusNoCharge: "Aucune charge nécessaire pour cet écart de SoC",
    statusPaused: "Mode Arrêt (0 A) · Estimation KPI basée sur vos plages HC",
    sec02Title: "02. Véhicule, ampérages et tarifs",
    batCap: "Capacité batterie véhicule",
    socCur: "Batterie actuelle",
    socTarget: "Batterie cible",
    hcAmps: "Intensité HC",
    hpAmps: "Intensité secours HP",
    plugIn: "Branchement",
    departure: "Départ",
    priceHc: "Tarif HC",
    priceHp: "Tarif HP",
    hc1: "Plage HC 1 (principale)",
    hc2: "Plage HC 2 (optionnelle)",
    chargeMode: "Mode de charge",
    targetKwh: "Énergie cible HA (kWh)",
    enabled: "Planificateur actif",
    allowHp: "Autoriser complément HP avant départ",
    save: "Enregistrer dans Home Assistant",
    saved: "Planification enregistrée et appliquée.",
    pushDaily: "Envoyer TxDefaultProfile 24h",
    pushed: "Profil quotidien TxDefaultProfile envoyé à la borne.",
    payloadTitle: "Aperçu payload OCPP 1.6 (ocpp.set_charge_rate)",
    payloadSub: "Envoyé à lbbrhzn/ocpp pour appliquer vos fenêtres HC sur la borne",
    payloadFoot: "Unités : startPeriod en secondes depuis 00:00, limit en A",
    copyJson: "Copier JSON",
    copied: "Copié !",
    diagTitle: "Diagnostiques OCPP",
    diagEntities: "Entités lbbrhzn/ocpp observées",
    diagConfig: "Paramètres de pilotage",
    forceRefresh: "Réévaluer maintenant",
    modes: { hc_only: "HC uniquement", hc_deadline: "HC + départ assuré", immediate: "Immédiate", paused: "Arrêt" },
    modeDescs: {
      hc_only: "Ne charge jamais en Heures Pleines",
      hc_deadline: "Complète en HP juste avant le départ si besoin",
      immediate: "Charge dès le branchement sans attendre",
      paused: "Planificateur suspendu (0 A)",
    },
    errAction: "Action refusée ou erreur WebSocket.",
    offPeakHours: "h HC / 24h",
    presetCustom: "Personnalisé",
    slotAbsent: "véhicule absent",
    slotWait: "branché en attente (0 A)",
    slotHc: "charge HC",
    slotHp: "charge secours HP",
    tempoDayLabel: "Jour Tempo (06h→06h)",
    tempoTomorrowLabel: "Demain",
    tempoColors: { blue: "Bleu", white: "Blanc", red: "Rouge" },
    tempoSimHint: "Simuler la couleur Tempo :",
    allowRedHp: "Autoriser HP les jours Rouges",
    redHpBlockedNotice: "HP bloquées (sécurité Tempo Rouge)",
    redHpBlockedBanner: "Jour Tempo Rouge : Heures Pleines bloquées par sécurité.",
    redHpUnlockedBanner: "Jour Tempo Rouge : dérogation HP activée.",
    unlockRedHp: "Débloquer HP",
    lockRedHp: "Rebloquer HP",
    blockedRedHpSlot: "HP bloquée (Tempo Rouge)",
    blockedRedHpLegend: "HP Rouge bloquées",
    tempoShortfallTip: "(HP Rouge bloquées · débloquer si besoin)",
    simTitle: "Simulateur de recharge",
    simSubtitle: "Estimez la durée et le coût de recharge sur une ou plusieurs bornes selon vos tarifs.",
    allChargers: "Tout le parc",
    activeCharger: "Borne active",
    fleetSimTitle: "Simulation multi-bornes",
    achievedLevel: "Niveau atteint",
    targetShort: "cible",
    efficiencyLabel: "Rendement charge",
    effNone: "Valeur initiale (hors historique réel Home Assistant)",
    effBased: "Estimé sur",
    effSessions: "session",
    effAvg: "moy.",
    fixedTariff: "Fixe",
    simulatedTariffs: "Tarifs simulés",
    fixedPriceLbl: "Prix fixe",
    monoLabel: "Mono",
    triLabel: "Tri",
    voltageLbl: "Tension (V)",
    supplyLbl: "Installation",
    optionalLbl: "optionnel",
    requiredLbl: "assuré",
    hintPaused: "En pause (0 A) — réglages de charge figés",
    hintImmediate: "Charge immédiate dès le branchement",
    hintHcOnly: "HC uniquement — secours HP désactivé",
    hintHcDeadline: "HC prioritaires — secours HP prêt avant le départ",
    estEnd: "Fin estimée",
    statusPausedShort: "Charge en pause (0 A) · Aucune énergie délivrée",
    colCharger: "Borne",
    colPower: "Puissance",
    colBattery: "Batterie",
    colDuration: "Durée",
    colCost: "Coût",
    colStatus: "Statut",
    targetOkShort: "Cible atteinte",
    vehicleChargerTitle: "Véhicule & borne",
    timelineShortTitle: "Frise interactive 24 h (cliquer-glisser pour les HC)",
    touLabel: "HP / HC",
    tempoLabel: "EDF Tempo",
    presetFixed: "Tarif fixe",
    presetHcNuit: "EDF HC Nuit (22h–06h)",
    presetHcMeri: "HC Méridiennes + Nuit",
    presetTempo: "EDF Tempo (22h–06h)",
    simFleetNote: "Total du parc simulé",
    vsHpShort: "vs HP :",
    kpiSavingsShort: "Économie estimée",
    kpiDurationShort: "Durée estimée",
    kpiEnergyShort: "Énergie à prélever",
    kpiCostShort: "Coût estimé planifié",
    tempoRangeHint: "Tempo (06h → 06h) :",
    modeHcOnlyShort: "Charge en HC uniquement",
    modeHcDeadlineShort: "Secours HP si besoin",
    modeImmediateShort: "Dès le branchement",
    modePausedShort: "Charge suspendue (0 A)",
    modePausedTitle: "En pause (0 A)",
    haSaveGroup: "Configuration Home Assistant",
  },
  en: {
    overview: "Overview", history: "History", planner: "Planner", diagnostics: "Diagnostics",
    refresh: "Refresh", session: "Session", target: "Setpoint", savings: "Savings",
    start: "Start", resume: "Resume", pauseHc: "Pause", stop: "Stop",
    clearProfile: "Clear OCPP profile", powerCurve: "Power curve (30 min)", current: "current",
    phase: "Phase", active: "Active", notWired: "Not wired", nextHc: "Next off-peak", tariff: "Rate",
    empty: "No Daze OCPP charger configured.", waiting: "Idle", daysSuffix: "d",
    filterPlaceholder: "Filter (date, mode)…", sessionsCount: "Sessions", totalEnergy: "Total energy",
    estimatedCost: "Estimated cost", noSessions: "No completed sessions recorded for this period.",
    date: "Date", window: "Time window", mode: "Mode", duration: "Duration", energy: "Energy",
    fleetTitle: "Fleet", fleetTotal: "Fleet total",
    plannerEyebrow: "Local simulation · Editable rates · OCPP SetChargingProfile",
    plannerTitle: "Off-peak Planner & Charge Simulator",
    plannerDesc: "Define your off-peak slots and simulate a session, then save schedules, tariffs and amps directly to Home Assistant.",
    kpiEnergyTitle: "Grid energy needed (incl. losses)", kpiBatterySub: "battery",
    kpiDurationTitle: "Estimated charge time", kpiHcPowerSub: "off-peak",
    kpiCostTitle: "Planned estimated cost", kpiCostSubPrefix: "vs", kpiCostSubSuffix: "immediate peak",
    kpiSavingsTitle: "Savings per session", kpiSavingsSub: "% tariff gap",
    sec01Title: "01. 24h interactive timeline (click & drag to edit off-peak)",
    hcWindowLabel: "h off-peak", noHcWindow: "No off-peak window",
    tariffRowHint: "Tariff (click or drag: teal = off-peak, gray = peak)",
    simRowHint: "Simulated charge plan (plugged",
    legendHc: "Off-peak slot", legendChargeHc: "Off-peak charge", legendFallbackHp: "Peak fallback", legendWait: "Waiting / Peak",
    statusShortfall: "Shortfall", statusBefore: "before", statusUseDeadline: "(switch to Off-peak + deadline)",
    statusReached: "Target reached · Charging", statusTo: "to", statusNoCharge: "No charge needed for this SoC delta",
    statusPaused: "Paused mode (0 A) · KPI estimate based on off-peak slots",
    sec02Title: "02. Vehicle, amperage & tariffs",
    batCap: "Vehicle battery capacity", socCur: "Current battery", socTarget: "Target battery",
    hcAmps: "Off-peak current", hpAmps: "Peak fallback current",
    plugIn: "Plug-in", departure: "Departure", priceHc: "Off-peak rate", priceHp: "Peak rate",
    hc1: "Off-peak window 1 (main)", hc2: "Off-peak window 2 (optional)",
    chargeMode: "Charge mode", targetKwh: "HA target energy (kWh)",
    enabled: "Scheduler enabled", allowHp: "Allow peak fallback before departure",
    save: "Save to Home Assistant", saved: "Schedule saved and applied.",
    pushDaily: "Send 24h TxDefaultProfile", pushed: "Daily TxDefaultProfile sent to charger.",
    payloadTitle: "OCPP 1.6 payload preview (ocpp.set_charge_rate)",
    payloadSub: "Sent to lbbrhzn/ocpp to enforce off-peak windows",
    payloadFoot: "Units: startPeriod in seconds from 00:00, limit in A",
    copyJson: "Copy JSON", copied: "Copied!",
    diagTitle: "OCPP Diagnostics", diagEntities: "Observed lbbrhzn/ocpp entities", diagConfig: "Control parameters",
    forceRefresh: "Re-evaluate now",
    modes: { hc_only: "Off-peak only", hc_deadline: "Off-peak + deadline", immediate: "Immediate", paused: "Paused" },
    modeDescs: {
      hc_only: "Never charges during peak hours",
      hc_deadline: "Tops up on peak right before departure if needed",
      immediate: "Starts charging immediately upon plug-in",
      paused: "Scheduler suspended (0 A)",
    },
    errAction: "Action denied or WebSocket error.", offPeakHours: "h off-peak / 24h",
    presetCustom: "Custom", slotAbsent: "vehicle absent", slotWait: "plugged waiting (0 A)",
    slotHc: "off-peak charge", slotHp: "peak fallback charge",
    tempoDayLabel: "Tempo day (06h→06h)", tempoTomorrowLabel: "Tomorrow",
    tempoColors: { blue: "Blue", white: "White", red: "Red" },
    tempoSimHint: "Simulate Tempo color:", allowRedHp: "Allow peak on Red days",
    redHpBlockedNotice: "Peak blocked (Tempo Red safety)",
    redHpBlockedBanner: "Tempo Red day: Peak hours blocked by default.",
    redHpUnlockedBanner: "Tempo Red day: Peak override active.",
    unlockRedHp: "Unlock Peak", lockRedHp: "Lock Peak",
    blockedRedHpSlot: "Peak blocked (Tempo Red)", blockedRedHpLegend: "Red Peak blocked",
    tempoShortfallTip: "(Red Peak blocked · unlock if needed)",
    simTitle: "Charging simulator",
    simSubtitle: "Estimate charge duration and cost across one or more chargers based on your tariffs.",
    allChargers: "All chargers", activeCharger: "Active charger", fleetSimTitle: "Multi-charger simulation",
    achievedLevel: "Level reached", targetShort: "target", efficiencyLabel: "Charging efficiency",
    effNone: "Initial value (no recorded HA history yet)", effBased: "Estimated on", effSessions: "session", effAvg: "avg.",
    fixedTariff: "Fixed", simulatedTariffs: "Simulated rates", fixedPriceLbl: "Fixed price",
    monoLabel: "1-phase", triLabel: "3-phase", voltageLbl: "Voltage (V)", supplyLbl: "Supply",
    optionalLbl: "optional", requiredLbl: "assured",
    hintPaused: "Paused (0 A) — charge settings locked", hintImmediate: "Immediate charge on plug-in",
    hintHcOnly: "Off-peak only — peak fallback disabled", hintHcDeadline: "Off-peak first — peak fallback before departure",
    estEnd: "Est. end", statusPausedShort: "Charging paused (0 A) · No energy delivered",
    colCharger: "Charger", colPower: "Power", colBattery: "Battery", colDuration: "Duration", colCost: "Cost", colStatus: "Status",
    targetOkShort: "Target reached", vehicleChargerTitle: "Vehicle & charger",
    timelineShortTitle: "Interactive 24h timeline (click-drag for off-peak)",
    touLabel: "Peak / Off-peak", tempoLabel: "EDF Tempo", presetFixed: "Fixed rate",
    presetHcNuit: "EDF Night Off-peak (22h–06h)", presetHcMeri: "Midday + Night Off-peak", presetTempo: "EDF Tempo (22h–06h)",
    simFleetNote: "Simulated fleet total", vsHpShort: "vs Peak:",
    kpiSavingsShort: "Estimated savings", kpiDurationShort: "Estimated duration", kpiEnergyShort: "Grid energy", kpiCostShort: "Planned cost",
    tempoRangeHint: "Tempo (06h → 06h):",
    modeHcOnlyShort: "Off-peak only", modeHcDeadlineShort: "Peak fallback if needed", modeImmediateShort: "On plug-in",
    modePausedShort: "Charging suspended (0 A)", modePausedTitle: "Paused (0 A)",
    haSaveGroup: "Home Assistant settings",
  },
  es: {
    overview: "Resumen", history: "Historial", planner: "Planificador", diagnostics: "Diagnósticos",
    refresh: "Actualizar", session: "Sesión", target: "Consigna", savings: "Ahorro",
    start: "Iniciar", resume: "Reanudar", pauseHc: "Pausa", stop: "Detener", clearProfile: "Limpiar perfil OCPP",
    powerCurve: "Curva de potencia (30 min)", current: "actual", phase: "Fase", active: "Activa", notWired: "Sin cable",
    nextHc: "Próximo valle", tariff: "Tarifa", empty: "No hay cargador Daze OCPP configurado.", waiting: "En espera",
    daysSuffix: "d", filterPlaceholder: "Filtrar…", sessionsCount: "Sesiones", totalEnergy: "Energía total", estimatedCost: "Coste est.",
    noSessions: "No hay sesiones registradas en este periodo.", date: "Fecha", window: "Franja", mode: "Modo", duration: "Duración", energy: "Energía",
    fleetTitle: "Flota", fleetTotal: "Total flota",
    plannerEyebrow: "Simulación local · Tarifas editables · Perfil OCPP",
    plannerTitle: "Planificador Horas Valle y simulador",
    plannerDesc: "Defina sus bloques valle, simule la carga y guarde en Home Assistant.",
    kpiEnergyTitle: "Energía de red necesaria", kpiBatterySub: "batería",
    kpiDurationTitle: "Duración estimada", kpiHcPowerSub: "en valle",
    kpiCostTitle: "Coste estimado", kpiCostSubPrefix: "vs", kpiCostSubSuffix: "en punta",
    kpiSavingsTitle: "Ahorro por sesión", kpiSavingsSub: "% diferencia",
    sec01Title: "01. Franja interactiva 24h (clic y arrastrar)",
    hcWindowLabel: "h valle", noHcWindow: "Sin franja valle",
    tariffRowHint: "Tarifa (verde = valle, gris = punta)", simRowHint: "Plan simulado (presencia",
    legendHc: "Bloque valle", legendChargeHc: "Carga valle", legendFallbackHp: "Respaldo punta", legendWait: "Espera / Punta",
    statusShortfall: "Faltan", statusBefore: "antes de", statusUseDeadline: "(usar Valle + salida)",
    statusReached: "Objetivo alcanzado · Carga de", statusTo: "a", statusNoCharge: "Sin carga necesaria",
    statusPaused: "Modo Pausa (0 A) · Estimación basada en horas valle",
    sec02Title: "02. Vehículo, amperios y tarifas",
    batCap: "Capacidad batería", socCur: "Batería actual", socTarget: "Batería objetivo",
    hcAmps: "Corriente valle", hpAmps: "Respaldo punta",
    plugIn: "Conexión", departure: "Salida", priceHc: "Tarifa valle", priceHp: "Tarifa punta",
    hc1: "Franja valle 1", hc2: "Franja valle 2 (opcional)", chargeMode: "Modo de carga", targetKwh: "Energía objetivo HA (kWh)",
    enabled: "Planificador activo", allowHp: "Permitir punta antes de salir", save: "Guardar en Home Assistant", saved: "Planificación guardada.",
    pushDaily: "Enviar TxDefaultProfile 24h", pushed: "Perfil diario enviado.",
    payloadTitle: "Vista previa payload OCPP 1.6", payloadSub: "Enviado a lbbrhzn/ocpp", payloadFoot: "Unidades: startPeriod en s desde 00:00, limit en A",
    copyJson: "Copiar JSON", copied: "Copiado",
    diagTitle: "Diagnósticos OCPP", diagEntities: "Entidades lbbrhzn/ocpp", diagConfig: "Parámetros", forceRefresh: "Reevaluar",
    modes: { hc_only: "Solo valle", hc_deadline: "Valle + salida", immediate: "Inmediata", paused: "Pausa" },
    modeDescs: { hc_only: "Nunca carga en punta", hc_deadline: "Completa en punta antes de salir", immediate: "Carga inmediata", paused: "En pausa (0 A)" },
    errAction: "Acción rechazada.", offPeakHours: "h valle / 24h", presetCustom: "Personalizado",
    slotAbsent: "ausente", slotWait: "en espera (0 A)", slotHc: "carga valle", slotHp: "respaldo punta",
    tempoDayLabel: "Día Tempo (06h→06h)", tempoTomorrowLabel: "Mañana",
    tempoColors: { blue: "Azul", white: "Blanco", red: "Rojo" },
    tempoSimHint: "Simular color Tempo:", allowRedHp: "Permitir punta días Rojos",
    redHpBlockedNotice: "Punta bloqueada (seguridad Tempo Rojo)",
    redHpBlockedBanner: "Día Tempo Rojo: horas punta bloqueadas por defecto.",
    redHpUnlockedBanner: "Día Tempo Rojo: exención punta activa.",
    unlockRedHp: "Desbloquear punta", lockRedHp: "Bloquear punta",
    blockedRedHpSlot: "Punta bloqueada (Tempo Rojo)", blockedRedHpLegend: "Punta Roja bloqueada",
    tempoShortfallTip: "(Punta Roja bloqueada)",
    simTitle: "Simulador de carga", simSubtitle: "Estime duración y coste en uno o varios cargadores.",
    allChargers: "Toda la flota", activeCharger: "Cargador activo", fleetSimTitle: "Simulación multi-cargador",
    achievedLevel: "Nivel alcanzado", targetShort: "objetivo", efficiencyLabel: "Eficiencia de carga",
    effNone: "Valor inicial (sin historial real)", effBased: "Estimado en", effSessions: "sesión", effAvg: "med.",
    fixedTariff: "Fija", simulatedTariffs: "Tarifas simuladas", fixedPriceLbl: "Precio fijo",
    monoLabel: "Mono", triLabel: "Tri", voltageLbl: "Tensión (V)", supplyLbl: "Instalación",
    optionalLbl: "opcional", requiredLbl: "asegurado",
    hintPaused: "En pausa (0 A) — ajustes bloqueados", hintImmediate: "Carga inmediata al conectar",
    hintHcOnly: "Solo valle — respaldo punta desactivado", hintHcDeadline: "Valle prioritario — respaldo antes de salir",
    estEnd: "Fin est.", statusPausedShort: "Carga en pausa (0 A) · Sin energía",
    colCharger: "Cargador", colPower: "Potencia", colBattery: "Batería", colDuration: "Duración", colCost: "Coste", colStatus: "Estado",
    targetOkShort: "Objetivo alcanzado", vehicleChargerTitle: "Vehículo y cargador",
    timelineShortTitle: "Franja interactiva 24 h (clic-arrastrar para valle)",
    touLabel: "Punta / Valle", tempoLabel: "EDF Tempo", presetFixed: "Tarifa fija",
    presetHcNuit: "EDF Valle Noche (22h–06h)", presetHcMeri: "Valle Mediodía + Noche", presetTempo: "EDF Tempo (22h–06h)",
    simFleetNote: "Total de flota simulada", vsHpShort: "vs Punta:",
    kpiSavingsShort: "Ahorro estimado", kpiDurationShort: "Duración estimada", kpiEnergyShort: "Energía de red", kpiCostShort: "Coste planificado",
    tempoRangeHint: "Tempo (06h → 06h):",
    modeHcOnlyShort: "Solo horas valle", modeHcDeadlineShort: "Respaldo punta si hace falta", modeImmediateShort: "Al conectar",
    modePausedShort: "Carga suspendida (0 A)", modePausedTitle: "En pausa (0 A)",
    haSaveGroup: "Configuración Home Assistant",
  },
  it: {
    overview: "Panoramica", history: "Cronologia", planner: "Pianificatore", diagnostics: "Diagnostica",
    refresh: "Aggiorna", session: "Sessione", target: "Setpoint", savings: "Risparmio",
    start: "Avvia", resume: "Riprendi", pauseHc: "Pausa", stop: "Ferma", clearProfile: "Azzera profilo OCPP",
    powerCurve: "Curva potenza (30 min)", current: "attuale", phase: "Fase", active: "Attiva", notWired: "Non cablata",
    nextHc: "Prossima F2/F3", tariff: "Tariffa", empty: "Nessuna wallbox Daze OCPP configurata.", waiting: "In attesa",
    daysSuffix: "gg", filterPlaceholder: "Filtra…", sessionsCount: "Sessioni", totalEnergy: "Energia totale", estimatedCost: "Costo st.",
    noSessions: "Nessuna sessione registrata in questo periodo.", date: "Data", window: "Fascia", mode: "Modalità", duration: "Durata", energy: "Energia",
    fleetTitle: "Flotta", fleetTotal: "Totale flotta",
    plannerEyebrow: "Simulazione locale · Tariffe modificabili · Profilo OCPP",
    plannerTitle: "Pianificatore Fasce e Simulatore", plannerDesc: "Imposta le fasce orarie, simula la ricarica e salva in Home Assistant.",
    kpiEnergyTitle: "Energia da prelevare", kpiBatterySub: "batteria", kpiDurationTitle: "Durata stimata", kpiHcPowerSub: "in fascia ridotta",
    kpiCostTitle: "Costo stimato", kpiCostSubPrefix: "vs", kpiCostSubSuffix: "fascia piena",
    kpiSavingsTitle: "Risparmio / sessione", kpiSavingsSub: "% differenza",
    sec01Title: "01. Sequenza 24h interattiva (clic e trascina)",
    hcWindowLabel: "h ridotte", noHcWindow: "Nessuna fascia",
    tariffRowHint: "Tariffa (verde = ridotta, grigio = piena)", simRowHint: "Piano simulato (presenza",
    legendHc: "Fascia ridotta", legendChargeHc: "Ricarica ridotta", legendFallbackHp: "Riserva piena", legendWait: "Attesa / Piena",
    statusShortfall: "Mancano", statusBefore: "prima delle", statusUseDeadline: "(usa Ridotta + partenza)",
    statusReached: "Obiettivo raggiunto · Ricarica", statusTo: "a", statusNoCharge: "Nessuna ricarica necessaria",
    statusPaused: "Modalità Pausa (0 A) · Stima basata sulle fasce ridotte",
    sec02Title: "02. Veicolo, amperaggio e tariffe",
    batCap: "Capacità batteria", socCur: "Batteria attuale", socTarget: "Batteria target",
    hcAmps: "Corrente ridotta", hpAmps: "Riserva piena",
    plugIn: "Collegamento", departure: "Partenza", priceHc: "Tariffa ridotta", priceHp: "Tariffa piena",
    hc1: "Fascia ridotta 1", hc2: "Fascia ridotta 2 (opzionale)", chargeMode: "Modalità", targetKwh: "Energia target HA (kWh)",
    enabled: "Attivo", allowHp: "Consenti fascia piena prima della partenza", save: "Salva in Home Assistant", saved: "Pianificazione salvata.",
    pushDaily: "Invia TxDefaultProfile 24h", pushed: "Profilo giornaliero inviato.",
    payloadTitle: "Anteprima payload OCPP 1.6", payloadSub: "Inviato a lbbrhzn/ocpp", payloadFoot: "Unità: startPeriod in s da 00:00, limit in A",
    copyJson: "Copia JSON", copied: "Copiato!",
    diagTitle: "Diagnostica OCPP", diagEntities: "Entità lbbrhzn/ocpp", diagConfig: "Parametri", forceRefresh: "Rivaluta",
    modes: { hc_only: "Solo ridotta", hc_deadline: "Ridotta + partenza", immediate: "Immediata", paused: "Pausa" },
    modeDescs: { hc_only: "Mai in fascia piena", hc_deadline: "Completa prima della partenza", immediate: "Avvio immediato", paused: "Sospeso (0 A)" },
    errAction: "Azione rifiutata.", offPeakHours: "h ridotte / 24h", presetCustom: "Personalizzato",
    slotAbsent: "assente", slotWait: "in attesa (0 A)", slotHc: "ricarica ridotta", slotHp: "riserva piena",
    tempoDayLabel: "Giorno Tempo (06→06)", tempoTomorrowLabel: "Domani",
    tempoColors: { blue: "Blu", white: "Bianco", red: "Rosso" },
    tempoSimHint: "Simula colore Tempo:", allowRedHp: "Consenti fascia piena giorni Rossi",
    redHpBlockedNotice: "Fascia piena bloccata (Tempo Rosso)",
    redHpBlockedBanner: "Giorno Tempo Rosso: fascia piena bloccata per sicurezza.",
    redHpUnlockedBanner: "Giorno Tempo Rosso: deroga fascia piena attiva.",
    unlockRedHp: "Sblocca piena", lockRedHp: "Blocca piena",
    blockedRedHpSlot: "Piena bloccata (Tempo Rosso)", blockedRedHpLegend: "Piena Rossa bloccata",
    tempoShortfallTip: "(Piena Rossa bloccata)",
    simTitle: "Simulatore di ricarica", simSubtitle: "Stima durata e costo su una o più wallbox.",
    allChargers: "Tutta la flotta", activeCharger: "Wallbox attiva", fleetSimTitle: "Simulazione multi-wallbox",
    achievedLevel: "Livello raggiunto", targetShort: "target", efficiencyLabel: "Efficienza ricarica",
    effNone: "Valore iniziale (nessuna cronologia HA)", effBased: "Stimato su", effSessions: "sessione", effAvg: "media",
    fixedTariff: "Fissa", simulatedTariffs: "Tariffe simulate", fixedPriceLbl: "Prezzo fisso",
    monoLabel: "Mono", triLabel: "Tri", voltageLbl: "Tensione (V)", supplyLbl: "Impianto",
    optionalLbl: "opzionale", requiredLbl: "garantito",
    hintPaused: "In pausa (0 A) — impostazioni bloccate", hintImmediate: "Ricarica immediata al collegamento",
    hintHcOnly: "Solo fascia ridotta — riserva piena spenta", hintHcDeadline: "Ridotta prioritaria — riserva prima della partenza",
    estEnd: "Fine st.", statusPausedShort: "Ricarica in pausa (0 A) · Nessuna energia",
    colCharger: "Wallbox", colPower: "Potenza", colBattery: "Batteria", colDuration: "Durata", colCost: "Costo", colStatus: "Stato",
    targetOkShort: "Target raggiunto", vehicleChargerTitle: "Veicolo e wallbox",
    timelineShortTitle: "Sequenza interattiva 24 h (clic-trascina per fasce)",
    touLabel: "Piena / Ridotta", tempoLabel: "EDF Tempo", presetFixed: "Tariffa fissa",
    presetHcNuit: "EDF Notte (22h–06h)", presetHcMeri: "Diurna + Notte", presetTempo: "EDF Tempo (22h–06h)",
    simFleetNote: "Totale flotta simulata", vsHpShort: "vs Piena:",
    kpiSavingsShort: "Risparmio stimato", kpiDurationShort: "Durata stimata", kpiEnergyShort: "Energia rete", kpiCostShort: "Costo pianificato",
    tempoRangeHint: "Tempo (06h → 06h):",
    modeHcOnlyShort: "Solo fascia ridotta", modeHcDeadlineShort: "Riserva piena se serve", modeImmediateShort: "Al collegamento",
    modePausedShort: "Ricarica sospesa (0 A)", modePausedTitle: "In pausa (0 A)",
    haSaveGroup: "Configurazione Home Assistant",
  },
  ja: {
    overview: "概要", history: "履歴", planner: "プランナー", diagnostics: "診断",
    refresh: "更新", session: "セッション", target: "設定値", savings: "節約額",
    start: "開始", resume: "再開", pauseHc: "一時停止", stop: "停止", clearProfile: "プロファイル消去",
    powerCurve: "電力カーブ (30分)", current: "現在", phase: "相", active: "有効", notWired: "未接続",
    nextHc: "次回割引", tariff: "単価", empty: "Daze OCPP 充電器が未設定です。", waiting: "待機中",
    daysSuffix: "日", filterPlaceholder: "絞り込み…", sessionsCount: "回数", totalEnergy: "合計電力量", estimatedCost: "推定費用",
    noSessions: "この期間の記録はありません。", date: "日付", window: "時間帯", mode: "モード", duration: "時間", energy: "電力量",
    fleetTitle: "充電器", fleetTotal: "合計",
    plannerEyebrow: "ローカルシミュレーション · OCPP プロファイル",
    plannerTitle: "夜間割引プランナー＆シミュレーター", plannerDesc: "割引時間帯を設定し、充電をシミュレートして保存します。",
    kpiEnergyTitle: "必要電力量", kpiBatterySub: "バッテリー", kpiDurationTitle: "推定時間", kpiHcPowerSub: "割引時",
    kpiCostTitle: "推定コスト", kpiCostSubPrefix: "対", kpiCostSubSuffix: "通常時",
    kpiSavingsTitle: "節約額", kpiSavingsSub: "% 割引差",
    sec01Title: "01. 24時間タイムライン", hcWindowLabel: "時間割引", noHcWindow: "割引枠なし",
    tariffRowHint: "料金枠（緑=割引、灰=通常）", simRowHint: "充電計画（接続",
    legendHc: "割引枠", legendChargeHc: "割引充電", legendFallbackHp: "通常補充電", legendWait: "待機",
    statusShortfall: "不足", statusBefore: "出発前", statusUseDeadline: "(夜間＋出発保証を使用)",
    statusReached: "目標達成", statusTo: "〜", statusNoCharge: "充電不要",
    statusPaused: "停止モード (0 A) · 割引時間帯に基づく概算",
    sec02Title: "02. 車両・電流・単価", batCap: "電池容量", socCur: "現在のバッテリー", socTarget: "目標バッテリー",
    hcAmps: "割引電流", hpAmps: "通常補助電流", plugIn: "接続時刻", departure: "出発時刻",
    priceHc: "割引単価", priceHp: "通常単価", hc1: "割引時間帯 1", hc2: "割引時間帯 2",
    chargeMode: "充電モード", targetKwh: "目標電力量 HA (kWh)", enabled: "有効",
    allowHp: "出発前の通常補充電を許可", save: "Home Assistant に保存", saved: "保存しました。",
    pushDaily: "24時間 TxDefaultProfile を送信", pushed: "送信しました。",
    payloadTitle: "OCPP 1.6 ペイロード", payloadSub: "lbbrhzn/ocpp へ送信", payloadFoot: "単位: startPeriod (秒), limit (A)",
    copyJson: "JSON コピー", copied: "コピー済",
    diagTitle: "OCPP 診断", diagEntities: "lbbrhzn/ocpp エンティティ", diagConfig: "制御設定", forceRefresh: "再評価",
    modes: { hc_only: "夜間のみ", hc_deadline: "夜間＋出発保証", immediate: "即時", paused: "停止" },
    modeDescs: { hc_only: "通常時間帯は充電しない", hc_deadline: "不足分を出発前に補充電", immediate: "接続直後に開始", paused: "停止中 (0 A)" },
    errAction: "操作に失敗しました。", offPeakHours: "時間 / 24h", presetCustom: "カスタム",
    slotAbsent: "未接続", slotWait: "待機 (0 A)", slotHc: "割引充電", slotHp: "通常補充電",
    tempoDayLabel: "Tempo 日 (06→06)", tempoTomorrowLabel: "翌日",
    tempoColors: { blue: "青", white: "白", red: "赤" },
    tempoSimHint: "Tempo 色を模擬:", allowRedHp: "赤日のピーク充電を許可",
    redHpBlockedNotice: "ピーク停止中 (Tempo 赤)",
    redHpBlockedBanner: "Tempo 赤日：安全のためピーク時間帯は停止中です。",
    redHpUnlockedBanner: "Tempo 赤日：ピーク充電が許可されています。",
    unlockRedHp: "ピーク許可", lockRedHp: "ピーク停止",
    blockedRedHpSlot: "ピーク停止 (Tempo 赤)", blockedRedHpLegend: "赤ピーク停止",
    tempoShortfallTip: "(赤ピーク停止中)",
    simTitle: "充電シミュレーター", simSubtitle: "1台または複数台の充電器で時間と費用を試算します。",
    allChargers: "全充電器", activeCharger: "選択中の充電器", fleetSimTitle: "複数台シミュレーション",
    achievedLevel: "到達レベル", targetShort: "目標", efficiencyLabel: "充電効率",
    effNone: "初期値（HA履歴なし）", effBased: "算出元", effSessions: "回", effAvg: "平均",
    fixedTariff: "固定", simulatedTariffs: "試算単価", fixedPriceLbl: "固定単価",
    monoLabel: "単相", triLabel: "三相", voltageLbl: "電圧 (V)", supplyLbl: "電源",
    optionalLbl: "任意", requiredLbl: "保証",
    hintPaused: "一時停止 (0 A) — 設定固定", hintImmediate: "接続後すぐ充電開始",
    hintHcOnly: "割引時間のみ — 通常補充電無効", hintHcDeadline: "割引優先 — 出発前に補充電",
    estEnd: "完了予定", statusPausedShort: "一時停止中 (0 A) · 給電なし",
    colCharger: "充電器", colPower: "出力", colBattery: "電池", colDuration: "時間", colCost: "費用", colStatus: "状態",
    targetOkShort: "目標達成", vehicleChargerTitle: "車両・充電器",
    timelineShortTitle: "24時間タイムライン（ドラッグ編集）",
    touLabel: "通常 / 割引", tempoLabel: "EDF Tempo", presetFixed: "固定単価",
    presetHcNuit: "夜間割引 (22h–06h)", presetHcMeri: "昼間＋夜間割引", presetTempo: "EDF Tempo (22h–06h)",
    simFleetNote: "全充電器合計", vsHpShort: "通常時:",
    kpiSavingsShort: "推定節約額", kpiDurationShort: "推定時間", kpiEnergyShort: "必要電力量", kpiCostShort: "計画コスト",
    tempoRangeHint: "Tempo (06h → 06h):",
    modeHcOnlyShort: "割引時間のみ", modeHcDeadlineShort: "必要時に通常補充電", modeImmediateShort: "接続時すぐ",
    modePausedShort: "充電停止 (0 A)", modePausedTitle: "一時停止 (0 A)",
    haSaveGroup: "Home Assistant 設定",
  },
  zh: {
    overview: "概览", history: "历史", planner: "计划器", diagnostics: "诊断",
    refresh: "刷新", session: "本次会话", target: "设定值", savings: "节省",
    start: "开始", resume: "继续", pauseHc: "暂停", stop: "停止", clearProfile: "清除配置",
    powerCurve: "功率曲线 (30分钟)", current: "当前", phase: "相位", active: "启用", notWired: "未接线",
    nextHc: "下次谷电", tariff: "电价", empty: "尚未配置 Daze OCPP 充电桩。", waiting: "待机中",
    daysSuffix: "天", filterPlaceholder: "筛选…", sessionsCount: "次数", totalEnergy: "总电量", estimatedCost: "预计费用",
    noSessions: "该时间段暂无充电记录。", date: "日期", window: "时段", mode: "模式", duration: "时长", energy: "电量",
    fleetTitle: "充电桩", fleetTotal: "总功率",
    plannerEyebrow: "本地模拟 · OCPP SetChargingProfile",
    plannerTitle: "谷电计划器与充电模拟器", plannerDesc: "设置谷电时段并模拟充电，然后直接保存到 Home Assistant。",
    kpiEnergyTitle: "电网需取电量（含损耗）", kpiBatterySub: "电池", kpiDurationTitle: "预计时长", kpiHcPowerSub: "谷电",
    kpiCostTitle: "预计费用", kpiCostSubPrefix: "对比", kpiCostSubSuffix: "立即峰电",
    kpiSavingsTitle: "单次节省", kpiSavingsSub: "% 价差",
    sec01Title: "01. 24小时交互时间轴（点击拖动）", hcWindowLabel: "小时谷电", noHcWindow: "无谷电时段",
    tariffRowHint: "时段（绿=谷电，灰=峰电）", simRowHint: "模拟计划（在位",
    legendHc: "谷电时段", legendChargeHc: "谷电充电", legendFallbackHp: "峰电补电", legendWait: "等待",
    statusShortfall: "缺口", statusBefore: "于", statusUseDeadline: "（请切换为谷电+按时出发）",
    statusReached: "达到目标 · 充电", statusTo: "至", statusNoCharge: "无需充电",
    statusPaused: "暂停模式 (0 A) · 基于谷电时段的估算",
    sec02Title: "02. 车辆、电流与电价", batCap: "电池容量", socCur: "当前电量", socTarget: "目标电量",
    hcAmps: "谷电电流", hpAmps: "峰电补电电流", plugIn: "插枪时间", departure: "出发时间",
    priceHc: "谷电价", priceHp: "峰电价", hc1: "谷电时段 1", hc2: "谷电时段 2",
    chargeMode: "充电模式", targetKwh: "目标电量 HA (kWh)", enabled: "启用计划器",
    allowHp: "允许出发前峰电补电", save: "保存到 Home Assistant", saved: "计划已保存。",
    pushDaily: "发送 24h TxDefaultProfile", pushed: "已发送。",
    payloadTitle: "OCPP 1.6 报文预览", payloadSub: "发送至 lbbrhzn/ocpp", payloadFoot: "单位：startPeriod 秒，limit 安培",
    copyJson: "复制 JSON", copied: "已复制",
    diagTitle: "OCPP 诊断", diagEntities: "lbbrhzn/ocpp 实体", diagConfig: "控制参数", forceRefresh: "重新评估",
    modes: { hc_only: "仅谷电", hc_deadline: "谷电+按时出发", immediate: "立即", paused: "暂停" },
    modeDescs: { hc_only: "峰电不充电", hc_deadline: "不足时出发前峰电补足", immediate: "插枪即充", paused: "已暂停 (0 A)" },
    errAction: "操作失败。", offPeakHours: "小时 / 24h", presetCustom: "自定义",
    slotAbsent: "未插枪", slotWait: "等待 (0 A)", slotHc: "谷电充电", slotHp: "峰电补电",
    tempoDayLabel: "Tempo 日 (06→06)", tempoTomorrowLabel: "明日",
    tempoColors: { blue: "蓝", white: "白", red: "红" },
    tempoSimHint: "模拟 Tempo 颜色:", allowRedHp: "允许红日峰电充电",
    redHpBlockedNotice: "峰电已拦截 (Tempo 红日)",
    redHpBlockedBanner: "Tempo 红日：默认已安全拦截峰电充电。",
    redHpUnlockedBanner: "Tempo 红日：已临时解锁峰电充电。",
    unlockRedHp: "解锁峰电", lockRedHp: "重新拦截",
    blockedRedHpSlot: "峰电已拦截 (Tempo 红日)", blockedRedHpLegend: "红日峰电拦截",
    tempoShortfallTip: "(红日峰电已拦截)",
    simTitle: "充电模拟器", simSubtitle: "按电价估算一台或多台充电桩的时长与费用。",
    allChargers: "全部充电桩", activeCharger: "当前充电桩", fleetSimTitle: "多桩联合模拟",
    achievedLevel: "预计到达", targetShort: "目标", efficiencyLabel: "充电效率",
    effNone: "初始值（暂无 HA 历史记录）", effBased: "基于", effSessions: "次", effAvg: "均值",
    fixedTariff: "固定", simulatedTariffs: "模拟电价", fixedPriceLbl: "固定电价",
    monoLabel: "单相", triLabel: "三相", voltageLbl: "电压 (V)", supplyLbl: "供电",
    optionalLbl: "可选", requiredLbl: "保证",
    hintPaused: "暂停 (0 A) — 设置已锁定", hintImmediate: "插枪后立即充电",
    hintHcOnly: "仅谷电 — 峰电补电已禁用", hintHcDeadline: "谷电优先 — 出发前自动补足",
    estEnd: "预计结束", statusPausedShort: "充电已暂停 (0 A) · 未输出电量",
    colCharger: "充电桩", colPower: "功率", colBattery: "电量", colDuration: "时长", colCost: "费用", colStatus: "状态",
    targetOkShort: "达到目标", vehicleChargerTitle: "车辆与充电桩",
    timelineShortTitle: "24小时时间轴（点击拖动谷电）",
    touLabel: "峰 / 谷", tempoLabel: "EDF Tempo", presetFixed: "固定电价",
    presetHcNuit: "夜间谷电 (22h–06h)", presetHcMeri: "午间+夜间谷电", presetTempo: "EDF Tempo (22h–06h)",
    simFleetNote: "多桩模拟合计", vsHpShort: "对比峰电:",
    kpiSavingsShort: "预计节省", kpiDurationShort: "预计时长", kpiEnergyShort: "需取电量", kpiCostShort: "计划费用",
    tempoRangeHint: "Tempo (06h → 06h):",
    modeHcOnlyShort: "仅在谷电充电", modeHcDeadlineShort: "需要时峰电补足", modeImmediateShort: "插枪即充",
    modePausedShort: "已暂停充电 (0 A)", modePausedTitle: "已暂停 (0 A)",
    haSaveGroup: "Home Assistant 配置",
  },
  pt: {
    overview: "Visão geral", history: "Histórico", planner: "Agendador", diagnostics: "Diagnósticos",
    refresh: "Atualizar", session: "Sessão", target: "Ajuste", savings: "Economia",
    start: "Iniciar", resume: "Retomar", pauseHc: "Pausa", stop: "Parar", clearProfile: "Limpar perfil OCPP",
    powerCurve: "Curva de potência (30 min)", current: "atual", phase: "Fase", active: "Ativa", notWired: "Não ligada",
    nextHc: "Próxima econ.", tariff: "Tarifa", empty: "Nenhum carregador Daze OCPP configurado.", waiting: "Aguardando",
    daysSuffix: "d", filterPlaceholder: "Filtrar…", sessionsCount: "Sessões", totalEnergy: "Energia total", estimatedCost: "Custo est.",
    noSessions: "Nenhuma sessão registrada neste período.", date: "Data", window: "Janela", mode: "Modo", duration: "Duração", energy: "Energia",
    fleetTitle: "Frota", fleetTotal: "Total frota",
    plannerEyebrow: "Simulação local · Perfil OCPP SetChargingProfile",
    plannerTitle: "Agendador Fora de Ponta e Simulador", plannerDesc: "Defina blocos econômicos, simule a recarga e salve no Home Assistant.",
    kpiEnergyTitle: "Energia da rede necessária", kpiBatterySub: "bateria", kpiDurationTitle: "Duração estimada", kpiHcPowerSub: "econ.",
    kpiCostTitle: "Custo estimado", kpiCostSubPrefix: "vs", kpiCostSubSuffix: "na ponta",
    kpiSavingsTitle: "Economia / sessão", kpiSavingsSub: "% diferença",
    sec01Title: "01. Linha do tempo 24h (clicar e arrastar)", hcWindowLabel: "h fora de ponta", noHcWindow: "Sem janela",
    tariffRowHint: "Tarifa (verde = econ., cinza = ponta)", simRowHint: "Plano simulado (conectado",
    legendHc: "Janela econ.", legendChargeHc: "Carga econ.", legendFallbackHp: "Apoio ponta", legendWait: "Espera / Ponta",
    statusShortfall: "Faltam", statusBefore: "antes de", statusUseDeadline: "(use Econ. + partida)",
    statusReached: "Meta atingida · Carga de", statusTo: "a", statusNoCharge: "Sem carga necessária",
    statusPaused: "Modo Pausa (0 A) · Estimativa baseada nas janelas econômicas",
    sec02Title: "02. Veículo, corrente e tarifas", batCap: "Capacidade bateria", socCur: "Bateria atual", socTarget: "Bateria alvo",
    hcAmps: "Corrente econ.", hpAmps: "Apoio ponta", plugIn: "Conexão", departure: "Partida",
    priceHc: "Tarifa econ.", priceHp: "Tarifa ponta", hc1: "Janela 1", hc2: "Janela 2 (opcional)",
    chargeMode: "Modo", targetKwh: "Energia alvo HA (kWh)", enabled: "Ativo",
    allowHp: "Permitir ponta antes da partida", save: "Salvar no Home Assistant", saved: "Agendamento salvo.",
    pushDaily: "Enviar TxDefaultProfile 24h", pushed: "Perfil diário enviado.",
    payloadTitle: "Prévia payload OCPP 1.6", payloadSub: "Enviado para lbbrhzn/ocpp", payloadFoot: "Unidades: startPeriod em s desde 00:00, limit em A",
    copyJson: "Copiar JSON", copied: "Copiado!",
    diagTitle: "Diagnósticos OCPP", diagEntities: "Entidades lbbrhzn/ocpp", diagConfig: "Parâmetros", forceRefresh: "Reavaliar",
    modes: { hc_only: "Só fora de ponta", hc_deadline: "Econ. + partida", immediate: "Imediata", paused: "Pausa" },
    modeDescs: { hc_only: "Nunca carrega na ponta", hc_deadline: "Completa antes da partida", immediate: "Inicia ao conectar", paused: "Pausado (0 A)" },
    errAction: "Ação recusada.", offPeakHours: "h econ. / 24h", presetCustom: "Personalizado",
    slotAbsent: "ausente", slotWait: "esperando (0 A)", slotHc: "carga econ.", slotHp: "apoio ponta",
    tempoDayLabel: "Dia Tempo (06h→06h)", tempoTomorrowLabel: "Amanhã",
    tempoColors: { blue: "Azul", white: "Branco", red: "Vermelho" },
    tempoSimHint: "Simular cor Tempo:", allowRedHp: "Permitir ponta nos dias Vermelhos",
    redHpBlockedNotice: "Ponta bloqueada (Tempo Vermelho)",
    redHpBlockedBanner: "Dia Tempo Vermelho: ponta bloqueada por segurança.",
    redHpUnlockedBanner: "Dia Tempo Vermelho: ponta desbloqueada.",
    unlockRedHp: "Desbloquear ponta", lockRedHp: "Bloquear ponta",
    blockedRedHpSlot: "Ponta bloqueada (Tempo Verm.)", blockedRedHpLegend: "Ponta Verm. bloqueada",
    tempoShortfallTip: "(Ponta Verm. bloqueada)",
    simTitle: "Simulador de recarga", simSubtitle: "Estime duração e custo em um ou mais carregadores.",
    allChargers: "Toda a frota", activeCharger: "Carregador ativo", fleetSimTitle: "Simulação multi-carregador",
    achievedLevel: "Nível atingido", targetShort: "meta", efficiencyLabel: "Eficiência de carga",
    effNone: "Valor inicial (sem histórico real HA)", effBased: "Estimado em", effSessions: "sessão", effAvg: "méd.",
    fixedTariff: "Fixa", simulatedTariffs: "Tarifas simuladas", fixedPriceLbl: "Preço fixo",
    monoLabel: "Mono", triLabel: "Tri", voltageLbl: "Tensão (V)", supplyLbl: "Instalação",
    optionalLbl: "opcional", requiredLbl: "garantido",
    hintPaused: "Em pausa (0 A) — ajustes bloqueados", hintImmediate: "Carga imediata ao conectar",
    hintHcOnly: "Só fora de ponta — apoio desativado", hintHcDeadline: "Econ. prioritária — apoio antes da partida",
    estEnd: "Fim est.", statusPausedShort: "Carga em pausa (0 A) · Sem energia",
    colCharger: "Carregador", colPower: "Potência", colBattery: "Bateria", colDuration: "Duração", colCost: "Custo", colStatus: "Status",
    targetOkShort: "Meta atingida", vehicleChargerTitle: "Veículo e carregador",
    timelineShortTitle: "Linha do tempo 24 h (clicar-arrastar)",
    touLabel: "Ponta / Econ.", tempoLabel: "EDF Tempo", presetFixed: "Tarifa fixa",
    presetHcNuit: "EDF Noite (22h–06h)", presetHcMeri: "Meio-dia + Noite", presetTempo: "EDF Tempo (22h–06h)",
    simFleetNote: "Total da frota simulada", vsHpShort: "vs Ponta:",
    kpiSavingsShort: "Economia estimada", kpiDurationShort: "Duração estimada", kpiEnergyShort: "Energia da rede", kpiCostShort: "Custo planejado",
    tempoRangeHint: "Tempo (06h → 06h):",
    modeHcOnlyShort: "Apenas fora de ponta", modeHcDeadlineShort: "Apoio ponta se preciso", modeImmediateShort: "Ao conectar",
    modePausedShort: "Carga suspensa (0 A)", modePausedTitle: "Em pausa (0 A)",
    haSaveGroup: "Configuração Home Assistant",
  },
};

const DAZE_PANEL_DIAG_I18N = ${JSON.stringify(EXTRA_DIAG_KEYS)};
const DAZE_PANEL_EXTRA_LOCALES = ${JSON.stringify(EXTRA_PANEL_LOCALES)};
for (const [code, extra] of Object.entries(DAZE_PANEL_DIAG_I18N)) {
  if (DAZE_PANEL_I18N[code]) Object.assign(DAZE_PANEL_I18N[code], extra);
}
for (const [code, overrides] of Object.entries(DAZE_PANEL_EXTRA_LOCALES)) {
  DAZE_PANEL_I18N[code] = { ...DAZE_PANEL_I18N.en, ...overrides, ...(DAZE_PANEL_DIAG_I18N[code] || {}) };
}

const DAZE_PRESETS = [
  { id: "edf_hc_nuit", nameKey: "presetHcNuit", s1: "22:00", e1: "06:00", s2: "", e2: "", priceHc: 0.1696, priceHp: 0.2146, tariffMode: "tou" },
  { id: "edf_hc_meridienne", nameKey: "presetHcMeri", s1: "01:30", e1: "07:30", s2: "12:30", e2: "14:30", priceHc: 0.1696, priceHp: 0.2146, tariffMode: "tou" },
  { id: "edf_tempo", nameKey: "presetTempo", s1: "22:00", e1: "06:00", s2: "", e2: "", priceHc: 0.1296, priceHp: 0.1609, tariffMode: "tempo" },
  { id: "fixed", nameKey: "presetFixed", s1: "22:00", e1: "06:00", s2: "", e2: "", priceHc: 0.1952, priceHp: 0.1952, tariffMode: "fixed" },
];

function dazeEsc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function dazePanelLang(hass, uiPref) {
  const pref = uiPref && uiPref !== "auto" ? uiPref : (hass?.language || "fr");
  const code = String(pref).toLowerCase().slice(0, 2);
  return DAZE_PANEL_I18N[code] ? code : "fr";
}

function dazeFormatDuration(min) {
  const mTotal = Math.max(0, Math.round(Number(min) || 0));
  if (mTotal <= 0) return "0 min";
  const h = Math.floor(mTotal / 60);
  const m = mTotal % 60;
  if (h === 0) return \`\${m} min\`;
  if (m === 0) return \`\${h} h\`;
  return \`\${h} h \${String(m).padStart(2, "0")}\`;
}

function dazeHhmmToSlot(hhmm) {
  if (!hhmm || typeof hhmm !== "string") return -1;
  const parts = hhmm.split(":");
  if (parts.length < 2) return -1;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return (Math.floor((h * 60 + m) / 30)) % 48;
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
  if (slots.every(Boolean)) return [{ start: "00:00", end: "00:00" }];
  if (slots.every((v) => !v)) return [];
  const windows = [];
  let offset = 0;
  while (offset < 48 && slots[offset]) offset++;
  let visited = 0;
  while (visited < 48) {
    const idx = (offset + visited) % 48;
    if (slots[idx]) {
      const startIdx = idx;
      let len = 0;
      while (visited < 48 && slots[(offset + visited) % 48]) {
        len++;
        visited++;
      }
      const endIdx = (startIdx + len) % 48;
      windows.push({ start: dazeSlotToHhmm(startIdx), end: dazeSlotToHhmm(endIdx) });
    } else {
      visited++;
    }
  }
  return windows;
}

function dazeDetectPreset(slots) {
  for (const p of DAZE_PRESETS) {
    const pSlots = dazeBuildSlots(p.s1, p.e1, p.s2, p.e2);
    if (pSlots.every((v, idx) => v === slots[idx])) return p.id;
  }
  return "custom";
}

function dazeEstimateEfficiency(sessions, fallbackPct) {
  const list = Array.isArray(sessions) ? sessions : [];
  const valid = list.filter((s) => Number(s.energy_kwh || 0) > 0.2 && Number(s.duration_min || 0) >= 5);
  const fb = fallbackPct === undefined || fallbackPct === null ? 100 : Number(fallbackPct);
  if (!valid.length) {
    return {
      efficiency: Math.max(70, Math.min(100, Math.round(Number.isFinite(fb) ? fb : 100))),
      count: 0,
      avgPowerKw: 0,
    };
  }
  let totalEnergy = 0;
  let totalHours = 0;
  for (const s of valid) {
    const e = Number(s.energy_kwh || 0);
    const h = Number(s.duration_min || 0) / 60;
    if (e > 0 && h > 0) {
      totalEnergy += e;
      totalHours += h;
    }
  }
  if (totalEnergy <= 0 || totalHours <= 0) {
    return {
      efficiency: Math.max(70, Math.min(100, Math.round(Number.isFinite(fb) ? fb : 100))),
      count: 0,
      avgPowerKw: 0,
    };
  }
  const avgPowerKw = totalEnergy / totalHours;
  const rawEff = ((avgPowerKw * 0.96 - 0.25) / avgPowerKw) * 100;
  return {
    efficiency: Math.max(70, Math.min(100, Math.round(rawEff))),
    count: valid.length,
    avgPowerKw,
  };
}

function dazeActiveRates(dr) {
  const mode = dr.tariff_mode === "external" ? "tou" : (dr.tariff_mode || "tou");
  if (mode === "fixed") {
    const f = Math.max(0, Number(dr.price_fixed ?? 0.1952));
    return { hc: f, hp: f };
  }
  if (mode === "tempo") {
    const col = dr.tempo_color || "blue";
    const r = dr.tempo_rates?.[col] || dr.tempo_rates?.blue;
    if (r) return { hc: Math.max(0, Number(r.hc)), hp: Math.max(0, Number(r.hp)) };
  }
  return {
    hc: Math.max(0, Number(dr.price_hc ?? 0.1696)),
    hp: Math.max(0, Number(dr.price_hp ?? 0.2146)),
  };
}

function dazeSimulatePlan(c, dr, sharedSlots, sharedTariff, sessions) {
  const voltage = Math.max(100, Number(dr.voltage ?? c.voltage ?? 230));
  const phases = Number(dr.phases ?? c.phases ?? 1) === 3 ? 3 : 1;
  const slots = Array.isArray(sharedSlots) ? sharedSlots : dr.slots;
  const tMode = sharedTariff?.tariff_mode || dr.tariff_mode || c.tariff_mode || "tou";
  const effectiveTariffMode = tMode === "external" ? "tou" : tMode;
  const tColor = sharedTariff?.tempo_color || dr.tempo_color || c.data?.tempo_color || c.tempo_default_color || "blue";
  const tAllowRed = sharedTariff ? Boolean(sharedTariff.tempo_allow_red_hp) : Boolean(dr.tempo_allow_red_hp);
  const rates = sharedTariff ? dazeActiveRates(sharedTariff) : dazeActiveRates(dr);
  const hcAmps = Number(dr.hc_amps || 16);
  const hpAmps = Number(dr.hp_fallback_amps || hcAmps);
  const cap = Number(dr.battery_capacity_kwh || 60);
  const curSoc = Number(dr.current_soc ?? 25);
  const tgtSoc = Math.max(curSoc, Number(dr.target_soc ?? 80));
  const autoEffInfo = dazeEstimateEfficiency(sessions, 100);
  const effInfo = dr.charging_efficiency_manual
    ? {
        efficiency: Math.max(70, Math.min(100, Math.round(Number(dr.charging_efficiency || 1) * 100))),
        count: autoEffInfo.count,
        avgPowerKw: autoEffInfo.avgPowerKw,
      }
    : autoEffInfo;
  const eff = Math.max(0.5, Math.min(1.0, effInfo.efficiency / 100));
  const priceHc = rates.hc;
  const priceHp = rates.hp;

  const socDelta = Math.max(0, tgtSoc - curSoc);
  const energyBattery = (cap * socDelta) / 100;
  const energyGridRaw = eff > 0 ? energyBattery / eff : energyBattery;
  const nominalKw = (hcAmps * voltage * phases) / 1000;
  const hpPowerKw = (hpAmps * voltage * phases) / 1000;

  const plugIdx = Math.max(0, dazeHhmmToSlot(dr.plug_in_time || "18:30"));
  const depIdx = Math.max(0, dazeHhmmToSlot(dr.departure_time || "07:30"));
  const ordered = [];
  if (dr.mode === "immediate" || plugIdx === depIdx) {
    for (let i = 0; i < 48; i++) ordered.push((plugIdx + i) % 48);
  } else {
    let cur = plugIdx;
    while (cur !== depIdx && ordered.length < 48) {
      ordered.push(cur);
      cur = (cur + 1) % 48;
    }
  }
  const inWindowSet = new Set(ordered);
  const allocs = Array.from({ length: 48 }, (_, i) => ({
    slotIndex: i,
    timeLabel: dazeSlotToHhmm(i),
    isHc: Boolean(slots[i]),
    inWindow: dr.mode !== "paused" && inWindowSet.has(i),
    charging: false,
    usedFallbackHp: false,
    energyKwh: 0,
    amps: 0,
  }));

  let rem = energyGridRaw;
  let hcEnergy = 0;
  let hpEnergy = 0;
  const redHpBlocked = effectiveTariffMode === "tempo" && tColor === "red" && !tAllowRed;

  if (dr.mode !== "paused" && rem > 0.001) {
    if (dr.mode === "immediate") {
      for (const s of ordered) {
        if (rem <= 0.001) break;
        const a = allocs[s];
        if (redHpBlocked && !a.isHc) continue;
        const maxKwh = (a.isHc ? nominalKw : hpPowerKw) * 0.5;
        const used = Math.min(rem, maxKwh);
        a.charging = true;
        a.usedFallbackHp = !a.isHc;
        a.energyKwh = used;
        a.amps = a.isHc ? hcAmps : hpAmps;
        rem -= used;
        if (a.isHc) hcEnergy += used;
        else hpEnergy += used;
      }
    } else {
      for (const s of ordered) {
        if (rem <= 0.001) break;
        const a = allocs[s];
        if (!a.isHc) continue;
        const used = Math.min(rem, nominalKw * 0.5);
        a.charging = true;
        a.energyKwh = used;
        a.amps = hcAmps;
        rem -= used;
        hcEnergy += used;
      }
      if (dr.mode === "hc_deadline" && !redHpBlocked && rem > 0.001) {
        let firstHcPos = -1;
        let lastHcPos = -1;
        for (let p = 0; p < ordered.length; p++) {
          if (allocs[ordered[p]].isHc) {
            if (firstHcPos === -1) firstHcPos = p;
            lastHcPos = p;
          }
        }
        const hpOrder = [];
        if (lastHcPos !== -1) {
          for (let p = lastHcPos + 1; p < ordered.length; p++) {
            if (!allocs[ordered[p]].isHc) hpOrder.push(ordered[p]);
          }
          for (let p = firstHcPos - 1; p >= 0; p--) {
            if (!allocs[ordered[p]].isHc) hpOrder.push(ordered[p]);
          }
          for (let p = firstHcPos + 1; p < lastHcPos; p++) {
            if (!allocs[ordered[p]].isHc) hpOrder.push(ordered[p]);
          }
        } else {
          for (const s of ordered) {
            if (!allocs[s].isHc) hpOrder.push(s);
          }
        }
        for (const s of hpOrder) {
          if (rem <= 0.001) break;
          const a = allocs[s];
          const used = Math.min(rem, hpPowerKw * 0.5);
          a.charging = true;
          a.usedFallbackHp = true;
          a.energyKwh = used;
          a.amps = hpAmps;
          rem -= used;
          hpEnergy += used;
        }
      }
    }
  }

  let firstSlot = null;
  let lastSlot = null;
  for (const s of ordered) {
    const a = allocs[s];
    if (a.charging) {
      if (firstSlot === null) firstSlot = a.timeLabel;
      lastSlot = dazeSlotToHhmm((a.slotIndex + 1) % 48);
    }
  }

  const delivered = dr.mode === "paused" ? 0 : hcEnergy + hpEnergy;
  const shortfall = dr.mode === "paused" ? 0 : Math.max(0, energyGridRaw - delivered);
  const effectiveKw = dr.mode === "paused" ? 0 : nominalKw;
  const effectiveAmps = dr.mode === "paused" ? 0 : hcAmps;
  const totalMin = dr.mode === "paused" || nominalKw <= 0
    ? 0
    : Math.round((hcEnergy / nominalKw + (hpPowerKw > 0 ? hpEnergy / hpPowerKw : 0)) * 60);
  const costPlanned = hcEnergy * priceHc + hpEnergy * priceHp;
  const costHp = delivered * priceHp;
  const savings = delivered > 0 ? Math.max(0, costHp - costPlanned) : 0;
  const savingsPct = costHp > 0 ? (savings / costHp) * 100 : 0;
  const addedSoc = cap > 0 ? ((delivered * eff) / cap) * 100 : 0;
  const achievedSoc = dr.mode === "paused" ? curSoc : Math.min(tgtSoc, Math.round(curSoc + addedSoc));

  return {
    energyBattery,
    energyGrid: dr.mode === "paused" ? 0 : energyGridRaw,
    energyGridRaw,
    hcPowerKw: effectiveKw,
    effectiveAmps,
    phases,
    totalMin,
    hcEnergy,
    hpEnergy,
    shortfall,
    costPlanned,
    costHp,
    savings,
    savingsPct,
    allocs,
    derivedWindows: dazeDeriveWindows(slots),
    firstSlot,
    lastSlot,
    redHpBlocked,
    achievedSoc,
    effInfo,
    tariffMode: effectiveTariffMode,
    priceHc,
    priceHp,
  };
}

function dazeBuildOcppPayload(c, dr, purpose) {
  const periods = [];
  let prev = null;
  const nPhases = Number(dr.phases ?? c.phases ?? 1) === 3 ? 3 : 1;
  const isTempo = (dr.tariff_mode || c.tariff_mode) === "tempo";
  const activeColor = dr.tempo_color || c.data?.tempo_color || c.tempo_default_color || "blue";
  const redHpBlocked = isTempo && activeColor === "red" && !dr.tempo_allow_red_hp;
  for (let i = 0; i < 48; i++) {
    const isHc = Boolean(dr.slots[i]);
    const limit = isHc ? Number(dr.hc_amps) : (dr.mode === "immediate" && !redHpBlocked ? Number(dr.hp_fallback_amps) : 0);
    if (limit !== prev) {
      periods.push({ startPeriod: i * 1800, limit, numberPhases: nPhases });
      prev = limit;
    }
  }
  const profile = {
    chargingProfileId: purpose === "TxProfile" ? 2 : 1,
    stackLevel: purpose === "TxProfile" ? 2 : 1,
    chargingProfilePurpose: purpose,
    chargingProfileKind: purpose === "TxDefaultProfile" ? "Recurring" : "Relative",
    ...(purpose === "TxDefaultProfile" ? { recurrencyKind: "Daily" } : {}),
    chargingSchedule: {
      duration: 86400,
      chargingRateUnit: "A",
      minChargingRate: Number(c.min_amps ?? 6),
      chargingSchedulePeriod: periods,
    },
  };
  return {
    action: "ocpp.set_charge_rate",
    data: {
      devid: c.cpid,
      conn_id: purpose === "TxDefaultProfile" ? 0 : Number(c.connector_id ?? 1),
      custom_profile: profile,
    },
  };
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
    this._selectedEntryId = null;
    this._historyDays = 30;
    this._historyQuery = "";
    this._historyByEntry = {};
    this._draftsByEntry = {};
    this._liveSamplesByEntry = {};
    this._dragValue = null;
    this._simSelectedIds = new Set();
    this._profilePurpose = "TxDefaultProfile";
    this._copied = false;
    this._notice = "";
    this._noticeKind = "ok";
    this._onPointerUpBound = () => {
      if (this._dragValue !== null) this._dragValue = null;
    };
  }

  connectedCallback() {
    window.addEventListener("pointerup", this._onPointerUpBound);
    this._timer = setInterval(() => {
      if (this._hass && this.isConnected && this._activeTab === "overview") {
        this._refresh(true);
      }
    }, 20000);
  }

  disconnectedCallback() {
    window.removeEventListener("pointerup", this._onPointerUpBound);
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
    if (this._selectedEntryId) {
      const found = list.find((x) => x.entry_id === this._selectedEntryId);
      if (found) return found;
    }
    this._selectedEntryId = list[0].entry_id;
    return list[0];
  }

  _chargerLabel(c, list) {
    const dup = list.filter((x) => x.cpid === c.cpid).length > 1 || Number(c.connector_id || 1) > 1;
    return dup ? \`\${c.cpid} #\${c.connector_id || 1}\` : c.cpid;
  }

  _syncDraft(c, force) {
    if (!c) return null;
    if (!force && this._draftsByEntry[c.entry_id]) return this._draftsByEntry[c.entry_id];
    const slots = dazeBuildSlots(c.hc_start_1 || "22:00", c.hc_end_1 || "06:00", c.hc_start_2, c.hc_end_2);
    const tempoRates = {
      blue: { hc: Number(c.tempo_blue_hc ?? 0.1296), hp: Number(c.tempo_blue_hp ?? 0.1609) },
      white: { hc: Number(c.tempo_white_hc ?? 0.1486), hp: Number(c.tempo_white_hp ?? 0.1894) },
      red: { hc: Number(c.tempo_red_hc ?? 0.1568), hp: Number(c.tempo_red_hp ?? 0.7562) },
    };
    const tempoColor = c.data?.tempo_color || c.tempo_default_color || "blue";
    const tMode = c.tariff_mode === "external" ? "tou" : (c.tariff_mode || "tou");
    const isTempo = tMode === "tempo";
    const activeRates = isTempo ? (tempoRates[tempoColor] || tempoRates.blue) : null;
    const detected = dazeDetectPreset(slots);
    const presetId = tMode === "fixed"
      ? "fixed"
      : (isTempo ? "edf_tempo" : (detected === "edf_hc_nuit" || detected === "edf_hc_meridienne" ? detected : "custom"));
    const dr = {
      entry_id: c.entry_id,
      tariff_mode: tMode,
      hc_start_1: c.hc_start_1 || "22:00",
      hc_end_1: c.hc_end_1 || "06:00",
      hc_start_2: c.hc_start_2 || "",
      hc_end_2: c.hc_end_2 || "",
      plug_in_time: c.plug_in_time || "18:30",
      departure_time: c.departure_time || "07:30",
      mode: c.mode || "hc_deadline",
      phases: Number(c.phases ?? 1) === 3 ? 3 : 1,
      voltage: Number(c.voltage ?? 230),
      hc_amps: Number(c.hc_amps ?? 16),
      hp_fallback_amps: Number(c.hp_fallback_amps ?? 10),
      target_energy_kwh: Number(c.target_energy_kwh ?? 30),
      battery_capacity_kwh: Number(c.battery_capacity_kwh ?? 60),
      current_soc: Number(c.current_soc ?? 25),
      target_soc: Number(c.target_soc ?? 80),
      charging_efficiency: Number(c.charging_efficiency ?? 1.0),
      charging_efficiency_manual: false,
      price_hc: activeRates ? activeRates.hc : Number(c.price_hc ?? 0.1696),
      price_hp: activeRates ? activeRates.hp : Number(c.price_hp ?? 0.2146),
      price_fixed: Number(c.price_fixed ?? 0.1952),
      enabled: Boolean(c.enabled),
      allow_hp_fallback: Boolean(c.allow_hp_fallback),
      tempo_color: tempoColor,
      tempo_allow_red_hp: Boolean(c.tempo_allow_red_hp ?? c.data?.tempo_allow_red_hp ?? false),
      tempo_rates: tempoRates,
      slots,
      presetId,
    };
    this._draftsByEntry[c.entry_id] = dr;
    return dr;
  }

  async _refresh(silent) {
    if (!this._hass) return;
    try {
      this._state = await this._hass.callWS({ type: "${domain}/get_state" });
      const list = this._state?.chargers || [];
      for (const item of list) {
        const p = Number(item.data?.power_kw ?? 0);
        const prev = this._liveSamplesByEntry[item.entry_id] || [];
        this._liveSamplesByEntry[item.entry_id] = [...prev.slice(-23), p];
      }
      const c = this._currentCharger();
      if (c) {
        this._syncDraft(c, !silent && !this._draftsByEntry[c.entry_id]);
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
      this._historyByEntry[entryId] = await this._hass.callWS({
        type: "${domain}/get_history",
        entry_id: entryId,
        days,
      });
    } catch (e) {
      this._historyByEntry[entryId] = { sessions: [], power_points: [], total_kwh: 0, total_cost: 0 };
    }
  }

  async _action(entryId, action, okMessage) {
    try {
      const res = await this._hass.callWS({ type: "${domain}/action", entry_id: entryId, action });
      if (okMessage) {
        this._flash(okMessage, "ok");
      } else if ((action === "start" || action === "resume") && res && res.should_charge === false && res.planner_state) {
        this._flash(res.planner_state, "err");
      }
      await this._refresh(false);
    } catch (e) {
      const c = this._currentCharger();
      const t = DAZE_PANEL_I18N[dazePanelLang(this._hass, c?.ui?.dashboard_language)];
      this._flash(t.errAction, "err");
    }
  }

  _effectiveSimChargers(chargers, activeCharger) {
    if (!chargers || !chargers.length) return [];
    const valid = chargers.filter((x) => this._simSelectedIds.has(x.entry_id));
    return valid.length ? valid : chargers;
  }

  async _savePlanner(c, t) {
    const dr = this._draftsByEntry[c.entry_id];
    if (!dr) return;
    const wins = dazeDeriveWindows(dr.slots);
    const hcStart1 = wins[0] ? wins[0].start : "00:00";
    const hcEnd1 = wins[0] ? wins[0].end : "00:00";
    const hcStart2 = wins[1] ? wins[1].start : "";
    const hcEnd2 = wins[1] ? wins[1].end : "";
    const simSave = dazeSimulatePlan(c, dr, dr.slots, dr, this._historyByEntry[c.entry_id]?.sessions || []);
    const effToSave = Number((simSave.effInfo.efficiency / 100).toFixed(2));
    try {
      const payload = {
        type: "${domain}/update_planner",
        entry_id: c.entry_id,
        hc_start_1: hcStart1,
        hc_end_1: hcEnd1,
        hc_start_2: hcStart2,
        hc_end_2: hcEnd2,
        plug_in_time: dr.plug_in_time,
        departure_time: dr.departure_time,
        mode: dr.mode,
        tariff_mode: dr.tariff_mode || c.tariff_mode || "tou",
        phases: Number(dr.phases ?? c.phases ?? 1) === 3 ? 3 : 1,
        voltage: Math.round(Number(dr.voltage ?? c.voltage ?? 230)),
        hc_amps: Number(dr.hc_amps),
        hp_fallback_amps: Number(dr.hp_fallback_amps),
        target_energy_kwh: Number(simSave.energyGridRaw.toFixed(1)),
        battery_capacity_kwh: Number(dr.battery_capacity_kwh),
        current_soc: Math.round(Number(dr.current_soc)),
        target_soc: Math.round(Number(dr.target_soc)),
        charging_efficiency: effToSave,
        price_hc: Number(dr.price_hc),
        price_hp: Number(dr.price_hp),
        price_fixed: Number(dr.price_fixed ?? 0.1952),
        enabled: Boolean(dr.enabled),
        allow_hp_fallback: Boolean(dr.allow_hp_fallback),
        tempo_allow_red_hp: Boolean(dr.tempo_allow_red_hp),
      };
      if ((dr.tariff_mode === "tempo" || c.tariff_mode === "tempo") && dr.tempo_rates) {
        payload.tempo_blue_hc = Number(dr.tempo_rates.blue.hc);
        payload.tempo_blue_hp = Number(dr.tempo_rates.blue.hp);
        payload.tempo_white_hc = Number(dr.tempo_rates.white.hc);
        payload.tempo_white_hp = Number(dr.tempo_rates.white.hp);
        payload.tempo_red_hc = Number(dr.tempo_rates.red.hc);
        payload.tempo_red_hp = Number(dr.tempo_rates.red.hp);
      }
      await this._hass.callWS(payload);
      this._draftsByEntry[c.entry_id] = null;
      this._flash(t.saved, "ok");
      setTimeout(() => this._refresh(false), 1100);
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

  _updatePlannerLiveViews(c, dr, t) {
    const sr = this.shadowRoot;
    if (!sr || !c || !dr) return;
    const chargers = this._state?.chargers || [c];
    const included = this._effectiveSimChargers(chargers, c);
    const simRows = included.map((ch) => {
      const chDr = this._syncDraft(ch, false);
      const chSessions = this._historyByEntry[ch.entry_id]?.sessions || [];
      return { charger: ch, dr: chDr, sim: dazeSimulatePlan(ch, chDr, dr.slots, dr, chSessions) };
    });
    const activeRow = simRows.find((r) => r.charger.entry_id === c.entry_id) || {
      charger: c,
      dr,
      sim: dazeSimulatePlan(c, dr, dr.slots, dr, this._historyByEntry[c.entry_id]?.sessions || []),
    };
    const sim = activeRow.sim;
    const isFleet = simRows.length > 1;
    const fleetGridKwh = simRows.reduce((a, r) => a + r.sim.energyGrid, 0);
    const fleetCost = simRows.reduce((a, r) => a + r.sim.costPlanned, 0);
    const fleetCostHp = simRows.reduce((a, r) => a + r.sim.costHp, 0);
    const fleetSavings = simRows.reduce((a, r) => a + r.sim.savings, 0);
    const fleetSavingsPct = fleetCostHp > 0 ? (fleetSavings / fleetCostHp) * 100 : 0;
    const fleetDurMin = simRows.reduce((m, r) => Math.max(m, r.sim.totalMin), 0);

    const sym = c.data?.currency_symbol || "€";
    const hcCount = dr.slots.filter(Boolean).length;
    const hcHoursStr = (hcCount * 0.5).toFixed(1);
    const winsText = sim.derivedWindows.length
      ? sim.derivedWindows.map((w) => \`\${w.start}–\${w.end}\`).join(" · ")
      : t.noHcWindow;
    const isPaused = dr.mode === "paused";
    const isImmediate = dr.mode === "immediate";
    const isDeadline = dr.mode === "hc_deadline";

    const setTxt = (id, val) => {
      const el = sr.getElementById(id);
      if (el) el.textContent = val;
    };

    setTxt("kpi-grid-lbl", isFleet ? \`\${t.kpiEnergyShort} (\${simRows.length})\` : t.kpiEnergyShort);
    setTxt("kpi-grid-val", \`\${(isFleet ? fleetGridKwh : sim.energyGrid).toFixed(1)} kWh\`);
    setTxt("kpi-grid-sub", isFleet ? t.simFleetNote : (isPaused ? "0 A · —" : \`+\${sim.energyBattery.toFixed(1)} kWh (\${dr.current_soc}% → \${sim.achievedSoc}%)\`));
    setTxt("kpi-dur-val", dazeFormatDuration(isFleet ? fleetDurMin : sim.totalMin));
    setTxt("kpi-dur-sub", \`\${sim.hcPowerKw.toFixed(1)} kW (\${sim.effectiveAmps} A · \${sim.phases === 3 ? t.triLabel : t.monoLabel})\`);
    setTxt("kpi-cost-val", \`\${(isFleet ? fleetCost : sim.costPlanned).toFixed(2)} \${sym}\`);
    setTxt("kpi-cost-sub", \`\${t.vsHpShort} \${(isFleet ? fleetCostHp : sim.costHp).toFixed(2)} \${sym}\`);
    setTxt("kpi-sav-val", \`\${(isFleet ? fleetSavings : sim.savings).toFixed(2)} \${sym}\`);
    setTxt("kpi-sav-sub", \`\${(isFleet ? fleetSavingsPct : sim.savingsPct).toFixed(0)} \${t.kpiSavingsSub}\`);
    setTxt("pl-win-summary", \`\${hcHoursStr} \${t.hcWindowLabel} · \${winsText}\`);
    setTxt("pl-leg-hc", \`\${t.legendChargeHc} (\${sim.hcEnergy.toFixed(1)} kWh)\`);
    setTxt("pl-leg-hp", \`\${t.legendFallbackHp} (\${sim.hpEnergy.toFixed(1)} kWh)\`);
    setTxt("val-bat", \`\${dr.battery_capacity_kwh} kWh\`);
    setTxt("val-soc-cur", \`\${dr.current_soc} %\`);
    setTxt("val-soc-tgt", \`\${dr.target_soc} %\`);
    setTxt("val-hc-amps", \`\${dr.hc_amps} A\`);
    setTxt("val-hp-amps", \`\${dr.hp_fallback_amps} A\`);
    setTxt("pl-rate-badge", \`\${sim.priceHc.toFixed(4)} / \${sim.priceHp.toFixed(4)} \${sym}/kWh\`);

    const socNowPct = Math.max(0, Math.min(100, Number(dr.current_soc || 0)));
    const socAddPct = Math.max(0, Math.min(100 - socNowPct, sim.achievedSoc - socNowPct));
    const socMissPct = Math.max(0, Math.min(100 - socNowPct - socAddPct, Number(dr.target_soc || 0) - sim.achievedSoc));
    setTxt("pl-soc-summary", \`\${dr.current_soc} % → \${sim.achievedSoc} %\${sim.achievedSoc < dr.target_soc ? \` (\${t.targetShort} \${dr.target_soc} %)\` : ""}\`);
    const sNow = sr.getElementById("pl-soc-now");
    const sAdd = sr.getElementById("pl-soc-add");
    const sMiss = sr.getElementById("pl-soc-miss");
    if (sNow) sNow.style.width = \`\${socNowPct}%\`;
    if (sAdd) sAdd.style.width = \`\${socAddPct}%\`;
    if (sMiss) sMiss.style.width = \`\${socMissPct}%\`;

    const slEff = sr.getElementById("sl-eff");
    if (slEff) slEff.value = String(sim.effInfo.efficiency);
    const btnEffAuto = sr.getElementById("btn-eff-auto");
    if (btnEffAuto) btnEffAuto.style.display = dr.charging_efficiency_manual ? "inline" : "none";
    setTxt("pl-eff-val", \`\${sim.effInfo.efficiency} %\`);
    setTxt("pl-eff-note", dr.charging_efficiency_manual
      ? \`\${t.effManual} (\${sim.effInfo.efficiency} %)\`
      : (sim.effInfo.count === 0
        ? t.effDefault100
        : \`\${t.effBased} \${sim.effInfo.count} \${t.effSessions}\${sim.effInfo.count > 1 ? "s" : ""} (\${t.effAvg} \${sim.effInfo.avgPowerKw.toFixed(1)} kW)\`));

    const modeHintEl = sr.getElementById("pl-mode-hint");
    if (modeHintEl) {
      modeHintEl.style.color = isPaused ? "#d97706" : "#0f766e";
      modeHintEl.textContent = isPaused
        ? t.hintPaused
        : (isImmediate ? \`\${t.hintImmediate}\${sim.lastSlot ? \` · \${t.estEnd} \${sim.lastSlot}\` : ""}\` : (dr.mode === "hc_only" ? t.hintHcOnly : t.hintHcDeadline));
    }

    const depLbl = sr.getElementById("pl-dep-lbl");
    if (depLbl) depLbl.textContent = \`\${t.departure}\${isImmediate ? \` (\${t.optionalLbl})\` : (isDeadline ? \` (\${t.requiredLbl})\` : "")}\`;
    const depField = sr.getElementById("pl-dep-field");
    if (depField) {
      depField.classList.toggle("disabled", isPaused || isImmediate);
      depField.classList.toggle("highlight", isDeadline && !isPaused);
    }
    const depIn = sr.getElementById("pl-dep");
    if (depIn) depIn.disabled = isPaused || isImmediate;
    ["sl-bat", "sl-soc-cur", "sl-soc-tgt", "pl-plug", "pl-phases", "pl-volt", "sl-hc-amps", "sl-hp-amps"].forEach((id) => {
      const el = sr.getElementById(id);
      if (el) el.disabled = isPaused;
    });
    sr.querySelectorAll("[data-pause-dim]").forEach((el) => el.classList.toggle("disabled", isPaused));

    const statusEl = sr.getElementById("pl-feasibility");
    if (statusEl) {
      if (isPaused) {
        statusEl.style.color = this._isDark(c.ui || {}) ? "#94a3b8" : "#475569";
        statusEl.textContent = t.statusPausedShort;
      } else if (sim.shortfall >= 0.05) {
        statusEl.style.color = sim.redHpBlocked ? "#be123c" : "#b45309";
        statusEl.textContent = \`\${t.statusShortfall} \${sim.shortfall.toFixed(1)} kWh \${t.statusBefore} \${dr.departure_time}\${sim.redHpBlocked ? \` · \${t.redHpBlockedNotice}\` : ""}\`;
      } else if (sim.firstSlot) {
        statusEl.style.color = "#0f766e";
        statusEl.textContent = \`\${t.targetOkShort} · \${sim.firstSlot} → \${sim.lastSlot}\${sim.redHpBlocked ? \` · \${t.redHpBlockedNotice}\` : ""}\`;
      } else {
        statusEl.style.color = "#0f766e";
        statusEl.textContent = t.statusNoCharge;
      }
    }

    const legRedEl = sr.getElementById("pl-leg-red-wrap");
    if (legRedEl) legRedEl.style.display = sim.redHpBlocked ? "inline-flex" : "none";

    const tempoBarEl = sr.getElementById("pl-tempo-bar");
    if (tempoBarEl) {
      tempoBarEl.style.display = sim.tariffMode === "tempo" ? "flex" : "none";
    }
    sr.querySelectorAll("[data-tempo-sim]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tempoSim === dr.tempo_color);
    });
    sr.querySelectorAll("[data-tmode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tmode === sim.tariffMode);
    });

    sr.querySelectorAll("[data-slot]").forEach((btn) => {
      const i = Number(btn.dataset.slot);
      const isOn = Boolean(dr.slots[i]);
      btn.classList.toggle("on", isOn);
      btn.classList.toggle("red-blocked", !isOn && sim.redHpBlocked);
      btn.title = !isOn && sim.redHpBlocked
        ? \`\${dazeSlotToHhmm(i)}–\${dazeSlotToHhmm(i + 1)} : \${t.blockedRedHpSlot}\`
        : \`\${dazeSlotToHhmm(i)}–\${dazeSlotToHhmm(i + 1)}\`;
    });

    for (const row of simRows) {
      const eId = row.charger.entry_id;
      const hint = sr.querySelector(\`[data-sim-row-hd="\${CSS.escape(eId)}"]\`);
      if (hint) {
        hint.textContent = \`\${this._chargerLabel(row.charger, chargers)} (\${row.dr.plug_in_time} → \${row.dr.departure_time} · \${row.dr.current_soc}% → \${row.dr.target_soc}%)\`;
      }
      sr.querySelectorAll(\`[data-sim-entry="\${CSS.escape(eId)}"]\`).forEach((cell) => {
        const i = Number(cell.dataset.simSlot);
        const a = row.sim.allocs[i];
        cell.classList.remove("sim-hc", "sim-hp", "sim-wait", "sim-abs", "sim-blocked");
        if (a.charging && a.usedFallbackHp) {
          cell.classList.add("sim-hp");
          cell.title = \`\${a.timeLabel} : \${t.slotHp} (\${a.amps} A · \${a.energyKwh.toFixed(2)} kWh)\`;
        } else if (a.charging) {
          cell.classList.add("sim-hc");
          cell.title = \`\${a.timeLabel} : \${t.slotHc} (\${a.amps} A · \${a.energyKwh.toFixed(2)} kWh)\`;
        } else if (a.inWindow && !a.isHc && row.sim.redHpBlocked) {
          cell.classList.add("sim-blocked");
          cell.title = \`\${a.timeLabel} : \${t.blockedRedHpSlot}\`;
        } else if (a.inWindow) {
          cell.classList.add("sim-wait");
          cell.title = \`\${a.timeLabel} : \${t.slotWait}\`;
        } else {
          cell.classList.add("sim-abs");
          cell.title = \`\${a.timeLabel} : \${t.slotAbsent}\`;
        }
      });
    }

    const fleetTbody = sr.getElementById("pl-fleet-tbody");
    if (fleetTbody) {
      fleetTbody.innerHTML = simRows.map(({ charger: ch, dr: chDr, sim: chSim }) => {
        const ok = chDr.mode === "paused" || chSim.shortfall < 0.05;
        return \`<tr>
          <td><strong>\${dazeEsc(this._chargerLabel(ch, chargers))}</strong></td>
          <td class="mono">\${chSim.hcPowerKw.toFixed(1)} kW (\${chSim.effectiveAmps} A)</td>
          <td class="mono">\${chDr.current_soc}% → \${chDr.target_soc}%</td>
          <td class="mono" style="text-align:right;">\${dazeEsc(dazeFormatDuration(chSim.totalMin))}</td>
          <td class="mono" style="text-align:right;">\${chSim.hcEnergy.toFixed(1)} / \${chSim.hpEnergy.toFixed(1)} kWh</td>
          <td class="mono" style="text-align:right;">\${chSim.costPlanned.toFixed(2)} \${dazeEsc(sym)}</td>
          <td class="\${ok ? "tbl-ok" : "tbl-warn"}">\${ok ? dazeEsc(t.targetOkShort) : \`-\${chSim.shortfall.toFixed(1)} kWh\`}</td>
        </tr>\`;
      }).join("");
    }

    sr.querySelectorAll("[data-pl-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.plMode === dr.mode);
    });

    const payloadPre = sr.getElementById("pl-payload-pre");
    if (payloadPre) {
      payloadPre.textContent = JSON.stringify(dazeBuildOcppPayload(c, dr, this._profilePurpose), null, 2);
    }
  }

  _syncDraftWindowsFromSlots(dr, sr) {
    const wins = dazeDeriveWindows(dr.slots);
    if (wins[0]) {
      dr.hc_start_1 = wins[0].start;
      dr.hc_end_1 = wins[0].end;
    } else {
      dr.hc_start_1 = "00:00";
      dr.hc_end_1 = "00:00";
    }
    if (wins[1]) {
      dr.hc_start_2 = wins[1].start;
      dr.hc_end_2 = wins[1].end;
    } else {
      dr.hc_start_2 = "";
      dr.hc_end_2 = "";
    }
    dr.presetId = dazeDetectPreset(dr.slots);
    const setVal = (id, v) => {
      const el = sr?.getElementById(id);
      if (el) el.value = v;
    };
    setVal("pl-preset", dr.presetId);
  }

  _render() {
    const chargers = this._state?.chargers || [];
    const c = this._currentCharger();
    const ui = c?.ui || {};
    const langCode = dazePanelLang(this._hass, ui.dashboard_language);
    const t = DAZE_PANEL_I18N[langCode];
    const dirAttr = langCode === "ar" ? "rtl" : "ltr";
    const dark = this._isDark(ui);

    const bgPage = dark ? "#020617" : "#f8fafc";
    const bgCard = dark ? "#0f172a" : "#ffffff";
    const bgSub = dark ? "#1e293b" : "#f8fafc";
    const border = dark ? "#1e293b" : "#e2e8f0";
    const textMain = dark ? "#f8fafc" : "#0f172a";
    const textMuted = dark ? "#94a3b8" : "#64748b";
    const btnBg = dark ? "#1e293b" : "#f1f5f9";
    const slotOff = dark ? "#1e293b" : "#e2e8f0";
    const waitSlotBg = dark ? "#334155" : "#cbd5e1";
    const absSlotBg = dark ? "#0f172a" : "#f1f5f9";

    const css = \`
      <style>
        :host { display:block; background:\${bgPage}; min-height:100vh; color:\${textMain}; font-family:var(--paper-font-body1_-_font-family, system-ui, -apple-system, sans-serif); }
        * { box-sizing:border-box; }
        .wrap { max-width:1180px; margin:0 auto; padding:24px 20px 56px; }
        .topbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; background:\${bgCard}; border:1px solid \${border}; border-radius:12px; padding:8px 10px; margin-bottom:16px; }
        .tabbar { display:flex; flex-wrap:wrap; gap:6px; }
        .tab { display:inline-flex; align-items:center; gap:7px; padding:8px 14px; border-radius:8px; border:none; background:transparent; color:\${textMuted}; font-size:12.5px; font-weight:600; cursor:pointer; white-space:nowrap; }
        .tab:hover { background:\${btnBg}; color:\${textMain}; }
        .tab.active { background:#0f766e; color:#fff; }
        .fleetbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; background:\${bgCard}; border:1px solid \${border}; border-radius:12px; padding:10px 14px; margin-bottom:18px; }
        .fleet-pills { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
        .fleet-pill { display:inline-flex; align-items:center; gap:8px; padding:6px 12px; border-radius:9px; border:1px solid \${border}; background:\${bgSub}; color:\${textMain}; font-size:12px; font-weight:600; cursor:pointer; }
        .fleet-pill:hover { border-color:#0f766e; }
        .fleet-pill.active { background:#0f766e; border-color:#0f766e; color:#fff; }
        .dot { width:8px; height:8px; border-radius:999px; background:#94a3b8; flex-shrink:0; }
        .dot.chg { background:#10b981; }
        .dot.wait { background:#f59e0b; }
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
        .kpis { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:12px; width:100%; }
        .kpis-4 { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:14px; margin-bottom:20px; }
        .kpi { background:\${bgCard}; border:1px solid \${border}; border-radius:12px; padding:16px 18px; }
        .kpi-subbox { background:\${bgSub}; border:1px solid \${border}; border-radius:10px; padding:12px 14px; }
        .kpi-lbl { font-size:11.5px; color:\${textMuted}; }
        .kpi-val { font-family:ui-monospace,monospace; font-size:20px; font-weight:700; margin-top:4px; font-variant-numeric:tabular-nums; }
        .kpi-note { font-size:11.5px; color:\${textMuted}; margin-top:3px; font-variant-numeric:tabular-nums; }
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
        .mono { font-family:ui-monospace,monospace; font-variant-numeric:tabular-nums; }
        .seg { display:inline-flex; background:\${bgSub}; border:1px solid \${border}; padding:3px; border-radius:9px; gap:2px; }
        .seg button { border:none; background:transparent; color:\${textMuted}; font-size:12px; font-weight:600; padding:6px 12px; border-radius:6px; cursor:pointer; }
        .seg button.active { background:\${bgCard}; color:\${textMain}; box-shadow:0 1px 2px rgba(0,0,0,.08); }
        input[type="time"], input[type="number"], input[type="search"], select { background:\${bgSub}; border:1px solid \${border}; color:\${textMain}; border-radius:8px; padding:7px 10px; font-size:12.5px; width:100%; }
        input[type="range"] { width:100%; accent-color:#0f766e; cursor:pointer; height:6px; }
        input[type="range"].amber { accent-color:#d97706; }
        input[type="checkbox"] { width:16px; height:16px; accent-color:#0f766e; }
        table { width:100%; border-collapse:collapse; font-size:12.5px; }
        th, td { text-align:left; padding:11px 14px; border-bottom:1px solid \${border}; }
        th { background:\${bgSub}; color:\${textMuted}; font-weight:600; font-size:11.5px; }
        tr:last-child td { border-bottom:none; }
        .mode-grid { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:8px; margin-bottom:16px; }
        .mode-card { text-align:left; border:1px solid \${border}; background:\${bgCard}; color:\${textMain}; border-radius:9px; padding:10px 12px; cursor:pointer; }
        .mode-card:hover { background:\${bgSub}; }
        .mode-card.active { border-color:#0d9488; background:\${dark ? "#134e4a" : "#f0fdfa"}; color:\${dark ? "#f0fdfa" : "#042f2e"}; }
        .mode-card strong { display:block; font-size:12px; }
        .mode-card span { display:block; font-size:11px; color:\${textMuted}; margin-top:2px; }
        .mode-card.active span { color:\${dark ? "#99f6e4" : "#0f766e"}; }
        .timeline-scroll { overflow-x:auto; padding-bottom:4px; }
        .timeline-inner { min-width:680px; user-select:none; }
        .slots-48 { display:grid; grid-template-columns:repeat(48, minmax(0, 1fr)); gap:2px; margin-top:6px; }
        .slot-hc { height:32px; border-radius:3px; border:none; background:\${slotOff}; cursor:pointer; padding:0; }
        .slot-hc.on { background:#0d9488; }
        .slot-hc.red-blocked { background:\${dark ? "#881337" : "#fecdd3"}; }
        .slot-hc:hover { filter:brightness(0.92); }
        .slot-sim { height:24px; border-radius:3px; }
        .slot-sim.sim-hc { background:#115e59; }
        .slot-sim.sim-hp { background:#f59e0b; }
        .slot-sim.sim-wait { background:\${waitSlotBg}; }
        .slot-sim.sim-blocked { background:\${dark ? "#4c0519" : "#ffe4e6"}; }
        .slot-sim.sim-abs { background:\${absSlotBg}; }
        .tempo-pill { display:inline-flex; align-items:center; gap:5px; padding:4px 9px; border-radius:7px; font-size:11.5px; font-weight:700; border:1px solid transparent; }
        .tempo-pill.blue { background:\${dark ? "#1e3a8a" : "#dbeafe"}; color:\${dark ? "#bfdbfe" : "#1d4ed8"}; border-color:\${dark ? "#2563eb" : "#bfdbfe"}; }
        .tempo-pill.white { background:\${dark ? "#334155" : "#f1f5f9"}; color:\${dark ? "#f1f5f9" : "#334155"}; border-color:\${dark ? "#475569" : "#cbd5e1"}; }
        .tempo-pill.red { background:\${dark ? "#7f1d1d" : "#fee2e2"}; color:\${dark ? "#fecaca" : "#b91c1c"}; border-color:\${dark ? "#dc2626" : "#fecaca"}; }
        .tempo-bar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:10px 14px; border-radius:10px; background:\${bgSub}; border:1px solid \${border}; margin-bottom:14px; }
        .tempo-btn { border:1px solid \${border}; background:\${bgCard}; color:\${textMain}; border-radius:7px; padding:5px 10px; font-size:11.5px; font-weight:600; cursor:pointer; }
        .tempo-btn.active[data-tempo-sim="blue"] { background:#1d4ed8; border-color:#1d4ed8; color:#fff; }
        .tempo-btn.active[data-tempo-sim="white"] { background:#334155; border-color:#334155; color:#fff; }
        .tempo-btn.active[data-tempo-sim="red"] { background:#be123c; border-color:#be123c; color:#fff; }
        .tempo-banner { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; padding:12px 16px; border-radius:10px; margin-bottom:16px; font-size:12.5px; font-weight:600; border:1px solid; }
        .tempo-banner.blocked { background:\${dark ? "#4c0519" : "#fff1f2"}; color:\${dark ? "#fecdd3" : "#9f1239"}; border-color:\${dark ? "#be123c" : "#fecdd3"}; }
        .tempo-banner.unlocked { background:\${dark ? "#451a03" : "#fffbeb"}; color:\${dark ? "#fde68a" : "#92400e"}; border-color:\${dark ? "#d97706" : "#fde68a"}; }
        .slot-hours { display:flex; justify-content:space-between; font-size:11px; color:\${textMuted}; margin-top:6px; font-family:ui-monospace,monospace; }
        .legend-row { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding-top:14px; margin-top:14px; border-top:1px solid \${border}; font-size:12px; }
        .legend-items { display:flex; flex-wrap:wrap; gap:14px; align-items:center; color:\${textMuted}; }
        .leg { display:inline-flex; align-items:center; gap:6px; }
        .swatch { width:10px; height:10px; border-radius:2px; display:inline-block; }
        .split-2 { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:20px; align-items:start; }
        .split-sim { display:grid; grid-template-columns:7fr 5fr; gap:18px; align-items:start; }
        .grid-2 { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:14px; }
        .grid-4 { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:10px; }
        .tempo-grid-2 { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px; }
        .sim-chips { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
        .sim-chip { display:inline-flex; align-items:center; gap:7px; padding:6px 12px; border-radius:8px; border:1px solid \${border}; background:\${bgSub}; color:\${textMain}; font-size:12px; font-weight:600; cursor:pointer; }
        .sim-chip.checked { border-color:#0d9488; background:\${dark ? "#134e4a" : "#f0fdfa"}; color:\${dark ? "#ccfbf1" : "#115e59"}; }
        .sim-row-hd { font-size:11.5px; color:\${textMuted}; margin-top:10px; }
        .soc-bar { height:8px; border-radius:999px; background:\${dark ? "#1e293b" : "#e2e8f0"}; overflow:hidden; display:flex; margin-top:6px; }
        .soc-now { background:rgba(148,163,184,0.75); height:100%; transition:width .15s; }
        .soc-add { background:#0d9488; height:100%; transition:width .15s; }
        .soc-miss { background:rgba(245,158,11,0.7); height:100%; transition:width .15s; }
        .eff-box { background:\${bgSub}; border:1px solid \${border}; border-radius:10px; padding:12px 14px; margin-top:12px; }
        .eff-track { height:6px; border-radius:999px; background:\${dark ? "#1e293b" : "#e2e8f0"}; overflow:hidden; margin-top:6px; }
        .eff-fill { height:100%; background:#0d9488; border-radius:999px; transition:width .2s; }
        .tbl-ok { color:\${dark ? "#2dd4bf" : "#0f766e"}; font-weight:600; white-space:nowrap; }
        .tbl-warn { color:#d97706; font-weight:600; white-space:nowrap; }
        .field.disabled, .slider-box.disabled { opacity:.5; }
        .field.highlight input, .field.highlight select { border-color:#0d9488; box-shadow:0 0 0 2px rgba(13,148,136,0.18); }
        .field label { display:block; font-size:11.5px; color:\${textMuted}; font-weight:600; margin-bottom:4px; }
        .slider-box { margin-bottom:12px; }
        .slider-hd { display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px; }
        input:disabled, select:disabled { cursor:not-allowed; opacity:.7; }
        .dark-card { background:#0f172a; color:#f1f5f9; border:1px solid #1e293b; border-radius:14px; overflow:hidden; margin-top:16px; }
        .dark-hd { padding:13px 16px; border-bottom:1px solid #1e293b; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; }
        .dark-pre { margin:0; padding:14px 16px; font-size:11px; font-family:ui-monospace,monospace; color:#99f6e4; overflow-x:auto; max-height:240px; line-height:1.45; background:#0b1222; }
        .dark-ft { padding:9px 16px; border-top:1px solid #1e293b; background:#020617; font-size:11px; color:#94a3b8; }
        .notice { padding:10px 14px; border-radius:9px; font-size:12.5px; font-weight:600; margin-bottom:16px; }
        .notice.ok { background:#ccfbf1; color:#115e59; border:1px solid #99f6e4; }
        .notice.err { background:#fee2e2; color:#991b1b; border:1px solid #fecaca; }
        @media (max-width: 960px) {
          .kpis-4 { grid-template-columns:repeat(2, minmax(0, 1fr)); }
          .split-2, .split-sim { grid-template-columns:1fr; }
          .mode-grid { grid-template-columns:repeat(2, minmax(0, 1fr)); }
          .grid-4 { grid-template-columns:repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 640px) {
          .kpis, .kpis-4, .phases, .grid-2, .grid-4, .mode-grid { grid-template-columns:1fr; }
        }
      </style>
    \`;

    if (!c) {
      this.shadowRoot.innerHTML = \`\${css}<div class="wrap" dir="\${dirAttr}"><div class="card"><div class="card-bd">\${dazeEsc(t.empty)}</div></div></div>\`;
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
    const histData = this._historyByEntry[c.entry_id] || { sessions: [], power_points: [], total_kwh: 0, total_cost: 0 };
    const liveSamples = this._liveSamplesByEntry[c.entry_id] || [];
    const chartPoints = histData.power_points?.length >= 2 ? histData.power_points : liveSamples;
    const fleetTotalKw = chargers.reduce((acc, item) => acc + Number(item.data?.power_kw ?? 0), 0);
    const cLabel = this._chargerLabel(c, chargers);

    const fleetBarHtml = chargers.length > 1 ? \`
      <div class="fleetbar">
        <div class="fleet-pills">
          <span style="font-size:11.5px;font-weight:700;color:\${textMuted};text-transform:uppercase;letter-spacing:.04em;">\${dazeEsc(t.fleetTitle)} (\${chargers.length})</span>
          \${chargers.map((item) => {
            const active = item.entry_id === c.entry_id;
            const chg = Boolean(item.data?.charging);
            const wt = !chg && Boolean(item.data?.plugged);
            const kw = Number(item.data?.power_kw ?? 0).toFixed(1);
            return \`
              <button class="fleet-pill \${active ? "active" : ""}" data-pick-entry="\${dazeEsc(item.entry_id)}">
                <span class="dot \${chg ? "chg" : (wt ? "wait" : "")}"></span>
                <span>\${dazeEsc(this._chargerLabel(item, chargers))}</span>
                <span class="mono" style="opacity:.85;">\${kw} kW</span>
              </button>
            \`;
          }).join("")}
        </div>
        <span class="badge">\${dazeEsc(t.fleetTotal)} : \${fleetTotalKw.toFixed(1)} kW</span>
      </div>
    \` : "";

    let bodyHtml = "";

    if (this._activeTab === "overview") {
      const modeBtns = ["hc_only", "hc_deadline", "immediate", "paused"].map((m) => \`
        <button class="btn \${c.mode === m ? "btn-primary" : "btn-outline"}" data-mode="\${m}" style="padding:6px 10px;font-size:11.5px;">\${dazeEsc(t.modes[m])}</button>
      \`).join("");

      const isTempoCharger = c.tariff_mode === "tempo";
      const curTempoColor = d.tempo_color || c.tempo_default_color || "blue";
      const tmwTempoColor = d.tempo_tomorrow_color || c.tempo_tomorrow_color;
      const tempoHeaderBadges = isTempoCharger ? \`
        <span class="tempo-pill \${dazeEsc(curTempoColor)}">\${dazeEsc(t.tempoColors[curTempoColor] || curTempoColor)}</span>
        \${tmwTempoColor ? \`<span class="tempo-pill \${dazeEsc(tmwTempoColor)}">\${dazeEsc(t.tempoTomorrowLabel)}: \${dazeEsc(t.tempoColors[tmwTempoColor] || tmwTempoColor)}</span>\` : ""}
      \` : "";
      const redDayBannerHtml = isTempoCharger && curTempoColor === "red" ? \`
        <div class="tempo-banner \${c.tempo_allow_red_hp ? "unlocked" : "blocked"}">
          <span>\${dazeEsc(c.tempo_allow_red_hp ? t.redHpUnlockedBanner : t.redHpBlockedBanner)}</span>
          <button type="button" class="btn \${c.tempo_allow_red_hp ? "btn-outline" : "btn-warn"}" id="btn-toggle-red-hp" style="padding:6px 12px;font-size:12px;">
            \${dazeEsc(c.tempo_allow_red_hp ? t.lockRedHp : t.unlockRedHp)}
          </button>
        </div>
      \` : "";

      bodyHtml = \`
        \${redDayBannerHtml}
        <div class="card">
          <div class="card-hd">
            <div class="brand">
              <img src="/api/brands/integration/${domain}/icon.png" alt="Daze" onerror="this.style.display='none'" />
              <div>
                <h1 class="title">\${dazeEsc(ui.panel_title || "${config.panelTitle}")}</h1>
                <div class="sub">\${dazeEsc(cLabel)} · \${dazeEsc(d.planner_state || d.ocpp_status || t.waiting)} · \${dazeEsc(Number(d.tariff_price ?? 0).toFixed(4))} \${dazeEsc(sym)}/kWh</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              \${tempoHeaderBadges}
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
                  <div class="kpi-subbox"><div class="kpi-lbl">\${dazeEsc(t.session)}</div><div class="kpi-val">\${Number(d.session_kwh ?? 0).toFixed(1)} kWh</div></div>
                  <div class="kpi-subbox"><div class="kpi-lbl">\${dazeEsc(t.duration)}</div><div class="kpi-val">\${dazeEsc(dazeFormatDuration(d.estimated_duration_min ?? 0))}</div></div>
                  <div class="kpi-subbox"><div class="kpi-lbl">\${dazeEsc(t.estimatedCost)}</div><div class="kpi-val">\${Number(d.estimated_cost ?? (Number(d.session_kwh ?? 0) * Number(d.tariff_price ?? 0))).toFixed(2)} \${dazeEsc(sym)}</div></div>
                  <div class="kpi-subbox"><div class="kpi-lbl">\${dazeEsc(t.nextHc)}</div><div class="kpi-val" style="font-size:15px;">\${dazeEsc(d.next_hc_start || "—")}</div></div>
                </div>
                <div class="actions">
                  <button class="btn \${d.charging || c.force_boost ? "btn-primary" : ""}" data-act="start"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg><span>\${dazeEsc(c.enabled ? t.start : t.resume)}</span></button>
                  <button class="btn \${!c.enabled && c.mode !== "paused" ? "btn-warn" : ""}" data-act="pause"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg><span>\${dazeEsc(t.pauseHc)}</span></button>
                  <button class="btn \${c.mode === "paused" && !c.force_boost ? "btn-warn" : ""}" data-act="stop"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"></rect></svg><span>\${dazeEsc(t.stop)}</span></button>
                  <button class="btn btn-outline" data-act="clear_profile"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path></svg><span>\${dazeEsc(t.clearProfile)}</span></button>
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
      const filtered = (histData.sessions || []).filter((s) => !q || String(s.date).toLowerCase().includes(q) || String(s.mode).toLowerCase().includes(q));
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
              <div class="kpi-subbox"><div class="kpi-lbl">\${dazeEsc(t.sessionsCount)}</div><div class="kpi-val">\${filtered.length}</div></div>
              <div class="kpi-subbox"><div class="kpi-lbl">\${dazeEsc(t.totalEnergy)}</div><div class="kpi-val">\${sumKwh.toFixed(1)} kWh</div></div>
              <div class="kpi-subbox"><div class="kpi-lbl">\${dazeEsc(t.estimatedCost)}</div><div class="kpi-val">\${sumCost.toFixed(2)} \${dazeEsc(sym)}</div></div>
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
      const dr = this._syncDraft(c, false);
      const included = this._effectiveSimChargers(chargers, c);
      const simRows = included.map((ch) => {
        const chDr = this._syncDraft(ch, false);
        const chSessions = this._historyByEntry[ch.entry_id]?.sessions || [];
        return { charger: ch, dr: chDr, sim: dazeSimulatePlan(ch, chDr, dr.slots, dr, chSessions) };
      });
      const activeRow = simRows.find((r) => r.charger.entry_id === c.entry_id) || {
        charger: c,
        dr,
        sim: dazeSimulatePlan(c, dr, dr.slots, dr, this._historyByEntry[c.entry_id]?.sessions || []),
      };
      const sim = activeRow.sim;
      const isFleet = simRows.length > 1;
      const fleetGridKwh = simRows.reduce((a, r) => a + r.sim.energyGrid, 0);
      const fleetCost = simRows.reduce((a, r) => a + r.sim.costPlanned, 0);
      const fleetCostHp = simRows.reduce((a, r) => a + r.sim.costHp, 0);
      const fleetSavings = simRows.reduce((a, r) => a + r.sim.savings, 0);
      const fleetSavingsPct = fleetCostHp > 0 ? (fleetSavings / fleetCostHp) * 100 : 0;
      const fleetDurMin = simRows.reduce((m, r) => Math.max(m, r.sim.totalMin), 0);

      const hcHoursStr = (dr.slots.filter(Boolean).length * 0.5).toFixed(1);
      const winsText = sim.derivedWindows.length ? sim.derivedWindows.map((w) => \`\${w.start}–\${w.end}\`).join(" · ") : t.noHcWindow;
      const payloadJson = JSON.stringify(dazeBuildOcppPayload(c, dr, this._profilePurpose), null, 2);
      const isPaused = dr.mode === "paused";
      const isImmediate = dr.mode === "immediate";
      const isDeadline = dr.mode === "hc_deadline";
      const effTariffMode = sim.tariffMode;
      const showTempo = effTariffMode === "tempo";
      const liveTempoCol = d.tempo_color || c.tempo_default_color || "blue";
      const tmwTempoCol = d.tempo_tomorrow_color || c.tempo_tomorrow_color;

      const socNowPct = Math.max(0, Math.min(100, Number(dr.current_soc || 0)));
      const socAddPct = Math.max(0, Math.min(100 - socNowPct, sim.achievedSoc - socNowPct));
      const socMissPct = Math.max(0, Math.min(100 - socNowPct - socAddPct, Number(dr.target_soc || 0) - sim.achievedSoc));
      const effNote = dr.charging_efficiency_manual
        ? \`\${t.effManual} (\${sim.effInfo.efficiency} %)\`
        : (sim.effInfo.count === 0
          ? t.effDefault100
          : \`\${t.effBased} \${sim.effInfo.count} \${t.effSessions}\${sim.effInfo.count > 1 ? "s" : ""} (\${t.effAvg} \${sim.effInfo.avgPowerKw.toFixed(1)} kW)\`);
      const modeHint = isPaused
        ? t.hintPaused
        : (isImmediate ? \`\${t.hintImmediate}\${sim.lastSlot ? \` · \${t.estEnd} \${sim.lastSlot}\` : ""}\` : (dr.mode === "hc_only" ? t.hintHcOnly : t.hintHcDeadline));

      const feasibilityColor = isPaused
        ? textMuted
        : (sim.shortfall >= 0.05 ? (sim.redHpBlocked ? "#be123c" : "#b45309") : "#0f766e");
      const feasibilityTxt = isPaused
        ? t.statusPausedShort
        : (sim.shortfall >= 0.05
          ? \`\${t.statusShortfall} \${sim.shortfall.toFixed(1)} kWh \${t.statusBefore} \${dr.departure_time}\${sim.redHpBlocked ? \` · \${t.redHpBlockedNotice}\` : ""}\`
          : (sim.firstSlot
            ? \`\${t.targetOkShort} · \${sim.firstSlot} → \${sim.lastSlot}\${sim.redHpBlocked ? \` · \${t.redHpBlockedNotice}\` : ""}\`
            : t.statusNoCharge));

      const modeCardsMeta = [
        ["hc_only", t.modes.hc_only, t.modeHcOnlyShort],
        ["hc_deadline", t.modes.hc_deadline, t.modeHcDeadlineShort],
        ["immediate", t.modes.immediate, t.modeImmediateShort],
        ["paused", t.modePausedTitle, t.modePausedShort],
      ];

      const tariffEditorHtml = effTariffMode === "fixed"
        ? \`<div class="field"><label>\${dazeEsc(t.fixedPriceLbl)} (\${dazeEsc(sym)}/kWh)</label><input type="number" step="0.0001" min="0" id="pl-pfixed" value="\${Number(dr.price_fixed ?? 0.1952)}" /></div>\`
        : (effTariffMode === "tempo"
          ? \`<div class="tempo-grid-2">
              <div class="field"><label>\${dazeEsc(t.tempoColors.blue)} HC</label><input type="number" step="0.0001" min="0" data-tempo-rate="blue:hc" value="\${dr.tempo_rates.blue.hc}" /></div>
              <div class="field"><label>\${dazeEsc(t.tempoColors.blue)} HP</label><input type="number" step="0.0001" min="0" data-tempo-rate="blue:hp" value="\${dr.tempo_rates.blue.hp}" /></div>
              <div class="field"><label>\${dazeEsc(t.tempoColors.white)} HC</label><input type="number" step="0.0001" min="0" data-tempo-rate="white:hc" value="\${dr.tempo_rates.white.hc}" /></div>
              <div class="field"><label>\${dazeEsc(t.tempoColors.white)} HP</label><input type="number" step="0.0001" min="0" data-tempo-rate="white:hp" value="\${dr.tempo_rates.white.hp}" /></div>
              <div class="field"><label>\${dazeEsc(t.tempoColors.red)} HC</label><input type="number" step="0.0001" min="0" data-tempo-rate="red:hc" value="\${dr.tempo_rates.red.hc}" /></div>
              <div class="field"><label>\${dazeEsc(t.tempoColors.red)} HP</label><input type="number" step="0.0001" min="0" data-tempo-rate="red:hp" value="\${dr.tempo_rates.red.hp}" /></div>
            </div>\`
          : \`<div class="grid-2">
              <div class="field"><label>\${dazeEsc(t.priceHc)} (\${dazeEsc(sym)}/kWh)</label><input type="number" step="0.0001" min="0" id="pl-phc" value="\${dr.price_hc}" /></div>
              <div class="field"><label>\${dazeEsc(t.priceHp)} (\${dazeEsc(sym)}/kWh)</label><input type="number" step="0.0001" min="0" id="pl-php" value="\${dr.price_hp}" /></div>
            </div>\`);

      const fleetSimTableHtml = isFleet ? \`
        <div class="card">
          <div class="card-hd" style="padding:13px 20px;">
            <h3 class="title" style="font-size:14.5px;">\${dazeEsc(t.fleetSimTitle)}</h3>
            <span class="sub mono">\${simRows.length}</span>
          </div>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr>
                  <th>\${dazeEsc(t.colCharger)}</th>
                  <th>\${dazeEsc(t.colPower)}</th>
                  <th>\${dazeEsc(t.colBattery)}</th>
                  <th style="text-align:right;">\${dazeEsc(t.colDuration)}</th>
                  <th style="text-align:right;">HC / HP</th>
                  <th style="text-align:right;">\${dazeEsc(t.colCost)}</th>
                  <th>\${dazeEsc(t.colStatus)}</th>
                </tr>
              </thead>
              <tbody id="pl-fleet-tbody">
                \${simRows.map(({ charger: ch, dr: chDr, sim: chSim }) => {
                  const ok = chDr.mode === "paused" || chSim.shortfall < 0.05;
                  return \`<tr>
                    <td><strong>\${dazeEsc(this._chargerLabel(ch, chargers))}</strong></td>
                    <td class="mono">\${chSim.hcPowerKw.toFixed(1)} kW (\${chSim.effectiveAmps} A)</td>
                    <td class="mono">\${chDr.current_soc}% → \${chDr.target_soc}%</td>
                    <td class="mono" style="text-align:right;">\${dazeEsc(dazeFormatDuration(chSim.totalMin))}</td>
                    <td class="mono" style="text-align:right;">\${chSim.hcEnergy.toFixed(1)} / \${chSim.hpEnergy.toFixed(1)} kWh</td>
                    <td class="mono" style="text-align:right;">\${chSim.costPlanned.toFixed(2)} \${dazeEsc(sym)}</td>
                    <td class="\${ok ? "tbl-ok" : "tbl-warn"}">\${ok ? dazeEsc(t.targetOkShort) : \`-\${chSim.shortfall.toFixed(1)} kWh\`}</td>
                  </tr>\`;
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>
      \` : "";

      bodyHtml = \`
        <div class="card">
          <div class="card-bd" style="padding:18px 22px;">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;">
              <div>
                <h2 class="title" style="font-size:17px;">\${dazeEsc(t.simTitle)}</h2>
                <div class="sub">\${dazeEsc(t.simSubtitle)}</div>
              </div>
              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                <select id="pl-preset" style="width:auto;min-width:210px;">
                  \${DAZE_PRESETS.map((p) => \`<option value="\${p.id}" \${dr.presetId === p.id ? "selected" : ""}>\${dazeEsc(t[p.nameKey])}</option>\`).join("")}
                  <option value="custom" \${dr.presetId === "custom" ? "selected" : ""}>\${dazeEsc(t.presetCustom)}</option>
                </select>
                \${chargers.length > 1 ? \`
                  <button type="button" class="btn btn-outline" id="btn-sim-all" style="padding:7px 12px;font-size:12px;">\${dazeEsc(t.allChargers)}</button>
                  <button type="button" class="btn btn-outline" id="btn-sim-one" style="padding:7px 12px;font-size:12px;">\${dazeEsc(t.activeCharger)}</button>
                \` : ""}
              </div>
            </div>
            \${chargers.length > 1 ? \`
              <div class="sim-chips">
                \${chargers.map((ch) => {
                  const checked = included.some((x) => x.entry_id === ch.entry_id);
                  return \`<label class="sim-chip \${checked ? "checked" : ""}">
                    <input type="checkbox" data-sim-check="\${dazeEsc(ch.entry_id)}" \${checked ? "checked" : ""} />
                    <span>\${dazeEsc(this._chargerLabel(ch, chargers))}</span>
                  </label>\`;
                }).join("")}
              </div>
            \` : ""}
          </div>
        </div>

        <div class="kpis-4">
          <div class="kpi">
            <div class="kpi-lbl" id="kpi-grid-lbl">\${dazeEsc(isFleet ? \`\${t.kpiEnergyShort} (\${simRows.length})\` : t.kpiEnergyShort)}</div>
            <div class="kpi-val" id="kpi-grid-val">\${(isFleet ? fleetGridKwh : sim.energyGrid).toFixed(1)} kWh</div>
            <div class="kpi-note" id="kpi-grid-sub">\${dazeEsc(isFleet ? t.simFleetNote : (isPaused ? "0 A · —" : \`+\${sim.energyBattery.toFixed(1)} kWh (\${dr.current_soc}% → \${sim.achievedSoc}%)\`))}</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">\${dazeEsc(t.kpiDurationShort)}</div>
            <div class="kpi-val" id="kpi-dur-val">\${dazeEsc(dazeFormatDuration(isFleet ? fleetDurMin : sim.totalMin))}</div>
            <div class="kpi-note" id="kpi-dur-sub">\${sim.hcPowerKw.toFixed(1)} kW (\${sim.effectiveAmps} A · \${dazeEsc(sim.phases === 3 ? t.triLabel : t.monoLabel)})</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">\${dazeEsc(t.kpiCostShort)}</div>
            <div class="kpi-val" id="kpi-cost-val">\${(isFleet ? fleetCost : sim.costPlanned).toFixed(2)} \${dazeEsc(sym)}</div>
            <div class="kpi-note" id="kpi-cost-sub">\${dazeEsc(t.vsHpShort)} \${(isFleet ? fleetCostHp : sim.costHp).toFixed(2)} \${dazeEsc(sym)}</div>
          </div>
          <div class="kpi">
            <div class="kpi-lbl">\${dazeEsc(t.kpiSavingsShort)}</div>
            <div class="kpi-val" id="kpi-sav-val" style="color:#0f766e;">\${(isFleet ? fleetSavings : sim.savings).toFixed(2)} \${dazeEsc(sym)}</div>
            <div class="kpi-note" id="kpi-sav-sub">\${(isFleet ? fleetSavingsPct : sim.savingsPct).toFixed(0)} \${dazeEsc(t.kpiSavingsSub)}</div>
          </div>
        </div>

        <div class="card">
          <div class="card-hd">
            <div>
              <h3 class="title" style="font-size:15px;">\${dazeEsc(t.timelineShortTitle)}</h3>
              <div class="sub mono" id="pl-win-summary">\${hcHoursStr} \${dazeEsc(t.hcWindowLabel)} · \${dazeEsc(winsText)}</div>
            </div>
            <div class="seg">
              <button type="button" data-tmode="tou" class="\${effTariffMode === "tou" ? "active" : ""}">\${dazeEsc(t.touLabel)}</button>
              <button type="button" data-tmode="tempo" class="\${effTariffMode === "tempo" ? "active" : ""}">\${dazeEsc(t.tempoLabel)}</button>
              <button type="button" data-tmode="fixed" class="\${effTariffMode === "fixed" ? "active" : ""}">\${dazeEsc(t.fixedTariff)}</button>
            </div>
          </div>
          <div class="card-bd">
            <div class="tempo-bar" id="pl-tempo-bar" style="display:\${showTempo ? "flex" : "none"};">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span style="font-size:11.5px;color:\${textMuted};">\${dazeEsc(t.tempoRangeHint)}</span>
                \${["blue", "white", "red"].map((col) => \`
                  <button type="button" class="tempo-btn \${dr.tempo_color === col ? "active" : ""}" data-tempo-sim="\${col}">\${dazeEsc(t.tempoColors[col])}</button>
                \`).join("")}
                \${tmwTempoCol ? \`<span class="tempo-pill \${dazeEsc(tmwTempoCol)}">\${dazeEsc(t.tempoTomorrowLabel)}: \${dazeEsc(t.tempoColors[tmwTempoCol] || tmwTempoCol)}</span>\` : ""}
              </div>
              <label style="display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:600;cursor:pointer;">
                <input type="checkbox" id="pl-tempo-red-hp" \${dr.tempo_allow_red_hp ? "checked" : ""} />
                <span>\${dazeEsc(t.allowRedHp)}</span>
              </label>
            </div>

            <div class="mode-grid">
              \${modeCardsMeta.map(([m, label, desc]) => \`
                <button type="button" class="mode-card \${dr.mode === m ? "active" : ""}" data-pl-mode="\${m}">
                  <strong>\${dazeEsc(label)}</strong>
                  <span>\${dazeEsc(desc)}</span>
                </button>
              \`).join("")}
            </div>

            <div class="timeline-scroll">
              <div class="timeline-inner">
                <div style="font-size:11.5px;color:\${textMuted};">\${dazeEsc(t.tariffRowHint)}</div>
                <div class="slots-48">
                  \${dr.slots.map((on, i) => {
                    const rb = !on && sim.redHpBlocked;
                    const tip = rb ? \`\${dazeSlotToHhmm(i)}–\${dazeSlotToHhmm(i + 1)} : \${t.blockedRedHpSlot}\` : \`\${dazeSlotToHhmm(i)}–\${dazeSlotToHhmm(i + 1)}\`;
                    return \`<button type="button" class="slot-hc \${on ? "on" : ""} \${rb ? "red-blocked" : ""}" data-slot="\${i}" title="\${dazeEsc(tip)}"></button>\`;
                  }).join("")}
                </div>

                \${simRows.map(({ charger: ch, dr: chDr, sim: chSim }) => \`
                  <div class="sim-row-hd" data-sim-row-hd="\${dazeEsc(ch.entry_id)}">\${dazeEsc(this._chargerLabel(ch, chargers))} (\${dazeEsc(chDr.plug_in_time)} → \${dazeEsc(chDr.departure_time)} · \${chDr.current_soc}% → \${chDr.target_soc}%)</div>
                  <div class="slots-48">
                    \${chSim.allocs.map((a) => {
                      const blockedSlot = !a.charging && a.inWindow && !a.isHc && chSim.redHpBlocked;
                      const cls = a.charging && a.usedFallbackHp ? "sim-hp" : (a.charging ? "sim-hc" : (blockedSlot ? "sim-blocked" : (a.inWindow ? "sim-wait" : "sim-abs")));
                      const tip = a.charging && a.usedFallbackHp
                        ? \`\${a.timeLabel} : \${t.slotHp} (\${a.amps} A · \${a.energyKwh.toFixed(2)} kWh)\`
                        : (a.charging ? \`\${a.timeLabel} : \${t.slotHc} (\${a.amps} A · \${a.energyKwh.toFixed(2)} kWh)\`
                        : (blockedSlot ? \`\${a.timeLabel} : \${t.blockedRedHpSlot}\`
                        : (a.inWindow ? \`\${a.timeLabel} : \${t.slotWait}\` : \`\${a.timeLabel} : \${t.slotAbsent}\`)));
                      return \`<div class="slot-sim \${cls}" data-sim-entry="\${dazeEsc(ch.entry_id)}" data-sim-slot="\${a.slotIndex}" title="\${dazeEsc(tip)}"></div>\`;
                    }).join("")}
                  </div>
                \`).join("")}

                <div class="slot-hours">
                  <span>00h</span><span>03h</span><span>06h</span><span>09h</span><span>12h</span><span>15h</span><span>18h</span><span>21h</span><span>24h</span>
                </div>
              </div>
            </div>

            <div class="legend-row">
              <div class="legend-items">
                <span class="leg"><span class="swatch" style="background:#0d9488;"></span>HC</span>
                <span class="leg"><span class="swatch" style="background:#115e59;"></span><span id="pl-leg-hc">\${dazeEsc(t.legendChargeHc)} (\${sim.hcEnergy.toFixed(1)} kWh)</span></span>
                <span class="leg"><span class="swatch" style="background:#f59e0b;"></span><span id="pl-leg-hp">\${dazeEsc(t.legendFallbackHp)} (\${sim.hpEnergy.toFixed(1)} kWh)</span></span>
                <span class="leg" id="pl-leg-red-wrap" style="display:\${sim.redHpBlocked ? "inline-flex" : "none"};"><span class="swatch" style="background:#fecdd3;"></span>\${dazeEsc(t.blockedRedHpLegend)}</span>
              </div>
              <div id="pl-feasibility" style="font-weight:600;color:\${feasibilityColor};">\${dazeEsc(feasibilityTxt)}</div>
            </div>
          </div>
        </div>

        \${fleetSimTableHtml}

        <div class="split-sim">
          <div class="card">
            <div class="card-hd">
              <h3 class="title" style="font-size:15px;">\${dazeEsc(t.vehicleChargerTitle)}</h3>
              <span class="sub">\${dazeEsc(cLabel)}</span>
            </div>
            <div class="card-bd">
              <div id="pl-mode-hint" style="font-size:12px;font-weight:600;margin-bottom:12px;color:\${isPaused ? "#d97706" : "#0f766e"};">\${dazeEsc(modeHint)}</div>

              <div class="kpi-subbox" style="margin-bottom:14px;">
                <div class="row-between">
                  <span style="color:\${textMuted};">\${dazeEsc(t.achievedLevel)}</span>
                  <strong class="mono" id="pl-soc-summary">\${dr.current_soc} % → \${sim.achievedSoc} %\${sim.achievedSoc < dr.target_soc ? \` (\${dazeEsc(t.targetShort)} \${dr.target_soc} %)\` : ""}</strong>
                </div>
                <div class="soc-bar">
                  <div class="soc-now" id="pl-soc-now" style="width:\${socNowPct}%;"></div>
                  <div class="soc-add" id="pl-soc-add" style="width:\${socAddPct}%;"></div>
                  <div class="soc-miss" id="pl-soc-miss" style="width:\${socMissPct}%;"></div>
                </div>
              </div>

              <div class="slider-box \${isPaused ? "disabled" : ""}" data-pause-dim>
                <div class="slider-hd"><span>\${dazeEsc(t.batCap)}</span><strong class="mono" id="val-bat">\${dr.battery_capacity_kwh} kWh</strong></div>
                <input type="range" min="20" max="120" step="2" id="sl-bat" value="\${dr.battery_capacity_kwh}" \${isPaused ? "disabled" : ""} />
              </div>

              <div class="grid-2">
                <div class="slider-box \${isPaused ? "disabled" : ""}" data-pause-dim>
                  <div class="slider-hd"><span>\${dazeEsc(t.socCur)}</span><strong class="mono" id="val-soc-cur">\${dr.current_soc} %</strong></div>
                  <input type="range" min="0" max="99" step="1" id="sl-soc-cur" value="\${dr.current_soc}" \${isPaused ? "disabled" : ""} />
                </div>
                <div class="slider-box \${isPaused ? "disabled" : ""}" data-pause-dim>
                  <div class="slider-hd"><span>\${dazeEsc(t.socTarget)}</span><strong class="mono" id="val-soc-tgt">\${dr.target_soc} %</strong></div>
                  <input type="range" min="1" max="100" step="1" id="sl-soc-tgt" value="\${dr.target_soc}" \${isPaused ? "disabled" : ""} />
                </div>
              </div>

              <div class="grid-4" style="margin-bottom:12px;">
                <div class="field \${isPaused ? "disabled" : ""}" data-pause-dim>
                  <label>\${dazeEsc(t.plugIn)}</label>
                  <input type="time" id="pl-plug" value="\${dazeEsc(dr.plug_in_time)}" \${isPaused ? "disabled" : ""} />
                </div>
                <div class="field \${isPaused || isImmediate ? "disabled" : ""} \${isDeadline && !isPaused ? "highlight" : ""}" id="pl-dep-field">
                  <label id="pl-dep-lbl">\${dazeEsc(t.departure)}\${isImmediate ? \` (\${dazeEsc(t.optionalLbl)})\` : (isDeadline ? \` (\${dazeEsc(t.requiredLbl)})\` : "")}</label>
                  <input type="time" id="pl-dep" value="\${dazeEsc(dr.departure_time)}" \${isPaused || isImmediate ? "disabled" : ""} />
                </div>
                <div class="field \${isPaused ? "disabled" : ""}" data-pause-dim>
                  <label>\${dazeEsc(t.supplyLbl)}</label>
                  <select id="pl-phases" \${isPaused ? "disabled" : ""}>
                    <option value="1" \${Number(dr.phases) !== 3 ? "selected" : ""}>\${dazeEsc(t.monoLabel)}</option>
                    <option value="3" \${Number(dr.phases) === 3 ? "selected" : ""}>\${dazeEsc(t.triLabel)}</option>
                  </select>
                </div>
                <div class="field \${isPaused ? "disabled" : ""}" data-pause-dim>
                  <label>\${dazeEsc(t.voltageLbl)}</label>
                  <input type="number" min="100" max="480" step="1" id="pl-volt" value="\${dr.voltage}" \${isPaused ? "disabled" : ""} />
                </div>
              </div>

              <div class="grid-2">
                <div class="slider-box \${isPaused ? "disabled" : ""}" data-pause-dim>
                  <div class="slider-hd"><span>\${dazeEsc(t.hcAmps)}</span><strong class="mono" id="val-hc-amps">\${dr.hc_amps} A</strong></div>
                  <input type="range" min="\${c.min_amps}" max="\${c.max_amps}" step="1" id="sl-hc-amps" value="\${dr.hc_amps}" \${isPaused ? "disabled" : ""} />
                </div>
                <div class="slider-box \${isPaused ? "disabled" : ""}" data-pause-dim>
                  <div class="slider-hd"><span>\${dazeEsc(t.hpAmps)}</span><strong class="mono" id="val-hp-amps">\${dr.hp_fallback_amps} A</strong></div>
                  <input type="range" class="amber" min="\${c.min_amps}" max="\${c.max_amps}" step="1" id="sl-hp-amps" value="\${dr.hp_fallback_amps}" \${isPaused ? "disabled" : ""} />
                </div>
              </div>

              <div class="eff-box">
                <div class="row-between" style="margin-bottom:6px;">
                  <span style="color:\${textMuted};font-weight:600;">\${dazeEsc(t.efficiencyLabel)}</span>
                  <div style="display:flex;align-items:center;gap:8px;">
                    <button type="button" id="btn-eff-auto" style="display:\${dr.charging_efficiency_manual ? "inline" : "none"};border:none;background:transparent;color:#0f766e;font-size:11px;font-weight:600;cursor:pointer;padding:0;">\${dazeEsc(t.effAuto)}</button>
                    <strong class="mono" id="pl-eff-val">\${sim.effInfo.efficiency} %</strong>
                  </div>
                </div>
                <input type="range" min="70" max="100" step="1" id="sl-eff" value="\${sim.effInfo.efficiency}" />
                <div style="font-size:11px;color:\${textMuted};margin-top:5px;" id="pl-eff-note">\${dazeEsc(effNote)}</div>
              </div>

              <div style="border-top:1px solid \${border};margin-top:16px;padding-top:14px;">
                <div style="font-size:11.5px;font-weight:700;color:\${textMuted};margin-bottom:10px;text-transform:uppercase;letter-spacing:.03em;">\${dazeEsc(t.haSaveGroup)}</div>
                <div style="display:flex;flex-direction:column;gap:7px;font-size:12px;margin-bottom:10px;">
                  <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" id="pl-en" \${dr.enabled ? "checked" : ""} /><span>\${dazeEsc(t.enabled)}</span></label>
                  <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" id="pl-allow-hp" \${dr.allow_hp_fallback ? "checked" : ""} /><span>\${dazeEsc(t.allowHp)}</span></label>
                </div>
                <div class="actions" style="margin-top:12px;">
                  <button type="button" class="btn btn-primary" id="btn-save-plan">\${dazeEsc(t.save)}</button>
                  <button type="button" class="btn btn-outline" id="btn-push-daily">\${dazeEsc(t.pushDaily)}</button>
                </div>
              </div>
            </div>
          </div>

          <div>
            <div class="card" style="margin-bottom:0;">
              <div class="card-hd" style="padding:14px 18px;">
                <h3 class="title" style="font-size:15px;">\${dazeEsc(t.simulatedTariffs)}</h3>
                <span class="badge" id="pl-rate-badge">\${sim.priceHc.toFixed(4)} / \${sim.priceHp.toFixed(4)} \${dazeEsc(sym)}/kWh</span>
              </div>
              <div class="card-bd" style="padding:18px;">
                \${tariffEditorHtml}
              </div>
            </div>

            <div class="dark-card">
              <div class="dark-hd">
                <div>
                  <h3 style="margin:0;font-size:13px;font-weight:700;color:#fff;">Payload OCPP 1.6</h3>
                  <div style="font-size:11px;color:#94a3b8;margin-top:2px;">\${dazeEsc(cLabel)}</div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <div style="display:inline-flex;background:#1e293b;border-radius:7px;padding:2px;gap:2px;">
                    <button type="button" data-purpose="TxDefaultProfile" style="border:none;border-radius:5px;padding:4px 8px;font-size:10.5px;font-weight:600;cursor:pointer;background:\${this._profilePurpose === "TxDefaultProfile" ? "#0f766e" : "transparent"};color:\${this._profilePurpose === "TxDefaultProfile" ? "#fff" : "#cbd5e1"};">TxDefaultProfile</button>
                    <button type="button" data-purpose="TxProfile" style="border:none;border-radius:5px;padding:4px 8px;font-size:10.5px;font-weight:600;cursor:pointer;background:\${this._profilePurpose === "TxProfile" ? "#0f766e" : "transparent"};color:\${this._profilePurpose === "TxProfile" ? "#fff" : "#cbd5e1"};">TxProfile</button>
                  </div>
                  <button type="button" id="btn-copy-json" style="border:1px solid #334155;background:#1e293b;color:#e2e8f0;border-radius:7px;padding:4px 9px;font-size:10.5px;font-weight:600;cursor:pointer;">\${dazeEsc(this._copied ? t.copied : t.copyJson)}</button>
                </div>
              </div>
              <pre class="dark-pre" id="pl-payload-pre">\${dazeEsc(payloadJson)}</pre>
              <div class="dark-ft">\${dazeEsc(t.payloadFoot)}</div>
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
        [t.diagCpid, c.cpid],
        [t.diagConnector, "#" + c.connector_id],
        [t.diagStrategy, c.control_strategy],
        [t.diagActiveTariff, \`\${c.tariff_mode.toUpperCase()} (\${Number(d.tariff_price ?? 0).toFixed(4)} \${sym}/kWh)\`],
        ...(c.tariff_mode === "tempo" ? [
          [t.tempoDayLabel, \`\${t.tempoColors[d.tempo_color || c.tempo_default_color] || (d.tempo_color || c.tempo_default_color)}\${d.tempo_tomorrow_color ? " · " + t.tempoTomorrowLabel + ": " + (t.tempoColors[d.tempo_tomorrow_color] || d.tempo_tomorrow_color) : ""}\`],
          [t.allowRedHp, c.tempo_allow_red_hp ? t.active : t.redHpBlockedNotice],
        ] : []),
        [t.diagInstallation, \`\${Number(c.phases) === 3 ? t.diagTriFull : t.diagMonoFull} · \${c.voltage} V (\${c.min_amps}–\${c.max_amps} A)\`],
        [t.diagTxDefault, c.use_tx_default_profile ? t.diagYes : t.diagNo],
        [t.diagClearOnStop, c.clear_profile_on_stop ? t.diagYes : t.diagNo],
        [t.diagTxId, d.transaction_id || "—"],
      ].map(([l, v]) => \`<tr><td>\${dazeEsc(l)}</td><td class="mono">\${dazeEsc(v)}</td></tr>\`).join("");

      bodyHtml = \`
        <div class="card">
          <div class="card-hd">
            <div>
              <h2 class="title">\${dazeEsc(t.diagTitle)}</h2>
              <div class="sub">\${dazeEsc(cLabel)} · \${dazeEsc(d.ocpp_status || "—")}</div>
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
              <table><thead><tr><th>\${dazeEsc(t.diagKey)}</th><th>\${dazeEsc(t.diagEntity)}</th><th>\${dazeEsc(t.diagState)}</th></tr></thead><tbody>\${entityRows}</tbody></table>
            </div>
          </div>
        </div>
      \`;
    }

    this.shadowRoot.innerHTML = \`
      \${css}
      <div class="wrap" dir="\${dirAttr}">
        <div class="topbar">
          <div class="tabbar">
            \${tabs.map((tab) => \`<button class="tab \${this._activeTab === tab.id ? "active" : ""}" data-tab="\${tab.id}">\${dazeEsc(tab.label)}</button>\`).join("")}
          </div>
          \${chargers.length === 1 ? \`<span class="badge">\${dazeEsc(cLabel)} · #\${dazeEsc(c.connector_id)}</span>\` : ""}
        </div>
        \${fleetBarHtml}
        \${this._notice ? \`<div class="notice \${this._noticeKind}">\${dazeEsc(this._notice)}</div>\` : ""}
        \${bodyHtml}
      </div>
    \`;

    this.shadowRoot.querySelectorAll("[data-pick-entry]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextId = btn.dataset.pickEntry;
        if (!nextId || nextId === this._selectedEntryId) return;
        this._selectedEntryId = nextId;
        const selCharger = this._currentCharger();
        if (selCharger && this._activeTab === "history" && !this._historyByEntry[selCharger.entry_id]) {
          await this._loadHistory(selCharger.entry_id, this._historyDays);
        }
        this._render();
      });
    });

    this.shadowRoot.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        this._activeTab = btn.dataset.tab;
        if (this._activeTab === "history") await this._loadHistory(c.entry_id, this._historyDays);
        if (this._activeTab === "scheduler") {
          this._syncDraft(c, false);
          if (!this._historyByEntry[c.entry_id]) await this._loadHistory(c.entry_id, 90);
        }
        this._render();
      });
    });

    this.shadowRoot.getElementById("btn-refresh")?.addEventListener("click", () => this._refresh(false));

    this.shadowRoot.getElementById("btn-toggle-red-hp")?.addEventListener("click", async () => {
      try {
        const nextAllow = !Boolean(c.tempo_allow_red_hp);
        await this._hass.callWS({ type: "${domain}/update_planner", entry_id: c.entry_id, tempo_allow_red_hp: nextAllow });
        if (this._draftsByEntry[c.entry_id]) this._draftsByEntry[c.entry_id].tempo_allow_red_hp = nextAllow;
        setTimeout(() => this._refresh(false), 350);
      } catch (e) {
        this._flash(t.errAction, "err");
      }
    });

    this.shadowRoot.querySelectorAll("[data-act]").forEach((btn) => {
      btn.addEventListener("click", () => this._action(c.entry_id, btn.dataset.act));
    });

    this.shadowRoot.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await this._hass.callWS({ type: "${domain}/update_planner", entry_id: c.entry_id, mode: btn.dataset.mode });
        if (this._draftsByEntry[c.entry_id]) this._draftsByEntry[c.entry_id].mode = btn.dataset.mode;
        setTimeout(() => this._refresh(false), 900);
      });
    });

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

    if (this._activeTab === "scheduler") {
      const dr = this._draftsByEntry[c.entry_id];
      if (!dr) return;

      this.shadowRoot.getElementById("btn-sim-all")?.addEventListener("click", () => {
        this._simSelectedIds = new Set(chargers.map((ch) => ch.entry_id));
        this._render();
      });
      this.shadowRoot.getElementById("btn-sim-one")?.addEventListener("click", () => {
        this._simSelectedIds = new Set([c.entry_id]);
        this._render();
      });
      this.shadowRoot.querySelectorAll("[data-sim-check]").forEach((cb) => {
        cb.addEventListener("change", () => {
          const id = cb.dataset.simCheck;
          const current = this._effectiveSimChargers(chargers, c).map((ch) => ch.entry_id);
          const next = new Set(current);
          if (cb.checked) next.add(id);
          else if (next.size > 1) next.delete(id);
          this._simSelectedIds = next;
          this._render();
        });
      });

      this.shadowRoot.querySelectorAll("[data-tmode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          dr.tariff_mode = btn.dataset.tmode;
          if (dr.tariff_mode === "fixed") dr.presetId = "fixed";
          else if (dr.tariff_mode === "tempo") dr.presetId = "edf_tempo";
          else {
            const det = dazeDetectPreset(dr.slots);
            dr.presetId = det === "edf_hc_nuit" || det === "edf_hc_meridienne" ? det : "custom";
          }
          this._render();
        });
      });

      this.shadowRoot.querySelectorAll("[data-pl-mode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const nextMode = btn.dataset.plMode;
          const targets = this._effectiveSimChargers(chargers, c);
          for (const ch of targets) {
            const chDr = this._syncDraft(ch, false);
            chDr.mode = nextMode;
          }
          dr.mode = nextMode;
          this._updatePlannerLiveViews(c, dr, t);
        });
      });

      this.shadowRoot.querySelectorAll("[data-tempo-sim]").forEach((btn) => {
        btn.addEventListener("click", () => {
          dr.tempo_color = btn.dataset.tempoSim;
          const rates = dr.tempo_rates?.[dr.tempo_color];
          if (rates) {
            dr.price_hc = rates.hc;
            dr.price_hp = rates.hp;
          }
          this._updatePlannerLiveViews(c, dr, t);
        });
      });

      this.shadowRoot.getElementById("pl-tempo-red-hp")?.addEventListener("change", (e) => {
        dr.tempo_allow_red_hp = Boolean(e.target.checked);
        this._updatePlannerLiveViews(c, dr, t);
      });

      this.shadowRoot.getElementById("pl-preset")?.addEventListener("change", (e) => {
        const val = e.target.value;
        if (val === "custom") {
          dr.presetId = "custom";
          return;
        }
        const preset = DAZE_PRESETS.find((p) => p.id === val);
        if (!preset) return;
        dr.presetId = preset.id;
        dr.tariff_mode = preset.tariffMode;
        if (preset.id !== "fixed") {
          dr.hc_start_1 = preset.s1;
          dr.hc_end_1 = preset.e1;
          dr.hc_start_2 = preset.s2;
          dr.hc_end_2 = preset.e2;
          dr.slots = dazeBuildSlots(preset.s1, preset.e1, preset.s2, preset.e2);
        }
        if (preset.id === "edf_hc_nuit" || preset.id === "edf_hc_meridienne") {
          dr.price_hc = preset.priceHc;
          dr.price_hp = preset.priceHp;
        }
        this._render();
      });

      this.shadowRoot.querySelectorAll("[data-slot]").forEach((btn) => {
        btn.addEventListener("pointerdown", (ev) => {
          ev.preventDefault();
          const i = Number(btn.dataset.slot);
          const nextVal = !dr.slots[i];
          this._dragValue = nextVal;
          dr.slots[i] = nextVal;
          this._syncDraftWindowsFromSlots(dr, this.shadowRoot);
          this._updatePlannerLiveViews(c, dr, t);
        });
        btn.addEventListener("pointerenter", () => {
          if (this._dragValue === null) return;
          const i = Number(btn.dataset.slot);
          if (dr.slots[i] === this._dragValue) return;
          dr.slots[i] = this._dragValue;
          this._syncDraftWindowsFromSlots(dr, this.shadowRoot);
          this._updatePlannerLiveViews(c, dr, t);
        });
      });

      this.shadowRoot.getElementById("pl-plug")?.addEventListener("change", (e) => { dr.plug_in_time = e.target.value; this._updatePlannerLiveViews(c, dr, t); });
      this.shadowRoot.getElementById("pl-dep")?.addEventListener("change", (e) => { dr.departure_time = e.target.value; this._updatePlannerLiveViews(c, dr, t); });
      this.shadowRoot.getElementById("pl-phases")?.addEventListener("change", (e) => { dr.phases = Number(e.target.value) === 3 ? 3 : 1; this._updatePlannerLiveViews(c, dr, t); });
      this.shadowRoot.getElementById("pl-volt")?.addEventListener("input", (e) => { dr.voltage = Math.max(100, Math.min(480, Number(e.target.value) || 230)); this._updatePlannerLiveViews(c, dr, t); });

      this.shadowRoot.getElementById("pl-pfixed")?.addEventListener("input", (e) => {
        dr.price_fixed = Math.max(0, Number.parseFloat(e.target.value) || 0);
        this._updatePlannerLiveViews(c, dr, t);
      });
      this.shadowRoot.getElementById("pl-phc")?.addEventListener("input", (e) => {
        dr.price_hc = Math.max(0, Number.parseFloat(e.target.value) || 0);
        this._updatePlannerLiveViews(c, dr, t);
      });
      this.shadowRoot.getElementById("pl-php")?.addEventListener("input", (e) => {
        dr.price_hp = Math.max(0, Number.parseFloat(e.target.value) || 0);
        this._updatePlannerLiveViews(c, dr, t);
      });
      this.shadowRoot.querySelectorAll("[data-tempo-rate]").forEach((inp) => {
        inp.addEventListener("input", (e) => {
          const [col, period] = inp.dataset.tempoRate.split(":");
          const val = Math.max(0, Number.parseFloat(e.target.value) || 0);
          if (dr.tempo_rates?.[col]) {
            dr.tempo_rates[col][period] = val;
            if (dr.tempo_color === col) {
              if (period === "hc") dr.price_hc = val;
              else dr.price_hp = val;
            }
          }
          this._updatePlannerLiveViews(c, dr, t);
        });
      });

      const syncGridEnergyToTarget = () => {
        const simNow = dazeSimulatePlan(c, dr, dr.slots, dr, this._historyByEntry[c.entry_id]?.sessions || []);
        dr.target_energy_kwh = Number(simNow.energyGridRaw.toFixed(1));
        const kwhIn = this.shadowRoot.getElementById("pl-kwh");
        if (kwhIn) kwhIn.value = dr.target_energy_kwh.toFixed(1);
        this._updatePlannerLiveViews(c, dr, t);
      };

      this.shadowRoot.getElementById("sl-bat")?.addEventListener("input", (e) => {
        dr.battery_capacity_kwh = Number(e.target.value) || 60;
        syncGridEnergyToTarget();
      });
      this.shadowRoot.getElementById("sl-soc-cur")?.addEventListener("input", (e) => {
        dr.current_soc = Number(e.target.value) || 0;
        if (dr.target_soc < dr.current_soc) {
          dr.target_soc = dr.current_soc;
          const tgtEl = this.shadowRoot.getElementById("sl-soc-tgt");
          if (tgtEl) tgtEl.value = String(dr.target_soc);
        }
        syncGridEnergyToTarget();
      });
      this.shadowRoot.getElementById("sl-soc-tgt")?.addEventListener("input", (e) => {
        dr.target_soc = Number(e.target.value) || 1;
        if (dr.current_soc > dr.target_soc) {
          dr.current_soc = dr.target_soc;
          const curEl = this.shadowRoot.getElementById("sl-soc-cur");
          if (curEl) curEl.value = String(dr.current_soc);
        }
        syncGridEnergyToTarget();
      });
      this.shadowRoot.getElementById("sl-hc-amps")?.addEventListener("input", (e) => {
        dr.hc_amps = Number(e.target.value) || c.min_amps;
        this._updatePlannerLiveViews(c, dr, t);
      });
      this.shadowRoot.getElementById("sl-hp-amps")?.addEventListener("input", (e) => {
        dr.hp_fallback_amps = Number(e.target.value) || c.min_amps;
        this._updatePlannerLiveViews(c, dr, t);
      });

      this.shadowRoot.getElementById("sl-eff")?.addEventListener("input", (e) => {
        const pct = Math.max(70, Math.min(100, Number(e.target.value) || 100));
        dr.charging_efficiency_manual = true;
        dr.charging_efficiency = Number((pct / 100).toFixed(2));
        this._updatePlannerLiveViews(c, dr, t);
      });
      this.shadowRoot.getElementById("btn-eff-auto")?.addEventListener("click", () => {
        dr.charging_efficiency_manual = false;
        const auto = dazeEstimateEfficiency(this._historyByEntry[c.entry_id]?.sessions || [], 100);
        dr.charging_efficiency = Number((auto.efficiency / 100).toFixed(2));
        this._updatePlannerLiveViews(c, dr, t);
      });
      this.shadowRoot.getElementById("pl-en")?.addEventListener("change", (e) => { dr.enabled = e.target.checked; });
      this.shadowRoot.getElementById("pl-allow-hp")?.addEventListener("change", (e) => { dr.allow_hp_fallback = e.target.checked; });
      this.shadowRoot.getElementById("btn-save-plan")?.addEventListener("click", () => this._savePlanner(c, t));
      this.shadowRoot.getElementById("btn-push-daily")?.addEventListener("click", () => this._action(c.entry_id, "apply_daily_schedule", t.pushed));

      this.shadowRoot.querySelectorAll("[data-purpose]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this._profilePurpose = btn.dataset.purpose;
          this._render();
        });
      });

      this.shadowRoot.getElementById("btn-copy-json")?.addEventListener("click", async () => {
        const jsonTxt = JSON.stringify(dazeBuildOcppPayload(c, dr, this._profilePurpose), null, 2);
        try {
          await navigator.clipboard.writeText(jsonTxt);
        } catch (err) {
          const ta = document.createElement("textarea");
          ta.value = jsonTxt;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        this._copied = true;
        this._render();
        setTimeout(() => {
          this._copied = false;
          if (this._activeTab === "scheduler") this._render();
        }, 1800);
      });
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
          tempo_allow_red_hp: { default: 'mdi:shield-alert-outline' },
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
