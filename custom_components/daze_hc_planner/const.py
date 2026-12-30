"""Constantes pour l'intégration Daze OCPP Studio (Daze Home OCPP 1.6)."""
from __future__ import annotations

DOMAIN = "daze_hc_planner"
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
DEFAULT_CPID = "daze_home"
DEFAULT_CONNECTOR_ID = 1
DEFAULT_CONTROL_STRATEGY = "hybrid"  # smart_profile | charge_control | hybrid
DEFAULT_USE_TX_DEFAULT_PROFILE = False
DEFAULT_CLEAR_PROFILE_ON_STOP = True
DEFAULT_AVAILABILITY_FALLBACK = False
DEFAULT_EXTERNAL_TARIFF_ENTITY = ""

DEFAULT_PHASES = 1
DEFAULT_VOLTAGE = 230
DEFAULT_MIN_AMPS = 6
DEFAULT_MAX_AMPS = 32
DEFAULT_HC_AMPS = 32
DEFAULT_HP_FALLBACK_AMPS = 16

DEFAULT_HC_WINDOWS = [("22:00", "06:00")]
DEFAULT_HC_START_1 = "22:00"
DEFAULT_HC_END_1 = "06:00"
DEFAULT_HC_START_2 = ""
DEFAULT_HC_END_2 = ""
DEFAULT_HC_START_1_MANUAL = "22:30:00"
DEFAULT_HC_END_1_MANUAL = "06:30:00"
DEFAULT_HC_START_1_ENTITY = ""
DEFAULT_HC_END_1_ENTITY = ""
DEFAULT_HC2_ENABLED = False
DEFAULT_HC_START_2_MANUAL = "12:30:00"
DEFAULT_HC_END_2_MANUAL = "14:30:00"
DEFAULT_HC_START_2_ENTITY = ""
DEFAULT_HC_END_2_ENTITY = ""
DEFAULT_PRICE_HC = 0.1696
DEFAULT_PRICE_HP = 0.2146
DEFAULT_TARGET_ENERGY_KWH = 36.7
DEFAULT_DEPARTURE_TIME = "07:30"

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

DEFAULT_TARIFF_MODE = "tou"
DEFAULT_CURRENCY = "eur"
DEFAULT_PRICE_FIXED = 0.2016
DEFAULT_TEMPO_BLUE_HC = 0.1296
DEFAULT_TEMPO_BLUE_HP = 0.1609
DEFAULT_TEMPO_WHITE_HC = 0.1486
DEFAULT_TEMPO_WHITE_HP = 0.1894
DEFAULT_TEMPO_RED_HC = 0.1568
DEFAULT_TEMPO_RED_HP = 0.7562
DEFAULT_TEMPO_COLOR_ENTITY = ""
DEFAULT_TEMPO_TOMORROW_COLOR_ENTITY = ""
DEFAULT_TEMPO_DEFAULT_COLOR = "blue"
DEFAULT_TEMPO_ALLOW_RED_HP = False
DEFAULT_ENABLE_SIDEBAR_PANEL = True
DEFAULT_CARD_COMPACT = False
DEFAULT_SHOW_CHART = True
DEFAULT_SHOW_PHASES = True
DEFAULT_SHOW_HISTORY = True
DEFAULT_SHOW_SESSION_STATS = True
DEFAULT_SHOW_DIAGNOSTICS = True
DEFAULT_PANEL_TITLE = "Daze Home OCPP"
DEFAULT_DASHBOARD_THEME = "auto"
DEFAULT_DASHBOARD_LANGUAGE = "auto"

# Paramètres véhicule / simulateur du planificateur
CONF_BATTERY_CAPACITY_KWH = "battery_capacity_kwh"
CONF_CURRENT_SOC = "current_soc"
CONF_TARGET_SOC = "target_soc"
CONF_PLUG_IN_TIME = "plug_in_time"
CONF_CHARGING_EFFICIENCY = "charging_efficiency"

DEFAULT_BATTERY_CAPACITY_KWH = 60
DEFAULT_CURRENT_SOC = 25
DEFAULT_TARGET_SOC = 80
DEFAULT_PLUG_IN_TIME = "19:00"
DEFAULT_CHARGING_EFFICIENCY = 0.9
