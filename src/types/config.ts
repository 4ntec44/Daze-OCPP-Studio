export type NavSection =
  | 'dashboard-preview'
  | 'code-generator'
  | 'documentation';

export type DashboardTab = 'overview' | 'history' | 'scheduler' | 'diagnostics';

export type DocTab = 'architecture' | 'daze-setup' | 'readme' | 'documentation';

export type ControlStrategy = 'smart_profile' | 'charge_control' | 'hybrid';

export type ChargeMode = 'hc_only' | 'hc_deadline' | 'immediate' | 'paused';

export type TariffMode = 'tou' | 'tempo' | 'fixed' | 'external';

export type TempoColor = 'blue' | 'white' | 'red';

export type DashboardTheme = 'auto' | 'light' | 'dark';

export type DashboardLanguage =
  | 'auto'
  | 'fr'
  | 'en'
  | 'de'
  | 'es'
  | 'it'
  | 'pt'
  | 'ja'
  | 'zh'
  | 'da'
  | 'nl'
  | 'fi'
  | 'sv'
  | 'el'
  | 'tr'
  | 'ar';

export type CurrencyCode = 'EUR' | 'CHF' | 'GBP' | 'USD' | 'JPY' | 'CNY' | 'BRL';

export type PhaseMode = 'mono' | 'tri';

export type WebSocketScheme = 'ws' | 'wss';

export interface TariffWindow {
  id: string;
  label: string;
  start: string; // "HH:MM"
  end: string; // "HH:MM" (can wrap past midnight)
}

export interface DazeIntegrationConfig {
  // Network & OCPP server (lbbrhzn/ocpp)
  haHost: string;
  ocppPort: number;
  wsScheme: WebSocketScheme;
  cpid: string;
  connectorId: number;
  integrationDomain: string;
  integrationName: string;

  // Charger hardware characteristics
  phases: PhaseMode;
  voltage: number;
  minAmps: number;
  maxAmps: number;
  hcAmps: number;
  hpFallbackAmps: number;

  // Control strategy against lbbrhzn/ocpp
  controlStrategy: ControlStrategy;
  useTxDefaultProfile: boolean;
  clearProfileOnStop: boolean;
  availabilityFallback: boolean;
  externalTariffEntity: string;

  // Multi-mode tariff engine (fixed / tou / tempo / external)
  tariffMode: TariffMode;
  currency: CurrencyCode;
  priceFixed: number;
  tempoBlueHc: number;
  tempoBlueHp: number;
  tempoWhiteHc: number;
  tempoWhiteHp: number;
  tempoRedHc: number;
  tempoRedHp: number;
  tempoColorEntity: string;
  tempoTomorrowColorEntity: string;
  tempoDefaultColor: TempoColor;
  tempoAllowRedHp: boolean;
  hcStart1Manual: string;
  hcEnd1Manual: string;
  hc2Enabled: boolean;
  hcStart2Manual: string;
  hcEnd2Manual: string;
  hcStart1Entity: string;
  hcEnd1Entity: string;
  hcStart2Entity: string;
  hcEnd2Entity: string;

  // Embedded HA sidebar panel & Lovelace card options
  enableSidebarPanel: boolean;
  panelTitle: string;
  dashboardTheme: DashboardTheme;
  dashboardLanguage: DashboardLanguage;
  showDashboardChart: boolean;
  showSessionStats: boolean;
  showDashboardPhases: boolean;
  showDashboardHistory: boolean;
  showDashboardDiagnostics: boolean;
  cardCompact: boolean;

  // Off-peak schedule & pricing (EUR TTC / kWh)
  presetId: string;
  hcSlots: boolean[]; // 48 slots of 30 minutes (0 = 00:00..00:30, 47 = 23:30..00:00)
  priceHc: number;
  priceHp: number;

  // EV simulation parameters
  batteryCapacityKwh: number;
  currentSoc: number;
  targetSoc: number;
  departureTime: string; // "HH:MM"
  plugInTime: string; // "HH:MM"
  chargingEfficiency: number; // e.g. 0.90
  defaultMode: ChargeMode;
}

export interface GeneratedFile {
  path: string;
  filename: string;
  language: 'python' | 'json' | 'yaml' | 'markdown' | 'javascript' | 'toml' | 'text' | 'image';
  category: 'core' | 'platforms' | 'frontend' | 'translations' | 'validation' | 'assets' | 'docs';
  description: string;
  content: string;
  assetUrl?: string;
}

export interface SlotAllocation {
  slotIndex: number; // 0..47
  timeLabel: string;
  isHc: boolean;
  inWindow: boolean; // between plug-in and departure
  charging: boolean;
  usedFallbackHp: boolean;
  energyKwh: number;
  powerKw: number;
  amps: number;
}

export interface SimulationResult {
  energyNeededBatteryKwh: number;
  energyNeededGridKwh: number;
  hcPowerKw: number;
  hpPowerKw: number;
  totalDurationMinutes: number;
  hcEnergyKwh: number;
  hpEnergyKwh: number;
  shortfallKwh: number;
  targetReached: boolean;
  redHpBlocked: boolean;
  estimatedCostPlanned: number;
  estimatedCostImmediateHp: number;
  savingsEur: number;
  savingsPercent: number;
  slotAllocations: SlotAllocation[];
  derivedWindows: TariffWindow[];
  firstChargeSlot: string | null;
  lastChargeSlot: string | null;
}

export interface ChecklistItem {
  id: string;
  phase: 'ha' | 'daze' | 'validation';
  title: string;
  detail: string;
  critical?: boolean;
}
