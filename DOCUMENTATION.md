<p align="center">
  <img src="./images/icon.png" alt="Icône Daze Heures Creuses" width="88" />
</p>

# Documentation complète — Daze Heures Creuses (`daze_hc_planner`) — v0.0.1

Référence exhaustive de l'intégration Home Assistant **`daze_hc_planner`** : **Architecture OCPP**, **configuration de la borne Daze Home**, assistant d'installation en 2 étapes, moteur tarifaire, entités, tableau de bord embarqué et dépannage.

## 1. Architecture OCPP et dialogue avec `lbbrhzn/ocpp`

```text
Borne Daze Home (Client OCPP 1.6-J)
        ↕  ws://192.168.1.50:9000  (JSON sur WebSocket)
Intégration lbbrhzn/ocpp (Serveur central CSMS)
        ↕  Bus Home Assistant (hass.states / hass.services.async_call)
Intégration daze_hc_planner (after_dependencies: ["ocpp", "recorder"])
```

- **Stratégie active** : `hybrid` (`hybrid` recommandé, `smart_profile` ou `charge_control`).
- **Entités observées** : `sensor.daze_home_status_connector`, `sensor.daze_home_transaction_id`, `sensor.daze_home_power_active_import`, `sensor.daze_home_energy_active_import_register`, `switch.daze_home_charge_control`.
- **Services invoqués** : `ocpp.set_charge_rate` (profils `TxProfile` / `TxDefaultProfile`), `ocpp.clear_profile`, et `switch.turn_on` / `switch.turn_off`.
- **Sécurité matérielle** : cooldown `60 s`, hystérésis `1 A`, pas de modulation répétée sur `number.daze_home_maximum_current`.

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

## 3. Moteur tarifaire et créneaux configurés

- **Mode actif** : `tou` (EUR)
- **Créneau HC principal** : `22:00` → `06:00`
- **Tarifs HC / HP** : `0.1696` / `0.2146` EUR/kWh
- **EDF Tempo** : 6 tarifs Bleu/Blanc/Rouge × HC/HP, journée tarifaire **06:00 → 06:00**, persistance dans `.storage/daze_hc_planner.tempo_colors`.
- **Entités horaires optionnelles** : `input_datetime`, `time` ou `sensor` configurables dans le menu **Options → Tarification**.

## 4. Entités et services exposés

- **Capteurs (`sensor.py`)** : *Statut planificateur*, *Prochaine fenêtre HC*, *Consigne courant OCPP*, *Énergie session*, *Énergie restante cible*, *Économie estimée session*.
- **Capteurs binaires (`binary_sensor.py`)** : *Charge en cours*, *Charge en pause*, *Heures Creuses actives*, *Complément HP imminent*, *Problème OCPP détecté*, *Borne connectée*.
- **Commandes** : interrupteurs (`switch.py`), curseurs ampères/énergie (`number.py`), mode (`select.py`), horaires (`time.py`).
- **Services** : `daze_hc_planner.refresh_plan`, `daze_hc_planner.clear_ocpp_profile`, `daze_hc_planner.apply_daily_schedule`.

## 5. Tableau de bord embarqué et carte Lovelace

- **Panneau latéral** : `/daze-hc-planner` (activé : oui).
- **WebSocket** : `daze_hc_planner/get_state` et `daze_hc_planner/action` (protégé par `POLICY_CONTROL`).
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

- **Reconnexion après reboot HA** (`Unknown feature profile detected ignoring [Core`, `lbbrhzn/ocpp` #2089) : désactiver puis réactiver le commutateur OCPP dans l'application mobile Daze.
- **Borne bloquée à 0 A / 7 A** : appeler `daze_hc_planner.clear_ocpp_profile` (ou `ocpp.clear_profile` avec `devid: daze_home`).
- **Service `ocpp.set_charge_rate` absent** : vérifier que **Force Smart Charging feature profile** est coché dans `lbbrhzn/ocpp`.
