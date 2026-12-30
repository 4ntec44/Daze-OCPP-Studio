# Contribuer & valider l'intégration `daze_hc_planner`

Ce dépôt est structuré pour passer automatiquement **Home Assistant `hassfest`** et **HACS** via `.github/workflows/validate.yml`.

## Arborescence attendue

```text
.
├── .github/
│   └── workflows/
│       ├── validate.yml          # hassfest + hacs/action + ruff + pytest
│       └── release.yml           # Packaging ZIP à chaque release GitHub
├── custom_components/
│   └── daze_hc_planner/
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
│       ├── brand/                # icon.png, icon@2x.png, dark_icon.png, logo.png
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
```

## Vérifications locales avant push

```bash
pip install -r requirements_dev.txt
python -m compileall -q custom_components/daze_hc_planner
ruff check custom_components/daze_hc_planner tests
pytest -v tests
```

## Notes `hassfest` & HACS

- Dans `manifest.json`, seules les clés reconnues par Home Assistant sont autorisées, triées par ordre alphabétique après `domain` et `name`.
- Toutes les clés présentes dans `translations/*.json` doivent correspondre à `strings.json`.
- Les icônes officielles (`brand/icon.png`, `brand/icon@2x.png`, `brand/logo.png`) peuvent aussi être soumises sur `home-assistant/brands` avec le domaine `daze_hc_planner`.
