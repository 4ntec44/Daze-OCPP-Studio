import { DazeIntegrationConfig, GeneratedFile } from '../types/config';
import { CURRENCY_LIST, ResolvedLocale, UI_STRINGS } from './uiI18n';

interface LocaleMeta {
  code: ResolvedLocale;
  filename: string;
  description: string;
  configTitle: (name: string) => string;
  configDesc: string;
  alreadyConfigured: string;
  userData: Record<string, string>;
  chargeModes: Record<'hc_only' | 'hc_deadline' | 'immediate' | 'paused', string>;
  tempoColors: Record<'blue' | 'white' | 'red', string>;
  tempoPrices: Record<
    'tempo_blue_hp' | 'tempo_blue_hc' | 'tempo_white_hp' | 'tempo_white_hc' | 'tempo_red_hp' | 'tempo_red_hc',
    string
  >;
  langOptions: Record<'auto' | ResolvedLocale, string>;
}

const LOCALES: LocaleMeta[] = [
  {
    code: 'fr',
    filename: 'fr.json',
    description: 'Traduction française complète de l’interface Home Assistant (EUR €)',
    configTitle: (n) => `Configurer ${n}`,
    configDesc:
      'Associez ce planificateur à votre borne Daze Home connectée via l’intégration lbbrhzn/ocpp.',
    alreadyConfigured: 'Cette borne Daze est déjà configurée.',
    userData: {
      cpid: 'Identifiant ChargePointID (cpid dans lbbrhzn/ocpp)',
      connector_id: 'Numéro de connecteur (défaut : 1)',
      control_strategy: 'Stratégie de pilotage OCPP',
      phases: 'Nombre de phases (1 ou 3)',
      voltage: 'Tension réseau (V)',
      min_amps: 'Courant minimal borne (A)',
      max_amps: 'Courant maximal borne (A)',
      hc_amps: 'Courant de charge Heures Creuses (A)',
      hp_fallback_amps: 'Courant de secours Heures Pleines (A)',
      target_energy_kwh: 'Énergie cible par session (kWh)',
      price_hc: 'Tarif Heures Creuses',
      price_hp: 'Tarif Heures Pleines',
      external_tariff_entity: 'Entité capteur HP/HC externe (optionnelle)',
      use_tx_default_profile: 'Utiliser TxDefaultProfile (conn_id=0)',
      clear_profile_on_stop: 'Purger les profils OCPP à l’arrêt',
    },
    chargeModes: {
      hc_only: 'Heures Creuses uniquement',
      hc_deadline: 'HC + départ assuré',
      immediate: 'Immédiate',
      paused: 'Arrêt',
    },
    tempoColors: { blue: 'Bleu', white: 'Blanc', red: 'Rouge' },
    tempoPrices: {
      tempo_blue_hp: 'Bleu HP',
      tempo_blue_hc: 'Bleu HC',
      tempo_white_hp: 'Blanc HP',
      tempo_white_hc: 'Blanc HC',
      tempo_red_hp: 'Rouge HP',
      tempo_red_hc: 'Rouge HC',
    },
    langOptions: {
      auto: 'Automatique (Home Assistant)',
      fr: 'Français',
      en: 'English',
      es: 'Español',
      it: 'Italiano',
      ja: '日本語',
      zh: '简体中文',
      pt: 'Português',
    },
  },
  {
    code: 'en',
    filename: 'en.json',
    description: 'Complete English translation for Home Assistant (GBP £ / USD $)',
    configTitle: (n) => `Configure ${n}`,
    configDesc:
      'Link this scheduler to your Daze Home charger connected via the lbbrhzn/ocpp integration.',
    alreadyConfigured: 'This Daze charger is already configured.',
    userData: {
      cpid: 'ChargePointID (cpid in lbbrhzn/ocpp)',
      connector_id: 'Connector number (default: 1)',
      control_strategy: 'OCPP control strategy',
      phases: 'Number of phases (1 or 3)',
      voltage: 'Grid voltage (V)',
      min_amps: 'Minimum charger current (A)',
      max_amps: 'Maximum charger current (A)',
      hc_amps: 'Off-peak charging current (A)',
      hp_fallback_amps: 'Peak fallback current (A)',
      target_energy_kwh: 'Target energy per session (kWh)',
      price_hc: 'Off-peak price',
      price_hp: 'Peak price',
      external_tariff_entity: 'External off-peak sensor entity (optional)',
      use_tx_default_profile: 'Use TxDefaultProfile (conn_id=0)',
      clear_profile_on_stop: 'Clear OCPP profiles on stop',
    },
    chargeModes: {
      hc_only: 'Off-peak only',
      hc_deadline: 'Off-peak + departure deadline',
      immediate: 'Immediate',
      paused: 'Paused',
    },
    tempoColors: { blue: 'Blue', white: 'White', red: 'Red' },
    tempoPrices: {
      tempo_blue_hp: 'Blue Peak',
      tempo_blue_hc: 'Blue Off-Peak',
      tempo_white_hp: 'White Peak',
      tempo_white_hc: 'White Off-Peak',
      tempo_red_hp: 'Red Peak',
      tempo_red_hc: 'Red Off-Peak',
    },
    langOptions: {
      auto: 'Automatic (Home Assistant)',
      fr: 'Français',
      en: 'English',
      es: 'Español',
      it: 'Italiano',
      ja: '日本語',
      zh: '简体中文',
      pt: 'Português',
    },
  },
  {
    code: 'es',
    filename: 'es.json',
    description: 'Traducción completa al español para Home Assistant (EUR €)',
    configTitle: (n) => `Configurar ${n}`,
    configDesc:
      'Asocie este planificador a su cargador Daze Home conectado mediante la integración lbbrhzn/ocpp.',
    alreadyConfigured: 'Este cargador Daze ya está configurado.',
    userData: {
      cpid: 'Identificador ChargePointID (cpid en lbbrhzn/ocpp)',
      connector_id: 'Número de conector (predeterminado: 1)',
      control_strategy: 'Estrategia de control OCPP',
      phases: 'Número de fases (1 o 3)',
      voltage: 'Tensión de red (V)',
      min_amps: 'Corriente mínima del cargador (A)',
      max_amps: 'Corriente máxima del cargador (A)',
      hc_amps: 'Corriente en hora valle (A)',
      hp_fallback_amps: 'Corriente de respaldo en punta (A)',
      target_energy_kwh: 'Energía objetivo por sesión (kWh)',
      price_hc: 'Tarifa hora valle',
      price_hp: 'Tarifa hora punta',
      external_tariff_entity: 'Entidad sensor tarifario externo (opcional)',
      use_tx_default_profile: 'Usar TxDefaultProfile (conn_id=0)',
      clear_profile_on_stop: 'Limpiar perfiles OCPP al detener',
    },
    chargeModes: {
      hc_only: 'Solo hora valle',
      hc_deadline: 'Valle + salida garantizada',
      immediate: 'Inmediata',
      paused: 'En pausa',
    },
    tempoColors: { blue: 'Azul', white: 'Blanco', red: 'Rojo' },
    tempoPrices: {
      tempo_blue_hp: 'Azul Punta',
      tempo_blue_hc: 'Azul Valle',
      tempo_white_hp: 'Blanco Punta',
      tempo_white_hc: 'Blanco Valle',
      tempo_red_hp: 'Rojo Punta',
      tempo_red_hc: 'Rojo Valle',
    },
    langOptions: {
      auto: 'Automático (Home Assistant)',
      fr: 'Français',
      en: 'English',
      es: 'Español',
      it: 'Italiano',
      ja: '日本語',
      zh: '简体中文',
      pt: 'Português',
    },
  },
  {
    code: 'it',
    filename: 'it.json',
    description: 'Traduzione italiana completa per Home Assistant (EUR €)',
    configTitle: (n) => `Configura ${n}`,
    configDesc:
      'Collega questo pianificatore alla tua wallbox Daze Home tramite l’integrazione lbbrhzn/ocpp.',
    alreadyConfigured: 'Questa wallbox Daze è già configurata.',
    userData: {
      cpid: 'Identificativo ChargePointID (cpid in lbbrhzn/ocpp)',
      connector_id: 'Numero connettore (predefinito: 1)',
      control_strategy: 'Strategia di controllo OCPP',
      phases: 'Numero di fasi (1 o 3)',
      voltage: 'Tensione di rete (V)',
      min_amps: 'Corrente minima wallbox (A)',
      max_amps: 'Corrente massima wallbox (A)',
      hc_amps: 'Corrente fascia ridotta (A)',
      hp_fallback_amps: 'Corrente di riserva fascia piena (A)',
      target_energy_kwh: 'Energia obiettivo per sessione (kWh)',
      price_hc: 'Tariffa fascia ridotta',
      price_hp: 'Tariffa fascia piena',
      external_tariff_entity: 'Entità sensore tariffario esterno (opzionale)',
      use_tx_default_profile: 'Usa TxDefaultProfile (conn_id=0)',
      clear_profile_on_stop: 'Azzera profili OCPP allo stop',
    },
    chargeModes: {
      hc_only: 'Solo fascia ridotta',
      hc_deadline: 'Ridotta + partenza garantita',
      immediate: 'Immediata',
      paused: 'In pausa',
    },
    tempoColors: { blue: 'Blu', white: 'Bianco', red: 'Rosso' },
    tempoPrices: {
      tempo_blue_hp: 'Blu Piena',
      tempo_blue_hc: 'Blu Ridotta',
      tempo_white_hp: 'Bianco Piena',
      tempo_white_hc: 'Bianco Ridotta',
      tempo_red_hp: 'Rosso Piena',
      tempo_red_hc: 'Rosso Ridotta',
    },
    langOptions: {
      auto: 'Automatico (Home Assistant)',
      fr: 'Français',
      en: 'English',
      es: 'Español',
      it: 'Italiano',
      ja: '日本語',
      zh: '简体中文',
      pt: 'Português',
    },
  },
  {
    code: 'ja',
    filename: 'ja.json',
    description: 'Home Assistant 向け日本語翻訳（JPY ¥ 円）',
    configTitle: (n) => `${n} の設定`,
    configDesc:
      'lbbrhzn/ocpp インテグレーション経由で接続された Daze Home 充電器にこのスケジューラーを連携します。',
    alreadyConfigured: 'この Daze 充電器は既に設定されています。',
    userData: {
      cpid: 'ChargePointID（lbbrhzn/ocpp の cpid）',
      connector_id: 'コネクタ番号（既定：1）',
      control_strategy: 'OCPP 制御方式',
      phases: '相数（1 または 3）',
      voltage: '電圧 (V)',
      min_amps: '最小充電電流 (A)',
      max_amps: '最大充電電流 (A)',
      hc_amps: '夜間充電電流 (A)',
      hp_fallback_amps: '昼間補助電流 (A)',
      target_energy_kwh: '1回の目標充電量 (kWh)',
      price_hc: '割引時間帯単価',
      price_hp: '通常時間帯単価',
      external_tariff_entity: '外部料金センサーエンティティ（任意）',
      use_tx_default_profile: 'TxDefaultProfile を使用 (conn_id=0)',
      clear_profile_on_stop: '停止時に OCPP プロファイルを消去',
    },
    chargeModes: {
      hc_only: '夜間割引のみ',
      hc_deadline: '夜間割引＋出発時刻保証',
      immediate: '即時充電',
      paused: '一時停止',
    },
    tempoColors: { blue: '青', white: '白', red: '赤' },
    tempoPrices: {
      tempo_blue_hp: '青・通常',
      tempo_blue_hc: '青・割引',
      tempo_white_hp: '白・通常',
      tempo_white_hc: '白・割引',
      tempo_red_hp: '赤・通常',
      tempo_red_hc: '赤・割引',
    },
    langOptions: {
      auto: '自動（Home Assistant）',
      fr: 'Français',
      en: 'English',
      es: 'Español',
      it: 'Italiano',
      ja: '日本語',
      zh: '简体中文',
      pt: 'Português',
    },
  },
  {
    code: 'zh',
    filename: 'zh-Hans.json',
    description: 'Home Assistant 简体中文翻译（CNY ¥ 人民币元）',
    configTitle: (n) => `配置 ${n}`,
    configDesc: '将此计划程序关联到通过 lbbrhzn/ocpp 集成连接的 Daze Home 充电桩。',
    alreadyConfigured: '该 Daze 充电桩已配置。',
    userData: {
      cpid: 'ChargePointID 标识符（lbbrhzn/ocpp 中的 cpid）',
      connector_id: '连接器编号（默认：1）',
      control_strategy: 'OCPP 控制策略',
      phases: '相数（1 或 3）',
      voltage: '电网电压 (V)',
      min_amps: '充电桩最小电流 (A)',
      max_amps: '充电桩最大电流 (A)',
      hc_amps: '谷电充电电流 (A)',
      hp_fallback_amps: '峰电补电电流 (A)',
      target_energy_kwh: '单次目标电量 (kWh)',
      price_hc: '谷电单价',
      price_hp: '峰电单价',
      external_tariff_entity: '外部电价传感器实体（可选）',
      use_tx_default_profile: '使用 TxDefaultProfile (conn_id=0)',
      clear_profile_on_stop: '停止时清除 OCPP 配置',
    },
    chargeModes: {
      hc_only: '仅谷电充电',
      hc_deadline: '谷电 + 按时出发',
      immediate: '立即充电',
      paused: '暂停',
    },
    tempoColors: { blue: '蓝', white: '白', red: '红' },
    tempoPrices: {
      tempo_blue_hp: '蓝·峰电',
      tempo_blue_hc: '蓝·谷电',
      tempo_white_hp: '白·峰电',
      tempo_white_hc: '白·谷电',
      tempo_red_hp: '红·峰电',
      tempo_red_hc: '红·谷电',
    },
    langOptions: {
      auto: '自动（Home Assistant）',
      fr: 'Français',
      en: 'English',
      es: 'Español',
      it: 'Italiano',
      ja: '日本語',
      zh: '简体中文',
      pt: 'Português',
    },
  },
  {
    code: 'pt',
    filename: 'pt.json',
    description: 'Tradução completa em português para Home Assistant (EUR € / BRL R$)',
    configTitle: (n) => `Configurar ${n}`,
    configDesc:
      'Associe este agendador ao seu carregador Daze Home conectado via integração lbbrhzn/ocpp.',
    alreadyConfigured: 'Este carregador Daze já está configurado.',
    userData: {
      cpid: 'Identificador ChargePointID (cpid em lbbrhzn/ocpp)',
      connector_id: 'Número do conector (padrão: 1)',
      control_strategy: 'Estratégia de controle OCPP',
      phases: 'Número de fases (1 ou 3)',
      voltage: 'Tensão da rede (V)',
      min_amps: 'Corrente mínima do carregador (A)',
      max_amps: 'Corrente máxima do carregador (A)',
      hc_amps: 'Corrente fora de ponta (A)',
      hp_fallback_amps: 'Corrente de apoio em ponta (A)',
      target_energy_kwh: 'Energia alvo por sessão (kWh)',
      price_hc: 'Tarifa fora de ponta',
      price_hp: 'Tarifa de ponta',
      external_tariff_entity: 'Entidade sensor tarifário externo (opcional)',
      use_tx_default_profile: 'Usar TxDefaultProfile (conn_id=0)',
      clear_profile_on_stop: 'Limpar perfis OCPP ao parar',
    },
    chargeModes: {
      hc_only: 'Somente fora de ponta',
      hc_deadline: 'Fora de ponta + partida garantida',
      immediate: 'Imediata',
      paused: 'Pausada',
    },
    tempoColors: { blue: 'Azul', white: 'Branco', red: 'Vermelho' },
    tempoPrices: {
      tempo_blue_hp: 'Azul Ponta',
      tempo_blue_hc: 'Azul Fora de Ponta',
      tempo_white_hp: 'Branco Ponta',
      tempo_white_hc: 'Branco Fora de Ponta',
      tempo_red_hp: 'Vermelho Ponta',
      tempo_red_hc: 'Vermelho Fora de Ponta',
    },
    langOptions: {
      auto: 'Automático (Home Assistant)',
      fr: 'Français',
      en: 'English',
      es: 'Español',
      it: 'Italiano',
      ja: '日本語',
      zh: '简体中文',
      pt: 'Português',
    },
  },
];

function buildTranslationObject(config: DazeIntegrationConfig, meta: LocaleMeta) {
  const s = UI_STRINGS[meta.code];
  const currencyOptions: Record<string, string> = {};
  for (const c of CURRENCY_LIST) {
    currencyOptions[c.code.toLowerCase()] = c.label[meta.code];
  }

  return {
    config: {
      step: {
        user: {
          title: meta.configTitle(config.integrationName),
          description: meta.configDesc,
          data: meta.userData,
        },
        dashboard: {
          title: s.cfgPanelStepTitle,
          description: s.cfgPanelStepDesc,
          data: {
            enable_sidebar_panel: s.cfgSidebarPanel,
            panel_title: s.cfgPanelTitle,
            dashboard_theme: s.cfgTheme,
            dashboard_language: s.cfgLanguage,
            card_compact: s.cfgCardCompact,
            show_chart: s.cfgShowChart,
            show_phases: s.cfgShowPhases,
            show_history: s.cfgShowHistory,
            show_session_stats: s.cfgShowStats,
            show_diagnostics: s.cfgShowDiag,
          },
          data_description: {
            enable_sidebar_panel: s.cfgSidebarPanelHelp,
            panel_title: s.cfgPanelTitleHelp,
            dashboard_theme: s.cfgThemeHelp,
            dashboard_language: s.cfgLanguageHelp,
            card_compact: s.cfgCardCompactHelp,
            show_chart: s.cfgShowChartHelp,
            show_phases: s.cfgShowPhasesHelp,
            show_history: s.cfgShowHistoryHelp,
            show_session_stats: s.cfgShowStatsHelp,
            show_diagnostics: s.cfgShowDiagHelp,
          },
        },
      },
      abort: {
        already_configured: meta.alreadyConfigured,
      },
    },
    options: {
      step: {
        init: {
          title: s.cfgTitleInit,
          description: s.cfgTariffSourceHelp,
          data: {
            tariff_mode: s.cfgTariffSource,
            enable_sidebar_panel: s.cfgSidebarPanel,
            panel_title: s.cfgPanelTitle,
            dashboard_theme: s.cfgTheme,
            dashboard_language: s.cfgLanguage,
            card_compact: s.cfgCardCompact,
            show_chart: s.cfgShowChart,
            show_phases: s.cfgShowPhases,
            show_history: s.cfgShowHistory,
            show_session_stats: s.cfgShowStats,
            show_diagnostics: s.cfgShowDiag,
            control_strategy: s.cfgStrategy,
            hc_amps: s.cfgHcAmps,
            hp_fallback_amps: s.cfgHpFallbackAmps,
            use_tx_default_profile: s.cfgTxDefault,
            clear_profile_on_stop: s.cfgClearOnStop,
          },
          data_description: {
            tariff_mode: s.cfgTariffSourceHelp,
            enable_sidebar_panel: s.cfgSidebarPanelHelp,
            panel_title: s.cfgPanelTitleHelp,
            dashboard_theme: s.cfgThemeHelp,
            dashboard_language: s.cfgLanguageHelp,
            card_compact: s.cfgCardCompactHelp,
            show_chart: s.cfgShowChartHelp,
            show_phases: s.cfgShowPhasesHelp,
            show_history: s.cfgShowHistoryHelp,
            show_session_stats: s.cfgShowStatsHelp,
            show_diagnostics: s.cfgShowDiagHelp,
            control_strategy: s.cfgStrategyHelp,
            hc_amps: s.cfgHcAmpsHelp,
            hp_fallback_amps: s.cfgHpFallbackAmpsHelp,
            use_tx_default_profile: s.cfgTxDefaultHelp,
            clear_profile_on_stop: s.cfgClearOnStopHelp,
          },
        },
        tariff_fixed: {
          title: s.modeFixed,
          description: s.cfgFixedDesc,
          data: {
            currency: s.cfgCurrency,
            price_fixed: s.cfgPriceFixed,
          },
          data_description: {
            currency: s.cfgCurrencyHelp,
            price_fixed: s.cfgPriceFixedHelp,
          },
        },
        tariff_tou: {
          title: s.modeTou,
          description: s.cfgTouDesc,
          data: {
            currency: s.cfgCurrency,
            price_hp: s.cfgPriceHp,
            price_hc: s.cfgPriceHc,
            hc_start_1: s.cfgHcStart1,
            hc_start_1_entity: s.cfgHcStart1Ent,
            hc_end_1: s.cfgHcEnd1,
            hc_end_1_entity: s.cfgHcEnd1Ent,
            hc2_enabled: s.cfgHc2Toggle,
            hc_start_2: s.cfgHcStart2,
            hc_start_2_entity: s.cfgHcStart2Ent,
            hc_end_2: s.cfgHcEnd2,
            hc_end_2_entity: s.cfgHcEnd2Ent,
          },
          data_description: {
            currency: s.cfgCurrencyHelp,
            price_hp: s.cfgPriceHpHelp,
            price_hc: s.cfgPriceHcHelp,
            hc_start_1: s.cfgHcStart1Help,
            hc_start_1_entity: s.cfgHcStart1EntHelp,
            hc_end_1: s.cfgHcEnd1Help,
            hc_end_1_entity: s.cfgHcEnd1EntHelp,
            hc2_enabled: s.cfgHc2ToggleHelp,
            hc_start_2: s.cfgHcStart2Help,
            hc_start_2_entity: s.cfgHcStart2EntHelp,
            hc_end_2: s.cfgHcEnd2Help,
            hc_end_2_entity: s.cfgHcEnd2EntHelp,
          },
        },
        tariff_tempo: {
          title: s.modeTempo,
          description: s.cfgTempoDesc,
          data: {
            currency: s.cfgCurrency,
            tempo_color_entity: s.cfgTempoEntity,
            tempo_default_color: s.cfgTempoDefault,
            ...meta.tempoPrices,
            hc_start_1: s.cfgHcStart1,
            hc_start_1_entity: s.cfgHcStart1Ent,
            hc_end_1: s.cfgHcEnd1,
            hc_end_1_entity: s.cfgHcEnd1Ent,
            hc2_enabled: s.cfgHc2Toggle,
            hc_start_2: s.cfgHcStart2,
            hc_start_2_entity: s.cfgHcStart2Ent,
            hc_end_2: s.cfgHcEnd2,
            hc_end_2_entity: s.cfgHcEnd2Ent,
          },
          data_description: {
            currency: s.cfgCurrencyHelp,
            tempo_color_entity: s.cfgTempoEntityHelp,
            tempo_default_color: s.cfgTempoDefaultHelp,
            hc_start_1: s.cfgHcStart1Help,
            hc_start_1_entity: s.cfgHcStart1EntHelp,
            hc_end_1: s.cfgHcEnd1Help,
            hc_end_1_entity: s.cfgHcEnd1EntHelp,
            hc2_enabled: s.cfgHc2ToggleHelp,
            hc_start_2: s.cfgHcStart2Help,
            hc_start_2_entity: s.cfgHcStart2EntHelp,
            hc_end_2: s.cfgHcEnd2Help,
            hc_end_2_entity: s.cfgHcEnd2EntHelp,
          },
        },
        tariff_external: {
          title: s.modeExternal,
          description: s.cfgExternalDesc,
          data: {
            currency: s.cfgCurrency,
            external_tariff_entity: s.cfgExternalEntity,
            price_hp: s.cfgPriceHp,
            price_hc: s.cfgPriceHc,
          },
          data_description: {
            currency: s.cfgCurrencyHelp,
            external_tariff_entity: s.cfgExternalEntityHelp,
            price_hp: s.cfgPriceHpHelp,
            price_hc: s.cfgPriceHcHelp,
          },
        },
      },
      error: {
        invalid_time_range: s.cfgInvalidTime,
      },
    },
    selector: {
      currency: {
        options: currencyOptions,
      },
      tariff_mode: {
        options: {
          fixed: s.modeFixed,
          tou: s.modeTou,
          tempo: s.modeTempo,
          external: s.modeExternal,
        },
      },
      tempo_color: {
        options: meta.tempoColors,
      },
      dashboard_theme: {
        options: {
          auto: s.themeAuto,
          light: s.themeLight,
          dark: s.themeDark,
        },
      },
      dashboard_language: {
        options: meta.langOptions,
      },
    },
    entity: {
      select: {
        charge_mode: {
          state: meta.chargeModes,
        },
      },
    },
  };
}

export function generateTranslationFiles(
  config: DazeIntegrationConfig,
  basePath: string,
): GeneratedFile[] {
  const files: GeneratedFile[] = [];
  const defaultJson = JSON.stringify(buildTranslationObject(config, LOCALES[0]), null, 2);

  files.push({
    path: `${basePath}/strings.json`,
    filename: 'strings.json',
    language: 'json',
    category: 'translations',
    description: 'Libellés par défaut pour l’assistant de configuration HA',
    content: defaultJson,
  });

  for (const meta of LOCALES) {
    const json = JSON.stringify(buildTranslationObject(config, meta), null, 2);
    files.push({
      path: `${basePath}/translations/${meta.filename}`,
      filename: meta.filename,
      language: 'json',
      category: 'translations',
      description: meta.description,
      content: json,
    });
  }

  return files;
}
