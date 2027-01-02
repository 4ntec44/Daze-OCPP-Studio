import { DazeIntegrationConfig, GeneratedFile } from '../types/config';
import { generateExtraHaFiles } from './haExtraFiles';
import { generateRepoValidationFiles } from './haRepoValidation';
import { generateTranslationFiles } from './haTranslations';
import { deriveTariffWindows } from './simulation';

function sanitizeDomain(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return cleaned || 'daze_hc_planner';
}

function formatPyWindows(slots: boolean[]): string {
  const windows = deriveTariffWindows(slots);
  if (windows.length === 0) return '[]';
  return `[${windows.map((w) => `("${w.start}", "${w.end}")`).join(', ')}]`;
}

function toYamlValue(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    if (/^[a-zA-Z0-9_./:-]+$/.test(value)) return value;
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return value
      .map((item) => {
        if (typeof item === 'object' && item !== null) {
          const lines = Object.entries(item as Record<string, unknown>).map(
            ([k, v], idx) => `${idx === 0 ? `${pad}- ` : `${pad}  `}${k}: ${toYamlValue(v, indent + 1)}`,
          );
          return lines.join('\n');
        }
        return `${pad}- ${toYamlValue(item, indent + 1)}`;
      })
      .join('\n');
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    return entries
      .map(([k, v]) => {
        if (typeof v === 'object' && v !== null && !(Array.isArray(v) && v.length === 0)) {
          return `${pad}${k}:\n${toYamlValue(v, indent + 1)}`;
        }
        return `${pad}${k}: ${toYamlValue(v, indent + 1)}`;
      })
      .join('\n');
  }
  return String(value);
}

export function generateIntegrationFiles(config: DazeIntegrationConfig): GeneratedFile[] {
  const domain = sanitizeDomain(config.integrationDomain);
  const basePath = `custom_components/${domain}`;
  const windows = deriveTariffWindows(config.hcSlots);
  const firstWindow = windows[0] ?? { start: '22:00', end: '06:00' };
  const secondWindow = windows[1] ?? null;
  const hcWindowsPy = formatPyWindows(config.hcSlots);
  const wsUrl = `${config.wsScheme}://${config.haHost}:${config.ocppPort}`;
  const externalTariff = config.externalTariffEntity.trim();

  // Schéma strict Home Assistant hassfest : domain, name, puis clés triées alphabétiquement
  const manifestJson = JSON.stringify(
    {
      domain,
      name: config.integrationName || 'Daze OCPP Studio',
      after_dependencies: ['lovelace', 'ocpp', 'recorder'],
      codeowners: ['@utilisateur'],
      config_flow: true,
      dependencies: config.enableSidebarPanel ? ['frontend', 'http', 'panel_custom'] : [],
      documentation: 'https://github.com/lbbrhzn/ocpp',
      integration_type: 'service',
      iot_class: 'local_push',
      issue_tracker: 'https://github.com/lbbrhzn/ocpp/issues',
      requirements: [],
      version: '0.0.9',
    },
    null,
    2,
  );

  const constPy = `"""Constantes pour l'intégration ${config.integrationName} (Daze Home OCPP 1.6)."""
from __future__ import annotations

DOMAIN = "${domain}"
OCPP_DOMAIN = "ocpp"

# Identifiants par défaut de la borne Daze Home dans lbbrhzn/ocpp
CONF_CPID = "cpid"
CONF_CONNECTOR_ID = "connector_id"
CONF_CONTROL_STRATEGY = "control_strategy"
CONF_USE_TX_DEFAULT_PROFILE = "use_tx_default_profile"
CONF_CLEAR_PROFILE_ON_STOP = "clear_profile_on_stop"
CONF_AVAILABILITY_FALLBACK = "availability_fallback"
CONF_EXTERNAL_TARIFF_ENTITY = "external_tariff_entity"

CONF_PHASES = "phases"
CONF_VOLTAGE = "voltage"
CONF_MIN_AMPS = "min_amps"
CONF_MAX_AMPS = "max_amps"
CONF_HC_AMPS = "hc_amps"
CONF_HP_FALLBACK_AMPS = "hp_fallback_amps"

CONF_HC_START_1 = "hc_start_1"
CONF_HC_END_1 = "hc_end_1"
CONF_HC_START_2 = "hc_start_2"
CONF_HC_END_2 = "hc_end_2"
CONF_PRICE_HC = "price_hc"
CONF_PRICE_HP = "price_hp"
CONF_TARGET_ENERGY_KWH = "target_energy_kwh"
CONF_DEPARTURE_TIME = "departure_time"

# Valeurs par défaut générées par Daze OCPP Studio
DEFAULT_CPID = "${config.cpid}"
DEFAULT_CONNECTOR_ID = ${config.connectorId}
DEFAULT_CONTROL_STRATEGY = "${config.controlStrategy}"  # smart_profile | charge_control | hybrid
DEFAULT_USE_TX_DEFAULT_PROFILE = ${config.useTxDefaultProfile ? 'True' : 'False'}
DEFAULT_CLEAR_PROFILE_ON_STOP = ${config.clearProfileOnStop ? 'True' : 'False'}
DEFAULT_AVAILABILITY_FALLBACK = ${config.availabilityFallback ? 'True' : 'False'}
DEFAULT_EXTERNAL_TARIFF_ENTITY = "${externalTariff}"

DEFAULT_PHASES = ${config.phases === 'tri' ? 3 : 1}
DEFAULT_VOLTAGE = ${config.voltage}
DEFAULT_MIN_AMPS = ${config.minAmps}
DEFAULT_MAX_AMPS = ${config.maxAmps}
DEFAULT_HC_AMPS = ${config.hcAmps}
DEFAULT_HP_FALLBACK_AMPS = ${config.hpFallbackAmps}

DEFAULT_HC_WINDOWS = ${hcWindowsPy}
DEFAULT_HC_START_1 = "${firstWindow.start}"
DEFAULT_HC_END_1 = "${firstWindow.end}"
DEFAULT_HC_START_2 = "${secondWindow ? secondWindow.start : ''}"
DEFAULT_HC_END_2 = "${secondWindow ? secondWindow.end : ''}"
DEFAULT_HC_START_1_MANUAL = "${config.hcStart1Manual || `${firstWindow.start}:00`}"
DEFAULT_HC_END_1_MANUAL = "${config.hcEnd1Manual || `${firstWindow.end}:00`}"
DEFAULT_HC_START_1_ENTITY = "${config.hcStart1Entity}"
DEFAULT_HC_END_1_ENTITY = "${config.hcEnd1Entity}"
DEFAULT_HC2_ENABLED = ${config.hc2Enabled ? 'True' : 'False'}
DEFAULT_HC_START_2_MANUAL = "${config.hcStart2Manual || '12:30:00'}"
DEFAULT_HC_END_2_MANUAL = "${config.hcEnd2Manual || '14:30:00'}"
DEFAULT_HC_START_2_ENTITY = "${config.hcStart2Entity}"
DEFAULT_HC_END_2_ENTITY = "${config.hcEnd2Entity}"
DEFAULT_PRICE_HC = ${config.priceHc}
DEFAULT_PRICE_HP = ${config.priceHp}
DEFAULT_TARGET_ENERGY_KWH = ${Number(((config.batteryCapacityKwh * Math.max(0, config.targetSoc - config.currentSoc)) / 100 / config.chargingEfficiency).toFixed(1))}
DEFAULT_DEPARTURE_TIME = "${config.departureTime}"

CONF_SCHEDULER_ENABLED = "scheduler_enabled"
CONF_FORCE_BOOST = "force_boost"
CONF_ALLOW_HP_FALLBACK = "allow_hp_fallback"

DEFAULT_SCHEDULER_ENABLED = True
DEFAULT_FORCE_BOOST = False
DEFAULT_ALLOW_HP_FALLBACK = False

# Stratégies de pilotage de lbbrhzn/ocpp
STRATEGY_SMART_PROFILE = "smart_profile"
STRATEGY_CHARGE_CONTROL = "charge_control"
STRATEGY_HYBRID = "hybrid"

# Modes de charge exposés via l'entité select
MODE_HC_ONLY = "hc_only"
MODE_HC_DEADLINE = "hc_deadline"
MODE_IMMEDIATE = "immediate"
MODE_PAUSED = "paused"

CHARGE_MODES = [
    MODE_HC_ONLY,
    MODE_HC_DEADLINE,
    MODE_IMMEDIATE,
    MODE_PAUSED,
]

# Garde-fou anti-usure mémoire flash et anti-flood WebSocket OCPP
MIN_COMMAND_INTERVAL_SECONDS = 60
EVALUATION_INTERVAL_SECONDS = 60

# États OCPP 1.6 standard du connecteur
OCPP_STATUS_AVAILABLE = "Available"
OCPP_STATUS_PREPARING = "Preparing"
OCPP_STATUS_CHARGING = "Charging"
OCPP_STATUS_SUSPENDED_EV = "SuspendedEV"
OCPP_STATUS_SUSPENDED_EVSE = "SuspendedEVSE"
OCPP_STATUS_FINISHING = "Finishing"
OCPP_STATUS_FAULTED = "Faulted"
OCPP_PLUGGED_STATUSES = {
    OCPP_STATUS_PREPARING,
    OCPP_STATUS_CHARGING,
    OCPP_STATUS_SUSPENDED_EV,
    OCPP_STATUS_SUSPENDED_EVSE,
}

# Plateformes Home Assistant fournies
PLATFORMS = ["sensor", "binary_sensor", "switch", "number", "select", "time"]

# Services propres à l'intégration
SERVICE_REFRESH_PLAN = "refresh_plan"
SERVICE_CLEAR_OCPP_PROFILE = "clear_ocpp_profile"
SERVICE_APPLY_DAILY_SCHEDULE = "apply_daily_schedule"

# Préférences tableau de bord & tarification
CONF_TARIFF_MODE = "tariff_mode"
CONF_CURRENCY = "currency"
CONF_PRICE_FIXED = "price_fixed"
CONF_HC_START_1_ENTITY = "hc_start_1_entity"
CONF_HC_END_1_ENTITY = "hc_end_1_entity"
CONF_HC2_ENABLED = "hc2_enabled"
CONF_HC_START_2_ENTITY = "hc_start_2_entity"
CONF_HC_END_2_ENTITY = "hc_end_2_entity"
CONF_TEMPO_BLUE_HC = "tempo_blue_hc"
CONF_TEMPO_BLUE_HP = "tempo_blue_hp"
CONF_TEMPO_WHITE_HC = "tempo_white_hc"
CONF_TEMPO_WHITE_HP = "tempo_white_hp"
CONF_TEMPO_RED_HC = "tempo_red_hc"
CONF_TEMPO_RED_HP = "tempo_red_hp"
CONF_TEMPO_COLOR_ENTITY = "tempo_color_entity"
CONF_TEMPO_TOMORROW_COLOR_ENTITY = "tempo_tomorrow_color_entity"
CONF_TEMPO_DEFAULT_COLOR = "tempo_default_color"
CONF_TEMPO_ALLOW_RED_HP = "tempo_allow_red_hp"
CONF_ENABLE_SIDEBAR_PANEL = "enable_sidebar_panel"
CONF_CARD_COMPACT = "card_compact"
CONF_SHOW_CHART = "show_chart"
CONF_SHOW_PHASES = "show_phases"
CONF_SHOW_HISTORY = "show_history"
CONF_SHOW_SESSION_STATS = "show_session_stats"
CONF_SHOW_DIAGNOSTICS = "show_diagnostics"
CONF_PANEL_TITLE = "panel_title"
CONF_DASHBOARD_THEME = "dashboard_theme"
CONF_DASHBOARD_LANGUAGE = "dashboard_language"

DEFAULT_TARIFF_MODE = "${config.tariffMode}"
DEFAULT_CURRENCY = "${config.currency.toLowerCase()}"
DEFAULT_PRICE_FIXED = ${config.priceFixed}
DEFAULT_TEMPO_BLUE_HC = ${config.tempoBlueHc}
DEFAULT_TEMPO_BLUE_HP = ${config.tempoBlueHp}
DEFAULT_TEMPO_WHITE_HC = ${config.tempoWhiteHc}
DEFAULT_TEMPO_WHITE_HP = ${config.tempoWhiteHp}
DEFAULT_TEMPO_RED_HC = ${config.tempoRedHc}
DEFAULT_TEMPO_RED_HP = ${config.tempoRedHp}
DEFAULT_TEMPO_COLOR_ENTITY = "${config.tempoColorEntity}"
DEFAULT_TEMPO_TOMORROW_COLOR_ENTITY = "${config.tempoTomorrowColorEntity}"
DEFAULT_TEMPO_DEFAULT_COLOR = "${config.tempoDefaultColor}"
DEFAULT_TEMPO_ALLOW_RED_HP = ${config.tempoAllowRedHp ? 'True' : 'False'}
DEFAULT_ENABLE_SIDEBAR_PANEL = ${config.enableSidebarPanel ? 'True' : 'False'}
DEFAULT_CARD_COMPACT = ${config.cardCompact ? 'True' : 'False'}
DEFAULT_SHOW_CHART = ${config.showDashboardChart ? 'True' : 'False'}
DEFAULT_SHOW_PHASES = ${config.showDashboardPhases ? 'True' : 'False'}
DEFAULT_SHOW_HISTORY = ${config.showDashboardHistory ? 'True' : 'False'}
DEFAULT_SHOW_SESSION_STATS = ${config.showSessionStats ? 'True' : 'False'}
DEFAULT_SHOW_DIAGNOSTICS = ${config.showDashboardDiagnostics ? 'True' : 'False'}
DEFAULT_PANEL_TITLE = "${config.panelTitle}"
DEFAULT_DASHBOARD_THEME = "${config.dashboardTheme}"
DEFAULT_DASHBOARD_LANGUAGE = "${config.dashboardLanguage}"

# Paramètres véhicule / simulateur du planificateur
CONF_BATTERY_CAPACITY_KWH = "battery_capacity_kwh"
CONF_CURRENT_SOC = "current_soc"
CONF_TARGET_SOC = "target_soc"
CONF_PLUG_IN_TIME = "plug_in_time"
CONF_CHARGING_EFFICIENCY = "charging_efficiency"

DEFAULT_BATTERY_CAPACITY_KWH = ${config.batteryCapacityKwh}
DEFAULT_CURRENT_SOC = ${config.currentSoc}
DEFAULT_TARGET_SOC = ${config.targetSoc}
DEFAULT_PLUG_IN_TIME = "${config.plugInTime}"
DEFAULT_CHARGING_EFFICIENCY = ${config.chargingEfficiency}
`;

  const initPy = `"""Point d'entrée de l'intégration ${config.integrationName}."""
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
    """Initialiser ${config.integrationName} (pattern moderne entry.runtime_data)."""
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
`;

  const coordinatorPy = `"""Coordinateur central : dialogue avec lbbrhzn/ocpp et planifie les HC."""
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
        self.mode: str = "${config.defaultMode}"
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
`;

  const configFlowPy = `"""Assistant de configuration UI (ConfigFlow & OptionsFlow) pour ${config.integrationName}.

Adapté à lbbrhzn/ocpp (OCPP 1.6 local) avec paramétrage complet du panneau latéral dès l'installation.
"""
from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant import config_entries
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResult
from homeassistant.helpers import selector

from .const import (
    CONF_CARD_COMPACT,
    CONF_CLEAR_PROFILE_ON_STOP,
    CONF_CONNECTOR_ID,
    CONF_CONTROL_STRATEGY,
    CONF_CPID,
    CONF_CURRENCY,
    CONF_DASHBOARD_LANGUAGE,
    CONF_DASHBOARD_THEME,
    CONF_ENABLE_SIDEBAR_PANEL,
    CONF_EXTERNAL_TARIFF_ENTITY,
    CONF_HC_AMPS,
    CONF_HP_FALLBACK_AMPS,
    CONF_MAX_AMPS,
    CONF_MIN_AMPS,
    CONF_PANEL_TITLE,
    CONF_PHASES,
    CONF_PRICE_FIXED,
    CONF_PRICE_HC,
    CONF_PRICE_HP,
    CONF_SHOW_CHART,
    CONF_SHOW_DIAGNOSTICS,
    CONF_SHOW_HISTORY,
    CONF_SHOW_PHASES,
    CONF_SHOW_SESSION_STATS,
    CONF_TARGET_ENERGY_KWH,
    CONF_TARIFF_MODE,
    CONF_TEMPO_BLUE_HC,
    CONF_TEMPO_BLUE_HP,
    CONF_TEMPO_COLOR_ENTITY,
    CONF_TEMPO_DEFAULT_COLOR,
    CONF_TEMPO_RED_HC,
    CONF_TEMPO_RED_HP,
    CONF_TEMPO_TOMORROW_COLOR_ENTITY,
    CONF_TEMPO_WHITE_HC,
    CONF_TEMPO_WHITE_HP,
    CONF_USE_TX_DEFAULT_PROFILE,
    CONF_VOLTAGE,
    DEFAULT_CARD_COMPACT,
    DEFAULT_CLEAR_PROFILE_ON_STOP,
    DEFAULT_CONNECTOR_ID,
    DEFAULT_CONTROL_STRATEGY,
    DEFAULT_CPID,
    DEFAULT_CURRENCY,
    DEFAULT_DASHBOARD_LANGUAGE,
    DEFAULT_DASHBOARD_THEME,
    DEFAULT_ENABLE_SIDEBAR_PANEL,
    DEFAULT_EXTERNAL_TARIFF_ENTITY,
    DEFAULT_HC_AMPS,
    DEFAULT_HP_FALLBACK_AMPS,
    DEFAULT_MAX_AMPS,
    DEFAULT_MIN_AMPS,
    DEFAULT_PANEL_TITLE,
    DEFAULT_PHASES,
    DEFAULT_PRICE_FIXED,
    DEFAULT_PRICE_HC,
    DEFAULT_PRICE_HP,
    DEFAULT_SHOW_CHART,
    DEFAULT_SHOW_DIAGNOSTICS,
    DEFAULT_SHOW_HISTORY,
    DEFAULT_SHOW_PHASES,
    DEFAULT_SHOW_SESSION_STATS,
    DEFAULT_TARGET_ENERGY_KWH,
    DEFAULT_TARIFF_MODE,
    DEFAULT_TEMPO_BLUE_HC,
    DEFAULT_TEMPO_BLUE_HP,
    DEFAULT_TEMPO_COLOR_ENTITY,
    DEFAULT_TEMPO_DEFAULT_COLOR,
    DEFAULT_TEMPO_RED_HC,
    DEFAULT_TEMPO_RED_HP,
    DEFAULT_TEMPO_TOMORROW_COLOR_ENTITY,
    DEFAULT_TEMPO_WHITE_HC,
    DEFAULT_TEMPO_WHITE_HP,
    DEFAULT_USE_TX_DEFAULT_PROFILE,
    DEFAULT_VOLTAGE,
    DOMAIN,
    STRATEGY_CHARGE_CONTROL,
    STRATEGY_HYBRID,
    STRATEGY_SMART_PROFILE,
)

PRICE_SELECTOR = selector.NumberSelector(
    selector.NumberSelectorConfig(
        min=0.0,
        max=10.0,
        step="any",
        unit_of_measurement="/kWh",
        mode=selector.NumberSelectorMode.BOX,
    )
)

CURRENCY_SELECTOR = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=["eur", "gbp", "usd", "jpy", "cny", "brl", "chf"],
        translation_key="currency",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)

TARIFF_MODE_SELECTOR = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=["fixed", "tou", "tempo", "external"],
        translation_key="tariff_mode",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)

TEMPO_COLOR_SELECTOR = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=["blue", "white", "red"],
        translation_key="tempo_color",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)

TEMPO_ENTITY_SELECTOR = selector.EntitySelector(
    selector.EntitySelectorConfig(domain=["sensor", "input_select"])
)

EXTERNAL_TARIFF_ENTITY_SELECTOR = selector.EntitySelector(
    selector.EntitySelectorConfig(domain=["binary_sensor", "sensor", "input_boolean"])
)

THEME_SELECTOR = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=["auto", "light", "dark"],
        translation_key="dashboard_theme",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)

LANGUAGE_SELECTOR = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=[
            "auto", "fr", "en", "de", "es", "it", "pt", "ja",
            "zh", "da", "nl", "fi", "sv", "el", "tr", "ar",
        ],
        translation_key="dashboard_language",
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)

STRATEGY_SELECTOR = selector.SelectSelector(
    selector.SelectSelectorConfig(
        options=[
            selector.SelectOptionDict(value=STRATEGY_HYBRID, label="Hybride (TxProfile + switch)"),
            selector.SelectOptionDict(value=STRATEGY_SMART_PROFILE, label="Smart Charging OCPP seul"),
            selector.SelectOptionDict(value=STRATEGY_CHARGE_CONTROL, label="Switch charge_control seul"),
        ],
        mode=selector.SelectSelectorMode.DROPDOWN,
    )
)


class DazeHcConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Flux de configuration initial en 2 étapes depuis l'interface Home Assistant."""

    VERSION = 1

    def __init__(self) -> None:
        self._user_data: dict[str, Any] = {}

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Étape 1 : Connexion borne OCPP et caractéristiques (multi-bornes supporté)."""
        if user_input is not None:
            cpid = str(user_input[CONF_CPID]).strip()
            connector_id = int(user_input.get(CONF_CONNECTOR_ID, DEFAULT_CONNECTOR_ID))
            unique_id = cpid if connector_id == 1 else f"{cpid}_{connector_id}"
            await self.async_set_unique_id(unique_id)
            self._abort_if_unique_id_configured()
            cleaned_input = dict(user_input)
            cleaned_input[CONF_CPID] = cpid
            cleaned_input[CONF_CONNECTOR_ID] = connector_id
            self._user_data = cleaned_input
            return await self.async_step_dashboard()

        existing_entries = self._async_current_entries()
        existing_cpids = {
            str(e.data.get(CONF_CPID, "")).strip().lower() for e in existing_entries
        }
        suggested_cpid = DEFAULT_CPID
        if suggested_cpid.lower() in existing_cpids:
            idx = len(existing_entries) + 1
            while f"{DEFAULT_CPID}_{idx}".lower() in existing_cpids:
                idx += 1
            suggested_cpid = f"{DEFAULT_CPID}_{idx}"

        schema = vol.Schema(
            {
                vol.Required(CONF_CPID, default=suggested_cpid): selector.TextSelector(),
                vol.Required(CONF_CONNECTOR_ID, default=DEFAULT_CONNECTOR_ID): selector.NumberSelector(
                    selector.NumberSelectorConfig(min=1, max=4, step=1, mode=selector.NumberSelectorMode.BOX)
                ),
                vol.Required(CONF_CONTROL_STRATEGY, default=DEFAULT_CONTROL_STRATEGY): STRATEGY_SELECTOR,
                vol.Required(CONF_PHASES, default=DEFAULT_PHASES): vol.In([1, 3]),
                vol.Required(CONF_VOLTAGE, default=DEFAULT_VOLTAGE): int,
                vol.Required(CONF_MIN_AMPS, default=DEFAULT_MIN_AMPS): int,
                vol.Required(CONF_MAX_AMPS, default=DEFAULT_MAX_AMPS): int,
                vol.Required(CONF_HC_AMPS, default=DEFAULT_HC_AMPS): int,
                vol.Required(CONF_HP_FALLBACK_AMPS, default=DEFAULT_HP_FALLBACK_AMPS): int,
                vol.Required(CONF_TARGET_ENERGY_KWH, default=DEFAULT_TARGET_ENERGY_KWH): vol.Coerce(float),
                vol.Required(CONF_PRICE_HC, default=DEFAULT_PRICE_HC): PRICE_SELECTOR,
                vol.Required(CONF_PRICE_HP, default=DEFAULT_PRICE_HP): PRICE_SELECTOR,
                vol.Optional(CONF_EXTERNAL_TARIFF_ENTITY, default=DEFAULT_EXTERNAL_TARIFF_ENTITY): selector.TextSelector(),
                vol.Optional(CONF_USE_TX_DEFAULT_PROFILE, default=DEFAULT_USE_TX_DEFAULT_PROFILE): selector.BooleanSelector(),
                vol.Optional(CONF_CLEAR_PROFILE_ON_STOP, default=DEFAULT_CLEAR_PROFILE_ON_STOP): selector.BooleanSelector(),
            }
        )
        return self.async_show_form(step_id="user", data_schema=schema)

    async def async_step_dashboard(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Étape 2 : Options du panneau latéral généré et de la carte Lovelace."""
        if user_input is not None:
            combined = {**self._user_data, **user_input}
            cpid = str(combined[CONF_CPID]).strip()
            conn = int(combined.get(CONF_CONNECTOR_ID, DEFAULT_CONNECTOR_ID))
            title = f"Daze Home ({cpid})" if conn == 1 else f"Daze Home ({cpid} #{conn})"
            return self.async_create_entry(
                title=title,
                data=combined,
            )

        schema = vol.Schema(
            {
                vol.Optional(
                    CONF_ENABLE_SIDEBAR_PANEL, default=DEFAULT_ENABLE_SIDEBAR_PANEL
                ): selector.BooleanSelector(),
                vol.Optional(
                    CONF_PANEL_TITLE, default=DEFAULT_PANEL_TITLE
                ): selector.TextSelector(),
                vol.Optional(
                    CONF_DASHBOARD_THEME, default=DEFAULT_DASHBOARD_THEME
                ): THEME_SELECTOR,
                vol.Optional(
                    CONF_DASHBOARD_LANGUAGE, default=DEFAULT_DASHBOARD_LANGUAGE
                ): LANGUAGE_SELECTOR,
                vol.Optional(
                    CONF_CARD_COMPACT, default=DEFAULT_CARD_COMPACT
                ): selector.BooleanSelector(),
                vol.Optional(
                    CONF_SHOW_CHART, default=DEFAULT_SHOW_CHART
                ): selector.BooleanSelector(),
                vol.Optional(
                    CONF_SHOW_PHASES, default=DEFAULT_SHOW_PHASES
                ): selector.BooleanSelector(),
                vol.Optional(
                    CONF_SHOW_HISTORY, default=DEFAULT_SHOW_HISTORY
                ): selector.BooleanSelector(),
                vol.Optional(
                    CONF_SHOW_SESSION_STATS, default=DEFAULT_SHOW_SESSION_STATS
                ): selector.BooleanSelector(),
                vol.Optional(
                    CONF_SHOW_DIAGNOSTICS, default=DEFAULT_SHOW_DIAGNOSTICS
                ): selector.BooleanSelector(),
            }
        )
        return self.async_show_form(step_id="dashboard", data_schema=schema)

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: config_entries.ConfigEntry,
    ) -> DazeHcOptionsFlow:
        return DazeHcOptionsFlow()


class DazeHcOptionsFlow(config_entries.OptionsFlow):
    """Flux d'options multi-étapes (panneau latéral, pilotage OCPP et tarification)."""

    def __init__(self) -> None:
        self._pending_options: dict[str, Any] = {}

    def _merged_options(self) -> dict[str, Any]:
        return {
            **self.config_entry.data,
            **self.config_entry.options,
            **self._pending_options,
        }

    @staticmethod
    def _optional_entity_field(key: str, default_value: Any) -> vol.Optional:
        if isinstance(default_value, str) and default_value.strip():
            return vol.Optional(key, description={"suggested_value": default_value.strip()})
        return vol.Optional(key)

    @staticmethod
    def _normalize_optional_entities(
        data: dict[str, Any],
        keys: tuple[str, ...],
    ) -> dict[str, Any]:
        normalized = dict(data)
        for key in keys:
            raw = normalized.get(key)
            normalized[key] = raw.strip() if isinstance(raw, str) and raw.strip() else ""
        return normalized

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Étape 1 : Source tarifaire, options du panneau et pilotage OCPP."""
        if user_input is not None:
            self._pending_options = {**self._merged_options(), **user_input}
            mode = user_input[CONF_TARIFF_MODE]
            if mode == "fixed":
                return await self.async_step_tariff_fixed()
            if mode == "tou":
                return await self.async_step_tariff_tou()
            if mode == "tempo":
                return await self.async_step_tariff_tempo()
            if mode == "external":
                return await self.async_step_tariff_external()
            return self.async_create_entry(title="", data=self._pending_options)

        cur = self._merged_options()
        schema = vol.Schema(
            {
                vol.Required(
                    CONF_TARIFF_MODE, default=cur.get(CONF_TARIFF_MODE, DEFAULT_TARIFF_MODE)
                ): TARIFF_MODE_SELECTOR,
                vol.Optional(
                    CONF_ENABLE_SIDEBAR_PANEL,
                    default=bool(cur.get(CONF_ENABLE_SIDEBAR_PANEL, DEFAULT_ENABLE_SIDEBAR_PANEL)),
                ): bool,
                vol.Optional(
                    CONF_PANEL_TITLE,
                    default=cur.get(CONF_PANEL_TITLE, DEFAULT_PANEL_TITLE),
                ): selector.TextSelector(),
                vol.Optional(
                    CONF_DASHBOARD_THEME,
                    default=cur.get(CONF_DASHBOARD_THEME, DEFAULT_DASHBOARD_THEME),
                ): THEME_SELECTOR,
                vol.Optional(
                    CONF_DASHBOARD_LANGUAGE,
                    default=cur.get(CONF_DASHBOARD_LANGUAGE, DEFAULT_DASHBOARD_LANGUAGE),
                ): LANGUAGE_SELECTOR,
                vol.Optional(
                    CONF_CARD_COMPACT,
                    default=bool(cur.get(CONF_CARD_COMPACT, DEFAULT_CARD_COMPACT)),
                ): bool,
                vol.Optional(
                    CONF_SHOW_CHART,
                    default=bool(cur.get(CONF_SHOW_CHART, DEFAULT_SHOW_CHART)),
                ): bool,
                vol.Optional(
                    CONF_SHOW_PHASES,
                    default=bool(cur.get(CONF_SHOW_PHASES, DEFAULT_SHOW_PHASES)),
                ): bool,
                vol.Optional(
                    CONF_SHOW_HISTORY,
                    default=bool(cur.get(CONF_SHOW_HISTORY, DEFAULT_SHOW_HISTORY)),
                ): bool,
                vol.Optional(
                    CONF_SHOW_SESSION_STATS,
                    default=bool(cur.get(CONF_SHOW_SESSION_STATS, DEFAULT_SHOW_SESSION_STATS)),
                ): bool,
                vol.Optional(
                    CONF_SHOW_DIAGNOSTICS,
                    default=bool(cur.get(CONF_SHOW_DIAGNOSTICS, DEFAULT_SHOW_DIAGNOSTICS)),
                ): bool,
                vol.Required(
                    CONF_CONTROL_STRATEGY,
                    default=cur.get(CONF_CONTROL_STRATEGY, DEFAULT_CONTROL_STRATEGY),
                ): STRATEGY_SELECTOR,
                vol.Required(
                    CONF_HC_AMPS, default=int(cur.get(CONF_HC_AMPS, DEFAULT_HC_AMPS))
                ): selector.NumberSelector(
                    selector.NumberSelectorConfig(
                        min=6, max=32, step=1, unit_of_measurement="A", mode=selector.NumberSelectorMode.BOX
                    )
                ),
                vol.Required(
                    CONF_HP_FALLBACK_AMPS,
                    default=int(cur.get(CONF_HP_FALLBACK_AMPS, DEFAULT_HP_FALLBACK_AMPS)),
                ): selector.NumberSelector(
                    selector.NumberSelectorConfig(
                        min=6, max=32, step=1, unit_of_measurement="A", mode=selector.NumberSelectorMode.BOX
                    )
                ),
                vol.Optional(
                    CONF_USE_TX_DEFAULT_PROFILE,
                    default=bool(cur.get(CONF_USE_TX_DEFAULT_PROFILE, DEFAULT_USE_TX_DEFAULT_PROFILE)),
                ): bool,
                vol.Optional(
                    CONF_CLEAR_PROFILE_ON_STOP,
                    default=bool(cur.get(CONF_CLEAR_PROFILE_ON_STOP, DEFAULT_CLEAR_PROFILE_ON_STOP)),
                ): bool,
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema)

    async def async_step_tariff_fixed(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Étape 2A : Tarif fixe."""
        if user_input is not None:
            merged = {**self._merged_options(), **user_input}
            return self.async_create_entry(title="", data=merged)

        cur = self._merged_options()
        schema = vol.Schema(
            {
                vol.Required(
                    CONF_CURRENCY, default=str(cur.get(CONF_CURRENCY, DEFAULT_CURRENCY)).lower()
                ): CURRENCY_SELECTOR,
                vol.Required(
                    CONF_PRICE_FIXED, default=float(cur.get(CONF_PRICE_FIXED, DEFAULT_PRICE_FIXED))
                ): PRICE_SELECTOR,
            }
        )
        return self.async_show_form(step_id="tariff_fixed", data_schema=schema)

    async def async_step_tariff_tou(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Étape 2B : Tarifs Heures Pleines / Heures Creuses (plages réglées dans le Planificateur)."""
        cur = self._merged_options()

        if user_input is not None:
            merged = {**cur, **user_input}
            return self.async_create_entry(title="", data=merged)

        fields: dict[Any, Any] = {
            vol.Required(
                CONF_CURRENCY, default=str(cur.get(CONF_CURRENCY, DEFAULT_CURRENCY)).lower()
            ): CURRENCY_SELECTOR,
            vol.Required(
                CONF_PRICE_HP, default=float(cur.get(CONF_PRICE_HP, DEFAULT_PRICE_HP))
            ): PRICE_SELECTOR,
            vol.Required(
                CONF_PRICE_HC, default=float(cur.get(CONF_PRICE_HC, DEFAULT_PRICE_HC))
            ): PRICE_SELECTOR,
        }
        return self.async_show_form(
            step_id="tariff_tou",
            data_schema=vol.Schema(fields),
        )

    async def async_step_tariff_tempo(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Étape 2C : Tarifs EDF Tempo (plages HC réglées dans le Planificateur)."""
        cur = self._merged_options()

        if user_input is not None:
            normalized = self._normalize_optional_entities(
                user_input,
                (CONF_TEMPO_COLOR_ENTITY, CONF_TEMPO_TOMORROW_COLOR_ENTITY),
            )
            merged = {**cur, **normalized}
            return self.async_create_entry(title="", data=merged)

        fields: dict[Any, Any] = {
            vol.Required(
                CONF_CURRENCY, default=str(cur.get(CONF_CURRENCY, DEFAULT_CURRENCY)).lower()
            ): CURRENCY_SELECTOR,
            self._optional_entity_field(
                CONF_TEMPO_COLOR_ENTITY, cur.get(CONF_TEMPO_COLOR_ENTITY, DEFAULT_TEMPO_COLOR_ENTITY)
            ): TEMPO_ENTITY_SELECTOR,
            self._optional_entity_field(
                CONF_TEMPO_TOMORROW_COLOR_ENTITY,
                cur.get(CONF_TEMPO_TOMORROW_COLOR_ENTITY, DEFAULT_TEMPO_TOMORROW_COLOR_ENTITY),
            ): TEMPO_ENTITY_SELECTOR,
            vol.Required(
                CONF_TEMPO_DEFAULT_COLOR,
                default=cur.get(CONF_TEMPO_DEFAULT_COLOR, DEFAULT_TEMPO_DEFAULT_COLOR),
            ): TEMPO_COLOR_SELECTOR,
            vol.Required(
                CONF_TEMPO_BLUE_HP, default=float(cur.get(CONF_TEMPO_BLUE_HP, DEFAULT_TEMPO_BLUE_HP))
            ): PRICE_SELECTOR,
            vol.Required(
                CONF_TEMPO_BLUE_HC, default=float(cur.get(CONF_TEMPO_BLUE_HC, DEFAULT_TEMPO_BLUE_HC))
            ): PRICE_SELECTOR,
            vol.Required(
                CONF_TEMPO_WHITE_HP, default=float(cur.get(CONF_TEMPO_WHITE_HP, DEFAULT_TEMPO_WHITE_HP))
            ): PRICE_SELECTOR,
            vol.Required(
                CONF_TEMPO_WHITE_HC, default=float(cur.get(CONF_TEMPO_WHITE_HC, DEFAULT_TEMPO_WHITE_HC))
            ): PRICE_SELECTOR,
            vol.Required(
                CONF_TEMPO_RED_HP, default=float(cur.get(CONF_TEMPO_RED_HP, DEFAULT_TEMPO_RED_HP))
            ): PRICE_SELECTOR,
            vol.Required(
                CONF_TEMPO_RED_HC, default=float(cur.get(CONF_TEMPO_RED_HC, DEFAULT_TEMPO_RED_HC))
            ): PRICE_SELECTOR,
        }
        return self.async_show_form(
            step_id="tariff_tempo",
            data_schema=vol.Schema(fields),
        )

    async def async_step_tariff_external(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Étape 2D : Capteur tarifaire externe (Linky / template)."""
        if user_input is not None:
            normalized = self._normalize_optional_entities(
                user_input, (CONF_EXTERNAL_TARIFF_ENTITY,)
            )
            merged = {**self._merged_options(), **normalized}
            return self.async_create_entry(title="", data=merged)

        cur = self._merged_options()
        schema = vol.Schema(
            {
                vol.Required(
                    CONF_CURRENCY, default=str(cur.get(CONF_CURRENCY, DEFAULT_CURRENCY)).lower()
                ): CURRENCY_SELECTOR,
                self._optional_entity_field(
                    CONF_EXTERNAL_TARIFF_ENTITY,
                    cur.get(CONF_EXTERNAL_TARIFF_ENTITY, DEFAULT_EXTERNAL_TARIFF_ENTITY),
                ): EXTERNAL_TARIFF_ENTITY_SELECTOR,
                vol.Required(
                    CONF_PRICE_HP, default=float(cur.get(CONF_PRICE_HP, DEFAULT_PRICE_HP))
                ): PRICE_SELECTOR,
                vol.Required(
                    CONF_PRICE_HC, default=float(cur.get(CONF_PRICE_HC, DEFAULT_PRICE_HC))
                ): PRICE_SELECTOR,
            }
        )
        return self.async_show_form(step_id="tariff_external", data_schema=schema)
`;

  const switchPy = `"""Entités interrupteurs pour ${config.integrationName}."""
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
`;

  const numberPy = `"""Entités numériques réglables (ampérages HC/HP et cible énergie kWh)."""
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
`;

  const selectPy = `"""Sélecteur de mode de charge pour ${config.integrationName}."""
from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import CHARGE_MODES, DOMAIN
from .coordinator import DazeHcCoordinator


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coordinator: DazeHcCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([DazeChargeModeSelect(coordinator, entry)])


class DazeChargeModeSelect(CoordinatorEntity[DazeHcCoordinator], SelectEntity):
    """Sélectionne la politique de planification active."""

    _attr_has_entity_name = True
    _attr_name = "Mode de charge"
    _attr_options = CHARGE_MODES
    _attr_translation_key = "charge_mode"

    def __init__(self, coordinator: DazeHcCoordinator, entry: ConfigEntry) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry.entry_id}_charge_mode"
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
    def current_option(self) -> str:
        return self.coordinator.mode

    async def async_select_option(self, option: str) -> None:
        self.coordinator.mode = option
        await self.coordinator.async_save_state()
        await self.coordinator.async_evaluate_and_apply(force=True)
`;

  const sensorPy = `"""Capteurs d'état et de suivi économique pour ${config.integrationName}."""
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
`;

  const timePy = `"""Entité horaire : heure de départ véhicule (les plages HC se règlent dans le Planificateur)."""
from __future__ import annotations

from datetime import time

from homeassistant.components.time import TimeEntity
from homeassistant.config_entries import ConfigEntry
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
            DazeTimeEntity(coordinator, entry, "departure_time", "Heure de départ véhicule"),
        ]
    )


class DazeTimeEntity(CoordinatorEntity[DazeHcCoordinator], TimeEntity):
    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: DazeHcCoordinator,
        entry: ConfigEntry,
        attr_name: str,
        name: str,
    ) -> None:
        super().__init__(coordinator)
        self._attr_key = attr_name
        self._attr_unique_id = f"{entry.entry_id}_{attr_name}"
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

    @property
    def native_value(self) -> time:
        return getattr(self.coordinator, self._attr_key)

    async def async_set_value(self, value: time) -> None:
        setattr(self.coordinator, self._attr_key, value)
        await self.coordinator.async_evaluate_and_apply(force=True)
`;


  const servicesYaml = `refresh_plan:
  name: Forcer la réévaluation du plan
  description: Recalcule immédiatement le créneau HC/HP et transmet la consigne à la ou les bornes Daze via lbbrhzn/ocpp.
  fields:
    cpid:
      name: ChargePointID (optionnel)
      description: Cible une borne précise (laisser vide pour appliquer à toutes les bornes configurées).
      example: daze_home
      selector:
        text:

clear_ocpp_profile:
  name: Purger les profils OCPP
  description: Appelle ocpp.clear_profile pour débloquer une borne Daze figée à 0 A ou 7 A.
  fields:
    cpid:
      name: ChargePointID (optionnel)
      description: Cible une borne précise (laisser vide pour appliquer à toutes les bornes configurées).
      example: daze_home
      selector:
        text:

apply_daily_schedule:
  name: Envoyer le planning quotidien autonome
  description: Pousse un TxDefaultProfile OCPP 1.6 récurrent (24h) directement dans la borne Daze.
  fields:
    cpid:
      name: ChargePointID (optionnel)
      description: Cible une borne précise (laisser vide pour appliquer à toutes les bornes configurées).
      example: daze_home
      selector:
        text:
`;

  const exampleAutomationObj = {
    alias: `Daze Home — Secours Heures Creuses (${config.cpid})`,
    description:
      'Automatisation autonome de secours si vous préférez piloter la borne sans installer le composant Python.',
    mode: 'single',
    trigger: [
      { platform: 'time', at: `${firstWindow.start}:00`, id: 'hc_start' },
      { platform: 'time', at: `${firstWindow.end}:00`, id: 'hc_end' },
    ],
    action: [
      {
        choose: [
          {
            conditions: [{ condition: 'trigger', id: 'hc_start' }],
            sequence: [
              {
                action: 'switch.turn_on',
                target: { entity_id: `switch.${config.cpid}_charge_control` },
              },
              {
                action: 'ocpp.set_charge_rate',
                data: {
                  devid: config.cpid,
                  conn_id: config.connectorId,
                  limit_amps: config.hcAmps,
                },
              },
            ],
          },
          {
            conditions: [{ condition: 'trigger', id: 'hc_end' }],
            sequence: [
              {
                action: 'ocpp.set_charge_rate',
                data: {
                  devid: config.cpid,
                  conn_id: config.connectorId,
                  limit_amps: 0,
                },
              },
              {
                action: 'switch.turn_off',
                target: { entity_id: `switch.${config.cpid}_charge_control` },
              },
            ],
          },
        ],
      },
    ],
  };

  const exampleAutomationYaml = toYamlValue(exampleAutomationObj);

  const cardTag = `${domain.replace(/_/g, '-')}-card`;
  const panelUrlPath = domain.replace(/_/g, '-');

  const readmeMd = `<p align="center">
  <img src="./images/logo.png" alt="${config.integrationName}" width="100%" />
</p>

# ${config.integrationName} (\`${domain}\`) — v0.0.9

Intégration personnalisée Home Assistant pour piloter une borne **Daze Home (OCPP 1.6)** en local via **[` + '`lbbrhzn/ocpp`' + `](https://github.com/lbbrhzn/ocpp)** avec tableau de bord complet à **4 onglets**, suivi tarifaire multi-modes (**HP/HC**, **EDF Tempo**, fixe, externe) et planificateur interactif 24h.

<p align="center">
  <img src="./images/banner.png" alt="Borne murale style Daze Home" width="100%" />
</p>

## Fonctionnalités principales

- **Pilotage local OCPP 1.6 & multi-bornes sans cloud** : prise en charge native de plusieurs bornes Daze (ou multi-connecteurs) via le bus Home Assistant (\`after_dependencies: ["ocpp", "recorder"]\`), avec ciblage optionnel \`cpid\` sur les services.
- **Protection OCPP & mémoire flash** : envoi de \`TxProfile\` uniquement en charge active avec repli automatique (\`limit_amps\` → \`conn_id=0\` → \`maximum_current\`), sans envoi superflu véhicule débranché et avec capture sûre des rejets (\`Rejected\`), cooldown \`60 s\` et hystérésis ≥ \`1 A\`.
- **Tableau de bord latéral à 4 onglets (\`/${panelUrlPath}\`) avec barre multi-bornes** :
  - **Aperçu** : sélecteur/flotte multi-bornes en direct, jauge de puissance, KPI session/consigne/prochaine HC, bandeau Tempo Rouge avec déblocage HP en 1 clic, commandes rapides, courbe 30 min et détail L1/L2/L3.
  - **Historiques** : sessions réelles issues de l'enregistreur Home Assistant (\`recorder\`) sur **7 / 30 / 90 jours** avec recherche et totaux kWh / coûts.
  - **Planificateur** : simulateur complet fidèle à l'aperçu (KPI énergie/durée/coût/économie, frise 48 pas sur une ligne avec cliquer-glisser, simulation de charge HC/HP en temps réel, sélecteur de couleur EDF Tempo Bleu/Blanc/Rouge & sécurité HP Rouge, capacité batterie, SoC actuel/cible, forfaits tarifaires, aperçu JSON \`ocpp.set_charge_rate\`) avec sauvegarde directe dans Home Assistant.
  - **Diagnostiques** : récapitulatif de configuration, états en direct des entités \`lbbrhzn/ocpp\` et actions de purge/réévaluation.
- **Configuration épurée (\`ConfigFlow\` 2 étapes & Options)** :
  1. Paramètres OCPP et caractéristiques électriques de la borne (aucune plage horaire HC dans l'installation ni dans les options : tout se règle dans l'onglet **Planificateur**). Ajoutez autant de bornes que souhaité via **Ajouter une entrée**.
  2. **Options du panneau latéral généré & carte Lovelace** (titre, thème, langue, mode compact, courbe 30 min, phases L1/L2/L3, historique, statistiques, diagnostics).
- **Interrupteurs persistants** : *Autoriser complément HP*, *Charge forcée immédiate* et *Autoriser HP jours Rouges* démarrent sur \`off\` par défaut à l'installation et conservent leur état (\`on\`/\`off\`) lors des mises à jour ou redémarrages.
- **Moteur tarifaire multi-modes (\`tariff.py\`)** : HP/HC, **EDF Tempo** (6 tarifs, journée \`06:00 → 06:00\`, entité couleur du jour et du lendemain optionnelle, blocage automatique des HP jours Rouges par défaut, persistance \`.storage\`), tarif fixe ou capteur externe.
- **Carte Lovelace recto-verso** : \`custom:${cardTag}\` auto-enregistrée avec retour d'état et puissance en temps réel.
- **Multilingue & multi-devises** : 15 langues (\`fr\`, \`en\`, \`de\`, \`es\`, \`it\`, \`pt\`, \`ja\`, \`zh-Hans\`, \`da\`, \`nl\`, \`fi\`, \`sv\`, \`el\`, \`tr\`, \`ar\`) et 7 devises (\`EUR €\`, \`GBP £\`, \`USD $\`, \`JPY ¥\`, \`CNY ¥\`, \`BRL R$\`, \`CHF\`).
- **Identité visuelle incluse** : icônes RGBA transparentes et bannières inspirées de Daze dans \`images/\` et \`${basePath}/brand/\`.

## Installation & mise à jour

1. Copiez \`${basePath}/\` dans \`/config/custom_components/\` (ou mettez à jour via HACS en tant que dépôt personnalisé).
2. Redémarrez Home Assistant, puis faites un rafraîchissement forcé (\`Ctrl+F5\`) dans votre navigateur pour charger les nouveaux scripts du panneau (\`?v=0.0.9\`).
3. Lors d'une nouvelle installation, ajoutez **${config.integrationName}** dans **Paramètres → Appareils et services** et complétez les 2 étapes de l’assistant.

## Documentation complète

Consultez **[DOCUMENTATION.md](./DOCUMENTATION.md)** pour l'**Architecture OCPP**, la **configuration de la borne Daze Home**, la référence des entités/services, l'API WebSocket et le dépannage.

Journal des versions : **[CHANGELOG.md](./CHANGELOG.md)**.
`;

  const documentationMd = `<p align="center">
  <img src="./images/icon.png" alt="Icône ${config.integrationName}" width="88" />
</p>

# Documentation complète — ${config.integrationName} (\`${domain}\`) — v0.0.9

Référence exhaustive de l'intégration Home Assistant **\`${domain}\`** (**${config.integrationName}**) : **Architecture OCPP**, **configuration de la borne Daze Home**, assistant d'installation en 2 étapes, moteur tarifaire, entités persistantes, tableau de bord à 4 onglets et dépannage.

## 1. Architecture OCPP et dialogue avec \`lbbrhzn/ocpp\`

\`\`\`text
Borne Daze Home (Client OCPP 1.6-J)
        ↕  ${wsUrl}  (JSON sur WebSocket)
Intégration lbbrhzn/ocpp (Serveur central CSMS)
        ↕  Bus Home Assistant (hass.states / hass.services.async_call)
Intégration ${domain} (after_dependencies: ["ocpp", "recorder"])
\`\`\`

- **Stratégie active** : \`${config.controlStrategy}\` (\`hybrid\` recommandé, \`smart_profile\` ou \`charge_control\`).
- **Entités observées** : \`sensor.${config.cpid}_status_connector\`, \`sensor.${config.cpid}_transaction_id\`, \`sensor.${config.cpid}_power_active_import\`, \`sensor.${config.cpid}_energy_active_import_register\`, \`switch.${config.cpid}_charge_control\`, \`number.${config.cpid}_maximum_current\`.
- **Services invoqués** : \`ocpp.set_charge_rate\` (\`TxProfile\` uniquement en charge active avec repli automatique vers \`limit_amps\` sur \`conn_id\`, puis \`conn_id=0\`, puis \`number.${config.cpid}_maximum_current\`), \`ocpp.clear_profile\`, et \`switch.turn_on\` / \`switch.turn_off\`.
- **Sécurité matérielle & tolérance aux rejets** : aucune commande OCPP n'est envoyée véhicule débranché, les exceptions \`HomeAssistantError\` sont interceptées sans bloquer les tâches ni les contrôles UI, cooldown \`60 s\` et hystérésis \`1 A\`.

## 2. Configuration de la borne Daze Home

1. **Home Assistant (\`lbbrhzn/ocpp\`)** : installer via HACS, écouter sur \`0.0.0.0:${config.ocppPort}\` (\`ocpp1.6\`) et cocher **Force Smart Charging feature profile**.
2. **Application Daze** : sur le même réseau local, ouvrir **Paramètres (trois traits) → OCPP → Activer**.
3. **Paramètres à saisir** :
   - **URL serveur WebSocket** : \`${wsUrl}\`
   - **URL complète (si exigée par le firmware)** : \`${wsUrl}/${config.cpid}\`
   - **ChargePointID / Charge Box ID** : \`${config.cpid}\` (sensible à la casse)
   - **Connecteur** : \`${config.connectorId}\`
   - **Alimentation** : ${config.phases === 'tri' ? 'Triphasé' : 'Monophasé'} ${config.voltage} V (${config.minAmps}–${config.maxAmps} A)
4. **Réseau** : liaison **Ethernet RJ45** fortement recommandée pour éviter les coupures WebSocket nocturnes.
5. **Activation** : enregistrer puis **redémarrer physiquement la Dazebox** pour déclencher le \`BootNotification\`.

## 3. Tarification, Planificateur et persistance d'état

- **Mode actif par défaut** : \`${config.tariffMode}\` (${config.currency}) — tarifs configurables dans **Options** (*Tarif fixe*, *HP / HC*, *EDF Tempo*, *Capteur externe*).
- **Tarifs de référence** : \`${config.priceHc}\` (HC) / \`${config.priceHp}\` (HP) ${config.currency}/kWh.
- **EDF Tempo** : 6 tarifs Bleu/Blanc/Rouge × HC/HP, journée tarifaire **06:00 → 06:00**, entités couleur du jour (\`tempo_color_entity\`) et de demain (\`tempo_tomorrow_color_entity\`), blocage automatique des Heures Pleines les jours Rouges par défaut (déblocable via l'interrupteur *Autoriser HP jours Rouges* ou dans le panneau) et persistance dans \`.storage/${domain}.tempo_colors\`.
- **Plages Heures Creuses** : configurées **exclusivement dans l'onglet Planificateur du tableau de bord** (frise interactive 48 pas de 30 min, 1re et 2e plages, heure de départ et consignes sauvegardées dans Home Assistant).
- **Interrupteurs persistants** : *Autoriser complément HP*, *Charge forcée immédiate* et *Autoriser HP jours Rouges* sont initialisés sur \`off\` lors de l'installation et conservent leur état (\`on\`/\`off\`, ainsi que le mode de charge) via \`.storage\` et \`RestoreEntity\` lors des mises à jour et redémarrages.

## 4. Entités et services exposés

- **Capteurs (\`sensor.py\`)** : *Statut planificateur*, *Prochaine fenêtre HC*, *Consigne courant OCPP*, *Énergie session*, *Énergie restante cible*, *Économie estimée session*.
- **Capteurs binaires (\`binary_sensor.py\`)** : *Charge en cours*, *Charge en pause*, *Heures Creuses actives*, *Complément HP imminent*, *Problème OCPP détecté*, *Borne connectée*.
- **Commandes** :
  - \`switch.py\` : *Planificateur Heures Creuses*, *Charge forcée immédiate* (\`off\` par défaut), *Autoriser complément HP* (\`off\` par défaut), *Autoriser HP jours Rouges* (\`off\` par défaut).
  - \`number.py\` : *Courant charge HC*, *Courant secours HP*, *Énergie cible session*.
  - \`select.py\` : *Mode de charge* (\`hc_only\`, \`hc_deadline\`, \`immediate\`, \`paused\`).
  - \`time.py\` : *Heure de départ véhicule*.
- **Services** : \`${domain}.refresh_plan\`, \`${domain}.clear_ocpp_profile\`, \`${domain}.apply_daily_schedule\` (acceptent \`cpid\` optionnel pour cibler une borne précise ou toutes les bornes).
- **Multi-bornes** : chaque borne ajoutée dans **Paramètres → Appareils et services** crée son propre appareil (\`Daze HC (<cpid>)\`), ses entités dédiées et apparaît dans la barre de sélection multi-bornes du panneau latéral.

## 5. Tableau de bord embarqué (4 onglets) et carte Lovelace

- **Panneau latéral** : \`/${panelUrlPath}\` (activé : ${config.enableSidebarPanel ? 'oui' : 'non'}), avec onglets **Aperçu**, **Historiques** (7/30/90 j depuis \`recorder\`), **Planificateur** et **Diagnostiques**, 15 langues et thème clair/sombre/auto.
- **API WebSocket** :
  - \`${domain}/get_state\` : état temps réel de la borne, puissances normalisées W/kW, paramètres du planificateur et options UI.
  - \`${domain}/get_history\` : extraction asynchrone des sessions réelles (\`7\`, \`30\` ou \`90\` jours) et de la courbe 30 min depuis \`recorder\`.
  - \`${domain}/action\` (protégé \`POLICY_CONTROL\`) : \`start\`, \`resume\`, \`pause\`, \`stop\`, \`clear_profile\`, \`refresh_plan\`, \`apply_daily_schedule\`.
  - \`${domain}/update_planner\` (protégé \`POLICY_CONTROL\`) : sauvegarde persistante des plages HC, du mode, des ampérages, de la cible kWh et du déblocage HP Tempo Rouge.
- **Carte Lovelace recto-verso** :

\`\`\`yaml
type: custom:${cardTag}
title: ${config.panelTitle}
cpid: ${config.cpid}
compact: ${config.cardCompact}
show_controls: true
show_chart: ${config.showDashboardChart}
show_phases: ${config.showDashboardPhases}
show_history: ${config.showDashboardHistory}
\`\`\`

## 6. Dépannage Daze Home

- **Erreur \`Failed to set charging current limit: custom profile: Rejected\`** : vérifiez la mise à jour en **v0.0.9** (repli automatique \`TxProfile\` → \`limit_amps\` → \`conn_id=0\` → \`maximum_current\`, aucun envoi véhicule débranché) et activez **Force Smart Charging feature profile** dans \`lbbrhzn/ocpp\`.
- **Ancien tableau de bord affiché après mise à jour** : videz le cache navigateur (\`Ctrl+F5\` ou rafraîchissement de l'application Companion) afin de charger \`?v=0.0.9\`.
- **Reconnexion après reboot HA** (\`Unknown feature profile detected ignoring [Core\`, \`lbbrhzn/ocpp\` #2089) : désactiver puis réactiver le commutateur OCPP dans l'application mobile Daze.
- **Borne bloquée à 0 A / 7 A** : appeler \`${domain}.clear_ocpp_profile\` (ou \`ocpp.clear_profile\` avec \`devid: ${config.cpid}\`).
`;

  return [
    {
      path: `${basePath}/manifest.json`,
      filename: 'manifest.json',
      language: 'json',
      category: 'core',
      description: 'Déclaration de l’intégration et dépendances ["ocpp", "recorder"]',
      content: manifestJson,
    },
    {
      path: `${basePath}/const.py`,
      filename: 'const.py',
      language: 'python',
      category: 'core',
      description: 'Constantes, valeurs par défaut, fenêtres HC et garde-fous anti-flood',
      content: constPy,
    },
    {
      path: `${basePath}/__init__.py`,
      filename: '__init__.py',
      language: 'python',
      category: 'core',
      description: 'Initialisation HA, entry.runtime_data, services et panneau',
      content: initPy,
    },
    {
      path: `${basePath}/coordinator.py`,
      filename: 'coordinator.py',
      language: 'python',
      category: 'core',
      description: 'Cœur du pilotage : écoute lbbrhzn/ocpp, logique HC/HP et appels OCPP',
      content: coordinatorPy,
    },
    {
      path: `${basePath}/config_flow.py`,
      filename: 'config_flow.py',
      language: 'python',
      category: 'core',
      description: 'Assistant UI Home Assistant (ConfigFlow et OptionsFlow multi-étapes)',
      content: configFlowPy,
    },
    {
      path: `${basePath}/switch.py`,
      filename: 'switch.py',
      language: 'python',
      category: 'platforms',
      description: 'Interrupteurs Planificateur HC, Boost immédiat et Complément HP',
      content: switchPy,
    },
    {
      path: `${basePath}/number.py`,
      filename: 'number.py',
      language: 'python',
      category: 'platforms',
      description: 'Curseurs Courant HC, Courant secours HP et Énergie cible kWh',
      content: numberPy,
    },
    {
      path: `${basePath}/select.py`,
      filename: 'select.py',
      language: 'python',
      category: 'platforms',
      description: 'Sélecteur du mode de charge (HC seul, HC+départ, Immédiate, Arrêt)',
      content: selectPy,
    },
    {
      path: `${basePath}/sensor.py`,
      filename: 'sensor.py',
      language: 'python',
      category: 'platforms',
      description: 'Capteurs de statut, prochaine fenêtre HC, énergie et économie estimée',
      content: sensorPy,
    },
    {
      path: `${basePath}/time.py`,
      filename: 'time.py',
      language: 'python',
      category: 'platforms',
      description: 'Horaire éditable Heure de départ véhicule',
      content: timePy,
    },
    ...generateTranslationFiles(config, basePath),
    {
      path: `${basePath}/services.yaml`,
      filename: 'services.yaml',
      language: 'yaml',
      category: 'core',
      description: 'Schéma des services Home Assistant exposés',
      content: servicesYaml,
    },
    ...generateExtraHaFiles(config, domain, basePath),
    ...generateRepoValidationFiles(config, domain, basePath),
    {
      path: `README.md`,
      filename: 'README.md',
      language: 'markdown',
      category: 'docs',
      description: 'Résumé des fonctionnalités et installation rapide',
      content: readmeMd,
    },
    {
      path: `DOCUMENTATION.md`,
      filename: 'DOCUMENTATION.md',
      language: 'markdown',
      category: 'docs',
      description: 'Documentation exhaustive : Architecture OCPP, Borne Daze Home, tarifs et dépannage',
      content: documentationMd,
    },
    {
      path: `example_automation.yaml`,
      filename: 'example_automation.yaml',
      language: 'yaml',
      category: 'docs',
      description: 'Alternative automatisation YAML autonome prête à importer',
      content: exampleAutomationYaml,
    },
  ];
}
