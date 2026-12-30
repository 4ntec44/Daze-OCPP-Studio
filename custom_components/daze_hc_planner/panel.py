"""Enregistrement du panneau latéral et de la carte Lovelace custom:daze-hc-planner-card."""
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
PANEL_JS = "daze_hc_planner-panel.js"
CARD_JS = "daze_hc_planner-card.js"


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
            webcomponent_name="daze-hc-planner-panel",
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
                    "panel_title": str(cfg.get("panel_title", "Daze Home OCPP")),
                    "enable_sidebar_panel": bool(cfg.get("enable_sidebar_panel", True)),
                    "card_compact": bool(cfg.get("card_compact", False)),
                    "show_chart": bool(cfg.get("show_chart", True)),
                    "show_phases": bool(cfg.get("show_phases", True)),
                    "show_history": bool(cfg.get("show_history", True)),
                    "show_session_stats": bool(cfg.get("show_session_stats", True)),
                    "show_diagnostics": bool(cfg.get("show_diagnostics", True)),
                    "dashboard_theme": str(cfg.get("dashboard_theme", "auto")),
                    "dashboard_language": str(cfg.get("dashboard_language", "auto")),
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
