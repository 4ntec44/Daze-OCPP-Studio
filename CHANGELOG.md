# Changelog

Toutes les modifications notables de **Daze Heures Creuses** (`daze_hc_planner`) sont documentées dans ce fichier.

## [0.0.1] - 2026-12-30

### Ajouts
- Première version prête pour déploiement GitHub et validation **HACS / `hassfest`**.
- Pilotage local d'une borne **Daze Home (OCPP 1.6)** via `lbbrhzn/ocpp` (`after_dependencies: ["ocpp", "recorder"]`).
- Planification **Heures Creuses** (4 modes de charge, double plage HC manuelle ou via entités HA, complément HP avant départ).
- Moteur tarifaire multi-modes (`tariff.py`) : Fixe, HP/HC, **EDF Tempo** (journée `06:00 → 06:00`, persistance `.storage`) et capteur externe.
- Assistant d'installation `ConfigFlow` en 2 étapes :
  1. Paramètres OCPP, borne et tarification.
  2. **Options du panneau latéral généré & carte Lovelace** (titre, thème, langue, devise, activation panneau, mode compact, courbe 30 min, phases L1/L2/L3, historique, statistiques, diagnostics).
- Panneau latéral dédié et carte Lovelace recto-verso auto-enregistrés.
- Support de **7 langues** (`fr`, `en`, `es`, `it`, `ja`, `zh-Hans`, `pt`) et **7 devises** (`EUR`, `GBP`, `USD`, `JPY`, `CNY`, `BRL`, `CHF`).
- Icônes et bannières inspirées de l'identité visuelle Daze (`images/` et `custom_components/daze_hc_planner/brand/`).
- Workflows GitHub Actions (`.github/workflows/validate.yml` et `release.yml`) et suite de tests `pytest`.
