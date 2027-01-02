"""Coordinateur central : dialogue avec lbbrhzn/ocpp et planifie les HC."""
from __future__ import annotations

import logging
import re
from datetime import datetime, time, timedelta
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import (
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator
from homeassistant.util import dt as dt_util

from .const import (
    CONF_ALLOW_HP_FALLBACK,
    CONF_AVAILABILITY_FALLBACK,
    CONF_BATTERY_CAPACITY_KWH,
    CONF_CHARGING_EFFICIENCY,
    CONF_CLEAR_PROFILE_ON_STOP,
    CONF_CONNECTOR_ID,
    CONF_CONTROL_STRATEGY,
    CONF_CPID,
    CONF_CURRENT_SOC,
    CONF_DEPARTURE_TIME,
    CONF_EXTERNAL_TARIFF_ENTITY,
    CONF_FORCE_BOOST,
    CONF_HC_AMPS,
    CONF_HC_END_1,
    CONF_HC_END_2,
    CONF_HC_START_1,
    CONF_HC_START_2,
    CONF_HP_FALLBACK_AMPS,
    CONF_MAX_AMPS,
    CONF_MIN_AMPS,
    CONF_PHASES,
    CONF_PLUG_IN_TIME,
    CONF_PRICE_HC,
    CONF_PRICE_HP,
    CONF_SCHEDULER_ENABLED,
    CONF_TARGET_ENERGY_KWH,
    CONF_TARGET_SOC,
    CONF_TEMPO_ALLOW_RED_HP,
    CONF_TEMPO_COLOR_ENTITY,
    CONF_TEMPO_TOMORROW_COLOR_ENTITY,
    CONF_USE_TX_DEFAULT_PROFILE,
    CONF_VOLTAGE,
    DEFAULT_ALLOW_HP_FALLBACK,
    DEFAULT_AVAILABILITY_FALLBACK,
    DEFAULT_BATTERY_CAPACITY_KWH,
    DEFAULT_CHARGING_EFFICIENCY,
    DEFAULT_CLEAR_PROFILE_ON_STOP,
    DEFAULT_CONNECTOR_ID,
    DEFAULT_CONTROL_STRATEGY,
    DEFAULT_CPID,
    DEFAULT_CURRENT_SOC,
    DEFAULT_DEPARTURE_TIME,
    DEFAULT_EXTERNAL_TARIFF_ENTITY,
    DEFAULT_FORCE_BOOST,
    DEFAULT_HC_AMPS,
    DEFAULT_HC_END_1,
    DEFAULT_HC_END_2,
    DEFAULT_HC_START_1,
    DEFAULT_HC_START_2,
    DEFAULT_HP_FALLBACK_AMPS,
    DEFAULT_MAX_AMPS,
    DEFAULT_MIN_AMPS,
    DEFAULT_PHASES,
    DEFAULT_PLUG_IN_TIME,
    DEFAULT_PRICE_HC,
    DEFAULT_PRICE_HP,
    DEFAULT_SCHEDULER_ENABLED,
    DEFAULT_TARGET_ENERGY_KWH,
    DEFAULT_TARGET_SOC,
    DEFAULT_TEMPO_ALLOW_RED_HP,
    DEFAULT_TEMPO_COLOR_ENTITY,
    DEFAULT_TEMPO_TOMORROW_COLOR_ENTITY,
    DEFAULT_USE_TX_DEFAULT_PROFILE,
    DEFAULT_VOLTAGE,
    DOMAIN,
    EVALUATION_INTERVAL_SECONDS,
    MIN_COMMAND_INTERVAL_SECONDS,
    MODE_HC_DEADLINE,
    MODE_HC_ONLY,
    MODE_IMMEDIATE,
    MODE_PAUSED,
    OCPP_DOMAIN,
    OCPP_PLUGGED_STATUSES,
    OCPP_STATUS_CHARGING,
    OCPP_STATUS_FINISHING,
    OCPP_STATUS_PREPARING,
    STRATEGY_CHARGE_CONTROL,
    STRATEGY_HYBRID,
    STRATEGY_SMART_PROFILE,
)
from .tariff import async_save_tempo_color, resolve_tariff, tempo_effective_date

_LOGGER = logging.getLogger(__name__)


def _parse_hhmm(raw: str | None) -> time | None:
    """Convertir une chaîne HH:MM en objet datetime.time."""
    if not raw:
        return None
    parts = raw.strip().split(":")
    if len(parts) < 2:
        return None
    try:
        return time(int(parts[0]), int(parts[1]))
    except ValueError:
        return None


def _is_time_in_window(now_t: time, start_t: time, end_t: time) -> bool:
    """Tester si l'heure courante est dans la plage [start_t, end_t] (gère minuit)."""
    if start_t == end_t:
        return False
    if start_t < end_t:
        return start_t <= now_t < end_t
    return now_t >= start_t or now_t < end_t


class DazeHcCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Pilote la borne Daze Home via les entités et services de lbbrhzn/ocpp."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        super().__init__(
            hass,
            _LOGGER,
            name=f"{DOMAIN}_{entry.entry_id}",
            update_interval=timedelta(seconds=EVALUATION_INTERVAL_SECONDS),
        )
        self.entry = entry
        cfg = {**entry.data, **entry.options}

        self.cpid: str = cfg.get(CONF_CPID, DEFAULT_CPID)
        self.connector_id: int = int(cfg.get(CONF_CONNECTOR_ID, DEFAULT_CONNECTOR_ID))
        self.control_strategy: str = cfg.get(CONF_CONTROL_STRATEGY, DEFAULT_CONTROL_STRATEGY)
        self.use_tx_default_profile: bool = bool(
            cfg.get(CONF_USE_TX_DEFAULT_PROFILE, DEFAULT_USE_TX_DEFAULT_PROFILE)
        )
        self.clear_profile_on_stop: bool = bool(
            cfg.get(CONF_CLEAR_PROFILE_ON_STOP, DEFAULT_CLEAR_PROFILE_ON_STOP)
        )
        self.availability_fallback: bool = bool(
            cfg.get(CONF_AVAILABILITY_FALLBACK, DEFAULT_AVAILABILITY_FALLBACK)
        )
        self.external_tariff_entity: str = str(
            cfg.get(CONF_EXTERNAL_TARIFF_ENTITY, DEFAULT_EXTERNAL_TARIFF_ENTITY)
        ).strip()
        self.tempo_color_entity: str = str(
            cfg.get(CONF_TEMPO_COLOR_ENTITY, DEFAULT_TEMPO_COLOR_ENTITY)
        ).strip()
        self.tempo_tomorrow_color_entity: str = str(
            cfg.get(CONF_TEMPO_TOMORROW_COLOR_ENTITY, DEFAULT_TEMPO_TOMORROW_COLOR_ENTITY)
        ).strip()

        self.phases: int = int(cfg.get(CONF_PHASES, DEFAULT_PHASES))
        self.voltage: int = int(cfg.get(CONF_VOLTAGE, DEFAULT_VOLTAGE))
        self.min_amps: int = int(cfg.get(CONF_MIN_AMPS, DEFAULT_MIN_AMPS))
        self.max_amps: int = int(cfg.get(CONF_MAX_AMPS, DEFAULT_MAX_AMPS))
        self.price_hc: float = float(cfg.get(CONF_PRICE_HC, DEFAULT_PRICE_HC))
        self.price_hp: float = float(cfg.get(CONF_PRICE_HP, DEFAULT_PRICE_HP))

        # État dynamique pilotable depuis le tableau de bord Home Assistant (persisté en .storage)
        self.enabled: bool = bool(cfg.get(CONF_SCHEDULER_ENABLED, DEFAULT_SCHEDULER_ENABLED))
        self.force_boost: bool = bool(cfg.get(CONF_FORCE_BOOST, DEFAULT_FORCE_BOOST))
        self.allow_hp_fallback: bool = bool(
            cfg.get(CONF_ALLOW_HP_FALLBACK, DEFAULT_ALLOW_HP_FALLBACK)
        )
        self.tempo_allow_red_hp: bool = bool(
            cfg.get(CONF_TEMPO_ALLOW_RED_HP, DEFAULT_TEMPO_ALLOW_RED_HP)
        )
        self.mode: str = "hc_deadline"
        self._state_store: Store[dict[str, Any]] = Store(
            hass, 1, f"{DOMAIN}.{entry.entry_id}.state"
        )
        self.persisted_keys: set[str] = set()
        self.hc_amps: float = float(cfg.get(CONF_HC_AMPS, DEFAULT_HC_AMPS))
        self.hp_fallback_amps: float = float(
            cfg.get(CONF_HP_FALLBACK_AMPS, DEFAULT_HP_FALLBACK_AMPS)
        )
        self.target_energy_kwh: float = float(
            cfg.get(CONF_TARGET_ENERGY_KWH, DEFAULT_TARGET_ENERGY_KWH)
        )
        self.hc_start_1: time = _parse_hhmm(cfg.get(CONF_HC_START_1, DEFAULT_HC_START_1)) or time(22, 0)
        self.hc_end_1: time = _parse_hhmm(cfg.get(CONF_HC_END_1, DEFAULT_HC_END_1)) or time(6, 0)
        self.hc_start_2: time | None = _parse_hhmm(cfg.get(CONF_HC_START_2, DEFAULT_HC_START_2))
        self.hc_end_2: time | None = _parse_hhmm(cfg.get(CONF_HC_END_2, DEFAULT_HC_END_2))
        self.departure_time: time = (
            _parse_hhmm(cfg.get(CONF_DEPARTURE_TIME, DEFAULT_DEPARTURE_TIME)) or time(7, 30)
        )
        self.battery_capacity_kwh: float = float(
            cfg.get(CONF_BATTERY_CAPACITY_KWH, DEFAULT_BATTERY_CAPACITY_KWH)
        )
        self.current_soc: int = int(cfg.get(CONF_CURRENT_SOC, DEFAULT_CURRENT_SOC))
        self.target_soc: int = int(cfg.get(CONF_TARGET_SOC, DEFAULT_TARGET_SOC))
        self.plug_in_time: str = str(cfg.get(CONF_PLUG_IN_TIME, DEFAULT_PLUG_IN_TIME))
        self.charging_efficiency: float = float(
            cfg.get(CONF_CHARGING_EFFICIENCY, DEFAULT_CHARGING_EFFICIENCY)
        )

        # Suivi de session et anti-spam OCPP
        self.mode_before_pause: str | None = None
        self._session_start_kwh: float | None = None
        self._session_tx_id: str | None = None
        self._last_sent_amps: float | None = None
        self._last_sent_enabled: bool | None = None
        self._last_command_ts: datetime | None = None
        self._unsub_callbacks: list[Any] = []
        self._state_unsub: Any | None = None
        self._watched_entities: tuple[str, ...] = ()

        # Entités découvertes dans lbbrhzn/ocpp
        self.entities: dict[str, str | None] = {}

    def _resolve_ocpp_entity(self, domain: str, suffix: str) -> str | None:
        """Retrouve dynamiquement l'entity_id lbbrhzn/ocpp sans collision entre plusieurs bornes."""
        cpid_clean = re.sub(r"[^a-z0-9]+", "_", self.cpid.lower()).strip("_")
        conn_candidates = [
            f"{domain}.{cpid_clean}_{suffix}",
        ]
        if self.connector_id > 1:
            conn_candidates = [
                f"{domain}.{cpid_clean}_{suffix}_{self.connector_id}",
                f"{domain}.{cpid_clean}_connector_{self.connector_id}_{suffix}",
                f"{domain}.{cpid_clean}_{self.connector_id}_{suffix}",
                *conn_candidates,
            ]
        for candidate in conn_candidates:
            if self.hass.states.get(candidate) is not None:
                return candidate

        registry = er.async_get(self.hass)
        cpid_pattern = re.compile(rf"(?:^|[._]){re.escape(cpid_clean)}(?:_|$)")
        suffix_pattern = re.compile(rf"_{re.escape(suffix)}(?:_|$)")
        matches: list[str] = []
        for entry in registry.entities.values():
            if entry.platform != OCPP_DOMAIN or entry.domain != domain:
                continue
            eid = entry.entity_id.lower()
            if cpid_pattern.search(eid) and suffix_pattern.search(eid):
                matches.append(entry.entity_id)

        if self.connector_id > 1 and matches:
            conn_marker = f"_{self.connector_id}"
            for eid in matches:
                if eid.endswith(conn_marker) or f"connector_{self.connector_id}" in eid.lower():
                    return eid
        if matches:
            return matches[0]
        return conn_candidates[0]

    def discover_ocpp_entities(self) -> None:
        """Rafraîchir la cartographie des entités exposées par lbbrhzn/ocpp."""
        self.entities = {
            "status": self._resolve_ocpp_entity("sensor", "status_connector"),
            "power": self._resolve_ocpp_entity("sensor", "power_active_import"),
            "energy": self._resolve_ocpp_entity("sensor", "energy_active_import_register"),
            "transaction_id": self._resolve_ocpp_entity("sensor", "transaction_id"),
            "charge_control": self._resolve_ocpp_entity("switch", "charge_control"),
            "availability": self._resolve_ocpp_entity("switch", "availability"),
            "maximum_current": self._resolve_ocpp_entity("number", "maximum_current"),
        }
        _LOGGER.debug("Entités OCPP associées à %s : %s", self.cpid, self.entities)

    async def async_load_state(self) -> None:
        """Restaure les états persistés (interrupteurs, mode et session active) lors d'un reboot."""
        saved = await self._state_store.async_load()
        if not isinstance(saved, dict):
            return
        if "enabled" in saved:
            self.enabled = bool(saved["enabled"])
            self.persisted_keys.add("enabled")
        if "force_boost" in saved:
            self.force_boost = bool(saved["force_boost"])
            self.persisted_keys.add("force_boost")
        if "allow_hp_fallback" in saved:
            self.allow_hp_fallback = bool(saved["allow_hp_fallback"])
            self.persisted_keys.add("allow_hp_fallback")
        if "tempo_allow_red_hp" in saved:
            self.tempo_allow_red_hp = bool(saved["tempo_allow_red_hp"])
            self.persisted_keys.add("tempo_allow_red_hp")
        if saved.get("mode") in (MODE_HC_ONLY, MODE_HC_DEADLINE, MODE_IMMEDIATE, MODE_PAUSED):
            self.mode = str(saved["mode"])
            self.persisted_keys.add("mode")
        if saved.get("mode_before_pause") in (MODE_HC_ONLY, MODE_HC_DEADLINE, MODE_IMMEDIATE):
            self.mode_before_pause = str(saved["mode_before_pause"])
        if isinstance(saved.get("session_start_kwh"), (int, float)):
            self._session_start_kwh = float(saved["session_start_kwh"])
        if isinstance(saved.get("session_tx_id"), str) and saved["session_tx_id"].strip():
            self._session_tx_id = saved["session_tx_id"].strip()

    async def async_save_state(self) -> None:
        """Sauvegarde les interrupteurs, le mode et l'index de session sans recharger l'intégration."""
        payload = {
            "enabled": bool(self.enabled),
            "force_boost": bool(self.force_boost),
            "allow_hp_fallback": bool(self.allow_hp_fallback),
            "tempo_allow_red_hp": bool(self.tempo_allow_red_hp),
            "mode": str(self.mode),
            "mode_before_pause": self.mode_before_pause,
            "session_start_kwh": self._session_start_kwh,
            "session_tx_id": self._session_tx_id,
        }
        self.persisted_keys.update({"enabled", "force_boost", "allow_hp_fallback", "tempo_allow_red_hp", "mode"})
        await self._state_store.async_save(payload)

    def _sync_watched_entities(self) -> None:
        """Met à jour les abonnements d'état si de nouvelles entités OCPP apparaissent après boot."""
        watched = tuple(
            eid
            for eid in (
                self.entities.get("status"),
                self.entities.get("transaction_id"),
                self.external_tariff_entity or None,
                self.tempo_color_entity or None,
                self.tempo_tomorrow_color_entity or None,
            )
            if eid
        )
        if watched == self._watched_entities:
            return
        if self._state_unsub is not None:
            self._state_unsub()
            self._state_unsub = None
        self._watched_entities = watched
        if watched:
            self._state_unsub = async_track_state_change_event(
                self.hass, list(watched), self._handle_watched_state_change
            )

    async def async_setup(self) -> None:
        """S'abonner aux changements d'état de la borne et aux entités tarifaires/Tempo."""
        await self.async_load_state()
        self.discover_ocpp_entities()
        self._sync_watched_entities()

        self._unsub_callbacks.append(
            async_track_time_interval(
                self.hass,
                self._handle_periodic_tick,
                timedelta(seconds=EVALUATION_INTERVAL_SECONDS),
            )
        )

    async def async_shutdown(self) -> None:
        """Nettoyer les listeners à la désactivation."""
        if self._state_unsub is not None:
            self._state_unsub()
            self._state_unsub = None
        for unsub in self._unsub_callbacks:
            unsub()
        self._unsub_callbacks.clear()

    @callback
    def _handle_watched_state_change(self, event: Event) -> None:
        """Déclencher une réévaluation immédiate lors d'un branchement ou bascule HC/HP."""
        self.hass.async_create_task(self.async_evaluate_and_apply(force=False))

    @callback
    def _handle_periodic_tick(self, now: datetime) -> None:
        self.hass.async_create_task(self.async_evaluate_and_apply(force=False))

    def _get_state_str(self, key: str) -> str | None:
        eid = self.entities.get(key)
        if not eid:
            return None
        state = self.hass.states.get(eid)
        if state is None or state.state in ("unknown", "unavailable"):
            return None
        return state.state

    def _get_float_state(self, key: str) -> float | None:
        raw = self._get_state_str(key)
        if raw is None:
            return None
        try:
            return float(raw)
        except ValueError:
            return None

    def is_off_peak(self, now_dt: datetime) -> bool:
        """Détermine si l'on est actuellement en Heures Creuses."""
        if self.external_tariff_entity:
            ext_state = self.hass.states.get(self.external_tariff_entity)
            if ext_state is not None and ext_state.state not in ("unknown", "unavailable"):
                normalized = ext_state.state.strip().lower()
                return normalized in ("on", "true", "hc", "heures creuses", "off_peak", "off-peak")

        now_t = now_dt.time()
        if _is_time_in_window(now_t, self.hc_start_1, self.hc_end_1):
            return True
        return bool(
            self.hc_start_2
            and self.hc_end_2
            and _is_time_in_window(now_t, self.hc_start_2, self.hc_end_2)
        )

    def _power_kw(self, amps: float) -> float:
        return (amps * self.voltage * self.phases) / 1000.0

    def _needs_hp_fallback_for_deadline(self, now_dt: datetime, remaining_kwh: float) -> bool:
        """Vérifie s'il faut démarrer en HP pour atteindre la cible avant l'heure de départ."""
        if not self.allow_hp_fallback or remaining_kwh <= 0.1:
            return False
        power_kw = self._power_kw(self.hp_fallback_amps)
        if power_kw <= 0:
            return False

        needed_hours = remaining_kwh / power_kw
        dep_dt = now_dt.replace(
            hour=self.departure_time.hour,
            minute=self.departure_time.minute,
            second=0,
            microsecond=0,
        )
        if dep_dt <= now_dt:
            dep_dt += timedelta(days=1)

        hours_until_dep = (dep_dt - now_dt).total_seconds() / 3600.0
        # Marge de sécurité de 15 minutes
        return hours_until_dep <= (needed_hours + 0.25)

    def _next_hc_start_iso(self, now_dt: datetime) -> str | None:
        """Calcule la prochaine heure de début d'un créneau HC."""
        candidates: list[datetime] = []
        starts = [self.hc_start_1]
        if self.hc_start_2:
            starts.append(self.hc_start_2)
        for st in starts:
            cand = now_dt.replace(hour=st.hour, minute=st.minute, second=0, microsecond=0)
            if cand <= now_dt:
                cand += timedelta(days=1)
            candidates.append(cand)
        if not candidates:
            return None
        return min(candidates).strftime("%d/%m %H:%M")

    async def _async_update_data(self) -> dict[str, Any]:
        """Calculer l'état exposé par les entités capteurs de l'intégration."""
        now_dt = dt_util.now()
        self.discover_ocpp_entities()
        self._sync_watched_entities()

        raw_status = self._get_state_str("status")
        status_unknown = raw_status is None
        status = raw_status or "Inconnu"
        plugged = (status in OCPP_PLUGGED_STATUSES) or (
            self.force_boost and status == OCPP_STATUS_FINISHING
        )
        energy_total = self._get_float_state("energy")
        power_raw = self._get_float_state("power") or 0.0
        tx_id = self._get_state_str("transaction_id")

        # Gestion persistante du compteur d'énergie par session (survit au reboot HA)
        state_dirty = False
        if plugged and energy_total is not None:
            new_tx = bool(
                tx_id
                and self._session_tx_id
                and tx_id != self._session_tx_id
                and tx_id.isdigit()
                and int(tx_id) > 0
            )
            if self._session_start_kwh is None or new_tx:
                self._session_start_kwh = energy_total
                self._session_tx_id = tx_id
                state_dirty = True
            elif tx_id and not self._session_tx_id:
                self._session_tx_id = tx_id
                state_dirty = True
        elif (
            not status_unknown
            and not plugged
            and (self._session_start_kwh is not None or self._session_tx_id is not None)
        ):
            self._session_start_kwh = None
            self._session_tx_id = None
            state_dirty = True
        if state_dirty:
            await self.async_save_state()

        session_kwh = 0.0
        if energy_total is not None and self._session_start_kwh is not None:
            session_kwh = max(0.0, round(energy_total - self._session_start_kwh, 2))

        cfg = {**self.entry.data, **self.entry.options}
        tariff = resolve_tariff(self.hass, cfg, now_dt)
        if tariff.mode == "tempo" and tariff.tempo_color:
            await async_save_tempo_color(
                self.hass,
                tempo_effective_date(now_dt).isoformat(),
                tariff.tempo_color,
            )
        remaining_kwh = max(0.0, round(self.target_energy_kwh - session_kwh, 2))
        in_hc = tariff.is_off_peak
        red_hp_blocked = (
            tariff.mode == "tempo"
            and tariff.tempo_color == "red"
            and not in_hc
            and not self.tempo_allow_red_hp
        )
        deadline_hp = (
            self.mode == MODE_HC_DEADLINE
            and plugged
            and not in_hc
            and not red_hp_blocked
            and self._needs_hp_fallback_for_deadline(now_dt, remaining_kwh)
        )

        # Détermination du droit à charger et de l'intensité cible
        should_charge = False
        target_amps = 0.0
        planner_state = "En attente véhicule"

        if not self.enabled:
            planner_state = "Suspendu (planificateur)"
        elif self.mode == MODE_PAUSED and not self.force_boost:
            planner_state = "Suspendu (mode Arrêt)"
        elif status_unknown:
            should_charge = False
            planner_state = "Initialisation OCPP"
        elif not plugged:
            planner_state = "Véhicule débranché"
        elif red_hp_blocked:
            should_charge = False
            planner_state = "Bloqué : HP Tempo Rouge"
        elif self.force_boost or self.mode == MODE_IMMEDIATE:
            should_charge = True
            target_amps = self.hc_amps if in_hc else self.hp_fallback_amps
            planner_state = "Charge immédiate (Boost)"
        elif self.target_energy_kwh > 0 and session_kwh >= self.target_energy_kwh:
            should_charge = False
            planner_state = "Cible énergie atteinte"
        elif in_hc:
            should_charge = True
            target_amps = self.hc_amps
            planner_state = "Charge en Heures Creuses"
        elif deadline_hp:
            should_charge = True
            target_amps = self.hp_fallback_amps
            planner_state = "Secours HP (départ imminent)"
        else:
            should_charge = False
            planner_state = "En attente Heures Creuses"

        # Normaliser l'ampérage cible
        if should_charge:
            target_amps = max(float(self.min_amps), min(float(self.max_amps), target_amps))

        # Estimation de l'économie sur la session (vs 100 % HP selon le tarif actif)
        est_savings = 0.0
        if in_hc or session_kwh > 0:
            est_savings = round(
                session_kwh * max(0.0, tariff.hp_price - tariff.hc_price), 2
            )

        # Estimation durée restante/totale et coût estimé pour l'aperçu du tableau de bord
        nom_amps = target_amps if should_charge else self.hc_amps
        nom_kw = (float(nom_amps) * float(self.voltage) * float(self.phases)) / 1000.0
        planned_kwh = remaining_kwh if remaining_kwh > 0 else session_kwh
        est_duration_min = (
            round((planned_kwh / nom_kw) * 60)
            if nom_kw > 0 and planned_kwh > 0
            else 0
        )
        est_cost = round(
            (session_kwh if session_kwh > 0 else planned_kwh) * float(tariff.price), 2
        )

        return {
            "cpid": self.cpid,
            "ocpp_status": status,
            "status_unknown": status_unknown,
            "plugged": plugged,
            "charging": status == OCPP_STATUS_CHARGING,
            "in_hc": in_hc,
            "should_charge": should_charge,
            "target_amps": round(target_amps, 1),
            "planner_state": planner_state,
            "power_raw": power_raw,
            "session_kwh": session_kwh,
            "remaining_kwh": remaining_kwh,
            "next_hc_start": self._next_hc_start_iso(now_dt),
            "estimated_savings_eur": est_savings,
            "estimated_duration_min": est_duration_min,
            "estimated_cost": est_cost,
            "transaction_id": tx_id,
            "deadline_hp_active": deadline_hp,
            "tariff_price": tariff.price,
            "tariff_hc_price": tariff.hc_price,
            "tariff_hp_price": tariff.hp_price,
            "currency_symbol": tariff.currency_symbol,
            "tariff_period": tariff.period,
            "tempo_color": tariff.tempo_color,
            "tempo_tomorrow_color": tariff.tempo_tomorrow_color,
            "tempo_allow_red_hp": self.tempo_allow_red_hp,
            "red_hp_blocked": red_hp_blocked,
        }

    async def async_evaluate_and_apply(self, force: bool = False) -> None:
        """Recalculer la décision et envoyer les commandes adaptées à lbbrhzn/ocpp."""
        data = await self._async_update_data()
        self.async_set_updated_data(data)

        # Au démarrage HA, ne jamais couper une session en cours tant que l'entité OCPP est indisponible
        if data.get("status_unknown"):
            return

        now_dt = dt_util.now()
        plugged: bool = bool(data["plugged"])
        charging: bool = bool(data["charging"])
        should_charge: bool = bool(data["should_charge"])
        target_amps: float = data["target_amps"]
        tx_id: str | None = data["transaction_id"]
        raw_status: str = str(data.get("ocpp_status") or "")

        # Ne pas envoyer de profil OCPP si aucun véhicule n'est branché
        if not plugged:
            charge_switch = self.entities.get("charge_control")
            sw_state = self.hass.states.get(charge_switch) if charge_switch else None
            if (self._last_sent_enabled is True) or (sw_state and sw_state.state == "on"):
                if sw_state and sw_state.state == "on":
                    try:
                        await self.hass.services.async_call(
                            "switch", "turn_off", {"entity_id": charge_switch}, blocking=True
                        )
                    except HomeAssistantError as err:
                        _LOGGER.warning("Impossible d'arrêter %s : %s", charge_switch, err)
                if self.clear_profile_on_stop:
                    await self.async_clear_ocpp_profiles()
            self._last_sent_enabled = False
            self._last_sent_amps = 0.0
            return

        # Garde-fou anti-flood (sauf force=True ou transition on/off)
        transition = self._last_sent_enabled != should_charge
        if not force and not transition:
            if self._last_sent_amps is not None and abs(self._last_sent_amps - target_amps) < 1.0:
                return
            if self._last_command_ts is not None:
                elapsed = (now_dt - self._last_command_ts).total_seconds()
                if elapsed < MIN_COMMAND_INTERVAL_SECONDS:
                    return

        try:
            await self._async_apply_ocpp_command(
                should_charge, target_amps, tx_id, charging, raw_status=raw_status
            )
        except HomeAssistantError as err:
            _LOGGER.warning("Échec commande OCPP pour %s : %s", self.cpid, err)
        self._last_sent_enabled = should_charge
        self._last_sent_amps = target_amps
        self._last_command_ts = now_dt

    async def _async_apply_ocpp_command(
        self,
        should_charge: bool,
        target_amps: float,
        tx_id: str | None,
        charging: bool = False,
        raw_status: str = "",
    ) -> None:
        """Traduit la décision en appels de services compatibles lbbrhzn/ocpp."""
        charge_switch = self.entities.get("charge_control")
        availability_switch = self.entities.get("availability")

        # Stratégie 1 : Pilotage direct via switch.<cpid>_charge_control
        if self.control_strategy == STRATEGY_CHARGE_CONTROL:
            target_entity = None
            if charge_switch and self.hass.states.get(charge_switch):
                target_entity = charge_switch
            elif self.availability_fallback and availability_switch:
                target_entity = availability_switch
            if target_entity:
                service = "turn_on" if should_charge else "turn_off"
                try:
                    await self.hass.services.async_call(
                        "switch", service, {"entity_id": target_entity}, blocking=True
                    )
                except HomeAssistantError as err:
                    _LOGGER.warning("Commande switch.%s refusée par %s : %s", service, target_entity, err)
            return

        # Stratégie 2 & 3 : Smart Charging via ocpp.set_charge_rate (évite d'user la flash)
        if should_charge:
            await self._async_send_limit_amps(target_amps, tx_id, charging=charging)
            if charge_switch and (
                self.control_strategy == STRATEGY_HYBRID
                or (self.force_boost and not charging)
            ):
                sw_state = self.hass.states.get(charge_switch)
                needs_remote_start = (not charging) and raw_status in (
                    OCPP_STATUS_PREPARING,
                    OCPP_STATUS_FINISHING,
                )
                if sw_state is not None and (sw_state.state != "on" or needs_remote_start):
                    try:
                        await self.hass.services.async_call(
                            "switch", "turn_on", {"entity_id": charge_switch}, blocking=True
                        )
                    except HomeAssistantError as err:
                        _LOGGER.warning("Démarrage switch %s refusé : %s", charge_switch, err)
            return

        # Mise en pause / arrêt (should_charge=False)
        has_active_tx = bool(charging and tx_id and tx_id.isdigit() and int(tx_id) > 0)
        if self.control_strategy == STRATEGY_SMART_PROFILE:
            if charging or has_active_tx or self._last_sent_enabled is True:
                ok = await self._async_send_limit_amps(0, tx_id, charging=charging)
                if not ok and charge_switch:
                    sw_state = self.hass.states.get(charge_switch)
                    if sw_state and sw_state.state == "on":
                        try:
                            await self.hass.services.async_call(
                                "switch", "turn_off", {"entity_id": charge_switch}, blocking=True
                            )
                        except HomeAssistantError as err:
                            _LOGGER.warning("Repli turn_off sur %s refusé : %s", charge_switch, err)
            return

        # Hybride : pause profil uniquement si session active, puis arrêt switch si allumé
        if has_active_tx and self.hass.services.has_service(OCPP_DOMAIN, "set_charge_rate"):
            await self._async_send_limit_amps(0, tx_id, charging=charging)
        if charge_switch:
            sw_state = self.hass.states.get(charge_switch)
            if sw_state and sw_state.state == "on":
                try:
                    await self.hass.services.async_call(
                        "switch", "turn_off", {"entity_id": charge_switch}, blocking=True
                    )
                except HomeAssistantError as err:
                    _LOGGER.warning("Arrêt switch %s refusé : %s", charge_switch, err)
        if self.clear_profile_on_stop and (has_active_tx or self._last_sent_enabled is True):
            await self.async_clear_ocpp_profiles()

    async def _async_send_limit_amps(
        self, amps: float, tx_id: str | None, *, charging: bool = False
    ) -> bool:
        """Appelle ocpp.set_charge_rate avec repli conn_id=0 et entité maximum_current."""
        if not self.hass.services.has_service(OCPP_DOMAIN, "set_charge_rate"):
            _LOGGER.warning(
                "Service ocpp.set_charge_rate introuvable. Activez 'Force Smart Charging feature profile' dans lbbrhzn/ocpp."
            )
            return False

        conn_id = 0 if self.use_tx_default_profile else self.connector_id
        has_valid_tx = bool(charging and tx_id and tx_id.isdigit() and int(tx_id) > 0)

        if has_valid_tx and not self.use_tx_default_profile:
            custom_payload: dict[str, Any] = {
                "devid": self.cpid,
                "conn_id": conn_id,
                "custom_profile": {
                    "transactionId": int(tx_id),  # type: ignore[arg-type]
                    "chargingProfileId": 2,
                    "stackLevel": 2,
                    "chargingProfilePurpose": "TxProfile",
                    "chargingProfileKind": "Relative",
                    "chargingSchedule": {
                        "chargingRateUnit": "A",
                        "chargingSchedulePeriod": [
                            {
                                "startPeriod": 0,
                                "limit": round(amps, 1),
                                "numberPhases": self.phases,
                            }
                        ],
                    },
                },
            }
            try:
                await self.hass.services.async_call(
                    OCPP_DOMAIN, "set_charge_rate", custom_payload, blocking=True
                )
                return True
            except HomeAssistantError as err:
                _LOGGER.warning(
                    "TxProfile (%s A) rejeté par %s, repli vers limit_amps : %s",
                    round(amps, 1),
                    self.cpid,
                    err,
                )

        for target_conn in (conn_id, 0) if conn_id != 0 else (0,):
            simple_payload: dict[str, Any] = {
                "devid": self.cpid,
                "conn_id": target_conn,
                "limit_amps": round(amps, 1),
            }
            try:
                await self.hass.services.async_call(
                    OCPP_DOMAIN, "set_charge_rate", simple_payload, blocking=True
                )
                return True
            except HomeAssistantError as err:
                _LOGGER.warning(
                    "Consigne OCPP %s A (conn_id=%s) rejetée par %s : %s",
                    round(amps, 1),
                    target_conn,
                    self.cpid,
                    err,
                )

        max_current_eid = self.entities.get("maximum_current")
        if amps > 0 and max_current_eid:
            mc_state = self.hass.states.get(max_current_eid)
            if mc_state is not None and mc_state.state not in ("unknown", "unavailable"):
                try:
                    await self.hass.services.async_call(
                        "number",
                        "set_value",
                        {"entity_id": max_current_eid, "value": round(amps, 1)},
                        blocking=True,
                    )
                    return True
                except HomeAssistantError as err:
                    _LOGGER.warning("Repli %s refusé : %s", max_current_eid, err)
        return False

    async def async_clear_ocpp_profiles(self) -> None:
        """Purge les profils OCPP résiduels (utile si la borne reste figée à 0 A / 7 A)."""
        if not self.hass.services.has_service(OCPP_DOMAIN, "clear_profile"):
            _LOGGER.warning("Service ocpp.clear_profile indisponible dans lbbrhzn/ocpp.")
            return
        try:
            await self.hass.services.async_call(
                OCPP_DOMAIN, "clear_profile", {"devid": self.cpid}, blocking=True
            )
            self._last_sent_amps = None
        except HomeAssistantError as err:
            _LOGGER.warning("Purge OCPP refusée par %s : %s", self.cpid, err)

    async def async_push_daily_tx_default_profile(self) -> None:
        """Envoie un profil récurrent quotidien TxDefaultProfile autonome à la borne Daze."""
        if not self.hass.services.has_service(OCPP_DOMAIN, "set_charge_rate"):
            _LOGGER.warning("Service ocpp.set_charge_rate indisponible.")
            return

        cfg = {**self.entry.data, **self.entry.options}
        now_dt = dt_util.now()
        tariff = resolve_tariff(self.hass, cfg, now_dt)
        red_hp_blocked = (
            tariff.mode == "tempo"
            and tariff.tempo_color == "red"
            and not self.tempo_allow_red_hp
        )
        hp_limit = self.hp_fallback_amps if (self.mode == MODE_IMMEDIATE and not red_hp_blocked) else 0

        periods: list[dict[str, Any]] = []
        prev_limit: float | None = None
        for slot in range(48):
            hh = (slot * 30) // 60
            mm = (slot * 30) % 60
            fake_dt = now_dt.replace(hour=hh, minute=mm, second=0, microsecond=0)
            limit = self.hc_amps if self.is_off_peak(fake_dt) else hp_limit
            if limit != prev_limit:
                periods.append(
                    {
                        "startPeriod": slot * 1800,
                        "limit": limit,
                        "numberPhases": self.phases,
                    }
                )
                prev_limit = limit

        try:
            await self.hass.services.async_call(
                OCPP_DOMAIN,
                "set_charge_rate",
                {
                    "devid": self.cpid,
                    "conn_id": 0,
                    "custom_profile": {
                        "chargingProfileId": 1,
                        "stackLevel": 1,
                        "chargingProfilePurpose": "TxDefaultProfile",
                        "chargingProfileKind": "Recurring",
                        "recurrencyKind": "Daily",
                        "chargingSchedule": {
                            "duration": 86400,
                            "chargingRateUnit": "A",
                            "minChargingRate": self.min_amps,
                            "chargingSchedulePeriod": periods,
                        },
                    },
                },
                blocking=True,
            )
        except HomeAssistantError as err:
            _LOGGER.warning("TxDefaultProfile 24h rejeté par %s : %s", self.cpid, err)
