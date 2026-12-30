import { useMemo, useState } from 'react';
import {
  Activity,
  CalendarClock,
  History,
  LayoutDashboard,
  Pause,
  Play,
  RotateCw,
  Search,
  Square,
} from 'lucide-react';
import {
  DazeIntegrationConfig,
  DashboardTab,
  NavSection,
} from '../types/config';
import { ampsToKw } from '../utils/simulation';
import {
  CURRENCY_SYMBOL_MAP,
  formatCurrencyAmount,
  resolveLocale,
  UI_STRINGS,
} from '../utils/uiI18n';
import { CopyButton } from './CopyButton';
import { SchedulerView } from './SchedulerView';

interface DashboardPreviewViewProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  config: DazeIntegrationConfig;
  onChangeConfig: (patch: Partial<DazeIntegrationConfig>) => void;
  onNavigate: (section: NavSection) => void;
}

type SimChargerState = 'charging' | 'paused' | 'idle';

interface DemoSession {
  id: string;
  date: string;
  daysAgo: number;
  window: string;
  durationMin: number;
  energyKwh: number;
  mode: 'HC' | 'HC + HP' | 'Tempo Bleu HC' | 'Tempo Rouge HP';
  costRatio: 'hc' | 'mixed' | 'hp' | 'tempo_red';
}

const DEMO_SESSIONS: DemoSession[] = [
  { id: 's1', date: 'Hier · 22:00', daysAgo: 1, window: '22:00 → 03:42', durationMin: 342, energyKwh: 38.4, mode: 'HC', costRatio: 'hc' },
  { id: 's2', date: 'Il y a 4 j', daysAgo: 4, window: '22:15 → 02:50', durationMin: 275, energyKwh: 30.8, mode: 'Tempo Bleu HC', costRatio: 'hc' },
  { id: 's3', date: 'Il y a 6 j', daysAgo: 6, window: '22:00 → 06:00', durationMin: 480, energyKwh: 52.1, mode: 'HC + HP', costRatio: 'mixed' },
  { id: 's4', date: 'Il y a 12 j', daysAgo: 12, window: '22:00 → 01:30', durationMin: 210, energyKwh: 23.6, mode: 'HC', costRatio: 'hc' },
  { id: 's5', date: 'Il y a 19 j', daysAgo: 19, window: '18:30 → 20:10', durationMin: 100, energyKwh: 11.2, mode: 'Tempo Rouge HP', costRatio: 'tempo_red' },
  { id: 's6', date: 'Il y a 26 j', daysAgo: 26, window: '22:00 → 04:15', durationMin: 375, energyKwh: 41.9, mode: 'HC', costRatio: 'hc' },
  { id: 's7', date: 'Il y a 45 j', daysAgo: 45, window: '22:00 → 03:05', durationMin: 305, energyKwh: 34.2, mode: 'HC', costRatio: 'hc' },
  { id: 's8', date: 'Il y a 68 j', daysAgo: 68, window: '22:30 → 05:10', durationMin: 400, energyKwh: 44.5, mode: 'HC', costRatio: 'hc' },
];

function formatDurationMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m.toString().padStart(2, '0')}` : `${m} min`;
}

function buildCurvePoints(powerKw: number, maxKw: number, state: SimChargerState): string {
  const w = 320;
  const h = 84;
  const padY = 8;
  const usableH = h - padY * 2;
  const samples =
    state === 'charging'
      ? [0.18, 0.52, 0.85, 0.96, 1, 0.98, 1, 0.95, 0.99, 1, 0.97, 1, 0.96, 1, 0.98, 1]
      : state === 'paused'
        ? [0.92, 0.94, 0.9, 0.88, 0.86, 0.65, 0.15, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  const ratio = maxKw > 0 ? Math.min(1, powerKw / maxKw) : 0;
  return samples
    .map((s, idx) => {
      const x = (idx / (samples.length - 1)) * w;
      const y = h - padY - s * ratio * usableH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function CircularPowerGauge({
  powerKw,
  maxKw,
  state,
  dark,
}: {
  powerKw: number;
  maxKw: number;
  state: SimChargerState;
  dark: boolean;
}) {
  const radius = 58;
  const stroke = 10;
  const circumference = 2 * Math.PI * radius;
  const progress = maxKw > 0 ? Math.min(1, powerKw / maxKw) : 0;
  const dashOffset = circumference * (1 - progress);
  const strokeColor =
    state === 'charging' ? '#0d9488' : state === 'paused' ? '#d97706' : dark ? '#334155' : '#cbd5e1';

  return (
    <div className="relative h-36 w-36 shrink-0 flex items-center justify-center">
      <svg className="h-full w-full -rotate-90" viewBox="0 0 140 140" aria-hidden="true">
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke={dark ? '#1e293b' : '#e2e8f0'}
          strokeWidth={stroke}
        />
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-300"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={`font-mono tabular-nums text-2xl font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>
          {powerKw.toFixed(1)}
        </span>
        <span className={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
          kW / {maxKw.toFixed(1)}
        </span>
      </div>
    </div>
  );
}

export function DashboardPreviewView({
  activeTab,
  onSelectTab,
  config,
  onChangeConfig,
  onNavigate,
}: DashboardPreviewViewProps) {
  const [simState, setSimState] = useState<SimChargerState>('charging');
  const [historyRange, setHistoryRange] = useState<7 | 30 | 90>(30);
  const [historyQuery, setHistoryQuery] = useState('');
  const [cardFlipped, setCardFlipped] = useState(false);

  const locale = resolveLocale(config.dashboardLanguage);
  const t = UI_STRINGS[locale];
  const sym = CURRENCY_SYMBOL_MAP[config.currency];
  const maxPowerKw = ampsToKw(config.maxAmps, config.voltage, config.phases);
  const liveAmps = simState === 'charging' ? config.hcAmps : 0;
  const livePowerKw = ampsToKw(liveAmps, config.voltage, config.phases);
  const isDarkPreview = config.dashboardTheme === 'dark';

  const activeTariffPrice = useMemo(() => {
    if (config.tariffMode === 'fixed') return config.priceFixed;
    if (config.tariffMode === 'tempo') {
      if (config.tempoDefaultColor === 'red') return config.tempoRedHc;
      if (config.tempoDefaultColor === 'white') return config.tempoWhiteHc;
      return config.tempoBlueHc;
    }
    return config.priceHc;
  }, [config]);

  const tariffLabel = useMemo(() => {
    if (config.tariffMode === 'fixed') return t.tariffFixed;
    if (config.tariffMode === 'tempo') {
      const c =
        config.tempoDefaultColor === 'red'
          ? t.tempoRed
          : config.tempoDefaultColor === 'white'
            ? t.tempoWhite
            : t.tempoBlue;
      return `${t.tariffTempo} ${c} HC`;
    }
    if (config.tariffMode === 'external') return t.tariffExternal;
    return t.tariffTou;
  }, [config.tariffMode, config.tempoDefaultColor, t]);

  const curvePoints = useMemo(
    () =>
      buildCurvePoints(
        simState === 'paused' ? ampsToKw(config.hcAmps, config.voltage, config.phases) : livePowerKw,
        maxPowerKw,
        simState,
      ),
    [livePowerKw, maxPowerKw, simState, config.hcAmps, config.voltage, config.phases],
  );

  const sessionCost = (session: DemoSession): number => {
    if (session.costRatio === 'hc') return session.energyKwh * config.priceHc;
    if (session.costRatio === 'mixed') {
      return session.energyKwh * 0.8 * config.priceHc + session.energyKwh * 0.2 * config.priceHp;
    }
    if (session.costRatio === 'tempo_red') return session.energyKwh * config.tempoRedHp;
    return session.energyKwh * config.priceHp;
  };

  const filteredSessions = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return DEMO_SESSIONS.filter(
      (s) =>
        s.daysAgo <= historyRange &&
        (!q || s.date.toLowerCase().includes(q) || s.mode.toLowerCase().includes(q)),
    );
  }, [historyRange, historyQuery]);

  const totalHistoryEnergy = filteredSessions.reduce((acc, s) => acc + s.energyKwh, 0);
  const totalHistoryCost = filteredSessions.reduce((acc, s) => acc + sessionCost(s), 0);

  const lovelaceYaml = useMemo(
    () =>
      `type: custom:${config.integrationDomain.replace(/_/g, '-')}-card
title: ${config.panelTitle}
cpid: ${config.cpid}
compact: ${config.cardCompact}
show_controls: true
show_chart: ${config.showDashboardChart}
show_phases: ${config.showDashboardPhases}
show_history: ${config.showDashboardHistory}`,
    [config],
  );

  const statusText =
    simState === 'charging' ? t.charging : simState === 'paused' ? t.paused : t.available;

  const surfacePanel = isDarkPreview
    ? 'bg-slate-950 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const surfaceSub = isDarkPreview
    ? 'bg-slate-900 border-slate-800 text-slate-200'
    : 'bg-slate-50 border-slate-200 text-slate-700';
  const mutedText = isDarkPreview ? 'text-slate-400' : 'text-slate-500';

  const dashboardTabs: Array<{ id: DashboardTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: t.overview, icon: LayoutDashboard },
    { id: 'history', label: t.history, icon: History },
    { id: 'scheduler', label: t.planner, icon: CalendarClock },
    { id: 'diagnostics', label: t.diagnostics, icon: Activity },
  ];

  const isTempoMode = config.tariffMode === 'tempo';
  const redHpBlocked = isTempoMode && config.tempoDefaultColor === 'red' && !config.tempoAllowRedHp;
  const tempoColorName =
    config.tempoDefaultColor === 'red'
      ? t.tempoRed
      : config.tempoDefaultColor === 'white'
        ? t.tempoWhite
        : t.tempoBlue;
  const tempoPillCls =
    config.tempoDefaultColor === 'red'
      ? isDarkPreview
        ? 'bg-rose-950 text-rose-200 border-rose-700'
        : 'bg-rose-100 text-rose-800 border-rose-200'
      : config.tempoDefaultColor === 'white'
        ? isDarkPreview
          ? 'bg-slate-800 text-slate-200 border-slate-700'
          : 'bg-slate-100 text-slate-700 border-slate-200'
        : isDarkPreview
          ? 'bg-blue-950 text-blue-200 border-blue-700'
          : 'bg-blue-100 text-blue-800 border-blue-200';

  const diagnosticRows: Array<[string, string]> = [
    [t.diagServer, `${config.wsScheme}://${config.haHost}:${config.ocppPort}`],
    ['ChargePointID (cpid)', config.cpid],
    [t.diagConnector, `#${config.connectorId}`],
    [t.diagStrategy, config.controlStrategy],
    [t.diagStatusEntity, `sensor.${config.cpid}_status_connector`],
    [t.diagTxEntity, `sensor.${config.cpid}_transaction_id`],
    [t.diagSwitchEntity, `switch.${config.cpid}_charge_control`],
    [
      t.diagTariffMode,
      `${config.tariffMode.toUpperCase()} (${activeTariffPrice.toFixed(4)} ${sym}/kWh)`,
    ],
    ...(isTempoMode
      ? ([
          [
            'Cycle Tempo (06:00 → 06:00)',
            `${tempoColorName} (${config.tempoColorEntity || 'repli'} · ${config.tempoTomorrowColorEntity || 'sans entité demain'})`,
          ],
          [
            'HP jours Rouges',
            config.tempoAllowRedHp
              ? 'Débloquées (autorisées)'
              : 'Bloquées par défaut (sécurité)',
          ],
        ] as Array<[string, string]>)
      : []),
    [t.cfgTxDefault, config.useTxDefaultProfile ? t.enabledLabel : t.disabledLabel],
    [t.diagClearStop, config.clearProfileOnStop ? t.enabledLabel : t.disabledLabel],
    [
      t.cfgHcAmps,
      `${config.hcAmps} A (${ampsToKw(config.hcAmps, config.voltage, config.phases).toFixed(1)} kW)`,
    ],
    [
      t.cfgHpFallbackAmps,
      `${config.hpFallbackAmps} A (${ampsToKw(config.hpFallbackAmps, config.voltage, config.phases).toFixed(1)} kW)`,
    ],
    [
      'Installation électrique',
      `${config.phases === 'tri' ? 'Triphasé (L1/L2/L3)' : 'Monophasé (L1)'} · ${config.voltage} V · max ${maxPowerKw.toFixed(1)} kW`,
    ],
  ];

  return (
    <div className="space-y-8">
      {/* Top-level Dashboard 4-tab switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap items-center gap-1">
        {dashboardTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: APERÇU (Daze Home OCPP main dashboard + Lovelace card, no diagnostics) */}
      {activeTab === 'overview' && (
        <div className="space-y-10">
          <section className="space-y-3">
            <p className="text-xs font-medium text-teal-800">{t.dashboardEyebrow}</p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 max-w-3xl">
              {t.dashboardHeading}
            </h1>
            <p className="text-base text-slate-600 max-w-3xl leading-relaxed">
              Testez l’aperçu du panneau latéral dédié et de la carte recto-verso{' '}
              <code className="font-mono text-sm">
                custom:{config.integrationDomain.replace(/_/g, '-')}-card
              </code>{' '}
              générés directement dans votre composant Home Assistant. Les options du panneau
              latéral (titre, thème, langue, devise, mode compact, courbe et phases) sont désormais
              configurées lors de l’installation dans <code className="font-mono text-sm">config_flow.py</code>.
            </p>
          </section>

          {/* Main Preview: Daze Home OCPP Panel + Recto-Verso Lovelace Card */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Embedded Sidebar Panel Preview (Aperçu uniquement) */}
            <div className={`xl:col-span-7 rounded-xl border overflow-hidden ${surfacePanel}`}>
              <div
                className={`px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${
                  isDarkPreview ? 'border-slate-800' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-3">
                  <img
                    src={
                      isDarkPreview
                        ? '/src/assets/images/daze_dark_icon_1798662500081.jpg'
                        : '/src/assets/images/daze_icon_1798662499365.jpg'
                    }
                    alt="Icône Daze Home"
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-lg object-cover shrink-0 shadow-xs"
                  />
                  <div>
                    <div className="font-display text-base font-semibold">{config.panelTitle}</div>
                    <div className={`text-xs ${mutedText}`}>
                      {config.cpid} · {statusText} · {tariffLabel} ({activeTariffPrice.toFixed(4)}{' '}
                      {sym}/kWh)
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {isTempoMode && (
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${tempoPillCls}`}>
                      Tempo {tempoColorName}
                    </span>
                  )}
                  <span
                    className={`text-xs font-medium px-2.5 py-1 rounded-md ${
                      isDarkPreview ? 'bg-slate-900 text-slate-300' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    OCPP 1.6 · #{config.connectorId}
                  </span>
                </div>
              </div>

              <div className="p-6 space-y-6">
                {isTempoMode && config.tempoDefaultColor === 'red' && (
                  <div
                    className={`rounded-lg border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-medium ${
                      redHpBlocked
                        ? isDarkPreview
                          ? 'bg-rose-950/60 border-rose-800 text-rose-200'
                          : 'bg-rose-50 border-rose-200 text-rose-900'
                        : isDarkPreview
                          ? 'bg-amber-950/60 border-amber-800 text-amber-200'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    <span>
                      {redHpBlocked ? t.tempoRedHpBlockedBanner : t.tempoRedHpUnlockedBanner}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ tempoAllowRedHp: !config.tempoAllowRedHp })}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        redHpBlocked
                          ? 'bg-amber-600 text-white hover:bg-amber-700'
                          : isDarkPreview
                            ? 'border border-amber-700 text-amber-200 hover:bg-amber-900/40'
                            : 'border border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      {redHpBlocked ? t.tempoUnlockRedHp : t.tempoLockRedHp}
                    </button>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center gap-6">
                  <CircularPowerGauge
                    powerKw={livePowerKw}
                    maxKw={maxPowerKw}
                    state={simState}
                    dark={isDarkPreview}
                  />
                  <div className="flex-1 w-full space-y-4">
                    <div className="grid grid-cols-3 gap-3 text-center sm:text-left">
                      <div>
                        <div className={`text-xs ${mutedText}`}>{t.session}</div>
                        <div className="font-mono tabular-nums text-base font-semibold">
                          {simState === 'idle' ? '0.0' : '18.6'} kWh
                        </div>
                      </div>
                      <div>
                        <div className={`text-xs ${mutedText}`}>{t.duration}</div>
                        <div className="font-mono tabular-nums text-base font-semibold">
                          {simState === 'idle' ? '0 min' : '2 h 44'}
                        </div>
                      </div>
                      <div>
                        <div className={`text-xs ${mutedText}`}>{t.estimatedCost}</div>
                        <div className="font-mono tabular-nums text-base font-semibold">
                          {simState === 'idle'
                            ? formatCurrencyAmount(0, config.currency)
                            : formatCurrencyAmount(18.6 * activeTariffPrice, config.currency)}
                        </div>
                      </div>
                    </div>

                    {/* Interactive OCPP Controls */}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setSimState('charging')}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          simState === 'charging'
                            ? 'bg-teal-700 text-white'
                            : isDarkPreview
                              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                              : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{simState === 'paused' ? t.resume : t.start}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimState('paused')}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          simState === 'paused'
                            ? 'bg-amber-600 text-white'
                            : isDarkPreview
                              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                              : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                        }`}
                      >
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.pauseHc}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimState('idle')}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          simState === 'idle'
                            ? 'bg-slate-700 text-white'
                            : isDarkPreview
                              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                              : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                        }`}
                      >
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t.stop}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {config.showDashboardChart && (
                  <div className={`rounded-lg border p-4 space-y-2 ${surfaceSub}`}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{t.powerCurve}</span>
                      <span className={`font-mono tabular-nums ${mutedText}`}>
                        {livePowerKw.toFixed(1)} kW {t.current}
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 320 84"
                      className="w-full h-20"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <line
                        x1="0"
                        y1="22"
                        x2="320"
                        y2="22"
                        stroke={isDarkPreview ? '#1e293b' : '#e2e8f0'}
                        strokeDasharray="3 3"
                      />
                      <line
                        x1="0"
                        y1="50"
                        x2="320"
                        y2="50"
                        stroke={isDarkPreview ? '#1e293b' : '#e2e8f0'}
                        strokeDasharray="3 3"
                      />
                      <polyline
                        fill="none"
                        stroke={simState === 'paused' ? '#d97706' : '#0d9488'}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={curvePoints}
                      />
                    </svg>
                  </div>
                )}

                {config.showDashboardPhases && (
                  <div className="grid grid-cols-3 gap-3">
                    {(['L1', 'L2', 'L3'] as const).map((phase, idx) => {
                      const activePhase = config.phases === 'tri' || idx === 0;
                      const amps = activePhase ? liveAmps : 0;
                      const volt = activePhase ? config.voltage : 0;
                      return (
                        <div key={phase} className={`rounded-lg border p-3.5 ${surfaceSub}`}>
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium">
                              {t.phase} {phase}
                            </span>
                            <span className={mutedText}>
                              {activePhase ? t.active : t.notWired}
                            </span>
                          </div>
                          <div className="mt-1.5 font-mono tabular-nums text-sm font-semibold">
                            {amps.toFixed(1)} A
                          </div>
                          <div className={`text-xs font-mono tabular-nums ${mutedText}`}>
                            {volt} V
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Recto-Verso Lovelace Card Preview + YAML */}
            <div className="xl:col-span-5 space-y-5">
              <div className={`rounded-xl border overflow-hidden ${surfacePanel}`}>
                <div
                  className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 ${
                    isDarkPreview ? 'border-slate-800' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold">{t.cardTitle}</div>
                    <div className={`text-xs ${mutedText}`}>
                      {cardFlipped ? t.cardBack : t.cardFront}
                    </div>
                  </div>
                  {config.showDashboardHistory && (
                    <button
                      type="button"
                      onClick={() => setCardFlipped((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                        isDarkPreview
                          ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{cardFlipped ? t.seeFront : t.history}</span>
                    </button>
                  )}
                </div>

                {!cardFlipped ? (
                  <div className={`p-5 space-y-4 ${config.cardCompact ? 'text-xs' : ''}`}>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-semibold text-base">
                            {config.panelTitle}
                          </span>
                          {isTempoMode && (
                            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${tempoPillCls}`}>
                              Tempo {tempoColorName}
                            </span>
                          )}
                          {redHpBlocked && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                              HP Rouge bloquées
                            </span>
                          )}
                        </div>
                        <div className={`text-xs ${mutedText}`}>
                          {statusText} · {tariffLabel}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xl font-semibold text-teal-700">
                          {livePowerKw.toFixed(1)} kW
                        </div>
                        <div className={`text-xs ${mutedText}`}>{liveAmps} A</div>
                      </div>
                    </div>

                    <div
                      className={`grid grid-cols-3 gap-2 rounded-lg border p-3 text-center text-xs ${surfaceSub}`}
                    >
                      <div>
                        <div className={mutedText}>{t.energy}</div>
                        <div className="font-mono tabular-nums font-semibold">18.6 kWh</div>
                      </div>
                      <div>
                        <div className={mutedText}>{t.duration}</div>
                        <div className="font-mono tabular-nums font-semibold">2 h 44</div>
                      </div>
                      <div>
                        <div className={mutedText}>{t.tariff}</div>
                        <div className="font-mono tabular-nums font-semibold">
                          {formatCurrencyAmount(activeTariffPrice, config.currency, 3)}
                        </div>
                      </div>
                    </div>

                    {!config.cardCompact && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSimState('charging')}
                          className="flex-1 rounded-lg bg-teal-700 py-2 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                        >
                          {t.start}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSimState('paused')}
                          className={`flex-1 rounded-lg py-2 text-xs font-medium cursor-pointer ${
                            isDarkPreview
                              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                              : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                          }`}
                        >
                          {t.pause}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSimState('idle')}
                          className={`flex-1 rounded-lg py-2 text-xs font-medium cursor-pointer ${
                            isDarkPreview
                              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                              : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                          }`}
                        >
                          {t.stop}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className={mutedText}>
                        Total {historyRange} {t.daysSuffix}
                      </span>
                      <span className="font-mono tabular-nums font-semibold">
                        {totalHistoryEnergy.toFixed(1)} kWh ·{' '}
                        {formatCurrencyAmount(totalHistoryCost, config.currency)}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {filteredSessions.slice(0, 4).map((s) => (
                        <div
                          key={s.id}
                          className={`rounded-lg border px-3 py-2 flex justify-between text-xs ${surfaceSub}`}
                        >
                          <span>
                            {s.date} · {s.mode}
                          </span>
                          <span className="font-mono tabular-nums font-medium">
                            {s.energyKwh.toFixed(1)} kWh
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Copyable Lovelace YAML */}
              <div className="bg-slate-900 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-white">Extrait YAML Lovelace</span>
                  <CopyButton
                    text={lovelaceYaml}
                    className="!bg-slate-800 !border-slate-700 !text-slate-200 hover:!bg-slate-700"
                  />
                </div>
                <pre className="p-4 text-xs font-mono text-teal-100 overflow-x-auto leading-relaxed">
                  {lovelaceYaml}
                </pre>
                <div className="px-4 py-2.5 border-t border-slate-800 bg-slate-950/60 flex justify-between items-center text-xs text-slate-400">
                  <span>Enregistré automatiquement via add_extra_js_url</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('code-generator')}
                    className="text-teal-300 hover:text-teal-200 font-medium cursor-pointer whitespace-nowrap"
                  >
                    Voir le code JS →
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: HISTORIQUES (7 / 30 / 90 jours) */}
      {activeTab === 'history' && (
        <div className="space-y-8">
          <section className="space-y-3">
            <p className="text-xs font-medium text-teal-800">
              Suivi de consommation · Périodes 7 / 30 / 90 jours
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 max-w-3xl">
              {t.history} des sessions de charge
            </h1>
            <p className="text-base text-slate-600 max-w-3xl leading-relaxed">
              Consultez les sessions récentes filtrées sur 7, 30 ou 90 jours avec le coût estimé dans
              la devise active ({config.currency}).
            </p>
          </section>

          <section className={`rounded-xl border overflow-hidden ${surfacePanel}`}>
            <div
              className={`px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${
                isDarkPreview ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div
                className={`inline-flex p-1 rounded-lg ${
                  isDarkPreview ? 'bg-slate-900' : 'bg-slate-100'
                }`}
              >
                {([7, 30, 90] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setHistoryRange(days)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      historyRange === days
                        ? isDarkPreview
                          ? 'bg-slate-800 text-white'
                          : 'bg-white text-slate-900 shadow-xs'
                        : mutedText
                    }`}
                  >
                    {days} {t.daysSuffix}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-4 flex-wrap">
                <div className="relative">
                  <Search
                    className={`h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${mutedText}`}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={historyQuery}
                    onChange={(e) => setHistoryQuery(e.target.value)}
                    placeholder={t.filterPlaceholder}
                    className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-teal-600 ${
                      isDarkPreview
                        ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                        : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
                    }`}
                  />
                </div>
              </div>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className={`rounded-lg border p-4 ${surfaceSub}`}>
                  <div className={mutedText}>{t.sessionsExample}</div>
                  <div className="font-mono tabular-nums text-2xl font-semibold mt-1">
                    {filteredSessions.length}
                  </div>
                </div>
                <div className={`rounded-lg border p-4 ${surfaceSub}`}>
                  <div className={mutedText}>{t.totalEnergy}</div>
                  <div className="font-mono tabular-nums text-2xl font-semibold mt-1">
                    {totalHistoryEnergy.toFixed(1)} kWh
                  </div>
                </div>
                <div className={`rounded-lg border p-4 ${surfaceSub}`}>
                  <div className={mutedText}>{t.estimatedCost}</div>
                  <div className="font-mono tabular-nums text-2xl font-semibold mt-1">
                    {formatCurrencyAmount(totalHistoryCost, config.currency)}
                  </div>
                </div>
              </div>

              <div
                className={`rounded-lg border overflow-x-auto ${
                  isDarkPreview ? 'border-slate-800' : 'border-slate-200'
                }`}
              >
                <table className="w-full text-left text-xs">
                  <thead
                    className={`border-b ${
                      isDarkPreview
                        ? 'bg-slate-900 border-slate-800 text-slate-400'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    <tr>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium">Plage horaire</th>
                      <th className="px-4 py-3 font-medium">Mode tarifaire</th>
                      <th className="px-4 py-3 font-medium text-right">{t.duration}</th>
                      <th className="px-4 py-3 font-medium text-right">{t.energy}</th>
                      <th className="px-4 py-3 font-medium text-right">{t.estimatedCost}</th>
                    </tr>
                  </thead>
                  <tbody
                    className={`divide-y ${
                      isDarkPreview ? 'divide-slate-800' : 'divide-slate-100'
                    }`}
                  >
                    {filteredSessions.length === 0 ? (
                      <tr>
                        <td colSpan={6} className={`px-4 py-6 text-center ${mutedText}`}>
                          Aucune session ne correspond à ce filtre.
                        </td>
                      </tr>
                    ) : (
                      filteredSessions.map((session) => (
                        <tr key={session.id}>
                          <td className="px-4 py-3 font-medium whitespace-nowrap">
                            {session.date}
                          </td>
                          <td className={`px-4 py-3 font-mono whitespace-nowrap ${mutedText}`}>
                            {session.window}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">{session.mode}</td>
                          <td className={`px-4 py-3 font-mono tabular-nums text-right ${mutedText}`}>
                            {formatDurationMinutes(session.durationMin)}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums font-semibold text-right">
                            {session.energyKwh.toFixed(1)} kWh
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-right">
                            {formatCurrencyAmount(sessionCost(session), config.currency)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                <p className={`text-xs ${mutedText}`}>{t.historyNote}</p>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={config.showDashboardHistory}
                    onChange={(e) => onChangeConfig({ showDashboardHistory: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                  />
                  <span className={mutedText}>Activer le verso Historique sur la carte Lovelace</span>
                </label>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: PLANIFICATEUR (Planificateur Heures Creuses & simulateur intégré) */}
      {activeTab === 'scheduler' && (
        <SchedulerView
          config={config}
          onChangeConfig={onChangeConfig}
          onNavigate={onNavigate}
          onOpenOverview={() => onSelectTab('overview')}
        />
      )}

      {/* TAB 4: DIAGNOSTIQUES (déplacé hors de la page principale Aperçu) */}
      {activeTab === 'diagnostics' && (
        <div className="space-y-8">
          <section className="space-y-3">
            <p className="text-xs font-medium text-teal-800">
              Borne Daze Home · Serveur OCPP 1.6 (lbbrhzn/ocpp)
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 max-w-3xl">
              {t.diagnostics} de la borne
            </h1>
            <p className="text-base text-slate-600 max-w-3xl leading-relaxed">
              Retrouvez ici l’ensemble des paramètres de connexion WebSocket, les entités observées
              et l’état des options de pilotage de la borne{' '}
              <code className="font-mono text-sm">{config.cpid}</code>.
            </p>
          </section>

          <section className={`rounded-xl border overflow-hidden ${surfacePanel}`}>
            <div
              className={`px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${
                isDarkPreview ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="font-display text-base font-semibold">
                  {config.panelTitle} · {t.diagnostics}
                </div>
                <div className={`text-xs font-mono ${mutedText}`}>
                  {config.wsScheme}://{config.haHost}:{config.ocppPort}/{config.cpid}
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showDashboardDiagnostics}
                  onChange={(e) =>
                    onChangeConfig({ showDashboardDiagnostics: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 accent-teal-700"
                />
                <span className={mutedText}>{t.cfgShowDiag}</span>
              </label>
            </div>

            <div className="p-6">
              <dl
                className={`divide-y text-xs ${
                  isDarkPreview ? 'divide-slate-800' : 'divide-slate-100'
                }`}
              >
                {diagnosticRows.map(([label, val]) => (
                  <div
                    key={label}
                    className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4"
                  >
                    <dt className={mutedText}>{label}</dt>
                    <dd className="font-mono sm:text-right break-all">{val}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
