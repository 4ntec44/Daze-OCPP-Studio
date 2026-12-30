"""Tests de conformité structurelle pour hassfest et HACS (daze_hc_planner)."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parent.parent
COMPONENT_DIR = ROOT / "custom_components" / "daze_hc_planner"
ALLOWED_MANIFEST_KEYS = {
    "domain",
    "name",
    "after_dependencies",
    "codeowners",
    "config_flow",
    "dependencies",
    "dhcp",
    "documentation",
    "integration_type",
    "iot_class",
    "issue_tracker",
    "loggers",
    "quality_scale",
    "requirements",
    "single_config_entry",
    "ssdp",
    "version",
    "zeroconf",
}


def _collect_key_paths(obj: Any, prefix: str = "") -> set[str]:
    keys: set[str] = set()
    if isinstance(obj, dict):
        for k, v in obj.items():
            full = f"{prefix}.{k}" if prefix else k
            keys.add(full)
            keys.update(_collect_key_paths(v, full))
    return keys


def test_manifest_hassfest_compliance() -> None:
    manifest_path = COMPONENT_DIR / "manifest.json"
    assert manifest_path.is_file(), "manifest.json manquant"

    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    keys = list(data.keys())

    assert keys[:2] == ["domain", "name"], "domain et name doivent être en premier"
    rest = keys[2:]
    assert rest == sorted(rest), "Les clés après domain/name doivent être triées alphabétiquement"

    unknown = set(keys) - ALLOWED_MANIFEST_KEYS
    assert not unknown, f"Clés interdites par hassfest : {sorted(unknown)}"

    assert data["domain"] == "daze_hc_planner"
    assert data["config_flow"] is True
    assert data["documentation"].startswith("https://")
    assert data["issue_tracker"].startswith("https://")
    assert isinstance(data["codeowners"], list) and len(data["codeowners"]) >= 1
    assert isinstance(data["requirements"], list)
    assert isinstance(data["version"], str) and data["version"].count(".") == 2


def test_hacs_json_valid() -> None:
    hacs_path = ROOT / "hacs.json"
    assert hacs_path.is_file(), "hacs.json manquant"
    data = json.loads(hacs_path.read_text(encoding="utf-8"))
    assert "name" in data and isinstance(data["name"], str)
    assert data.get("content_in_root") is False


def test_translations_match_strings() -> None:
    strings_path = COMPONENT_DIR / "strings.json"
    assert strings_path.is_file(), "strings.json manquant"
    strings_data = json.loads(strings_path.read_text(encoding="utf-8"))
    expected_keys = _collect_key_paths(strings_data)

    key_pattern = re.compile(r"^[a-z0-9][a-z0-9-_]*[a-z0-9]$|^[a-z0-9]$")
    for path in sorted(expected_keys):
        leaf = path.split(".")[-1]
        assert key_pattern.match(leaf), f"Clé de traduction invalide pour hassfest : {path}"

    translations_dir = COMPONENT_DIR / "translations"
    assert translations_dir.is_dir(), "Dossier translations/ manquant"

    expected_locales = {"fr.json", "en.json", "es.json", "it.json", "ja.json", "zh-Hans.json", "pt.json"}
    found_locales = {p.name for p in translations_dir.glob("*.json")}
    assert expected_locales.issubset(found_locales), f"Langues manquantes : {expected_locales - found_locales}"

    for tr_file in sorted(translations_dir.glob("*.json")):
        tr_data = json.loads(tr_file.read_text(encoding="utf-8"))
        tr_keys = _collect_key_paths(tr_data)
        assert tr_keys == expected_keys, f"Écart de clés dans {tr_file.name}"


def test_services_and_icons_valid() -> None:
    services_path = COMPONENT_DIR / "services.yaml"
    icons_path = COMPONENT_DIR / "icons.json"
    assert services_path.is_file(), "services.yaml manquant"
    assert icons_path.is_file(), "icons.json manquant"

    services = yaml.safe_load(services_path.read_text(encoding="utf-8"))
    assert isinstance(services, dict)
    for expected_service in ("refresh_plan", "clear_ocpp_profile", "apply_daily_schedule"):
        assert expected_service in services

    icons = json.loads(icons_path.read_text(encoding="utf-8"))
    assert "entity" in icons and isinstance(icons["entity"], dict)


def test_brand_and_repo_images_present() -> None:
    expected_assets = [
        ROOT / "images" / "icon.png",
        ROOT / "images" / "dark_icon.png",
        ROOT / "images" / "logo.png",
        ROOT / "images" / "banner.png",
        COMPONENT_DIR / "brand" / "icon.png",
        COMPONENT_DIR / "brand" / "icon@2x.png",
        COMPONENT_DIR / "brand" / "dark_icon.png",
        COMPONENT_DIR / "brand" / "dark_icon@2x.png",
        COMPONENT_DIR / "brand" / "logo.png",
        COMPONENT_DIR / "brand" / "logo@2x.png",
        COMPONENT_DIR / "brand" / "dark_logo.png",
        COMPONENT_DIR / "brand" / "dark_logo@2x.png",
    ]
    for asset in expected_assets:
        assert asset.is_file() and asset.stat().st_size > 1000, f"Image manquante ou vide : {asset}"
