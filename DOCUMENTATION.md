<p align="center">
  <img src="./images/icon.png" alt="Icône Daze OCPP Studio" width="88" />
</p>

# Documentation complète — Daze OCPP Studio (`daze_hc_planner`) — v0.0.9

Référence exhaustive de l'intégration Home Assistant **`daze_hc_planner`** (**Daze OCPP Studio**) : **Architecture OCPP**, **configuration de la borne Daze Home**, assistant d'installation en 2 étapes, moteur tarifaire, entités persistantes, tableau de bord à 4 onglets et dépannage.

## 1. Architecture OCPP et dialogue avec `lbbrhzn/ocpp`

```text
Borne Daze Home (Client OCPP 1.6-J)
        ↕  ws://192.168.1.50:9000  (JSON sur WebSocket)
Intégration lbbrhzn/ocpp (Serveur central CSMS)
        ↕  Bus Home Assistant (hass.states / hass.services.async_call)
Intégration daze_hc_planner (after_dependencies: ["ocpp", "recorder"])
```

- **Stratégie active** : `hybrid` (`hybrid` recommandé, `smart_profile` ou `charge_control`).
- **Entités observées** : `sensor.daze_home_status_connector`, `sensor.daze_home_transaction_id`, `sensor.daze_home_power_active_import`, `sensor.daze_home_energy_active_import_register`, `switch.daze_home_charge_control`, `number.daze_home_maximum_current`.
- **Services invoqués** : `ocpp.set_charge_rate` (`TxProfile` uniquement en charge active avec repli automatique vers `limit_amps` sur `conn_id`, puis `conn_id=0`, puis `number.daze_home_maximum_current`), `ocpp.clear_profile`, et `switch.turn_on` / `switch.turn_off`.
- **Sécurité matérielle & tolérance aux rejets** : aucune commande OCPP n'est envoyée véhicule débranché, les exceptions `HomeAssistantError` sont interceptées sans bloquer les tâches ni les contrôles UI, cooldown `60 s` et hystérésis `1 A`.

## 2. Configuration de la borne Daze Home

1. **Home Assistant (`lbbrhzn/ocpp`)** : installer via HACS, écouter sur `0.0.0.0:9000` (`ocpp1.6`) et cocher **Force Smart Charging feature profile**.
2. **Application Daze** : sur le même réseau local, ouvrir **Paramètres (trois traits) → OCPP → Activer**.
3. **Paramètres à saisir** :
   - **URL serveur WebSocket** : `ws://192.168.1.50:9000`
   - **URL complète (si exigée par le firmware)** : `ws://192.168.1.50:9000/daze_home`
   - **ChargePointID / Charge Box ID** : `daze_home` (sensible à la casse)
   - **Connecteur** : `1`
   - **Alimentation** : Monophasé 230 V (6–32 A)
4. **Réseau** : liaison **Ethernet RJ45** fortement recommandée pour éviter les coupures WebSocket nocturnes.
5. **Activation** : enregistrer puis **redémarrer physiquement la Dazebox** pour déclencher le `BootNotification`.

## 3. Tarification, Planificateur et persistance d'état

- **Mode actif par défaut** : `tou` (EUR) — tarifs configurables dans **Options** (*Tarif fixe*, *HP / HC*, *EDF Tempo*, *Capteur externe*).
- **Tarifs de référence** : `0.1696` (HC) / `0.2146` (HP) EUR/kWh.
- **EDF Tempo** : 6 tarifs Bleu/Blanc/Rouge × HC/HP, journée tarifaire **06:00 → 06:00**, entités couleur du jour (`tempo_color_entity`) et de demain (`tempo_tomorrow_color_entity`), blocage automatique des Heures Pleines les jours Rouges par défaut (déblocable via l'interrupteur *Autoriser HP jours Rouges* ou dans le panneau) et persistance dans `.storage/daze_hc_planner.tempo_colors`.
- **Plages Heures Creuses** : configurées **exclusivement dans l'onglet Planificateur du tableau de bord** (frise interactive 48 pas de 30 min, 1re et 2e plages, heure de départ et consignes sauvegardées dans Home Assistant).
- **Interrupteurs persistants** : *Autoriser complément HP*, *Charge forcée immédiate* et *Autoriser HP jours Rouges* sont initialisés sur `off` lors de l'installation et conservent leur état (`on`/`off`, ainsi que le mode de charge) via `.storage` et `RestoreEntity` lors des mises à jour et redémarrages.

## 4. Entités et services exposés

- **Capteurs (`sensor.py`)** : *Statut planificateur*, *Prochaine fenêtre HC*, *Consigne courant OCPP*, *Énergie session*, *Énergie restante cible*, *Économie estimée session*.
- **Capteurs binaires (`binary_sensor.py`)** : *Charge en cours*, *Charge en pause*, *Heures Creuses actives*, *Complément HP imminent*, *Problème OCPP détecté*, *Borne connectée*.
- **Commandes** :
  - `switch.py` : *Planificateur Heures Creuses*, *Charge forcée immédiate* (`off` par défaut), *Autoriser complément HP* (`off` par défaut), *Autoriser HP jours Rouges* (`off` par défaut).
  - `number.py` : *Courant charge HC*, *Courant secours HP*, *Énergie cible session*.
  - `select.py` : *Mode de charge* (`hc_only`, `hc_deadline`, `immediate`, `paused`).
  - `time.py` : *Heure de départ véhicule*.
- **Services** : `daze_hc_planner.refresh_plan`, `daze_hc_planner.clear_ocpp_profile`, `daze_hc_planner.apply_daily_schedule` (acceptent `cpid` optionnel pour cibler une borne précise ou toutes les bornes).
- **Multi-bornes** : chaque borne ajoutée dans **Paramètres → Appareils et services** crée son propre appareil (`Daze HC (<cpid>)`), ses entités dédiées et apparaît dans la barre de sélection multi-bornes du panneau latéral.

## 5. Tableau de bord embarqué (4 onglets) et carte Lovelace

- **Panneau latéral** : `/daze-hc-planner` (activé : oui), avec onglets **Aperçu**, **Historiques** (7/30/90 j depuis `recorder`), **Planificateur** et **Diagnostiques**, 15 langues et thème clair/sombre/auto.
- **API WebSocket** :
  - `daze_hc_planner/get_state` : état temps réel de la borne, puissances normalisées W/kW, paramètres du planificateur et options UI.
  - `daze_hc_planner/get_history` : extraction asynchrone des sessions réelles (`7`, `30` ou `90` jours) et de la courbe 30 min depuis `recorder`.
  - `daze_hc_planner/action` (protégé `POLICY_CONTROL`) : `start`, `resume`, `pause`, `stop`, `clear_profile`, `refresh_plan`, `apply_daily_schedule`.
  - `daze_hc_planner/update_planner` (protégé `POLICY_CONTROL`) : sauvegarde persistante des plages HC, du mode, des ampérages, de la cible kWh et du déblocage HP Tempo Rouge.
- **Carte Lovelace recto-verso** :

```yaml
type: custom:daze-hc-planner-card
title: Daze Home OCPP
cpid: daze_home
compact: false
show_controls: true
show_chart: true
show_phases: true
show_history: true
```

## 6. Dépannage Daze Home

- **Erreur `Failed to set charging current limit: custom profile: Rejected`** : vérifiez la mise à jour en **v0.0.9** (repli automatique `TxProfile` → `limit_amps` → `conn_id=0` → `maximum_current`, aucun envoi véhicule débranché) et activez **Force Smart Charging feature profile** dans `lbbrhzn/ocpp`.
- **Ancien tableau de bord affiché après mise à jour** : videz le cache navigateur (`Ctrl+F5` ou rafraîchissement de l'application Companion) afin de charger `?v=0.0.9`.
- **Reconnexion après reboot HA** (`Unknown feature profile detected ignoring [Core`, `lbbrhzn/ocpp` #2089) : désactiver puis réactiver le commutateur OCPP dans l'application mobile Daze.
- **Borne bloquée à 0 A / 7 A** : appeler `daze_hc_planner.clear_ocpp_profile` (ou `ocpp.clear_profile` avec `devid: daze_home`).
