<p align="center">
  <img src="./images/logo.png" alt="Daze Heures Creuses" width="100%" />
</p>

# Daze OCPP Studio v0.0.2

Intégration personnalisée Home Assistant pour piloter une borne **Daze Home (OCPP 1.6)** en local via **[`lbbrhzn/ocpp`](https://github.com/lbbrhzn/ocpp)** et planifier la recharge selon les **Heures Creuses**, les tarifs **EDF Tempo** ou un **capteur externe**.

<p align="center">
  <img src="./images/banner.png" alt="Borne murale style Daze Home" width="100%" />
</p>

## Fonctionnalités principales

- **Pilotage local OCPP 1.6 sans cloud** : communication découplée par le bus Home Assistant (`after_dependencies: ["ocpp", "recorder"]`).
- **Protection de la mémoire flash** : privilégie `ocpp.set_charge_rate` (`TxProfile` / `TxDefaultProfile`) avec cooldown de `60 s` et hystérésis ≥ `1 A`.
- **Planification Heures Creuses** : 4 modes (*HC uniquement*, *HC + départ assuré*, *Immédiate*, *Arrêt*), double plage HC manuelle ou liée à des entités HA.
- **Moteur tarifaire multi-modes (`tariff.py`)** : HP/HC, **EDF Tempo** (6 tarifs, journée `06:00 → 06:00`, persistance `.storage`), tarif fixe ou capteur externe.
- **Configuration dès l’installation (`ConfigFlow` 2 étapes)** :
  1. Paramètres OCPP et caractéristiques de la borne (les horaires Heures Creuses se configurent dans l'onglet Planificateur du tableau de bord).
  2. **Options du panneau latéral généré & carte Lovelace** (titre, thème, langue, mode compact, courbe 30 min, phases L1/L2/L3, historique, statistiques, diagnostics).
- **Tableau de bord à 4 onglets & carte Lovelace recto-verso** : panneau latéral (`/daze-hc-planner`) et carte `custom:daze-hc-planner-card` auto-enregistrée.
- **Multilingue & multi-devises** : 7 langues (`fr`, `en`, `es`, `it`, `ja`, `zh-Hans`, `pt`) et 7 devises (`EUR €`, `GBP £`, `USD $`, `JPY ¥`, `CNY ¥`, `BRL R$`, `CHF`).
- **Identité visuelle incluse** : icônes et bannières inspirées de Daze dans `images/` et `custom_components/daze_hc_planner/brand/`.

## Installation rapide

1. Copiez `custom_components/daze_hc_planner/` dans `/config/custom_components/` (ou installez via HACS comme dépôt personnalisé).
2. Redémarrez Home Assistant.
3. Ajoutez **Daze Heures Creuses** dans **Paramètres → Appareils et services** et complétez les 2 étapes de l’assistant.

## Documentation complète

Consultez **[DOCUMENTATION.md](./DOCUMENTATION.md)** pour l'**Architecture OCPP**, la **configuration de la borne Daze Home**, la référence exhaustive des entités/services, l'API WebSocket et le dépannage.

Journal des versions : **[CHANGELOG.md](./CHANGELOG.md)**.
