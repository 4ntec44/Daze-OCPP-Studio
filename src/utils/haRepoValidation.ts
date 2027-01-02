import { DazeIntegrationConfig, GeneratedFile } from '../types/config';

export function generateRepoValidationFiles(
  config: DazeIntegrationConfig,
  domain: string,
  basePath: string,
): GeneratedFile[] {
  const integrationName = config.integrationName || 'Daze OCPP Studio';
  const year = new Date().getFullYear();

  const hacsJson = JSON.stringify(
    {
      name: integrationName,
      content_in_root: false,
      homeassistant: '2024.10.0',
      render_readme: true,
    },
    null,
    2,
  );

  const validateYml = `name: Validation Home Assistant & HACS

on:
  push:
    branches:
      - main
      - master
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  hassfest:
    name: Validate with hassfest
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Run Home Assistant hassfest
        uses: home-assistant/actions/hassfest@master

  hacs:
    name: Validate with HACS
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Run HACS validation
        uses: hacs/action@main
        with:
          category: integration

  lint_and_tests:
    name: Lint, JSON parity & unit tests
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Python 3.12
        uses: actions/setup-python@v5
        with:
          python-version: "3.12"

      - name: Install dev dependencies
        run: pip install -r requirements_dev.txt

      - name: Check Python syntax
        run: python -m compileall -q ${basePath}

      - name: Run ruff lint
        run: ruff check ${basePath} tests

      - name: Run validation tests
        run: pytest -v tests
`;

  const releaseYml = `name: Release Package

on:
  release:
    types: [published]

permissions:
  contents: write

jobs:
  build_release_zip:
    name: Build ${domain}.zip asset
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Package custom component
        run: |
          cd ${basePath}
          zip -r ../../${domain}.zip . -x "*.pyc" "__pycache__/*"

      - name: Upload release asset
        uses: softprops/action-gh-release@v2
        with:
          files: ${domain}.zip
`;

  const pyprojectToml = `[tool.ruff]
target-version = "py312"
line-length = 120
exclude = [".git", "__pycache__", "node_modules", "dist"]

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "B", "SIM"]
ignore = ["E501"]

[tool.pytest.ini_options]
testpaths = ["tests"]
addopts = "-q"
`;

  const requirementsDevTxt = `ruff>=0.6.0
pytest>=8.0.0
pyyaml>=6.0.1
`;

  const gitignoreHa = `# Python
__pycache__/
*.py[cod]
*$py.class
.pytest_cache/
.ruff_cache/
.mypy_cache/
.venv/
venv/

# Home Assistant local test storage
.storage/
*.log
*.db
*.db-shm
*.db-wal

# OS / IDE
.DS_Store
.vscode/
.idea/
`;

  const licenseMit = `MIT License

Copyright (c) ${year} ${integrationName} Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

  const contributingMd = `# Contribuer & valider l'intégration \`${domain}\`

Ce dépôt est structuré pour passer automatiquement **Home Assistant \`hassfest\`** et **HACS** via \`.github/workflows/validate.yml\`.

## Arborescence attendue

\`\`\`text
.
├── .github/
│   └── workflows/
│       ├── validate.yml          # hassfest + hacs/action + ruff + pytest
│       └── release.yml           # Packaging ZIP à chaque release GitHub
├── custom_components/
│   └── ${domain}/
│       ├── manifest.json         # Schéma strict hassfest (clés triées)
│       ├── __init__.py
│       ├── config_flow.py        # ConfigFlow + OptionsFlow multi-étapes
│       ├── const.py
│       ├── coordinator.py
│       ├── tariff.py
│       ├── panel.py
│       ├── sensor.py
│       ├── binary_sensor.py
│       ├── switch.py
│       ├── number.py
│       ├── select.py
│       ├── time.py
│       ├── services.yaml
│       ├── icons.json
│       ├── brand/                # icon(.png/@2x), dark_icon(.png/@2x), logo(.png/@2x), dark_logo(.png/@2x)
│       ├── strings.json
│       ├── translations/         # fr, en, es, it, ja, zh-Hans, pt
│       └── frontend/             # carte Lovelace & panneau JS
├── images/                       # icon.png, dark_icon.png, logo.png, banner.png
├── tests/
│   ├── __init__.py
│   └── test_validation.py        # Vérification manifest, hacs.json, images et traductions
├── CHANGELOG.md
├── hacs.json
├── pyproject.toml
├── requirements_dev.txt
├── LICENSE
├── README.md
└── DOCUMENTATION.md
\`\`\`

## Vérifications locales avant push

\`\`\`bash
pip install -r requirements_dev.txt
python -m compileall -q ${basePath}
ruff check ${basePath} tests
pytest -v tests
\`\`\`

## Notes \`hassfest\` & HACS

- Dans \`manifest.json\`, seules les clés reconnues par Home Assistant sont autorisées, triées par ordre alphabétique après \`domain\` et \`name\`.
- Toutes les clés de traduction (\`strings.json\` et \`translations/*.json\`) doivent respecter \`^[a-z0-9][a-z0-9-_]*[a-z0-9]$|^[a-z0-9]$\` (en minuscules uniquement) et être strictement alignées.
- Depuis **Home Assistant 2026.3**, les icônes et logos locaux dans \`${basePath}/brand/\` (avec transparence PNG RGBA) sont servis automatiquement par Home Assistant une fois l'intégration installée (\`/api/brands/integration/${domain}/icon.png\`). Le dépôt central \`home-assistant/brands\` n'accepte plus les intégrations personnalisées.
`;

  const testValidationPy = `"""Tests de conformité structurelle pour hassfest et HACS (${domain})."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parent.parent
COMPONENT_DIR = ROOT / "custom_components" / "${domain}"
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

    assert data["domain"] == "${domain}"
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
`;

  const changelogMd = `# Changelog

Toutes les modifications notables de **${integrationName}** (\`${domain}\`) sont documentées dans ce fichier.

## [0.0.9] - ${new Date().toISOString().slice(0, 10)}

### Ajouts & améliorations
- **Planificateur épuré & curseur Rendement** : suppression des champs en doublon (*Plage HC 1*, *Plage HC 2*, *Énergie cible*) — automatiquement dérivés de la frise 24h et des curseurs batterie — et ajout d'un curseur **Rendement** calculé sur les sessions enregistrées (**100 %** par défaut si aucune session n'existe).
- **Tableau de bord (Aperçu)** : ajout des indicateurs **Durée** et **Coût estimé**, conservation de **Prochaine HC** et suppression de **Consigne**.
- **Diagnostiques traduits** : tous les libellés et en-têtes de l'onglet Diagnostiques suivent désormais la langue active.
- **15 langues disponibles** : Français, Anglais, Allemand, Espagnol, Italien, Portugais, Japonais, Chinois, Danois, Néerlandais, Finnois, Suédois, Grec, Turc et Arabe (avec support RTL pour l'arabe).

## [0.0.8] - ${new Date().toISOString().slice(0, 10)}

### Corrections & améliorations
- **Carte Lovelace \`custom:${domain.replace(/_/g, '-')}-card\` auto-enregistrée** : enregistrement/mise à jour automatique de la ressource Lovelace (\`res_type: module\`) dans Home Assistant (mode storage), ajout de \`lovelace\` dans \`after_dependencies\`, \`getStubConfig()\`, \`preview: true\` et protection anti-doublon dans \`window.customCards\` pour apparaître directement dans le sélecteur de cartes sans erreur \`Custom element doesn't exist\`.
- **Cache navigateur panneau & boutons** : incrément de \`ASSET_VERSION\` vers \`0.0.8\` pour forcer le chargement de la dernière version du tableau de bord (libellé **Pause** sans « HC » et icônes SVG sur les commandes **Démarrer** / **Pause** / **Arrêter**).
- **Planificateur multi-bornes** : alignement complet avec le dépôt \`4ntec44/DazeHA-Custom\`.

## [0.0.7] - ${new Date().toISOString().slice(0, 10)}

### Déploiement
- **Publication v0.0.7** : version prête pour déploiement HACS / GitHub incluant la gestion EDF Tempo complète (cycle \`06:00 → 06:00\`, blocage HP jours Rouges par défaut avec déblocage 1 clic) et incrément du cache panneau \`ASSET_VERSION\` vers \`0.0.7\`.

## [0.0.6] - ${new Date().toISOString().slice(0, 10)}

### Ajouts & améliorations
- **Gestion EDF Tempo dans le planificateur et les règles de décision** :
  - Prise en compte en direct de la couleur du jour (\`06:00 → 06:00\`), persistance \`.storage\`, entité couleur de demain optionnelle et réévaluation automatique à chaque changement de couleur.
  - **Protection HP jours Rouges par défaut** : blocage automatique de toute charge en Heures Pleines les jours Rouges (secours HP avant départ, mode Immédiate et Boost), tout en autorisant les Heures Creuses (22h–06h).
  - **Déblocage à la demande** : nouvel interrupteur persistant *Autoriser HP jours Rouges* (\`off\` par défaut) + bouton 1 clic dans Aperçu et case dédiée dans le Planificateur.
  - **Planificateur visuel & économies** : sélecteur de jour Tempo simulé (\`Bleu\` / \`Blanc\` / \`Rouge\`), tarifs dynamiques, visualisation des créneaux HP Rouges bloqués et calcul des économies basé sur l'écart réel HP/HC de la couleur active.
- **Cache panneau latéral** : incrément de \`ASSET_VERSION\` vers \`0.0.6\`.

## [0.0.5] - ${new Date().toISOString().slice(0, 10)}

### Ajouts & améliorations
- **Support multi-bornes & multi-connecteurs** : prise en charge native de plusieurs bornes Daze (identifiants uniques \`<cpid>\` / \`<cpid>_<conn>\`, résolution OCPP stricte par frontières, services \`refresh_plan\` / \`clear_ocpp_profile\` / \`apply_daily_schedule\` filtrables par \`cpid\`, et barre de flotte interactive dans le panneau).
- **Planificateur aligné sur le studio** : KPIs énergie/durée/coût/économie, frise 48 créneaux sur une seule ligne + barre de charge simulée HC/HP, préréglages tarifaires, 4 modes détaillés, curseurs batterie/SoC/intensités et aperçu JSON OCPP 1.6 en direct.
- **Nettoyage ciblé des anciennes entités HC de l'intégration** : suppression automatique dans le registre des anciens contrôles \`time\` créés par l'intégration sans jamais toucher aux Entrées globales Home Assistant (\`input_datetime\`).
- **Cache panneau latéral** : incrément de \`ASSET_VERSION\` vers \`0.0.5\`.

## [0.0.4] - ${new Date().toISOString().slice(0, 10)}

### Corrections
- **Chargement Home Assistant (\`switch.py\`)** : correction de l'import \`RestoreEntity\` (\`homeassistant.helpers.restore_state\` au lieu de \`restore_entity\`) résolvant l'erreur \`ModuleNotFoundError\` au démarrage.
- **Validation \`ruff\` (\`panel.py\`)** : fusion des conditions de normalisation W/kW (\`SIM114\`).
- **Cache panneau latéral** : incrément de \`ASSET_VERSION\` vers \`0.0.4\`.

## [0.0.3] - 2026-12-30

### Ajouts & améliorations
- **Identité & nommage** : intégration renommée **\`Daze OCPP Studio\`** (domaine \`daze_hc_planner\` conservé pour la compatibilité des entités et icônes).
- **Tableau de bord latéral complet (4 onglets)** : refonte de \`panel.py\`, \`daze_hc_planner-panel.js\` et \`daze_hc_planner-card.js\` avec onglets **Aperçu**, **Historiques** (sessions réelles 7/30/90 j depuis \`recorder\`), **Planificateur** interactif 24h avec sauvegarde HA, et **Diagnostiques** (cache-busting \`?v=0.0.3\`).
- **Persistance d'état** : interrupteurs *Autoriser complément HP* et *Charge forcée immédiate* sur \`off\` par défaut à l'installation et préservés (\`on\`/\`off\`, ainsi que le mode de charge) via \`.storage\` + \`RestoreEntity\` lors des mises à jour.

### Corrections
- **Configuration épurée** : suppression des réglages horaires HC de \`OptionsFlow\` (\`tariff_tou\`, \`tariff_tempo\`) et des entités \`time.py\` associées — les plages HC se règlent exclusivement dans l'onglet **Planificateur**.
- **Fiabilité OCPP (\`lbbrhzn/ocpp\`)** : suppression de l'erreur \`Failed to set charging current limit: custom profile: Rejected\` / \`Task exception was never retrieved\` (aucun envoi véhicule débranché, \`TxProfile\` limité aux sessions actives, repli automatique \`limit_amps\` → \`conn_id=0\` → \`maximum_current\` et capture sûre des exceptions \`HomeAssistantError\`).

## [0.0.2] - 2026-12-30

### Corrections
- **Validation \`hassfest\`** : passage des clés \`selector.currency.options\` en minuscules (\`eur\`, \`gbp\`, \`usd\`, \`jpy\`, \`cny\`, \`brl\`, \`chf\`) dans \`strings.json\`, les 7 traductions, \`config_flow.py\`, \`const.py\` et \`tariff.py\`.
- **Validation \`ruff\`** : tri des imports (\`I001\`), simplification des conditions (\`SIM102\`, \`SIM103\`, \`SIM114\`) et suppression des imports inutilisés (\`F401\`).
- **Tests** : ajout de la vérification regex \`hassfest\` sur les clés de traduction et vérification de \`logo@2x.png\` / \`dark_logo@2x.png\`.

### Modifications
- **Icônes & logos** : conversion des icônes \`brand/\` en PNG RGBA transparents et ajout des variantes haute résolution \`logo@2x.png\` et \`dark_logo@2x.png\`.
- **Assistant d'installation (\`ConfigFlow\`)** : suppression des plages horaires Heures Creuses (\`hc_start_1\`, \`hc_end_1\`, \`hc_start_2\`, \`hc_end_2\`) et de l'heure de départ par défaut (\`departure_time\`) — réglables depuis l'onglet Planificateur du tableau de bord.

## [0.0.1] - 2026-12-30

### Ajouts
- Première version prête pour déploiement GitHub et validation **HACS / \`hassfest\`**.
- Pilotage local d'une borne **Daze Home (OCPP 1.6)** via \`lbbrhzn/ocpp\` (\`after_dependencies: ["ocpp", "recorder"]\`).
- Planification **Heures Creuses** (4 modes de charge, double plage HC manuelle ou via entités HA, complément HP avant départ).
- Moteur tarifaire multi-modes (\`tariff.py\`) : Fixe, HP/HC, **EDF Tempo** (journée \`06:00 → 06:00\`, persistance \`.storage\`) et capteur externe.
- Assistant d'installation \`ConfigFlow\` en 2 étapes :
  1. Paramètres OCPP, borne et tarification.
  2. **Options du panneau latéral généré & carte Lovelace** (titre, thème, langue, devise, activation panneau, mode compact, courbe 30 min, phases L1/L2/L3, historique, statistiques, diagnostics).
- Panneau latéral dédié et carte Lovelace recto-verso auto-enregistrés.
- Support de **7 langues** (\`fr\`, \`en\`, \`es\`, \`it\`, \`ja\`, \`zh-Hans\`, \`pt\`) et **7 devises** (\`EUR\`, \`GBP\`, \`USD\`, \`JPY\`, \`CNY\`, \`BRL\`, \`CHF\`).
- Icônes et bannières inspirées de l'identité visuelle Daze (\`images/\` et \`${basePath}/brand/\`).
- Workflows GitHub Actions (\`.github/workflows/validate.yml\` et \`release.yml\`) et suite de tests \`pytest\`.
`;

  return [
    {
      path: `.github/workflows/validate.yml`,
      filename: 'validate.yml',
      language: 'yaml',
      category: 'validation',
      description: 'Workflow GitHub Actions : hassfest, hacs/action, ruff et pytest',
      content: validateYml,
    },
    {
      path: `.github/workflows/release.yml`,
      filename: 'release.yml',
      language: 'yaml',
      category: 'validation',
      description: 'Workflow GitHub Actions de packaging ZIP à chaque release',
      content: releaseYml,
    },
    {
      path: `hacs.json`,
      filename: 'hacs.json',
      language: 'json',
      category: 'validation',
      description: 'Métadonnées requises pour la validation et distribution HACS',
      content: hacsJson,
    },
    {
      path: `pyproject.toml`,
      filename: 'pyproject.toml',
      language: 'toml',
      category: 'validation',
      description: 'Configuration ruff (lint Python) et pytest',
      content: pyprojectToml,
    },
    {
      path: `requirements_dev.txt`,
      filename: 'requirements_dev.txt',
      language: 'text',
      category: 'validation',
      description: 'Dépendances de validation locale et CI (ruff, pytest, pyyaml)',
      content: requirementsDevTxt,
    },
    {
      path: `.gitignore`,
      filename: '.gitignore',
      language: 'text',
      category: 'validation',
      description: 'Règles d’exclusion Git pour dépôt Home Assistant (export ZIP)',
      content: gitignoreHa,
    },
    {
      path: `LICENSE`,
      filename: 'LICENSE',
      language: 'text',
      category: 'validation',
      description: 'Licence MIT requise/recommandée pour HACS',
      content: licenseMit,
    },
    {
      path: `CONTRIBUTING.md`,
      filename: 'CONTRIBUTING.md',
      language: 'markdown',
      category: 'docs',
      description: 'Arborescence complète et guide de validation hassfest / HACS',
      content: contributingMd,
    },
    {
      path: `CHANGELOG.md`,
      filename: 'CHANGELOG.md',
      language: 'markdown',
      category: 'docs',
      description: 'Journal des modifications (version 0.0.9)',
      content: changelogMd,
    },
    {
      path: `images/icon.png`,
      filename: 'icon.png',
      language: 'image',
      category: 'assets',
      description: 'Icône principale du dépôt inspirée de Daze (512×512 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/icon.png',
    },
    {
      path: `images/dark_icon.png`,
      filename: 'dark_icon.png',
      language: 'image',
      category: 'assets',
      description: 'Icône mode sombre inspirée de Daze (512×512 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/dark_icon.png',
    },
    {
      path: `images/logo.png`,
      filename: 'logo.png',
      language: 'image',
      category: 'assets',
      description: 'En-tête / logo horizontal pour README.md (1280×720 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/logo.png',
    },
    {
      path: `images/banner.png`,
      filename: 'banner.png',
      language: 'image',
      category: 'assets',
      description: 'Bannière borne murale style Daze Home (1280×720 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/banner.png',
    },
    {
      path: `${basePath}/brand/icon.png`,
      filename: 'icon.png',
      language: 'image',
      category: 'assets',
      description: 'Icône Home Assistant Brands (256×256 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/brand_icon.png',
    },
    {
      path: `${basePath}/brand/icon@2x.png`,
      filename: 'icon@2x.png',
      language: 'image',
      category: 'assets',
      description: 'Icône Home Assistant Brands Retina (512×512 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/brand_icon@2x.png',
    },
    {
      path: `${basePath}/brand/dark_icon.png`,
      filename: 'dark_icon.png',
      language: 'image',
      category: 'assets',
      description: 'Icône sombre Home Assistant Brands (256×256 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/brand_dark_icon.png',
    },
    {
      path: `${basePath}/brand/dark_icon@2x.png`,
      filename: 'dark_icon@2x.png',
      language: 'image',
      category: 'assets',
      description: 'Icône sombre Home Assistant Brands Retina (512×512 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/brand_dark_icon@2x.png',
    },
    {
      path: `${basePath}/brand/logo.png`,
      filename: 'logo.png',
      language: 'image',
      category: 'assets',
      description: 'Logo Home Assistant Brands (512×256 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/brand_logo.png',
    },
    {
      path: `${basePath}/brand/logo@2x.png`,
      filename: 'logo@2x.png',
      language: 'image',
      category: 'assets',
      description: 'Logo Home Assistant Brands Retina (1024×512 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/brand_logo@2x.png',
    },
    {
      path: `${basePath}/brand/dark_logo.png`,
      filename: 'dark_logo.png',
      language: 'image',
      category: 'assets',
      description: 'Logo sombre Home Assistant Brands (512×256 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/brand_dark_logo.png',
    },
    {
      path: `${basePath}/brand/dark_logo@2x.png`,
      filename: 'dark_logo@2x.png',
      language: 'image',
      category: 'assets',
      description: 'Logo sombre Home Assistant Brands Retina (1024×512 PNG)',
      content: 'Fichier binaire PNG (inclus dans le ZIP et sur GitHub).',
      assetUrl: '/repo-assets/brand_dark_logo@2x.png',
    },
    {
      path: `tests/__init__.py`,
      filename: 'tests/__init__.py',
      language: 'python',
      category: 'validation',
      description: 'Package Python pour la suite de tests de validation',
      content: '"""Suite de tests de validation pour l’intégration Home Assistant."""\n',
    },
    {
      path: `tests/test_validation.py`,
      filename: 'test_validation.py',
      language: 'python',
      category: 'validation',
      description: 'Tests manifest (hassfest), hacs.json, services.yaml, images et parité des 7 langues',
      content: testValidationPy,
    },
  ];
}
