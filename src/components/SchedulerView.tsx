import { useMemo, useState } from 'react';
import { TARIFF_PRESETS } from '../data/presets';
import { ChargeMode, DazeIntegrationConfig, NavSection, TariffMode, TempoColor } from '../types/config';
import {
  buildOcppChargingProfilePayload,
  formatDurationFr,
  formatSlotTime,
  getActiveTempoRates,
  simulateChargingPlan,
} from '../utils/simulation';
import { CopyButton } from './CopyButton';

interface SchedulerViewProps {
  config: DazeIntegrationConfig;
  onChangeConfig: (patch: Partial<DazeIntegrationConfig>) => void;
  onNavigate: (section: NavSection) => void;
  onOpenOverview?: () => void;
}

const MODE_OPTIONS: Array<{ id: ChargeMode; label: string; desc: string }> = [
  {
    id: 'hc_only',
    label: 'HC uniquement',
    desc: 'Ne charge jamais en Heures Pleines',
  },
  {
    id: 'hc_deadline',
    label: 'HC + départ assuré',
    desc: 'Complète en HP juste avant le départ si besoin',
  },
  {
    id: 'immediate',
    label: 'Immédiate',
    desc: 'Charge dès le branchement sans attendre',
  },
  {
    id: 'paused',
    label: 'Arrêt',
    desc: 'Planificateur suspendu (0 A)',
  },
];

export function SchedulerView({ config, onChangeConfig, onNavigate, onOpenOverview }: SchedulerViewProps) {
  const [dragValue, setDragValue] = useState<boolean | null>(null);
  const [profilePurpose, setProfilePurpose] = useState<'TxDefaultProfile' | 'TxProfile'>(
    'TxDefaultProfile',
  );

  const sim = useMemo(() => simulateChargingPlan(config), [config]);
  const payload = useMemo(
    () => buildOcppChargingProfilePayload(config, profilePurpose),
    [config, profilePurpose],
  );
  const payloadJson = useMemo(() => JSON.stringify(payload, null, 2), [payload]);

  const hcHoursCount = config.hcSlots.filter(Boolean).length * 0.5;

  const setSlot = (idx: number, val: boolean) => {
    const next = [...config.hcSlots];
    next[idx] = val;
    onChangeConfig({ hcSlots: next, presetId: 'custom' });
  };

  const activeTempoRates = useMemo(() => getActiveTempoRates(config), [config]);
  const activeHcPrice = config.tariffMode === 'tempo' ? activeTempoRates.priceHc : config.priceHc;
  const activeHpPrice = config.tariffMode === 'tempo' ? activeTempoRates.priceHp : config.priceHp;

  const updateActiveRate = (kind: 'hc' | 'hp', value: number) => {
    const clean = Math.max(0, value);
    if (config.tariffMode !== 'tempo') {
      onChangeConfig(kind === 'hc' ? { priceHc: clean } : { priceHp: clean });
      return;
    }
    const patch: Partial<DazeIntegrationConfig> =
      kind === 'hc' ? { priceHc: clean } : { priceHp: clean };
    if (config.tempoDefaultColor === 'red') {
      if (kind === 'hc') patch.tempoRedHc = clean;
      else patch.tempoRedHp = clean;
    } else if (config.tempoDefaultColor === 'white') {
      if (kind === 'hc') patch.tempoWhiteHc = clean;
      else patch.tempoWhiteHp = clean;
    } else {
      if (kind === 'hc') patch.tempoBlueHc = clean;
      else patch.tempoBlueHp = clean;
    }
    onChangeConfig(patch);
  };

  const applyPreset = (presetId: string) => {
    const preset = TARIFF_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (preset.id === 'edf_tempo') {
      const rates = getActiveTempoRates({ ...config, tariffMode: 'tempo' });
      onChangeConfig({
        presetId: preset.id,
        tariffMode: 'tempo',
        hcSlots: [...preset.slots],
        priceHc: rates.priceHc,
        priceHp: rates.priceHp,
      });
      return;
    }
    onChangeConfig({
      presetId: preset.id,
      tariffMode: 'tou',
      hcSlots: [...preset.slots],
      priceHc: preset.priceHc,
      priceHp: preset.priceHp,
    });
  };

  return (
    <div
      className="space-y-10 select-none"
      onPointerUp={() => setDragValue(null)}
      onPointerLeave={() => setDragValue(null)}
    >
      <section className="space-y-3 select-text">
        <p className="text-xs font-medium text-teal-800">
          Simulation locale · Tarifs TTC éditables · Profil OCPP SetChargingProfile
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 max-w-3xl">
          Planificateur Heures Creuses et simulateur de charge
        </h1>
        <p className="text-base text-slate-600 max-w-3xl leading-relaxed">
          Définissez vos créneaux Heures Creuses et simulez une session de recharge. Les fenêtres
          horaires, tarifs et intensités sont injectés directement dans le code Python de votre intégration.
        </p>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 select-text">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Énergie à prélever (pertes incl.)</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {sim.energyNeededGridKwh.toFixed(1)} kWh
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            +{sim.energyNeededBatteryKwh.toFixed(1)} kWh batterie ({config.currentSoc}% → {config.targetSoc}%)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Durée estimée de charge</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {formatDurationFr(sim.totalDurationMinutes)}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {sim.hcPowerKw.toFixed(1)} kW en HC ({config.hcAmps} A)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Coût estimé planifié</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
            {sim.estimatedCostPlanned.toFixed(2)} €
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            vs {sim.estimatedCostImmediateHp.toFixed(2)} € en HP immédiate
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs text-slate-500">Économie par session</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-teal-800">
            {sim.savingsEur.toFixed(2)} €
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {sim.savingsPercent.toFixed(0)} % d’écart tarifaire
          </div>
        </div>
      </section>

      {/* 24h Interactive Tariff & Charge Timeline */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 select-text">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              01. Frise interactive 24 heures (cliquer-glisser pour modifier les HC)
            </h2>
            <p className="text-sm text-slate-500 tabular-nums">
              {hcHoursCount.toFixed(1)} h en Heures Creuses ·{' '}
              {sim.derivedWindows.length > 0
                ? sim.derivedWindows.map((w) => `${w.start}–${w.end}`).join(' et ')
                : 'Aucun créneau HC'}
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <select
              value={config.presetId}
              onChange={(e) => applyPreset(e.target.value)}
              aria-label="Choisir un forfait tarifaire"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            >
              {TARIFF_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tempo live simulation & Red HP safety bar */}
        {config.tariffMode === 'tempo' && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 select-text">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-600">
                Simulation jour Tempo (cycle 06:00 → 06:00) :
              </span>
              {(
                [
                  { id: 'blue' as TempoColor, label: 'Jour Bleu', activeCls: 'bg-blue-600 border-blue-600 text-white' },
                  { id: 'white' as TempoColor, label: 'Jour Blanc', activeCls: 'bg-slate-700 border-slate-700 text-white' },
                  { id: 'red' as TempoColor, label: 'Jour Rouge', activeCls: 'bg-rose-600 border-rose-600 text-white' },
                ] as const
              ).map((item) => {
                const isSelected = config.tempoDefaultColor === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      const rates = getActiveTempoRates({ ...config, tempoDefaultColor: item.id });
                      onChangeConfig({
                        tempoDefaultColor: item.id,
                        priceHc: rates.priceHc,
                        priceHp: rates.priceHp,
                      });
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? item.activeCls
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={config.tempoAllowRedHp}
                onChange={(e) => onChangeConfig({ tempoAllowRedHp: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 accent-rose-600"
              />
              <span>Autoriser HP les jours Rouges</span>
            </label>
          </div>
        )}

        {/* Mode segmented buttons */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 select-text">
          {MODE_OPTIONS.map((opt) => {
            const active = config.defaultMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeConfig({ defaultMode: opt.id })}
                className={`rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                  active
                    ? 'border-teal-600 bg-teal-50 text-teal-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="block text-xs font-semibold">{opt.label}</span>
                <span className="block text-xs text-slate-500 mt-0.5">{opt.desc}</span>
              </button>
            );
          })}
        </div>

        {/* 48-slot Grid */}
        <div className="space-y-3 overflow-x-auto pb-1">
          <div className="min-w-[720px] space-y-2">
            {/* Row 1: Editable HC slots */}
            <div className="text-xs text-slate-500">Tarif (cliquer ou glisser : vert = HC, gris = HP)</div>
            <div className="grid grid-cols-[repeat(48,minmax(0,1fr))] gap-0.5">
              {config.hcSlots.map((isHc, idx) => (
                <button
                  key={`tariff-${idx}`}
                  type="button"
                  title={`${formatSlotTime(idx)}–${formatSlotTime(idx + 1)} : ${
                    isHc
                      ? 'Heures Creuses'
                      : sim.redHpBlocked
                        ? 'Heures Pleines bloquées (Tempo Rouge)'
                        : 'Heures Pleines'
                  }`}
                  onPointerDown={() => {
                    const nextVal = !isHc;
                    setDragValue(nextVal);
                    setSlot(idx, nextVal);
                  }}
                  onPointerEnter={() => {
                    if (dragValue !== null) {
                      setSlot(idx, dragValue);
                    }
                  }}
                  className={`h-8 rounded-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                    isHc
                      ? 'bg-teal-600 hover:bg-teal-700'
                      : sim.redHpBlocked
                        ? 'bg-rose-200 hover:bg-rose-300'
                        : 'bg-slate-200 hover:bg-slate-300'
                  }`}
                />
              ))}
            </div>

            {/* Row 2: Simulated Charging Activity */}
            <div className="pt-2 text-xs text-slate-500">
              Plan de charge simulé (présence {config.plugInTime} → {config.departureTime})
            </div>
            <div className="grid grid-cols-[repeat(48,minmax(0,1fr))] gap-0.5">
              {sim.slotAllocations.map((slot) => {
                let bg = 'bg-slate-100';
                let title = `${slot.timeLabel} : véhicule absent`;
                if (slot.charging && slot.usedFallbackHp) {
                  bg = 'bg-amber-500';
                  title = `${slot.timeLabel} : charge secours HP (${slot.amps} A · ${slot.energyKwh.toFixed(2)} kWh)`;
                } else if (slot.charging) {
                  bg = 'bg-teal-800';
                  title = `${slot.timeLabel} : charge HC (${slot.amps} A · ${slot.energyKwh.toFixed(2)} kWh)`;
                } else if (slot.inWindow && !slot.isHc && sim.redHpBlocked) {
                  bg = 'bg-rose-100';
                  title = `${slot.timeLabel} : HP bloquée (sécurité Tempo Rouge)`;
                } else if (slot.inWindow) {
                  bg = 'bg-slate-200/80';
                  title = `${slot.timeLabel} : branché en attente (0 A)`;
                }
                return (
                  <div
                    key={`charge-${slot.slotIndex}`}
                    title={title}
                    className={`h-6 rounded-xs transition-colors ${bg}`}
                  />
                );
              })}
            </div>

            {/* Hour ruler */}
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400 pt-1">
              <span>00h</span>
              <span>03h</span>
              <span>06h</span>
              <span>09h</span>
              <span>12h</span>
              <span>15h</span>
              <span>18h</span>
              <span>21h</span>
              <span>24h</span>
            </div>
          </div>
        </div>

        {/* Legend & Status notice */}
        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs select-text">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-slate-600">
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" aria-hidden="true" />
              Créneau HC
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-teal-800" aria-hidden="true" />
              Charge HC ({sim.hcEnergyKwh.toFixed(1)} kWh)
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
              Secours HP ({sim.hpEnergyKwh.toFixed(1)} kWh)
            </span>
            {sim.redHpBlocked && (
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-200" aria-hidden="true" />
                HP Rouge bloquées
              </span>
            )}
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-200" aria-hidden="true" />
              Attente / HP
            </span>
          </div>

          <div
            className={`font-medium ${
              config.defaultMode === 'paused'
                ? 'text-slate-600'
                : sim.shortfallKwh >= 0.05
                  ? sim.redHpBlocked
                    ? 'text-rose-700'
                    : 'text-amber-800'
                  : 'text-teal-800'
            }`}
          >
            {config.defaultMode === 'paused'
              ? 'Mode Arrêt (0 A) · Estimation KPI basée sur vos plages HC'
              : sim.shortfallKwh >= 0.05
                ? sim.redHpBlocked
                  ? `Manque ${sim.shortfallKwh.toFixed(1)} kWh avant ${config.departureTime} (HP Rouge bloquées · autoriser si besoin)`
                  : `Manque ${sim.shortfallKwh.toFixed(1)} kWh avant ${config.departureTime} (passer en « HC + départ assuré »)`
                : sim.firstChargeSlot
                  ? sim.redHpBlocked
                    ? `Cible atteinte · Charge de ${sim.firstChargeSlot} à ${sim.lastChargeSlot} · HP bloquées (Tempo Rouge)`
                    : `Cible atteinte · Charge de ${sim.firstChargeSlot} à ${sim.lastChargeSlot}`
                  : 'Aucune charge nécessaire pour cet écart de SoC'}
          </div>
        </div>
      </section>

      {/* Sliders & Live OCPP Profile Preview */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start select-text">
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            02. Véhicule, ampérages et tarifs (€ TTC/kWh)
          </h2>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600 font-medium">Capacité batterie véhicule</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {config.batteryCapacityKwh} kWh
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={120}
                step={2}
                value={config.batteryCapacityKwh}
                onChange={(e) => onChangeConfig({ batteryCapacityKwh: Number(e.target.value) })}
                className="w-full accent-teal-700 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 font-medium">SoC actuel</span>
                  <span className="font-mono tabular-nums text-slate-900">{config.currentSoc} %</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={95}
                  step={5}
                  value={config.currentSoc}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    onChangeConfig({
                      currentSoc: next,
                      targetSoc: Math.max(next, config.targetSoc),
                    });
                  }}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 font-medium">SoC cible</span>
                  <span className="font-mono tabular-nums text-slate-900">{config.targetSoc} %</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={config.targetSoc}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    onChangeConfig({
                      targetSoc: next,
                      currentSoc: Math.min(config.currentSoc, next),
                    });
                  }}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 font-medium">Intensité HC</span>
                  <span className="font-mono tabular-nums text-slate-900">{config.hcAmps} A</span>
                </div>
                <input
                  type="range"
                  min={config.minAmps}
                  max={config.maxAmps}
                  step={1}
                  value={config.hcAmps}
                  onChange={(e) => onChangeConfig({ hcAmps: Number(e.target.value) })}
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 font-medium">Intensité secours HP</span>
                  <span className="font-mono tabular-nums text-slate-900">{config.hpFallbackAmps} A</span>
                </div>
                <input
                  type="range"
                  min={config.minAmps}
                  max={config.maxAmps}
                  step={1}
                  value={config.hpFallbackAmps}
                  onChange={(e) => onChangeConfig({ hpFallbackAmps: Number(e.target.value) })}
                  className="w-full accent-amber-600 cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <label className="block space-y-1">
                <span className="text-xs text-slate-500">Branchement</span>
                <input
                  type="time"
                  value={config.plugInTime}
                  onChange={(e) => onChangeConfig({ plugInTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-500">Départ</span>
                <input
                  type="time"
                  value={config.departureTime}
                  onChange={(e) => onChangeConfig({ departureTime: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-500">Tarif HC (€)</span>
                <input
                  type="number"
                  step={0.001}
                  min={0}
                  value={activeHcPrice}
                  onChange={(e) => updateActiveRate('hc', Number.parseFloat(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-slate-500">Tarif HP (€)</span>
                <input
                  type="number"
                  step={0.001}
                  min={0}
                  value={activeHpPrice}
                  onChange={(e) => updateActiveRate('hp', Number.parseFloat(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Live OCPP SetChargingProfile Payload */}
        <div className="xl:col-span-6 bg-slate-900 text-slate-100 rounded-xl overflow-hidden border border-slate-800">
          <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-white">
                Aperçu payload OCPP 1.6 (ocpp.set_charge_rate)
              </h2>
              <p className="text-xs text-slate-400">
                Envoyé à lbbrhzn/ocpp pour appliquer vos fenêtres HC sur la Daze Home
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-md bg-slate-800 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setProfilePurpose('TxDefaultProfile')}
                  className={`px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                    profilePurpose === 'TxDefaultProfile'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  TxDefaultProfile
                </button>
                <button
                  type="button"
                  onClick={() => setProfilePurpose('TxProfile')}
                  className={`px-2.5 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                    profilePurpose === 'TxProfile'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  TxProfile
                </button>
              </div>
              <CopyButton
                text={payloadJson}
                className="!bg-slate-800 !border-slate-700 !text-slate-200 hover:!bg-slate-700"
              />
            </div>
          </div>

          <pre className="p-5 text-xs font-mono text-teal-100 overflow-x-auto max-h-[340px] leading-relaxed">
            {payloadJson}
          </pre>

          <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Unités : startPeriod en secondes depuis 00:00, limit en A</span>
            <button
              type="button"
              onClick={() => (onOpenOverview ? onOpenOverview() : onNavigate('dashboard-preview'))}
              className="text-teal-300 hover:text-teal-200 font-medium whitespace-nowrap cursor-pointer"
            >
              Aperçu dashboard →
            </button>
          </div>
        </div>
      </section>

      {/* Multi-Mode Tariff Engine */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 select-text">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              03. Moteur tarifaire avancé
            </h2>
            <p className="text-sm text-slate-500">
              Choisissez le mode résolu dans <code className="font-mono text-xs">tariff.py</code> : Fixe, HP/HC, EDF Tempo (journée 06:00 → 06:00) ou capteur externe.
            </p>
          </div>

          <select
            value={config.currency}
            onChange={(e) =>
              onChangeConfig({ currency: e.target.value as DazeIntegrationConfig['currency'] })
            }
            aria-label="Devise"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono text-slate-800 self-start sm:self-auto"
          >
            <option value="EUR">EUR (€)</option>
            <option value="GBP">GBP (£)</option>
            <option value="USD">USD ($)</option>
            <option value="JPY">JPY (¥)</option>
            <option value="CNY">CNY (¥)</option>
            <option value="BRL">BRL (R$)</option>
            <option value="CHF">CHF</option>
          </select>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {(
            [
              { id: 'tou' as TariffMode, title: 'HP / HC', desc: 'Deux plages HC personnalisables' },
              { id: 'tempo' as TariffMode, title: 'EDF Tempo', desc: '6 tarifs + journée 06:00→06:00' },
              { id: 'fixed' as TariffMode, title: 'Tarif fixe', desc: 'Prix unique au kWh' },
              { id: 'external' as TariffMode, title: 'Capteur externe', desc: 'Entité binaire Linky / autre' },
            ] as const
          ).map((mode) => {
            const active = config.tariffMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onChangeConfig({ tariffMode: mode.id })}
                className={`rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-teal-600 bg-teal-50 text-teal-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="block text-xs font-semibold">{mode.title}</span>
                <span className="block text-xs text-slate-500 mt-0.5">{mode.desc}</span>
              </button>
            );
          })}
        </div>

        {config.tariffMode === 'fixed' && (
          <div className="max-w-xs">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600">
                Tarif fixe ({config.currency}/kWh)
              </span>
              <input
                type="number"
                step={0.0001}
                min={0}
                value={config.priceFixed}
                onChange={(e) =>
                  onChangeConfig({ priceFixed: Math.max(0, Number.parseFloat(e.target.value) || 0) })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </label>
          </div>
        )}

        {config.tariffMode === 'tempo' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600">
                  Entité couleur Tempo du jour (RTE)
                </span>
                <input
                  type="text"
                  value={config.tempoColorEntity}
                  onChange={(e) => onChangeConfig({ tempoColorEntity: e.target.value })}
                  placeholder="sensor.rte_tempo_couleur_actuelle"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600">
                  Entité couleur Tempo demain (optionnelle)
                </span>
                <input
                  type="text"
                  value={config.tempoTomorrowColorEntity}
                  onChange={(e) => onChangeConfig({ tempoTomorrowColorEntity: e.target.value })}
                  placeholder="sensor.rte_tempo_prochaine_couleur"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600">Couleur par défaut (repli)</span>
                <select
                  value={config.tempoDefaultColor}
                  onChange={(e) => {
                    const col = e.target.value as TempoColor;
                    const rates = getActiveTempoRates({ ...config, tempoDefaultColor: col });
                    onChangeConfig({
                      tempoDefaultColor: col,
                      priceHc: rates.priceHc,
                      priceHp: rates.priceHp,
                    });
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                >
                  <option value="blue">Bleu</option>
                  <option value="white">Blanc</option>
                  <option value="red">Rouge</option>
                </select>
              </label>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.tempoAllowRedHp}
                onChange={(e) => onChangeConfig({ tempoAllowRedHp: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 accent-rose-600"
              />
              <span>Autoriser la charge en Heures Pleines les jours Rouges (dérogation au blocage par défaut)</span>
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {(
                [
                  ['tempoBlueHc', 'Bleu HC'],
                  ['tempoBlueHp', 'Bleu HP'],
                  ['tempoWhiteHc', 'Blanc HC'],
                  ['tempoWhiteHp', 'Blanc HP'],
                  ['tempoRedHc', 'Rouge HC'],
                  ['tempoRedHp', 'Rouge HP'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block space-y-1">
                  <span className="text-xs text-slate-600">{label}</span>
                  <input
                    type="number"
                    step={0.0001}
                    min={0}
                    value={config[key]}
                    onChange={(e) =>
                      onChangeConfig({
                        [key]: Math.max(0, Number.parseFloat(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </label>
              ))}
            </div>
            <p className="text-xs text-slate-500">
              Respecte la journée EDF Tempo <strong>06:00 → 06:00</strong> (la couleur de la veille est conservée entre 00:00 et 05:59) et persiste la couleur dans <code className="font-mono">.storage/{config.integrationDomain}.tempo_colors</code>.
            </p>
          </div>
        )}

        {(config.tariffMode === 'tou' || config.tariffMode === 'tempo') && (
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="text-xs font-medium text-slate-700">
              Liaison optionnelle à des entités horaires Home Assistant (input_datetime, time, sensor)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500">Entité début HC 1</span>
                <input
                  type="text"
                  value={config.hcStart1Entity}
                  onChange={(e) => onChangeConfig({ hcStart1Entity: e.target.value })}
                  placeholder="input_datetime.hc_debut"
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono text-slate-800 focus:border-teal-600 focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500">Entité fin HC 1</span>
                <input
                  type="text"
                  value={config.hcEnd1Entity}
                  onChange={(e) => onChangeConfig({ hcEnd1Entity: e.target.value })}
                  placeholder="input_datetime.hc_fin"
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono text-slate-800 focus:border-teal-600 focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500">Entité début HC 2</span>
                <input
                  type="text"
                  value={config.hcStart2Entity}
                  onChange={(e) => onChangeConfig({ hcStart2Entity: e.target.value })}
                  placeholder="(optionnelle)"
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono text-slate-800 focus:border-teal-600 focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-500">Entité fin HC 2</span>
                <input
                  type="text"
                  value={config.hcEnd2Entity}
                  onChange={(e) => onChangeConfig({ hcEnd2Entity: e.target.value })}
                  placeholder="(optionnelle)"
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono text-slate-800 focus:border-teal-600 focus:outline-none"
                />
              </label>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
