# Changelog

Toutes les modifications notables de **Daze OCPP Studio** (`daze_hc_planner`) sont documentées dans ce fichier.

## [0.0.9] - 2027-01-02

### Ajouts & améliorations
- **Planificateur épuré & curseur Rendement** : suppression des champs en doublon (*Plage HC 1*, *Plage HC 2*, *Énergie cible*) — automatiquement dérivés de la frise 24h et des curseurs batterie — et ajout d'un curseur **Rendement** calculé sur les sessions enregistrées (**100 %** par défaut si aucune session n'existe).
- **Tableau de bord (Aperçu)** : ajout des indicateurs **Durée** et **Coût estimé**, conservation de **Prochaine HC** et suppression de **Consigne**.
- **Diagnostiques traduits** : tous les libellés et en-têtes de l'onglet Diagnostiques suivent désormais la langue active.
- **15 langues disponibles** : Français, Anglais, Allemand, Espagnol, Italien, Portugais, Japonais, Chinois, Danois, Néerlandais, Finnois, Suédois, Grec, Turc et Arabe (avec support RTL pour l'arabe).

## [0.0.8] - 2027-01-02

### Corrections & améliorations
- **Carte Lovelace `custom:daze-hc-planner-card` auto-enregistrée** : enregistrement/mise à jour automatique de la ressource Lovelace (`res_type: module`) dans Home Assistant (mode storage), ajout de `lovelace` dans `after_dependencies`, `getStubConfig()`, `preview: true` et protection anti-doublon dans `window.customCards` pour apparaître directement dans le sélecteur de cartes sans erreur `Custom element doesn't exist`.
- **Cache navigateur panneau & boutons** : incrément de `ASSET_VERSION` vers `0.0.8` pour forcer le chargement de la dernière version du tableau de bord (libellé **Pause** sans « HC » et icônes SVG sur les commandes **Démarrer** / **Pause** / **Arrêter**).
- **Planificateur multi-bornes** : alignement complet avec le dépôt `4ntec44/DazeHA-Custom`.

## [0.0.7] - 2027-01-02

### Déploiement
- **Publication v0.0.7** : version prête pour déploiement HACS / GitHub incluant la gestion EDF Tempo complète (cycle `06:00 → 06:00`, blocage HP jours Rouges par défaut avec déblocage 1 clic) et incrément du cache panneau `ASSET_VERSION` vers `0.0.7`.

## [0.0.6] - 2027-01-02

### Ajouts & améliorations
- **Gestion EDF Tempo dans le planificateur et les règles de décision** :
  - Prise en compte en direct de la couleur du jour (`06:00 → 06:00`), persistance `.storage`, entité couleur de demain optionnelle et réévaluation automatique à chaque changement de couleur.
  - **Protection HP jours Rouges par défaut** : blocage automatique de toute charge en Heures Pleines les jours Rouges (secours HP avant départ, mode Immédiate et Boost), tout en autorisant les Heures Creuses (22h–06h).
  - **Déblocage à la demande** : nouvel interrupteur persistant *Autoriser HP jours Rouges* (`off` par défaut) + bouton 1 clic dans Aperçu et case dédiée dans le Planificateur.
  - **Planificateur visuel & économies** : sélecteur de jour Tempo simulé (`Bleu` / `Blanc` / `Rouge`), tarifs dynamiques, visualisation des créneaux HP Rouges bloqués et calcul des économies basé sur l'écart réel HP/HC de la couleur active.
- **Cache panneau latéral** : incrément de `ASSET_VERSION` vers `0.0.6`.

## [0.0.5] - 2027-01-02

### Ajouts & améliorations
- **Support multi-bornes & multi-connecteurs** : prise en charge native de plusieurs bornes Daze (identifiants uniques `<cpid>` / `<cpid>_<conn>`, résolution OCPP stricte par frontières, services `refresh_plan` / `clear_ocpp_profile` / `apply_daily_schedule` filtrables par `cpid`, et barre de flotte interactive dans le panneau).
- **Planificateur aligné sur le studio** : KPIs énergie/durée/coût/économie, frise 48 créneaux sur une seule ligne + barre de charge simulée HC/HP, préréglages tarifaires, 4 modes détaillés, curseurs batterie/SoC/intensités et aperçu JSON OCPP 1.6 en direct.
- **Nettoyage ciblé des anciennes entités HC de l'intégration** : suppression automatique dans le registre des anciens contrôles `time` créés par l'intégration sans jamais toucher aux Entrées globales Home Assistant (`input_datetime`).
- **Cache panneau latéral** : incrément de `ASSET_VERSION` vers `0.0.5`.

## [0.0.4] - 2027-01-02

### Corrections
- **Chargement Home Assistant (`switch.py`)** : correction de l'import `RestoreEntity` (`homeassistant.helpers.restore_state` au lieu de `restore_entity`) résolvant l'erreur `ModuleNotFoundError` au démarrage.
- **Validation `ruff` (`panel.py`)** : fusion des conditions de normalisation W/kW (`SIM114`).
- **Cache panneau latéral** : incrément de `ASSET_VERSION` vers `0.0.4`.

## [0.0.3] - 2026-12-30

### Ajouts & améliorations
- **Identité & nommage** : intégration renommée **`Daze OCPP Studio`** (domaine `daze_hc_planner` conservé pour la compatibilité des entités et icônes).
- **Tableau de bord latéral complet (4 onglets)** : refonte de `panel.py`, `daze_hc_planner-panel.js` et `daze_hc_planner-card.js` avec onglets **Aperçu**, **Historiques** (sessions réelles 7/30/90 j depuis `recorder`), **Planificateur** interactif 24h avec sauvegarde HA, et **Diagnostiques** (cache-busting `?v=0.0.3`).
- **Persistance d'état** : interrupteurs *Autoriser complément HP* et *Charge forcée immédiate* sur `off` par défaut à l'installation et préservés (`on`/`off`, ainsi que le mode de charge) via `.storage` + `RestoreEntity` lors des mises à jour.

### Corrections
- **Configuration épurée** : suppression des réglages horaires HC de `OptionsFlow` (`tariff_tou`, `tariff_tempo`) et des entités `time.py` associées — les plages HC se règlent exclusivement dans l'onglet **Planificateur**.
- **Fiabilité OCPP (`lbbrhzn/ocpp`)** : suppression de l'erreur `Failed to set charging current limit: custom profile: Rejected` / `Task exception was never retrieved` (aucun envoi véhicule débranché, `TxProfile` limité aux sessions actives, repli automatique `limit_amps` → `conn_id=0` → `maximum_current` et capture sûre des exceptions `HomeAssistantError`).

## [0.0.2] - 2026-12-30

### Corrections
- **Validation `hassfest`** : passage des clés `selector.currency.options` en minuscules (`eur`, `gbp`, `usd`, `jpy`, `cny`, `brl`, `chf`) dans `strings.json`, les 7 traductions, `config_flow.py`, `const.py` et `tariff.py`.
- **Validation `ruff`** : tri des imports (`I001`), simplification des conditions (`SIM102`, `SIM103`, `SIM114`) et suppression des imports inutilisés (`F401`).
- **Tests** : ajout de la vérification regex `hassfest` sur les clés de traduction et vérification de `logo@2x.png` / `dark_logo@2x.png`.

### Modifications
- **Icônes & logos** : conversion des icônes `brand/` en PNG RGBA transparents et ajout des variantes haute résolution `logo@2x.png` et `dark_logo@2x.png`.
- **Assistant d'installation (`ConfigFlow`)** : suppression des plages horaires Heures Creuses (`hc_start_1`, `hc_end_1`, `hc_start_2`, `hc_end_2`) et de l'heure de départ par défaut (`departure_time`) — réglables depuis l'onglet Planificateur du tableau de bord.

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
