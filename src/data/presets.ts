import { ChecklistItem, DazeIntegrationConfig } from '../types/config';

export interface TariffPreset {
  id: string;
  name: string;
  summary: string;
  priceHc: number;
  priceHp: number;
  slots: boolean[]; // length 48
}

function makeSlots(ranges: Array<[number, number]>): boolean[] {
  const arr = Array<boolean>(48).fill(false);
  for (const [startHalf, endHalf] of ranges) {
    if (startHalf <= endHalf) {
      for (let i = startHalf; i < endHalf; i += 1) {
        arr[i % 48] = true;
      }
    } else {
      for (let i = startHalf; i < 48; i += 1) {
        arr[i] = true;
      }
      for (let i = 0; i < endHalf; i += 1) {
        arr[i] = true;
      }
    }
  }
  return arr;
}

export const TARIFF_PRESETS: TariffPreset[] = [
  {
    id: 'edf_hc_nuit',
    name: 'EDF Heures Creuses classique (22h–06h)',
    summary: 'Créneau nocturne continu de 8h · Tarif Bleu réglementé indicatif',
    priceHc: 0.1696,
    priceHp: 0.2146,
    slots: makeSlots([[44, 12]]), // 22:00 -> 06:00
  },
  {
    id: 'edf_hc_meridienne',
    name: 'HC Méridiennes + Nuit (12h30–14h30 & 01h30–07h30)',
    summary: 'Double créneau Enedis 2h midi + 6h nuit',
    priceHc: 0.1696,
    priceHp: 0.2146,
    slots: makeSlots([
      [25, 29], // 12:30 -> 14:30
      [3, 15], // 01:30 -> 07:30
    ]),
  },
  {
    id: 'edf_tempo_bleu',
    name: 'EDF Tempo Bleu (22h–06h)',
    summary: 'Tarifs Tempo jour Bleu (300 jours/an) · 8h de nuit',
    priceHc: 0.1296,
    priceHp: 0.1609,
    slots: makeSlots([[44, 12]]),
  },
  {
    id: 'edf_tempo_rouge',
    name: 'EDF Tempo Rouge (22h–06h)',
    summary: 'Tarifs Tempo jour Rouge (22 jours/an) · HP très coûteuses',
    priceHc: 0.1568,
    priceHp: 0.7562,
    slots: makeSlots([[44, 12]]),
  },
  {
    id: 'custom',
    name: 'Créneaux personnalisés',
    summary: 'Sélection manuelle par tranches de 30 minutes sur la frise 24h',
    priceHc: 0.1696,
    priceHp: 0.2146,
    slots: makeSlots([[45, 13]]), // 22:30 -> 06:30
  },
];

export const DEFAULT_CONFIG: DazeIntegrationConfig = {
  haHost: '192.168.1.50',
  ocppPort: 9000,
  wsScheme: 'ws',
  cpid: 'daze_home',
  connectorId: 1,
  integrationDomain: 'daze_hc_planner',
  integrationName: 'Daze Heures Creuses',

  phases: 'mono',
  voltage: 230,
  minAmps: 6,
  maxAmps: 32,
  hcAmps: 32,
  hpFallbackAmps: 16,

  controlStrategy: 'hybrid',
  useTxDefaultProfile: false,
  clearProfileOnStop: true,
  availabilityFallback: false,
  externalTariffEntity: '',

  tariffMode: 'tou',
  currency: 'EUR',
  priceFixed: 0.2016,
  tempoBlueHc: 0.1296,
  tempoBlueHp: 0.1609,
  tempoWhiteHc: 0.1486,
  tempoWhiteHp: 0.1894,
  tempoRedHc: 0.1568,
  tempoRedHp: 0.7562,
  tempoColorEntity: '',
  tempoDefaultColor: 'blue',
  hcStart1Manual: '22:30:00',
  hcEnd1Manual: '06:30:00',
  hc2Enabled: false,
  hcStart2Manual: '12:30:00',
  hcEnd2Manual: '14:30:00',
  hcStart1Entity: '',
  hcEnd1Entity: '',
  hcStart2Entity: '',
  hcEnd2Entity: '',

  enableSidebarPanel: true,
  panelTitle: 'Daze Home OCPP',
  dashboardTheme: 'auto',
  dashboardLanguage: 'auto',
  showDashboardChart: true,
  showSessionStats: true,
  showDashboardPhases: true,
  showDashboardHistory: true,
  showDashboardDiagnostics: true,
  cardCompact: false,

  presetId: 'edf_hc_nuit',
  hcSlots: [...TARIFF_PRESETS[0].slots],
  priceHc: 0.1696,
  priceHp: 0.2146,

  batteryCapacityKwh: 60,
  currentSoc: 25,
  targetSoc: 80,
  departureTime: '07:30',
  plugInTime: '19:00',
  chargingEfficiency: 0.9,
  defaultMode: 'hc_deadline',
};

export interface OcppContractItem {
  id: string;
  kind: 'entity' | 'service';
  name: string;
  type: string;
  role: string;
  usage: string;
  caveat: string;
}

export const OCPP_CONTRACT: OcppContractItem[] = [
  {
    id: 'status_connector',
    kind: 'entity',
    name: 'sensor.<cpid>_status_connector',
    type: 'Lecture d\'état',
    role: 'État OCPP du connecteur (Available, Preparing, Charging, SuspendedEV, SuspendedEVSE, Finishing, Faulted)',
    usage: 'Détecte lorsqu\'un véhicule est branché pour armer le planificateur.',
    caveat: 'Peut rester en Preparing tant que switch.charge_control est sur off ou qu\'un profil 0 A est actif.',
  },
  {
    id: 'transaction_id',
    kind: 'entity',
    name: 'sensor.<cpid>_transaction_id',
    type: 'Lecture d\'état',
    role: 'Identifiant numérique de la session de charge en cours',
    usage: 'Requis pour envoyer un TxProfile ciblé via ocpp.set_charge_rate.',
    caveat: 'Absent ou nul hors transaction active ; basculer sur TxDefaultProfile ou conn_id=0 si nécessaire.',
  },
  {
    id: 'power_active_import',
    kind: 'entity',
    name: 'sensor.<cpid>_power_active_import',
    type: 'Lecture d\'état',
    role: 'Puissance active instantanée délivrée à la voiture (W ou kW)',
    usage: 'Suivi de la charge réelle et détection de fin de charge par le BMS.',
    caveat: 'Vérifier l\'attribut unit_of_measurement (certains firmwares exposent kW au lieu de W).',
  },
  {
    id: 'energy_register',
    kind: 'entity',
    name: 'sensor.<cpid>_energy_active_import_register',
    type: 'Lecture d\'état',
    role: 'Compteur d\'énergie cumulée de la borne (kWh)',
    usage: 'Calcul précis de l\'énergie injectée pendant la session et du coût HC/HP.',
    caveat: 'Utile pour plafonner une session en kWh lorsque le SoC voiture n\'est pas disponible.',
  },
  {
    id: 'charge_control',
    kind: 'entity',
    name: 'switch.<cpid>_charge_control',
    type: 'Commande (on/off)',
    role: 'Active ou stoppe la session via RemoteStart / RemoteStopTransaction',
    usage: 'Appelé via switch.turn_on au début du créneau HC et switch.turn_off en sortie.',
    caveat: 'Passer à off termine la transaction OCPP. Sur certaines bornes, un off/on répété force un déverrouillage/reconnexion.',
  },
  {
    id: 'maximum_current',
    kind: 'entity',
    name: 'number.<cpid>_maximum_current',
    type: 'Plafond station',
    role: 'Courant maximal global de la borne (A)',
    usage: 'Réglage occasionnel du plafond matériel (ne pas moduler toutes les minutes).',
    caveat: 'Écrire fréquemment dans cette entité peut solliciter la mémoire flash de la borne sur certains modèles.',
  },
  {
    id: 'set_charge_rate',
    kind: 'service',
    name: 'ocpp.set_charge_rate',
    type: 'Service OCPP',
    role: 'Envoie un profil OCPP SetChargingProfile (limit_amps, limit_watts ou custom_profile JSON)',
    usage: 'Méthode recommandée pour passer la Daze Home à 0 A (pause HC) ou 16–32 A sans user la flash.',
    caveat: 'Nécessite d\'activer l\'option « Force Smart Charging feature profile » dans lbbrhzn/ocpp.',
  },
  {
    id: 'clear_profile',
    kind: 'service',
    name: 'ocpp.clear_profile',
    type: 'Service OCPP',
    role: 'Envoie ClearChargingProfile pour purger les profils bloqués sur la borne',
    usage: 'Appelé en secours ou via service dédié si la borne reste figée à 0 A ou 7 A.',
    caveat: 'En OCPP 1.6, purge l\'ensemble des profils (TxProfile, TxDefaultProfile, MaxProfile).',
  },
  {
    id: 'configure_service',
    kind: 'service',
    name: 'ocpp.configure',
    type: 'Service OCPP',
    role: 'Modifie une clé de configuration interne OCPP 1.6 (ChangeConfiguration)',
    usage: 'Diagnostic avancé (ex. MeterValueSampleInterval, HeartbeatInterval, LocalPreAuthorize).',
    caveat: 'Réservé aux réglages initiaux ; ne pas appeler en boucle dans une automatisation.',
  },
];

export const SETUP_CHECKLIST: ChecklistItem[] = [
  {
    id: 'ha-hacs-ocpp',
    phase: 'ha',
    title: 'Installer l\'intégration personnalisée « Open Charge Point Protocol (OCPP) »',
    detail: 'Depuis HACS, installer lbbrhzn/ocpp puis redémarrer Home Assistant.',
    critical: true,
  },
  {
    id: 'ha-configure-csms',
    phase: 'ha',
    title: 'Créer le serveur central OCPP sur le port 9000',
    detail: 'Dans Paramètres → Appareils et services → Ajouter → OCPP : hôte 0.0.0.0, port 9000, sous-protocole ocpp1.6.',
    critical: true,
  },
  {
    id: 'ha-force-smart-charging',
    phase: 'ha',
    title: 'Activer « Force Smart Charging feature profile » dans les options OCPP',
    detail: 'Indispensable si la Daze Home ne remonte pas explicitement le profil SmartCharging dans son BootNotification, afin de débloquer ocpp.set_charge_rate et ocpp.clear_profile.',
    critical: true,
  },
  {
    id: 'daze-network',
    phase: 'daze',
    title: 'Raccorder la Daze Home en Ethernet RJ45 (recommandé)',
    detail: 'Le Wi-Fi fonctionne mais une liaison filaire évite les coupures WebSocket OCPP nocturnes.',
  },
  {
    id: 'daze-open-app',
    phase: 'daze',
    title: 'Ouvrir les paramètres OCPP dans l\'application Daze',
    detail: 'Connecté au même réseau local que la borne : icône des trois traits (en haut à droite) → section OCPP → activer la connexion OCPP.',
    critical: true,
  },
  {
    id: 'daze-url-cpid',
    phase: 'daze',
    title: 'Renseigner l\'URL WebSocket et le ChargePointID exacts',
    detail: 'Saisir l\'URL ws:// générée ci-dessus et le Charge Box ID (respecter la casse ; numéro de série ou identifiant saisi côté Home Assistant).',
    critical: true,
  },
  {
    id: 'daze-reboot',
    phase: 'daze',
    title: 'Enregistrer et redémarrer physiquement la Dazebox',
    detail: 'Le redémarrage force l\'émission du message BootNotification vers Home Assistant.',
  },
  {
    id: 'val-entities',
    phase: 'validation',
    title: 'Vérifier la création des entités et du statut Available',
    detail: 'Contrôler que sensor.<cpid>_status_connector affiche Available (ou Preparing câble branché) et que switch.<cpid>_charge_control répond.',
  },
  {
    id: 'val-install-custom',
    phase: 'validation',
    title: 'Copier custom_components/daze_hc_planner/ et redémarrer HA',
    detail: 'Ajouter ensuite l\'intégration « Daze Heures Creuses » depuis Appareils et services et sélectionner votre borne.',
  },
];

export interface TroubleshootingItem {
  id: string;
  symptom: string;
  cause: string;
  fix: string;
  reference?: string;
}

export const TROUBLESHOOTING_ITEMS: TroubleshootingItem[] = [
  {
    id: 'reconnect-issue',
    symptom: 'Après un redémarrage de Home Assistant, la Dazebox ne se reconnecte pas',
    cause: 'Certains firmwares Daze provoquent l\'erreur « Unknown feature profile detected ignoring [Core » dans les journaux de lbbrhzn/ocpp lors d\'une reconnexion à chaud.',
    fix: 'Désactiver puis réactiver le commutateur OCPP dans l\'application Daze pour forcer un redémarrage propre de la session WebSocket et un nouveau BootNotification.',
    reference: 'Signalé sur lbbrhzn/ocpp #2089',
  },
  {
    id: 'stuck-zero-amps',
    symptom: 'La borne reste bloquée à 0 A ou 7 A même pendant les heures creuses',
    cause: 'Un ancien profil OCPP (TxProfile ou TxDefaultProfile) est resté mémorisé dans la borne après une coupure réseau ou un redémarrage.',
    fix: 'Appeler le service ocpp.clear_profile avec devid=<cpid> (ou le bouton/service Réinitialiser profil de daze_hc_planner) pour effacer les profils résiduels.',
  },
  {
    id: 'missing-smart-charging',
    symptom: 'Le service ocpp.set_charge_rate est absent ou rejeté',
    cause: 'L\'option « Force Smart Charging feature profile » n\'est pas cochée dans la configuration de lbbrhzn/ocpp ou le firmware Daze Home n\'annonce pas le profil SmartCharging.',
    fix: 'Ouvrir les options de l\'intégration OCPP, cocher « Force Smart Charging feature profile » puis recharger l\'intégration. En secours, basculer notre intégration sur la stratégie « switch.charge_control ».',
  },
  {
    id: 'ws-vs-wss',
    symptom: 'La borne refuse l\'URL WebSocket ou reste hors ligne',
    cause: 'Incompatibilité entre wss:// (TLS requis avec certificat valide) et ws:// sur réseau local, ou barre oblique finale / ChargePointID incohérent.',
    fix: 'Utiliser ws://<IP_HA>:9000 en LAN local sans certificat autosigné. Vérifier si le firmware Daze attend l\'URL avec ou sans /<cpid> en suffixe.',
  },
  {
    id: 'flash-wear',
    symptom: 'Inquiétude sur l\'usure mémoire en modulant fréquemment la puissance',
    cause: 'Modifier number.<cpid>_maximum_current toutes les minutes peut écrire en mémoire flash selon le matériel.',
    fix: 'Privilégier ocpp.set_charge_rate (profils RAM temporaires TxProfile / limit_amps) et espacer les appels de plus de 60 s avec un hystérésis d\'au moins 1 A.',
  },
];
