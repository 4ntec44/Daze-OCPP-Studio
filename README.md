<p align="center">
  <img src="./images/logo.png" alt="Daze OCPP Studio" width="100%" />
</p>

# Daze OCPP Studio (`daze_hc_planner`) — v0.0.9

Intégration personnalisée Home Assistant pour piloter une borne **Daze Home (OCPP 1.6)** en local via **[`lbbrhzn/ocpp`](https://github.com/lbbrhzn/ocpp)** avec tableau de bord complet à **4 onglets**, suivi tarifaire multi-modes (**HP/HC**, **EDF Tempo**, fixe, externe) et planificateur interactif 24h.

<p align="center">
  <img src="./images/banner.png" alt="Borne murale style Daze Home" width="100%" />
</p>

## Fonctionnalités principales

- **Pilotage local OCPP 1.6 & multi-bornes sans cloud** : prise en charge native de plusieurs bornes Daze (ou multi-connecteurs) via le bus Home Assistant (`after_dependencies: ["ocpp", "recorder"]`), avec ciblage optionnel `cpid` sur les services.
- **Protection OCPP & mémoire flash** : envoi de `TxProfile` uniquement en charge active avec repli automatique (`limit_amps` → `conn_id=0` → `maximum_current`), sans envoi superflu véhicule débranché et avec capture sûre des rejets (`Rejected`), cooldown `60 s` et hystérésis ≥ `1 A`.
- **Tableau de bord latéral à 4 onglets (`/daze-hc-planner`) avec barre multi-bornes** :
  - **Aperçu** : sélecteur/flotte multi-bornes en direct, jauge de puissance, KPI session/consigne/prochaine HC, bandeau Tempo Rouge avec déblocage HP en 1 clic, commandes rapides, courbe 30 min et détail L1/L2/L3.
  - **Historiques** : sessions réelles issues de l'enregistreur Home Assistant (`recorder`) sur **7 / 30 / 90 jours** avec recherche et totaux kWh / coûts.
  - **Planificateur** : simulateur complet fidèle à l'aperçu (KPI énergie/durée/coût/économie, frise 48 pas sur une ligne avec cliquer-glisser, simulation de charge HC/HP en temps réel, sélecteur de couleur EDF Tempo Bleu/Blanc/Rouge & sécurité HP Rouge, capacité batterie, SoC actuel/cible, forfaits tarifaires, aperçu JSON `ocpp.set_charge_rate`) avec sauvegarde directe dans Home Assistant.
  - **Diagnostiques** : récapitulatif de configuration, états en direct des entités `lbbrhzn/ocpp` et actions de purge/réévaluation.
- **Configuration épurée (`ConfigFlow` 2 étapes & Options)** :
  1. Paramètres OCPP et caractéristiques électriques de la borne (aucune plage horaire HC dans l'installation ni dans les options : tout se règle dans l'onglet **Planificateur**). Ajoutez autant de bornes que souhaité via **Ajouter une entrée**.
  2. **Options du panneau latéral généré & carte Lovelace** (titre, thème, langue, mode compact, courbe 30 min, phases L1/L2/L3, historique, statistiques, diagnostics).
- **Interrupteurs persistants** : *Autoriser complément HP*, *Charge forcée immédiate* et *Autoriser HP jours Rouges* démarrent sur `off` par défaut à l'installation et conservent leur état (`on`/`off`) lors des mises à jour ou redémarrages.
- **Moteur tarifaire multi-modes (`tariff.py`)** : HP/HC, **EDF Tempo** (6 tarifs, journée `06:00 → 06:00`, entité couleur du jour et du lendemain optionnelle, blocage automatique des HP jours Rouges par défaut, persistance `.storage`), tarif fixe ou capteur externe.
- **Carte Lovelace recto-verso** : `custom:daze-hc-planner-card` auto-enregistrée avec retour d'état et puissance en temps réel.
- **Multilingue & multi-devises** : 15 langues (`fr`, `en`, `de`, `es`, `it`, `pt`, `ja`, `zh-Hans`, `da`, `nl`, `fi`, `sv`, `el`, `tr`, `ar`) et 7 devises (`EUR €`, `GBP £`, `USD $`, `JPY ¥`, `CNY ¥`, `BRL R$`, `CHF`).
- **Identité visuelle incluse** : icônes RGBA transparentes et bannières inspirées de Daze dans `images/` et `custom_components/daze_hc_planner/brand/`.

## Installation & mise à jour

1. Copiez `custom_components/daze_hc_planner/` dans `/config/custom_components/` (ou mettez à jour via HACS en tant que dépôt personnalisé).
2. Redémarrez Home Assistant, puis faites un rafraîchissement forcé (`Ctrl+F5`) dans votre navigateur pour charger les nouveaux scripts du panneau (`?v=0.0.9`).
3. Lors d'une nouvelle installation, ajoutez **Daze OCPP Studio** dans **Paramètres → Appareils et services** et complétez les 2 étapes de l’assistant.

## Documentation complète

Consultez **[DOCUMENTATION.md](./DOCUMENTATION.md)** pour l'**Architecture OCPP**, la **configuration de la borne Daze Home**, la référence des entités/services, l'API WebSocket et le dépannage.

Journal des versions : **[CHANGELOG.md](./CHANGELOG.md)**.
