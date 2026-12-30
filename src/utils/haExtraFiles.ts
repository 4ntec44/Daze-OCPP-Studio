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

  const panelPy = `"""Enregistrement du panneau latéral et de la carte Lovelace custom:${cardTag}."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import voluptuous as vol

from homeassistant.auth.permissions.const import POLICY_CONTROL
from homeassistant.components import frontend, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.panel_custom import async_register_panel
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized

from .const import DOMAIN

STATIC_URL = f"/{DOMAIN}_static"
PANEL_URL = f"{DOMAIN.replace('_', '-')}"
PANEL_JS = "${domain}-panel.js"
CARD_JS = "${domain}-card.js"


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
        frontend.add_extra_js_url(hass, f"{STATIC_URL}/{CARD_JS}")
        flags["_card_registered"] = True

    if enable_panel and not flags.get("_panel_registered"):
        await async_register_panel(
            hass,
            webcomponent_name="${panelTag}",
            frontend_url_path=PANEL_URL,
            sidebar_title=panel_title,
            sidebar_icon="mdi:ev-station",
            module_url=f"{STATIC_URL}/{PANEL_JS}",
            require_admin=False,
        )
        flags["_panel_registered"] = True

    if not flags.get("_ws_registered"):
        websocket_api.async_register_command(hass, ws_get_state)
        websocket_api.async_register_command(hass, ws_send_action)
        flags["_ws_registered"] = True


@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/get_state"})
@websocket_api.async_response
async def ws_get_state(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Retourne l'état agrégé de toutes les bornes Daze OCPP configurées."""
    chargers = []
    for entry in hass.config_entries.async_entries(DOMAIN):
        coord = entry.runtime_data
        cfg = {**entry.data, **entry.options}
        chargers.append(
            {
                "entry_id": entry.entry_id,
                "cpid": coord.cpid,
                "mode": coord.mode,
                "enabled": coord.enabled,
                "force_boost": coord.force_boost,
                "data": coord.data or {},
                "options": cfg,
                "ui": {
                    "panel_title": str(cfg.get("panel_title", "${config.panelTitle}")),
                    "enable_sidebar_panel": bool(cfg.get("enable_sidebar_panel", ${config.enableSidebarPanel ? 'True' : 'False'})),
                    "card_compact": bool(cfg.get("card_compact", ${config.cardCompact ? 'True' : 'False'})),
                    "show_chart": bool(cfg.get("show_chart", ${config.showDashboardChart ? 'True' : 'False'})),
                    "show_phases": bool(cfg.get("show_phases", ${config.showDashboardPhases ? 'True' : 'False'})),
                    "show_history": bool(cfg.get("show_history", ${config.showDashboardHistory ? 'True' : 'False'})),
                    "show_session_stats": bool(cfg.get("show_session_stats", ${config.showSessionStats ? 'True' : 'False'})),
                    "show_diagnostics": bool(cfg.get("show_diagnostics", ${config.showDashboardDiagnostics ? 'True' : 'False'})),
                    "dashboard_theme": str(cfg.get("dashboard_theme", "${config.dashboardTheme}")),
                    "dashboard_language": str(cfg.get("dashboard_language", "${config.dashboardLanguage}")),
                },
            }
        )
    connection.send_result(msg["id"], {"chargers": chargers})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/action",
        vol.Required("entry_id"): str,
        vol.Required("action"): vol.In(["start", "pause", "stop", "clear_profile"]),
    }
)
@websocket_api.async_response
async def ws_send_action(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Exécute une commande de contrôle vérifiée par POLICY_CONTROL."""
    if not connection.user or not connection.user.permissions.check_entity(
        "switch.all", POLICY_CONTROL
    ):
        raise Unauthorized(context=connection.context(msg))

    entry = hass.config_entries.async_get_entry(msg["entry_id"])
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Entrée introuvable")
        return

    coord = entry.runtime_data
    act = msg["action"]
    if act == "start":
        coord.force_boost = True
        coord.enabled = True
        await coord.async_evaluate_and_apply(force=True)
    elif act == "pause":
        coord.force_boost = False
        coord.enabled = False
        await coord.async_evaluate_and_apply(force=True)
    elif act == "stop":
        coord.force_boost = False
        await coord.async_evaluate_and_apply(force=True)
    elif act == "clear_profile":
        await coord.async_clear_ocpp_profiles()

    connection.send_result(msg["id"], {"ok": True})
`;

  const cardJs = `/* Carte Lovelace recto-verso auto-enregistrée : custom:${cardTag} (7 langues) */
const DAZE_CARD_I18N = {
  fr: { flipBack: "Historique", flipFront: "Recto", start: "Démarrer", pause: "Pause", stop: "Arrêter", note: "Consultez le panneau latéral pour l'historique 7 / 30 / 90 j." },
  en: { flipBack: "History", flipFront: "Front", start: "Start", pause: "Pause", stop: "Stop", note: "Open the sidebar panel for the full 7 / 30 / 90 day history." },
  es: { flipBack: "Historial", flipFront: "Anverso", start: "Iniciar", pause: "Pausa", stop: "Detener", note: "Consulte el panel lateral para ver el historial de 7 / 30 / 90 días." },
  it: { flipBack: "Cronologia", flipFront: "Fronte", start: "Avvia", pause: "Pausa", stop: "Ferma", note: "Apri il pannello laterale per la cronologia 7 / 30 / 90 giorni." },
  ja: { flipBack: "履歴", flipFront: "表面", start: "開始", pause: "一時停止", stop: "終了", note: "7 / 30 / 90 日間の履歴はサイドバーパネルで確認できます。" },
  zh: { flipBack: "历史", flipFront: "正面", start: "开始", pause: "暂停", stop: "停止", note: "请在侧边栏面板查看完整的 7 / 30 / 90 天记录。" },
  pt: { flipBack: "Histórico", flipFront: "Frente", start: "Iniciar", pause: "Pausa", stop: "Parar", note: "Consulte o painel lateral para o histórico de 7 / 30 / 90 dias." },
};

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
    this._config = { title: "${config.panelTitle}", cpid: "${config.cpid}", compact: ${config.cardCompact} };
  }

  setConfig(cfg) {
    this._config = { ...this._config, ...cfg };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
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
    });
  }

  _render() {
    if (!this._hass) return;
    const t = DAZE_CARD_I18N[dazeCardLang(this._hass)];
    const cpid = this._config.cpid || "${config.cpid}";
    const status = this._hass.states["sensor." + cpid + "_status_connector"]?.state ?? "—";
    const powerW = Number(this._hass.states["sensor." + cpid + "_power_active_import"]?.state ?? 0);
    const powerKw = powerW > 50 ? powerW / 1000 : powerW;

    this.shadowRoot.innerHTML = \`
      <ha-card style="padding:16px;font-family:var(--paper-font-body1_-_font-family, sans-serif);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div>
            <div style="font-weight:600;font-size:15px;">\${this._config.title}</div>
            <div style="font-size:12px;opacity:.7;">\${cpid} · \${status}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-family:monospace;font-size:18px;font-weight:600;color:#0f766e;">
              \${powerKw.toFixed(1)} kW
            </span>
            <button id="flip" style="border:1px solid var(--divider-color,#cbd5e1);background:transparent;border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer;">
              \${this._flipped ? t.flipFront : t.flipBack}
            </button>
          </div>
        </div>
        \${this._flipped ? \`
          <div style="font-size:12px;opacity:.8;padding:8px 0;">\${t.note}</div>
        \` : \`
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button id="btn-start" style="flex:1;background:#0f766e;color:#fff;border:none;border-radius:8px;padding:8px;font-size:12px;cursor:pointer;">\${t.start}</button>
            <button id="btn-pause" style="flex:1;background:var(--secondary-background-color,#f1f5f9);border:none;border-radius:8px;padding:8px;font-size:12px;cursor:pointer;">\${t.pause}</button>
            <button id="btn-stop" style="flex:1;background:var(--secondary-background-color,#f1f5f9);border:none;border-radius:8px;padding:8px;font-size:12px;cursor:pointer;">\${t.stop}</button>
          </div>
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
  description: "Double-sided card for Daze Home OCPP 1.6 charger (FR/EN/ES/IT/JA/ZH/PT).",
});
`;

  const panelJs = `/* Panneau latéral Home Assistant : ${panelTag} (7 langues & 7 devises) */
const DAZE_PANEL_I18N = {
  fr: { refresh: "Actualiser", session: "Session", tariff: "Tarif", nextHc: "Prochaine HC", start: "Démarrer", pause: "Pause HC", clear: "Purger profil OCPP", empty: "Aucune borne Daze OCPP configurée.", waiting: "En attente" },
  en: { refresh: "Refresh", session: "Session", tariff: "Rate", nextHc: "Next off-peak", start: "Start", pause: "Pause", clear: "Clear OCPP profile", empty: "No Daze OCPP charger configured.", waiting: "Idle" },
  es: { refresh: "Actualizar", session: "Sesión", tariff: "Tarifa", nextHc: "Próximo valle", start: "Iniciar", pause: "Pausa", clear: "Limpiar perfil OCPP", empty: "No hay cargador Daze OCPP configurado.", waiting: "En espera" },
  it: { refresh: "Aggiorna", session: "Sessione", tariff: "Tariffa", nextHc: "Prossima F2/F3", start: "Avvia", pause: "Pausa", clear: "Azzera profilo OCPP", empty: "Nessuna wallbox Daze OCPP configurata.", waiting: "In attesa" },
  ja: { refresh: "更新", session: "セッション", tariff: "単価", nextHc: "次回夜間", start: "開始", pause: "一時停止", clear: "プロファイル消去", empty: "Daze OCPP 充電器が未設定です。", waiting: "待機中" },
  zh: { refresh: "刷新", session: "本次会话", tariff: "电价", nextHc: "下次谷电", start: "开始", pause: "暂停", clear: "清除配置", empty: "尚未配置 Daze OCPP 充电桩。", waiting: "待机中" },
  pt: { refresh: "Atualizar", session: "Sessão", tariff: "Tarifa", nextHc: "Próxima econômica", start: "Iniciar", pause: "Pausa", clear: "Limpar perfil OCPP", empty: "Nenhum carregador Daze OCPP configurado.", waiting: "Aguardando" },
};

function dazePanelLang(hass, uiPref) {
  const pref = uiPref && uiPref !== "auto" ? uiPref : (hass?.language || "fr");
  const code = String(pref).toLowerCase().slice(0, 2);
  return DAZE_PANEL_I18N[code] ? code : "fr";
}

class DazeHcPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._state = null;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._loaded) {
      this._loaded = true;
      this._refresh();
    }
  }

  async _refresh() {
    if (!this._hass) return;
    try {
      this._state = await this._hass.callWS({ type: "${domain}/get_state" });
    } catch (e) {
      this._state = { chargers: [] };
    }
    this._render();
  }

  async _action(entryId, action) {
    await this._hass.callWS({ type: "${domain}/action", entry_id: entryId, action });
    await this._refresh();
  }

  _render() {
    const chargers = this._state?.chargers || [];
    const uiPref = chargers[0]?.ui?.dashboard_language || "${config.dashboardLanguage}";
    const t = DAZE_PANEL_I18N[dazePanelLang(this._hass, uiPref)];

    const cards = chargers.map((c) => {
      const d = c.data || {};
      const ct = DAZE_PANEL_I18N[dazePanelLang(this._hass, c.ui?.dashboard_language || uiPref)];
      return \`
        <div style="background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#e2e8f0);border-radius:12px;padding:20px;margin-bottom:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <div>
              <h2 style="margin:0;font-size:18px;">\${c.cpid}</h2>
              <div style="font-size:12px;opacity:.7;">\${d.planner_state || d.ocpp_status || ct.waiting}</div>
            </div>
            <div style="font-family:monospace;font-size:20px;font-weight:600;color:#0f766e;">
              \${d.target_amps ?? 0} A
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;font-size:13px;margin-bottom:16px;">
            <div><span style="opacity:.6;">\${ct.session}:</span> <strong>\${d.session_kwh ?? 0} kWh</strong></div>
            <div><span style="opacity:.6;">\${ct.tariff}:</span> <strong>\${d.tariff_price ?? "-"} \${d.currency_symbol ?? "€"}/kWh</strong></div>
            <div><span style="opacity:.6;">\${ct.nextHc}:</span> <strong>\${d.next_hc_start ?? "-"}</strong></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button data-entry="\${c.entry_id}" data-act="start" style="background:#0f766e;color:#fff;border:none;border-radius:8px;padding:8px 14px;cursor:pointer;">\${ct.start}</button>
            <button data-entry="\${c.entry_id}" data-act="pause" style="background:var(--secondary-background-color,#f1f5f9);border:none;border-radius:8px;padding:8px 14px;cursor:pointer;">\${ct.pause}</button>
            <button data-entry="\${c.entry_id}" data-act="clear_profile" style="background:var(--secondary-background-color,#f1f5f9);border:none;border-radius:8px;padding:8px 14px;cursor:pointer;">\${ct.clear}</button>
          </div>
        </div>
      \`;
    }).join("");

    this.shadowRoot.innerHTML = \`
      <div style="max-width:960px;margin:0 auto;padding:24px;font-family:var(--paper-font-body1_-_font-family, sans-serif);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
          <h1 style="margin:0;font-size:24px;">${config.panelTitle}</h1>
          <button id="refresh" style="border:1px solid var(--divider-color,#cbd5e1);background:transparent;border-radius:8px;padding:6px 12px;cursor:pointer;">\${t.refresh}</button>
        </div>
        \${cards || \`<p>\${t.empty}</p>\`}
      </div>
    \`;

    this.shadowRoot.getElementById("refresh")?.addEventListener("click", () => this._refresh());
    this.shadowRoot.querySelectorAll("button[data-act]").forEach((btn) => {
      btn.addEventListener("click", () => this._action(btn.dataset.entry, btn.dataset.act));
    });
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
