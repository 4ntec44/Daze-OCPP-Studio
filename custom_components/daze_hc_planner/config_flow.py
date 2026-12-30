"""Assistant de configuration UI (ConfigFlow & OptionsFlow) pour Daze Heures Creuses.

Adapté à lbbrhzn/ocpp (OCPP 1.6 local) avec paramétrage complet du panneau latéral dès l'installation.
"""
from __future__ import annotations

from datetime import time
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
    CONF_DEPARTURE_TIME,
    CONF_ENABLE_SIDEBAR_PANEL,
    CONF_EXTERNAL_TARIFF_ENTITY,
    CONF_HC2_ENABLED,
    CONF_HC_AMPS,
    CONF_HC_END_1,
    CONF_HC_END_1_ENTITY,
    CONF_HC_END_2,
    CONF_HC_END_2_ENTITY,
    CONF_HC_START_1,
    CONF_HC_START_1_ENTITY,
    CONF_HC_START_2,
    CONF_HC_START_2_ENTITY,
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
    DEFAULT_DEPARTURE_TIME,
    DEFAULT_ENABLE_SIDEBAR_PANEL,
    DEFAULT_EXTERNAL_TARIFF_ENTITY,
    DEFAULT_HC2_ENABLED,
    DEFAULT_HC_AMPS,
    DEFAULT_HC_END_1,
    DEFAULT_HC_END_1_ENTITY,
    DEFAULT_HC_END_1_MANUAL,
    DEFAULT_HC_END_2,
    DEFAULT_HC_END_2_ENTITY,
    DEFAULT_HC_END_2_MANUAL,
    DEFAULT_HC_START_1,
    DEFAULT_HC_START_1_ENTITY,
    DEFAULT_HC_START_1_MANUAL,
    DEFAULT_HC_START_2,
    DEFAULT_HC_START_2_ENTITY,
    DEFAULT_HC_START_2_MANUAL,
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
    DEFAULT_TEMPO_WHITE_HC,
    DEFAULT_TEMPO_WHITE_HP,
    DEFAULT_USE_TX_DEFAULT_PROFILE,
    DEFAULT_VOLTAGE,
    DOMAIN,
    STRATEGY_CHARGE_CONTROL,
    STRATEGY_HYBRID,
    STRATEGY_SMART_PROFILE,
)
from .tariff import parse_entity_time, parse_hhmm_optional, resolve_configured_time

PRICE_SELECTOR = selector.NumberSelector(
    selector.NumberSelectorConfig(
        min=0.0,
        max=10.0,
        step="any",
        unit_of_measurement="/kWh",
        mode=selector.NumberSelectorMode.BOX,
    )
)

TIME_SELECTOR = selector.TimeSelector()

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

TIME_ENTITY_SELECTOR = selector.EntitySelector(
    selector.EntitySelectorConfig(domain=["input_datetime", "time", "sensor"])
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
        options=["auto", "fr", "en", "es", "it", "ja", "zh", "pt"],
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
        """Étape 1 : Connexion borne OCPP, caractéristiques et plages HC."""
        if user_input is not None:
            await self.async_set_unique_id(user_input[CONF_CPID])
            self._abort_if_unique_id_configured()
            self._user_data = dict(user_input)
            return await self.async_step_dashboard()

        schema = vol.Schema(
            {
                vol.Required(CONF_CPID, default=DEFAULT_CPID): selector.TextSelector(),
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
                vol.Required(CONF_HC_START_1, default=DEFAULT_HC_START_1): TIME_SELECTOR,
                vol.Required(CONF_HC_END_1, default=DEFAULT_HC_END_1): TIME_SELECTOR,
                vol.Optional(CONF_HC_START_2, default=DEFAULT_HC_START_2): TIME_SELECTOR,
                vol.Optional(CONF_HC_END_2, default=DEFAULT_HC_END_2): TIME_SELECTOR,
                vol.Required(CONF_DEPARTURE_TIME, default=DEFAULT_DEPARTURE_TIME): TIME_SELECTOR,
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
            return self.async_create_entry(
                title=f"Daze Home ({combined[CONF_CPID]})",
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

    @staticmethod
    def _ensure_hhmmss(raw: Any, fallback: str) -> str:
        val = str(raw or "").strip()
        if not val:
            return fallback
        parts = val.split(":")
        if len(parts) == 2:
            return f"{parts[0].zfill(2)}:{parts[1].zfill(2)}:00"
        if len(parts) == 3:
            return f"{parts[0].zfill(2)}:{parts[1].zfill(2)}:{parts[2].zfill(2)}"
        return fallback

    def _hc_window_valid(
        self,
        opts: dict[str, Any],
        *,
        start_key: str,
        end_key: str,
        start_entity_key: str,
        end_entity_key: str,
        fallback_start: time,
        fallback_end: time,
    ) -> bool:
        start_ent = str(opts.get(start_entity_key) or "").strip()
        end_ent = str(opts.get(end_entity_key) or "").strip()
        if start_ent and end_ent and start_ent == end_ent:
            return False

        eff_start = resolve_configured_time(
            self.hass,
            opts,
            time_key=start_key,
            entity_key=start_entity_key,
            fallback=fallback_start,
        )
        eff_end = resolve_configured_time(
            self.hass,
            opts,
            time_key=end_key,
            entity_key=end_entity_key,
            fallback=fallback_end,
        )
        if eff_start == eff_end:
            return False

        raw_start = parse_entity_time(self.hass, start_ent) or parse_hhmm_optional(opts.get(start_key))
        raw_end = parse_entity_time(self.hass, end_ent) or parse_hhmm_optional(opts.get(end_key))
        if raw_start is not None and raw_end is not None and raw_start == raw_end:
            return False
        return True

    def _hc_windows_schema_fields(
        self,
        opts: dict[str, Any],
        *,
        default_start_1: str,
        default_end_1: str,
    ) -> dict[Any, Any]:
        start_1_val = self._ensure_hhmmss(opts.get(CONF_HC_START_1), default_start_1)
        end_1_val = self._ensure_hhmmss(opts.get(CONF_HC_END_1), default_end_1)
        start_2_val = self._ensure_hhmmss(opts.get(CONF_HC_START_2), DEFAULT_HC_START_2_MANUAL)
        end_2_val = self._ensure_hhmmss(opts.get(CONF_HC_END_2), DEFAULT_HC_END_2_MANUAL)
        return {
            vol.Required(CONF_HC_START_1, default=start_1_val): TIME_SELECTOR,
            self._optional_entity_field(
                CONF_HC_START_1_ENTITY, opts.get(CONF_HC_START_1_ENTITY, DEFAULT_HC_START_1_ENTITY)
            ): TIME_ENTITY_SELECTOR,
            vol.Required(CONF_HC_END_1, default=end_1_val): TIME_SELECTOR,
            self._optional_entity_field(
                CONF_HC_END_1_ENTITY, opts.get(CONF_HC_END_1_ENTITY, DEFAULT_HC_END_1_ENTITY)
            ): TIME_ENTITY_SELECTOR,
            vol.Optional(CONF_HC2_ENABLED, default=bool(opts.get(CONF_HC2_ENABLED, DEFAULT_HC2_ENABLED))): bool,
            vol.Optional(CONF_HC_START_2, default=start_2_val): TIME_SELECTOR,
            self._optional_entity_field(
                CONF_HC_START_2_ENTITY, opts.get(CONF_HC_START_2_ENTITY, DEFAULT_HC_START_2_ENTITY)
            ): TIME_ENTITY_SELECTOR,
            vol.Optional(CONF_HC_END_2, default=end_2_val): TIME_SELECTOR,
            self._optional_entity_field(
                CONF_HC_END_2_ENTITY, opts.get(CONF_HC_END_2_ENTITY, DEFAULT_HC_END_2_ENTITY)
            ): TIME_ENTITY_SELECTOR,
        }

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
        """Étape 2B : Heures Pleines / Heures Creuses (HP / HC) avec 2e plage optionnelle."""
        errors: dict[str, str] = {}
        cur = self._merged_options()

        if user_input is not None:
            normalized = self._normalize_optional_entities(
                user_input,
                (
                    CONF_HC_START_1_ENTITY,
                    CONF_HC_END_1_ENTITY,
                    CONF_HC_START_2_ENTITY,
                    CONF_HC_END_2_ENTITY,
                ),
            )
            merged = {**cur, **normalized}
            if not self._hc_window_valid(
                merged,
                start_key=CONF_HC_START_1,
                end_key=CONF_HC_END_1,
                start_entity_key=CONF_HC_START_1_ENTITY,
                end_entity_key=CONF_HC_END_1_ENTITY,
                fallback_start=time(22, 30),
                fallback_end=time(6, 30),
            ):
                errors["base"] = "invalid_time_range"
            elif merged.get(CONF_HC2_ENABLED) and not self._hc_window_valid(
                merged,
                start_key=CONF_HC_START_2,
                end_key=CONF_HC_END_2,
                start_entity_key=CONF_HC_START_2_ENTITY,
                end_entity_key=CONF_HC_END_2_ENTITY,
                fallback_start=time(12, 30),
                fallback_end=time(14, 30),
            ):
                errors["base"] = "invalid_time_range"
            else:
                return self.async_create_entry(title="", data=merged)
            cur = merged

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
        fields.update(
            self._hc_windows_schema_fields(
                cur,
                default_start_1=DEFAULT_HC_START_1_MANUAL,
                default_end_1=DEFAULT_HC_END_1_MANUAL,
            )
        )
        return self.async_show_form(
            step_id="tariff_tou",
            data_schema=vol.Schema(fields),
            errors=errors,
        )

    async def async_step_tariff_tempo(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Étape 2C : EDF Tempo (Bleu / Blanc / Rouge × HP/HC) + fenêtres HC."""
        errors: dict[str, str] = {}
        cur = self._merged_options()

        if user_input is not None:
            normalized = self._normalize_optional_entities(
                user_input,
                (
                    CONF_TEMPO_COLOR_ENTITY,
                    CONF_HC_START_1_ENTITY,
                    CONF_HC_END_1_ENTITY,
                    CONF_HC_START_2_ENTITY,
                    CONF_HC_END_2_ENTITY,
                ),
            )
            merged = {**cur, **normalized}
            if not self._hc_window_valid(
                merged,
                start_key=CONF_HC_START_1,
                end_key=CONF_HC_END_1,
                start_entity_key=CONF_HC_START_1_ENTITY,
                end_entity_key=CONF_HC_END_1_ENTITY,
                fallback_start=time(22, 0),
                fallback_end=time(6, 0),
            ):
                errors["base"] = "invalid_time_range"
            elif merged.get(CONF_HC2_ENABLED) and not self._hc_window_valid(
                merged,
                start_key=CONF_HC_START_2,
                end_key=CONF_HC_END_2,
                start_entity_key=CONF_HC_START_2_ENTITY,
                end_entity_key=CONF_HC_END_2_ENTITY,
                fallback_start=time(12, 30),
                fallback_end=time(14, 30),
            ):
                errors["base"] = "invalid_time_range"
            else:
                return self.async_create_entry(title="", data=merged)
            cur = merged

        fields: dict[Any, Any] = {
            vol.Required(
                CONF_CURRENCY, default=str(cur.get(CONF_CURRENCY, DEFAULT_CURRENCY)).lower()
            ): CURRENCY_SELECTOR,
            self._optional_entity_field(
                CONF_TEMPO_COLOR_ENTITY, cur.get(CONF_TEMPO_COLOR_ENTITY, DEFAULT_TEMPO_COLOR_ENTITY)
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
        fields.update(
            self._hc_windows_schema_fields(
                cur,
                default_start_1="22:00:00",
                default_end_1="06:00:00",
            )
        )
        return self.async_show_form(
            step_id="tariff_tempo",
            data_schema=vol.Schema(fields),
            errors=errors,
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
