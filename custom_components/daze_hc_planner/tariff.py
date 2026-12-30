"""Moteur de tarification dynamique (Fixe, HP/HC, EDF Tempo 06:00->06:00).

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
    currency_key = str(cfg.get("currency", "eur")).strip().lower()
    currency = currency_key.upper()
    symbol = CURRENCY_SYMBOLS.get(currency_key, currency)
    mode = str(cfg.get("tariff_mode", "tou"))

    if mode == "fixed":
        p_fixed = float(cfg.get("price_fixed", 0.2016))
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

    p_hc = float(cfg.get("price_hc", 0.1696))
    p_hp = float(cfg.get("price_hp", 0.2146))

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
        if not is_hc and cfg.get("hc2_enabled", False) and (cfg.get("hc_start_2") or cfg.get("hc_start_2_entity")):
            st2 = resolve_configured_time(
                hass, cfg, time_key="hc_start_2", entity_key="hc_start_2_entity", fallback=time(12, 30)
            )
            en2 = resolve_configured_time(
                hass, cfg, time_key="hc_end_2", entity_key="hc_end_2_entity", fallback=time(14, 30)
            )
            is_hc = is_time_in_window(now_t, st2, en2)

    if mode == "tempo":
        color_ent = str(cfg.get("tempo_color_entity", "")).strip()
        tomorrow_ent = str(cfg.get("tempo_tomorrow_color_entity", "")).strip()
        day_key = tempo_effective_date(now_dt).isoformat()
        cache: dict[str, str] = hass.data.get(DOMAIN, {}).get("_tempo_cache", {})
        color = cache.get(day_key)
        if color_ent:
            c_state = hass.states.get(color_ent)
            if c_state and c_state.state not in ("unknown", "unavailable"):
                color = normalize_tempo_color(c_state.state) or color
        if not color:
            color = str(cfg.get("tempo_default_color", "blue"))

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
