import { useMemo, useState } from 'react';
import {
  ChargeMode,
  DazeIntegrationConfig,
  NavSection,
  TariffMode,
  TempoColor,
} from '../types/config';
import {
  buildOcppChargingProfilePayload,
  formatSlotTime,
  timeToSlotIndex,
} from '../utils/simulation';
import { CURRENCY_SYMBOL_MAP } from '../utils/uiI18n';
import { CopyButton } from './CopyButton';

export interface SchedulerChargerInfo {
  id: string;
  name: string;
  phases: 'mono' | 'tri';
  voltage: number;
  minAmps: number;
  maxAmps: number;
  hcAmps: number;
}

export interface SchedulerSessionInfo {
  chargerId: string;
  energyKwh: number;
  durationMin: number;
  status: 'active' | 'completed';
}

interface ChargerSimProfile {
  batteryKwh: number;
  currentSoc: number;
  targetSoc: number;
  plugIn: string;
  departure: string;
  phases: 'mono' | 'tri';
  voltage: number;
  hcAmps: number;
  hpAmps: number;
  mode: ChargeMode;
}

interface SchedulerViewProps {
  config: DazeIntegrationConfig;
  onChangeConfig: (patch: Partial<DazeIntegrationConfig>) => void;
  onNavigate: (section: NavSection) => void;
  onOpenOverview?: () => void;
  darkTheme?: boolean;
  multiChargerDemo?: boolean;
  sessions?: SchedulerSessionInfo[];
}

function makeSlots(ranges: Array<[number, number]>): boolean[] {
  const arr = new Array<boolean>(48).fill(false);
  for (const [start, end] of ranges) {
    if (start < end) {
      for (let i = start; i < end; i += 1) arr[i % 48] = true;
    } else if (start > end) {
      for (let i = start; i < 48; i += 1) arr[i] = true;
      for (let i = 0; i < end; i += 1) arr[i] = true;
    }
  }
  return arr;
}

function deriveWindows(slots: boolean[]): string[] {
  const res: Array<{ start: number; end: number }> = [];
  let i = 0;
  while (i < 48) {
    if (!slots[i]) {
      i += 1;
      continue;
    }
    const start = i;
    while (i < 48 && slots[i]) i += 1;
    res.push({ start, end: i % 48 });
  }
  if (res.length > 1 && res[0].start === 0 && res[res.length - 1].end === 0) {
    res[res.length - 1].end = res[0].end;
    res.shift();
  }
  return res.map((w) => `${formatSlotTime(w.start)}–${formatSlotTime(w.end)}`);
}

function formatDuration(minutes: number): string {
  if (minutes <= 0) return '0 min';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${String(m).padStart(2, '0')}`;
}

function estimateEfficiency(
  sessions: SchedulerSessionInfo[],
  chargerId: string,
  fallbackPct: number,
): { efficiency: number; count: number; avgPowerKw: number } {
  const mine = sessions.filter((s) => s.chargerId === chargerId);
  const completed = mine.filter(
    (s) => s.status !== 'active' && s.energyKwh > 0.2 && s.durationMin >= 5,
  );
  const valid = completed.length
    ? completed
    : mine.filter((s) => s.energyKwh >= 0.5 && s.durationMin >= 10);
  if (!valid.length) {
    return {
      efficiency: Math.max(70, Math.min(100, Math.round(fallbackPct))),
      count: 0,
      avgPowerKw: 0,
    };
  }
  let totalEnergy = 0;
  let totalHours = 0;
  for (const s of valid) {
    const h = s.durationMin / 60;
    if (s.energyKwh > 0 && h > 0) {
      totalEnergy += s.energyKwh;
      totalHours += h;
    }
  }
  if (totalEnergy <= 0 || totalHours <= 0) {
    return {
      efficiency: Math.max(70, Math.min(100, Math.round(fallbackPct))),
      count: 0,
      avgPowerKw: 0,
    };
  }
  const avgPowerKw = totalEnergy / totalHours;
  const rawEff = ((avgPowerKw * 0.96 - 0.25) / avgPowerKw) * 100;
  return {
    efficiency: Math.max(70, Math.min(100, Math.round(rawEff))),
    count: valid.length,
    avgPowerKw,
  };
}

export function SchedulerView({
  config,
  onChangeConfig,
  onNavigate,
  onOpenOverview,
  darkTheme = false,
  multiChargerDemo = false,
  sessions = [],
}: SchedulerViewProps) {
  const secondCpid = useMemo(() => {
    const base = config.cpid.trim() || 'daze_home';
    return base.endsWith('_garage') ? `${base}_2` : `${base}_garage`;
  }, [config.cpid]);

  const chargers = useMemo<SchedulerChargerInfo[]>(() => {
    const primary: SchedulerChargerInfo = {
      id: config.cpid || 'daze_home',
      name: config.panelTitle || config.cpid || 'Daze Home',
      phases: config.phases,
      voltage: config.voltage,
      minAmps: config.minAmps,
      maxAmps: config.maxAmps,
      hcAmps: config.hcAmps,
    };
    if (!multiChargerDemo) return [primary];
    return [
      primary,
      {
        id: secondCpid,
        name: `${config.panelTitle || 'Daze Home'} · Garage`,
        phases: config.phases,
        voltage: config.voltage,
        minAmps: config.minAmps,
        maxAmps: config.maxAmps,
        hcAmps: Math.min(config.maxAmps, Math.max(config.minAmps, 16)),
      },
    ];
  }, [config, multiChargerDemo, secondCpid]);

  const [dragVal, setDragVal] = useState<boolean | null>(null);
  const [profilePurpose, setProfilePurpose] = useState<'TxDefaultProfile' | 'TxProfile'>(
    'TxDefaultProfile',
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [manualEffOverride, setManualEffOverride] = useState<boolean>(false);
  const [extraProfiles, setExtraProfiles] = useState<Record<string, ChargerSimProfile>>({});

  const activeCharger = chargers[0];
  const sym = CURRENCY_SYMBOL_MAP[config.currency];
  const tariffMode: TariffMode = config.tariffMode === 'external' ? 'tou' : config.tariffMode;

  const effectiveSelectedIds = useMemo(() => {
    const valid = selectedIds.filter((id) => chargers.some((c) => c.id === id));
    return valid.length > 0 ? valid : chargers.map((c) => c.id);
  }, [selectedIds, chargers]);

  const getProfile = (c: SchedulerChargerInfo): ChargerSimProfile => {
    if (c.id === activeCharger.id) {
      return {
        batteryKwh: config.batteryCapacityKwh,
        currentSoc: config.currentSoc,
        targetSoc: config.targetSoc,
        plugIn: config.plugInTime,
        departure: config.departureTime,
        phases: config.phases,
        voltage: config.voltage,
        hcAmps: config.hcAmps,
        hpAmps: config.hpFallbackAmps,
        mode: config.defaultMode,
      };
    }
    return (
      extraProfiles[c.id] ?? {
        batteryKwh: 60,
        currentSoc: 40,
        targetSoc: 80,
        plugIn: '18:30',
        departure: '07:30',
        phases: c.phases,
        voltage: c.voltage,
        hcAmps: c.hcAmps,
        hpAmps: Math.max(c.minAmps, Math.min(c.maxAmps, 16)),
        mode: 'hc_deadline',
      }
    );
  };

  const updateActiveProfile = (patch: Partial<ChargerSimProfile>) => {
    const cfgPatch: Partial<DazeIntegrationConfig> = {};
    if (patch.batteryKwh !== undefined) cfgPatch.batteryCapacityKwh = patch.batteryKwh;
    if (patch.currentSoc !== undefined) cfgPatch.currentSoc = patch.currentSoc;
    if (patch.targetSoc !== undefined) cfgPatch.targetSoc = patch.targetSoc;
    if (patch.plugIn !== undefined) cfgPatch.plugInTime = patch.plugIn;
    if (patch.departure !== undefined) cfgPatch.departureTime = patch.departure;
    if (patch.phases !== undefined) cfgPatch.phases = patch.phases;
    if (patch.voltage !== undefined) cfgPatch.voltage = patch.voltage;
    if (patch.hcAmps !== undefined) cfgPatch.hcAmps = patch.hcAmps;
    if (patch.hpAmps !== undefined) cfgPatch.hpFallbackAmps = patch.hpAmps;
    if (patch.mode !== undefined) cfgPatch.defaultMode = patch.mode;
    onChangeConfig(cfgPatch);
  };

  const activePrices = useMemo(() => {
    if (tariffMode === 'fixed') {
      return { hc: config.priceFixed, hp: config.priceFixed };
    }
    if (tariffMode === 'tempo') {
      if (config.tempoDefaultColor === 'red') {
        return { hc: config.tempoRedHc, hp: config.tempoRedHp };
      }
      if (config.tempoDefaultColor === 'white') {
        return { hc: config.tempoWhiteHc, hp: config.tempoWhiteHp };
      }
      return { hc: config.tempoBlueHc, hp: config.tempoBlueHp };
    }
    return { hc: config.priceHc, hp: config.priceHp };
  }, [
    tariffMode,
    config.priceFixed,
    config.priceHc,
    config.priceHp,
    config.tempoDefaultColor,
    config.tempoBlueHc,
    config.tempoBlueHp,
    config.tempoWhiteHc,
    config.tempoWhiteHp,
    config.tempoRedHc,
    config.tempoRedHp,
  ]);

  const redHpBlocked =
    tariffMode === 'tempo' &&
    config.tempoDefaultColor === 'red' &&
    !config.tempoAllowRedHp;

  const simulateOne = (cfg: ChargerSimProfile, chargerId: string) => {
    const autoEffInfo = estimateEfficiency(sessions, chargerId, 100);
    const effInfo = manualEffOverride
      ? {
          efficiency: Math.max(
            70,
            Math.min(100, Math.round((config.chargingEfficiency || 1) * 100)),
          ),
          count: autoEffInfo.count,
          avgPowerKw: autoEffInfo.avgPowerKw,
        }
      : autoEffInfo;
    const eff = Math.max(0.5, Math.min(1, effInfo.efficiency / 100));
    const socDelta = Math.max(0, cfg.targetSoc - cfg.currentSoc);
    const batteryKwh = (cfg.batteryKwh * socDelta) / 100;
    const gridKwh = batteryKwh / eff;
    const mult = cfg.phases === 'tri' ? 3 : 1;
    const nominalKw = (cfg.hcAmps * cfg.voltage * mult) / 1000;
    const start = timeToSlotIndex(cfg.plugIn);
    const end = timeToSlotIndex(cfg.departure);
    const windowSlots: number[] = [];
    if (cfg.mode === 'immediate' || start === end) {
      for (let i = 0; i < 48; i += 1) windowSlots.push((start + i) % 48);
    } else {
      let cur = start;
      while (cur !== end && windowSlots.length < 48) {
        windowSlots.push(cur);
        cur = (cur + 1) % 48;
      }
    }
    const inWin = new Set(windowSlots);
    const allocs = Array.from({ length: 48 }, (_, idx) => ({
      idx,
      isHc: Boolean(config.hcSlots[idx]),
      inWindow: cfg.mode !== 'paused' && inWin.has(idx),
      charging: false,
      usedHp: false,
      kwh: 0,
      amps: 0,
    }));

    let rem = gridKwh;
    let hcKwh = 0;
    let hpKwh = 0;
    if (cfg.mode !== 'paused' && rem > 0.001) {
      if (cfg.mode === 'immediate') {
        for (const s of windowSlots) {
          if (rem <= 0.001) break;
          const a = allocs[s];
          if (redHpBlocked && !a.isHc) continue;
          const used = Math.min(rem, nominalKw * 0.5);
          a.charging = true;
          a.usedHp = !a.isHc;
          a.kwh = used;
          a.amps = cfg.hcAmps;
          rem -= used;
          if (a.isHc) hcKwh += used;
          else hpKwh += used;
        }
      } else {
        for (const s of windowSlots) {
          if (rem <= 0.001) break;
          const a = allocs[s];
          if (!a.isHc) continue;
          const used = Math.min(rem, nominalKw * 0.5);
          a.charging = true;
          a.kwh = used;
          a.amps = cfg.hcAmps;
          rem -= used;
          hcKwh += used;
        }
        if (cfg.mode === 'hc_deadline' && !redHpBlocked && rem > 0.001) {
          let firstHcPos = -1;
          let lastHcPos = -1;
          for (let p = 0; p < windowSlots.length; p += 1) {
            if (allocs[windowSlots[p]].isHc) {
              if (firstHcPos === -1) firstHcPos = p;
              lastHcPos = p;
            }
          }
          const hpOrder: number[] = [];
          if (lastHcPos !== -1) {
            for (let p = lastHcPos + 1; p < windowSlots.length; p += 1) {
              if (!allocs[windowSlots[p]].isHc) hpOrder.push(windowSlots[p]);
            }
            for (let p = firstHcPos - 1; p >= 0; p -= 1) {
              if (!allocs[windowSlots[p]].isHc) hpOrder.push(windowSlots[p]);
            }
            for (let p = firstHcPos + 1; p < lastHcPos; p += 1) {
              if (!allocs[windowSlots[p]].isHc) hpOrder.push(windowSlots[p]);
            }
          } else {
            for (const s of windowSlots) {
              if (!allocs[s].isHc) hpOrder.push(s);
            }
          }
          for (const s of hpOrder) {
            if (rem <= 0.001) break;
            const a = allocs[s];
            const used = Math.min(rem, nominalKw * 0.5);
            a.charging = true;
            a.usedHp = true;
            a.kwh = used;
            a.amps = cfg.hcAmps;
            rem -= used;
            hpKwh += used;
          }
        }
      }
    }

    const delivered = cfg.mode === 'paused' ? 0 : hcKwh + hpKwh;
    const shortfallKwh = Math.max(0, gridKwh - delivered);
    let firstSlot: string | null = null;
    let lastSlot: string | null = null;
    for (const s of windowSlots) {
      if (allocs[s].charging) {
        if (firstSlot === null) firstSlot = formatSlotTime(s);
        lastSlot = formatSlotTime((s + 1) % 48);
      }
    }
    const effectiveKw = cfg.mode === 'paused' ? 0 : nominalKw;
    const effectiveAmps = cfg.mode === 'paused' ? 0 : cfg.hcAmps;
    const durationMin = Math.round(effectiveKw > 0 ? (delivered / effectiveKw) * 60 : 0);
    const costPlanned = hcKwh * activePrices.hc + hpKwh * activePrices.hp;
    const costImmediateHp = delivered * activePrices.hp;
    const savings = delivered > 0 ? Math.max(0, costImmediateHp - costPlanned) : 0;
    const savingsPct = costImmediateHp > 0 ? (savings / costImmediateHp) * 100 : 0;
    const addedSoc = cfg.batteryKwh > 0 ? ((delivered * eff) / cfg.batteryKwh) * 100 : 0;
    const achievedSoc =
      cfg.mode === 'paused'
        ? cfg.currentSoc
        : Math.min(cfg.targetSoc, Math.round(cfg.currentSoc + addedSoc));
    return {
      batteryKwh,
      gridKwh: cfg.mode === 'paused' ? 0 : gridKwh,
      hcKw: effectiveKw,
      effectiveAmps,
      hcKwh,
      hpKwh,
      shortfallKwh,
      durationMin,
      costPlanned,
      costImmediateHp,
      savings,
      savingsPct,
      allocs,
      firstSlot,
      lastSlot,
      achievedSoc,
      effInfo,
    };
  };

  const activeCfg = getProfile(activeCharger);
  const activeSim = simulateOne(activeCfg, activeCharger.id);

  const includedChargers = chargers.filter((c) => effectiveSelectedIds.includes(c.id));
  const simRows = (includedChargers.length ? includedChargers : [activeCharger]).map((c) => {
    const cfg = getProfile(c);
    return { charger: c, cfg, sim: simulateOne(cfg, c.id) };
  });

  const isFleet = simRows.length > 1;
  const fleetGridKwh = simRows.reduce((s, r) => s + r.sim.gridKwh, 0);
  const fleetCost = simRows.reduce((s, r) => s + r.sim.costPlanned, 0);
  const fleetCostHp = simRows.reduce((s, r) => s + r.sim.costImmediateHp, 0);
  const fleetSavings = simRows.reduce((s, r) => s + r.sim.savings, 0);
  const fleetSavingsPct = fleetCostHp > 0 ? (fleetSavings / fleetCostHp) * 100 : 0;
  const fleetDurationMin = simRows.reduce((m, r) => Math.max(m, r.sim.durationMin), 0);

  const hcHours = config.hcSlots.filter(Boolean).length * 0.5;
  const windows = deriveWindows(config.hcSlots);

  const fmt = (n: number, d: number) =>
    n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

  const cardCls = darkTheme
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedCls = darkTheme ? 'text-slate-400' : 'text-slate-500';
  const segWrapCls = darkTheme ? 'bg-slate-800' : 'bg-slate-100';
  const inputCls = darkTheme
    ? 'bg-slate-950 border-slate-700 text-slate-100'
    : 'bg-white border-slate-300 text-slate-900';

  const presetValue =
    config.tariffMode === 'fixed'
      ? 'fixed'
      : config.tariffMode === 'tempo'
        ? 'edf_tempo'
        : config.presetId === 'edf_hc_nuit' || config.presetId === 'edf_hc_meridienne'
          ? config.presetId
          : 'custom';

  const applyPreset = (id: string) => {
    if (id === 'edf_hc_nuit') {
      onChangeConfig({
        presetId: 'edf_hc_nuit',
        tariffMode: 'tou',
        hcSlots: makeSlots([[44, 12]]),
        priceHc: 0.1696,
        priceHp: 0.2146,
      });
    } else if (id === 'edf_hc_meridienne') {
      onChangeConfig({
        presetId: 'edf_hc_meridienne',
        tariffMode: 'tou',
        hcSlots: makeSlots([
          [25, 29],
          [3, 15],
        ]),
        priceHc: 0.1696,
        priceHp: 0.2146,
      });
    } else if (id === 'edf_tempo') {
      onChangeConfig({
        presetId: 'edf_tempo',
        tariffMode: 'tempo',
        hcSlots: makeSlots([[44, 12]]),
      });
    } else if (id === 'fixed') {
      onChangeConfig({
        tariffMode: 'fixed',
      });
    } else {
      onChangeConfig({ presetId: 'custom' });
    }
  };

  const toggleSlot = (idx: number, val: boolean) => {
    const next = [...config.hcSlots];
    next[idx] = val;
    onChangeConfig({ hcSlots: next, presetId: 'custom' });
  };

  const payload = useMemo(
    () => buildOcppChargingProfilePayload(config, profilePurpose),
    [config, profilePurpose],
  );
  const payloadJson = useMemo(() => JSON.stringify(payload, null, 2), [payload]);

  const isPaused = activeCfg.mode === 'paused';
  const isImmediate = activeCfg.mode === 'immediate';
  const isDeadline = activeCfg.mode === 'hc_deadline';
  const modeHint = isPaused
    ? 'En pause (0 A) — réglages de charge figés'
    : isImmediate
      ? `Charge immédiate dès le branchement${
          activeSim.lastSlot ? ` · Fin estimée ${activeSim.lastSlot}` : ''
        }`
      : activeCfg.mode === 'hc_only'
        ? 'HC uniquement — secours HP désactivé'
        : 'HC prioritaires — secours HP prêt avant le départ';

  const effInfo = activeSim.effInfo;
  const effNote = manualEffOverride
    ? `Réglage manuel (${effInfo.efficiency} %) — cliquez sur « Auto » pour recalculer`
    : effInfo.count === 0
      ? '100 % par défaut (aucune session enregistrée)'
      : `Calculé sur ${effInfo.count} session${effInfo.count > 1 ? 's' : ''} (moy. ${fmt(effInfo.avgPowerKw, 1)} kW)`;

  const socNowPct = Math.max(0, Math.min(100, activeCfg.currentSoc));
  const socAddPct = Math.max(0, Math.min(100 - socNowPct, activeSim.achievedSoc - socNowPct));
  const socMissPct = Math.max(
    0,
    Math.min(100 - socNowPct - socAddPct, activeCfg.targetSoc - activeSim.achievedSoc),
  );

  const statusText =
    activeCfg.mode === 'paused'
      ? 'Charge en pause (0 A) · Aucune énergie délivrée'
      : activeSim.shortfallKwh >= 0.05
        ? `Manque ${fmt(activeSim.shortfallKwh, 1)} kWh avant ${activeCfg.departure}${
            redHpBlocked ? ' (HP Rouge bloquées)' : ''
          }`
        : activeSim.firstSlot
          ? `Cible atteinte · ${activeSim.firstSlot} → ${activeSim.lastSlot}${
              redHpBlocked ? ' · HP Rouge bloquées' : ''
            }`
          : 'Aucune charge nécessaire';

  return (
    <div
      className="space-y-4 select-none"
      onPointerUp={() => setDragVal(null)}
      onPointerLeave={() => setDragVal(null)}
    >
      {/* Header & Fleet Selector */}
      <div className={`border rounded-2xl p-5 space-y-3 select-text ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Simulateur de recharge</h2>
            <p className={`text-xs mt-0.5 ${mutedCls}`}>
              Estimez la durée et le coût de recharge sur une ou plusieurs bornes selon vos tarifs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={presetValue}
              onChange={(e) => applyPreset(e.target.value)}
              aria-label="Forfait tarifaire"
              className={`border rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${inputCls}`}
            >
              <option value="edf_hc_nuit">EDF HC Nuit (22h–06h)</option>
              <option value="edf_hc_meridienne">HC Méridiennes + Nuit</option>
              <option value="edf_tempo">EDF Tempo (22h–06h)</option>
              <option value="fixed">Tarif fixe</option>
              <option value="custom">Personnalisé</option>
            </select>
            {chargers.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedIds(chargers.map((c) => c.id))}
                  className={`border rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${inputCls}`}
                >
                  Tout le parc
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([activeCharger.id])}
                  className={`border rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${inputCls}`}
                >
                  Borne active
                </button>
              </>
            )}
          </div>
        </div>
        {chargers.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {chargers.map((c) => {
              const checked = effectiveSelectedIds.includes(c.id);
              return (
                <label
                  key={c.id}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 border rounded-lg text-xs font-medium cursor-pointer ${
                    checked
                      ? darkTheme
                        ? 'border-teal-500 bg-teal-950/30 text-teal-200'
                        : 'border-teal-600 bg-teal-50 text-teal-900'
                      : darkTheme
                        ? 'border-slate-700 bg-slate-800 text-slate-300'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds((prev) =>
                          prev.includes(c.id) ? prev : [...effectiveSelectedIds, c.id],
                        );
                      } else if (effectiveSelectedIds.length > 1) {
                        setSelectedIds(effectiveSelectedIds.filter((id) => id !== c.id));
                      }
                    }}
                    className="accent-teal-600"
                  />
                  <span>{c.name}</span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 select-text">
        <div className={`border rounded-xl p-4 ${cardCls}`}>
          <div className={`text-xs ${mutedCls}`}>
            Énergie à prélever{isFleet ? ` (${simRows.length})` : ''}
          </div>
          <div className="font-mono text-lg font-bold tabular-nums mt-1">
            {fmt(isFleet ? fleetGridKwh : activeSim.gridKwh, 1)}{' '}
            <span className={`text-xs font-normal ${mutedCls}`}>kWh</span>
          </div>
          <div className={`text-xs mt-0.5 ${mutedCls}`}>
            {isFleet
              ? 'Total du parc simulé'
              : isPaused
                ? '0 A · —'
                : `+${fmt(activeSim.batteryKwh, 1)} kWh (${activeCfg.currentSoc}% → ${activeSim.achievedSoc}%)`}
          </div>
        </div>
        <div className={`border rounded-xl p-4 ${cardCls}`}>
          <div className={`text-xs ${mutedCls}`}>Durée estimée</div>
          <div className="font-mono text-lg font-bold tabular-nums mt-1">
            {formatDuration(isFleet ? fleetDurationMin : activeSim.durationMin)}
          </div>
          <div className={`text-xs mt-0.5 ${mutedCls}`}>
            {fmt(activeSim.hcKw, 1)} kW ({activeSim.effectiveAmps} A ·{' '}
            {activeCfg.phases === 'tri' ? 'Tri' : 'Mono'})
          </div>
        </div>
        <div className={`border rounded-xl p-4 ${cardCls}`}>
          <div className={`text-xs ${mutedCls}`}>Coût estimé planifié</div>
          <div className="font-mono text-lg font-bold tabular-nums mt-1">
            {fmt(isFleet ? fleetCost : activeSim.costPlanned, 2)}{' '}
            <span className={`text-xs font-normal ${mutedCls}`}>{sym}</span>
          </div>
          <div className={`text-xs mt-0.5 ${mutedCls}`}>
            vs HP : {fmt(isFleet ? fleetCostHp : activeSim.costImmediateHp, 2)} {sym}
          </div>
        </div>
        <div className={`border rounded-xl p-4 ${cardCls}`}>
          <div className={`text-xs ${mutedCls}`}>Économie estimée</div>
          <div
            className={`font-mono text-lg font-bold tabular-nums mt-1 ${
              darkTheme ? 'text-teal-400' : 'text-teal-700'
            }`}
          >
            {fmt(isFleet ? fleetSavings : activeSim.savings, 2)}{' '}
            <span className={`text-xs font-normal ${mutedCls}`}>{sym}</span>
          </div>
          <div className={`text-xs mt-0.5 ${mutedCls}`}>
            {fmt(isFleet ? fleetSavingsPct : activeSim.savingsPct, 0)} % d’écart tarifaire
          </div>
        </div>
      </div>

      {/* Interactive 24h Timeline Card */}
      <div className={`border rounded-2xl p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 select-text">
          <div>
            <h3 className="text-sm font-semibold">
              Frise interactive 24 h (cliquer-glisser pour les HC)
            </h3>
            <p className={`text-xs mt-0.5 ${mutedCls}`}>
              {fmt(hcHours, 1)} h en Heures Creuses ·{' '}
              {windows.length ? windows.join(' · ') : 'Aucun créneau HC'}
            </p>
          </div>
          <div className={`inline-flex items-center gap-1 p-1 rounded-lg ${segWrapCls}`}>
            {(
              [
                ['tou', 'HP / HC'],
                ['tempo', 'EDF Tempo'],
                ['fixed', 'Fixe'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeConfig({ tariffMode: id })}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  tariffMode === id
                    ? darkTheme
                      ? 'bg-slate-950 text-white shadow-xs'
                      : 'bg-white text-slate-900 shadow-xs'
                    : mutedCls
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {tariffMode === 'tempo' && (
          <div
            className={`rounded-lg border px-3 py-2.5 flex flex-wrap items-center justify-between gap-3 select-text ${
              darkTheme ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs ${mutedCls}`}>Tempo (06h → 06h) :</span>
              {(
                [
                  ['blue', 'Bleu', 'bg-blue-600 border-blue-600 text-white'],
                  ['white', 'Blanc', 'bg-slate-700 border-slate-700 text-white'],
                  ['red', 'Rouge', 'bg-rose-600 border-rose-600 text-white'],
                ] as const
              ).map(([col, lbl, activeCls]) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => onChangeConfig({ tempoDefaultColor: col as TempoColor })}
                  className={`border rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    config.tempoDefaultColor === col ? activeCls : inputCls
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={config.tempoAllowRedHp}
                onChange={(e) => onChangeConfig({ tempoAllowRedHp: e.target.checked })}
                className="accent-rose-600"
              />
              <span>Autoriser HP les jours Rouges</span>
            </label>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 select-text">
          {(
            [
              ['hc_only', 'HC uniquement', 'Charge en HC uniquement'],
              ['hc_deadline', 'HC + départ assuré', 'Secours HP si besoin'],
              ['immediate', 'Immédiat', 'Dès le branchement'],
              ['paused', 'En pause (0 A)', 'Charge suspendue (0 A)'],
            ] as const
          ).map(([id, label, desc]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                const targetIds = effectiveSelectedIds.length
                  ? effectiveSelectedIds
                  : [activeCharger.id];
                if (targetIds.includes(activeCharger.id)) {
                  onChangeConfig({ defaultMode: id });
                }
                const extraTargets = targetIds.filter((tid) => tid !== activeCharger.id);
                if (extraTargets.length > 0) {
                  setExtraProfiles((prev) => {
                    const next = { ...prev };
                    for (const tid of extraTargets) {
                      const c = chargers.find((item) => item.id === tid);
                      if (c) {
                        next[tid] = { ...getProfile(c), mode: id };
                      }
                    }
                    return next;
                  });
                }
              }}
              className={`border rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                activeCfg.mode === id
                  ? darkTheme
                    ? 'border-teal-500 bg-teal-950/30'
                    : 'border-teal-600 bg-teal-50'
                  : darkTheme
                    ? 'border-slate-800 hover:border-slate-700'
                    : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-semibold">{label}</div>
              <div className={`text-[11px] mt-0.5 ${mutedCls}`}>{desc}</div>
            </button>
          ))}
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[660px] space-y-2">
            <div className={`text-xs ${mutedCls}`}>
              Tarif (cliquer ou glisser : vert = HC, gris = HP)
            </div>
            <div className="grid grid-cols-[repeat(48,minmax(0,1fr))] gap-0.5">
              {config.hcSlots.map((isHc, idx) => (
                <button
                  key={idx}
                  type="button"
                  title={`${formatSlotTime(idx)}–${formatSlotTime(idx + 1)}`}
                  onPointerDown={() => {
                    const next = !isHc;
                    setDragVal(next);
                    toggleSlot(idx, next);
                  }}
                  onPointerEnter={() => {
                    if (dragVal !== null) toggleSlot(idx, dragVal);
                  }}
                  className={`h-7 rounded-xs cursor-pointer transition-colors ${
                    isHc
                      ? 'bg-teal-600 hover:bg-teal-700'
                      : redHpBlocked
                        ? 'bg-rose-200 hover:bg-rose-300'
                        : darkTheme
                          ? 'bg-slate-700 hover:bg-slate-600'
                          : 'bg-slate-200 hover:bg-slate-300'
                  }`}
                />
              ))}
            </div>
            {simRows.map(({ charger, cfg, sim }) => (
              <div key={charger.id} className="space-y-1">
                <div className={`text-xs ${mutedCls}`}>
                  {charger.name} ({cfg.plugIn} → {cfg.departure} · {cfg.currentSoc}% →{' '}
                  {cfg.targetSoc}%)
                </div>
                <div className="grid grid-cols-[repeat(48,minmax(0,1fr))] gap-0.5">
                  {sim.allocs.map((a) => {
                    const bg = a.charging
                      ? a.usedHp
                        ? 'bg-amber-500'
                        : 'bg-teal-800'
                      : a.inWindow && !a.isHc && redHpBlocked
                        ? 'bg-rose-100'
                        : a.inWindow
                          ? darkTheme
                            ? 'bg-slate-700'
                            : 'bg-slate-200'
                          : darkTheme
                            ? 'bg-slate-800'
                            : 'bg-slate-100';
                    return (
                      <div
                        key={a.idx}
                        title={`${formatSlotTime(a.idx)} : ${
                          a.charging ? `${a.amps} A · ${fmt(a.kwh, 2)} kWh` : '0 A'
                        }`}
                        className={`h-5 rounded-xs ${bg}`}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
            <div className={`flex justify-between text-[11px] font-mono ${mutedCls}`}>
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

        <div
          className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs select-text ${
            darkTheme ? 'border-slate-800' : 'border-slate-100'
          }`}
        >
          <div className={`flex flex-wrap items-center gap-4 ${mutedCls}`}>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-teal-600" />
              HC
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-teal-800" />
              Charge HC ({fmt(activeSim.hcKwh, 1)} kWh)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
              Secours HP ({fmt(activeSim.hpKwh, 1)} kWh)
            </span>
            {redHpBlocked && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-200" />
                HP Rouge bloquées
              </span>
            )}
          </div>
          <span
            className={`font-semibold ${
              isPaused
                ? mutedCls
                : activeSim.shortfallKwh >= 0.05
                  ? redHpBlocked
                    ? 'text-rose-600'
                    : 'text-amber-600'
                  : darkTheme
                    ? 'text-teal-400'
                    : 'text-teal-700'
            }`}
          >
            {statusText}
          </span>
        </div>
      </div>

      {/* Multi-charger Summary Table */}
      {isFleet && (
        <div className={`border rounded-2xl overflow-hidden select-text ${cardCls}`}>
          <div
            className={`px-5 py-3.5 border-b flex items-center justify-between ${
              darkTheme ? 'border-slate-800' : 'border-slate-100'
            }`}
          >
            <h3 className="text-sm font-semibold">Simulation multi-bornes</h3>
            <span className={`text-xs ${mutedCls}`}>{simRows.length}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr
                  className={`border-b text-left ${
                    darkTheme
                      ? 'border-slate-800 text-slate-400'
                      : 'border-slate-100 text-slate-500'
                  }`}
                >
                  <th className="px-4 py-2.5 font-medium">Borne</th>
                  <th className="px-4 py-2.5 font-medium">Puissance</th>
                  <th className="px-4 py-2.5 font-medium">Batterie</th>
                  <th className="px-4 py-2.5 font-medium text-right">Durée</th>
                  <th className="px-4 py-2.5 font-medium text-right">HC / HP</th>
                  <th className="px-4 py-2.5 font-medium text-right">Coût</th>
                  <th className="px-4 py-2.5 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody
                className={`divide-y ${darkTheme ? 'divide-slate-800' : 'divide-slate-100'}`}
              >
                {simRows.map(({ charger, cfg, sim }) => {
                  const ok = cfg.mode === 'paused' || sim.shortfallKwh < 0.05;
                  return (
                    <tr key={charger.id}>
                      <td className="px-4 py-2.5 font-semibold whitespace-nowrap">
                        {charger.name}
                      </td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                        {fmt(sim.hcKw, 1)} kW ({sim.effectiveAmps} A)
                      </td>
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap">
                        {cfg.currentSoc}% → {cfg.targetSoc}%
                      </td>
                      <td className="px-4 py-2.5 font-mono text-right whitespace-nowrap">
                        {formatDuration(sim.durationMin)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-right whitespace-nowrap">
                        {fmt(sim.hcKwh, 1)} / {fmt(sim.hpKwh, 1)} kWh
                      </td>
                      <td className="px-4 py-2.5 font-mono text-right whitespace-nowrap">
                        {fmt(sim.costPlanned, 2)} {sym}
                      </td>
                      <td
                        className={`px-4 py-2.5 font-medium whitespace-nowrap ${
                          ok
                            ? darkTheme
                              ? 'text-teal-400'
                              : 'text-teal-700'
                            : 'text-amber-600'
                        }`}
                      >
                        {ok ? 'Cible atteinte' : `-${fmt(sim.shortfallKwh, 1)} kWh`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bottom 7/12 + 5/12 Grid: Vehicle & Charger + Simulated Tariffs */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 select-text">
        <div className={`md:col-span-7 border rounded-2xl p-5 space-y-3 ${cardCls}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Véhicule &amp; borne</h3>
            <span className={`text-xs ${mutedCls}`}>{activeCharger.name}</span>
          </div>
          <div
            className={`text-xs font-semibold ${
              isPaused ? 'text-amber-600' : darkTheme ? 'text-teal-400' : 'text-teal-700'
            }`}
          >
            {modeHint}
          </div>
          <div className="space-y-3 text-xs">
            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                darkTheme ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex justify-between">
                <span className={mutedCls}>Niveau atteint</span>
                <span className="font-mono tabular-nums">
                  {activeCfg.currentSoc} % → {activeSim.achievedSoc} %
                  {activeSim.achievedSoc < activeCfg.targetSoc
                    ? ` (cible ${activeCfg.targetSoc} %)`
                    : ''}
                </span>
              </div>
              <div
                className={`h-2 rounded-full overflow-hidden flex ${
                  darkTheme ? 'bg-slate-800' : 'bg-slate-200'
                }`}
              >
                <div
                  className="bg-slate-400/70 h-full transition-all"
                  style={{ width: `${socNowPct}%` }}
                />
                <div
                  className="bg-teal-600 h-full transition-all"
                  style={{ width: `${socAddPct}%` }}
                />
                <div
                  className="bg-amber-500/70 h-full transition-all"
                  style={{ width: `${socMissPct}%` }}
                />
              </div>
            </div>

            <label className={`block space-y-1 ${isPaused ? 'opacity-50' : ''}`}>
              <div className="flex justify-between">
                <span className={mutedCls}>Capacité batterie</span>
                <span className="font-mono tabular-nums">{activeCfg.batteryKwh} kWh</span>
              </div>
              <input
                type="range"
                min={20}
                max={120}
                step={2}
                disabled={isPaused}
                value={activeCfg.batteryKwh}
                onChange={(e) => updateActiveProfile({ batteryKwh: Number(e.target.value) })}
                className="w-full accent-teal-600 cursor-pointer disabled:cursor-not-allowed"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className={`block space-y-1 ${isPaused ? 'opacity-50' : ''}`}>
                <div className="flex justify-between">
                  <span className={mutedCls}>Batterie actuelle</span>
                  <span className="font-mono tabular-nums">{activeCfg.currentSoc} %</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={99}
                  step={1}
                  disabled={isPaused}
                  value={activeCfg.currentSoc}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    updateActiveProfile({
                      currentSoc: next,
                      targetSoc: Math.max(next, activeCfg.targetSoc),
                    });
                  }}
                  className="w-full accent-teal-600 cursor-pointer disabled:cursor-not-allowed"
                />
              </label>
              <label className={`block space-y-1 ${isPaused ? 'opacity-50' : ''}`}>
                <div className="flex justify-between">
                  <span className={mutedCls}>Batterie cible</span>
                  <span className="font-mono tabular-nums">{activeCfg.targetSoc} %</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={100}
                  step={1}
                  disabled={isPaused}
                  value={activeCfg.targetSoc}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    updateActiveProfile({
                      targetSoc: next,
                      currentSoc: Math.min(next, activeCfg.currentSoc),
                    });
                  }}
                  className="w-full accent-teal-600 cursor-pointer disabled:cursor-not-allowed"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className={`block space-y-1 ${isPaused ? 'opacity-50' : ''}`}>
                <span className={mutedCls}>Branchement</span>
                <input
                  type="time"
                  disabled={isPaused}
                  value={activeCfg.plugIn}
                  onChange={(e) => updateActiveProfile({ plugIn: e.target.value })}
                  className={`w-full border rounded-lg px-2 py-1.5 font-mono disabled:cursor-not-allowed ${inputCls}`}
                />
              </label>
              <label className={`block space-y-1 ${isPaused || isImmediate ? 'opacity-50' : ''}`}>
                <span className={mutedCls}>
                  Départ
                  {isImmediate ? ' (optionnel)' : isDeadline ? ' (assuré)' : ''}
                </span>
                <input
                  type="time"
                  disabled={isPaused || isImmediate}
                  value={activeCfg.departure}
                  onChange={(e) => updateActiveProfile({ departure: e.target.value })}
                  className={`w-full border rounded-lg px-2 py-1.5 font-mono disabled:cursor-not-allowed ${inputCls} ${
                    isDeadline ? 'border-teal-600 ring-1 ring-teal-600/25' : ''
                  }`}
                />
              </label>
              <label className={`block space-y-1 ${isPaused ? 'opacity-50' : ''}`}>
                <span className={mutedCls}>Installation</span>
                <select
                  disabled={isPaused}
                  value={activeCfg.phases}
                  onChange={(e) =>
                    updateActiveProfile({ phases: e.target.value as 'mono' | 'tri' })
                  }
                  className={`w-full border rounded-lg px-2 py-1.5 disabled:cursor-not-allowed ${inputCls}`}
                >
                  <option value="mono">Mono</option>
                  <option value="tri">Tri</option>
                </select>
              </label>
              <label className={`block space-y-1 ${isPaused ? 'opacity-50' : ''}`}>
                <span className={mutedCls}>Tension (V)</span>
                <input
                  type="number"
                  min={110}
                  max={260}
                  disabled={isPaused}
                  value={activeCfg.voltage}
                  onChange={(e) =>
                    updateActiveProfile({
                      voltage: Math.max(110, Math.min(260, Number(e.target.value) || 230)),
                    })
                  }
                  className={`w-full border rounded-lg px-2 py-1.5 font-mono disabled:cursor-not-allowed ${inputCls}`}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className={`block space-y-1 ${isPaused ? 'opacity-50' : ''}`}>
                <div className="flex justify-between">
                  <span className={mutedCls}>Intensité HC</span>
                  <span className="font-mono tabular-nums">{activeCfg.hcAmps} A</span>
                </div>
                <input
                  type="range"
                  min={config.minAmps}
                  max={config.maxAmps}
                  step={1}
                  disabled={isPaused}
                  value={activeCfg.hcAmps}
                  onChange={(e) => updateActiveProfile({ hcAmps: Number(e.target.value) })}
                  className="w-full accent-teal-600 cursor-pointer disabled:cursor-not-allowed"
                />
              </label>
              <label className={`block space-y-1 ${isPaused ? 'opacity-50' : ''}`}>
                <div className="flex justify-between">
                  <span className={mutedCls}>Intensité secours HP</span>
                  <span className="font-mono tabular-nums">{activeCfg.hpAmps} A</span>
                </div>
                <input
                  type="range"
                  min={config.minAmps}
                  max={config.maxAmps}
                  step={1}
                  disabled={isPaused}
                  value={activeCfg.hpAmps}
                  onChange={(e) => updateActiveProfile({ hpAmps: Number(e.target.value) })}
                  className="w-full accent-amber-600 cursor-pointer disabled:cursor-not-allowed"
                />
              </label>
            </div>

            <div
              className={`rounded-xl border p-3 space-y-2 ${
                darkTheme ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className={mutedCls}>Rendement</span>
                <div className="flex items-center gap-2">
                  {manualEffOverride && (
                    <button
                      type="button"
                      onClick={() => {
                        setManualEffOverride(false);
                        const auto = estimateEfficiency(sessions, activeCharger.id, 100);
                        onChangeConfig({ chargingEfficiency: Number((auto.efficiency / 100).toFixed(2)) });
                      }}
                      className="text-[11px] font-medium text-teal-700 hover:underline cursor-pointer"
                    >
                      Auto
                    </button>
                  )}
                  <span className="font-mono font-semibold tabular-nums">{effInfo.efficiency} %</span>
                </div>
              </div>
              <input
                type="range"
                min={70}
                max={100}
                step={1}
                disabled={isPaused}
                value={effInfo.efficiency}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  setManualEffOverride(true);
                  onChangeConfig({ chargingEfficiency: Number((pct / 100).toFixed(2)) });
                }}
                className="w-full accent-teal-700 cursor-pointer disabled:cursor-not-allowed"
              />
              <div className={`text-[11px] ${mutedCls}`}>{effNote}</div>
            </div>
          </div>
        </div>

        <div className={`md:col-span-5 border rounded-2xl p-5 space-y-3 ${cardCls}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Tarifs simulés</h3>
            <span className={`font-mono text-xs ${mutedCls}`}>
              {fmt(activePrices.hc, 4)} / {fmt(activePrices.hp, 4)} {sym}
            </span>
          </div>
          {tariffMode === 'fixed' ? (
            <label className="block space-y-1 text-xs">
              <span className={mutedCls}>Prix fixe ({sym}/kWh)</span>
              <input
                type="number"
                step={0.0001}
                min={0}
                value={config.priceFixed}
                onChange={(e) =>
                  onChangeConfig({ priceFixed: Math.max(0, Number(e.target.value) || 0) })
                }
                className={`w-full border rounded-lg px-2.5 py-1.5 font-mono ${inputCls}`}
              />
            </label>
          ) : tariffMode === 'tempo' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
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
                    <span className={mutedCls}>{label}</span>
                    <input
                      type="number"
                      step={0.0001}
                      min={0}
                      value={config[key]}
                      onChange={(e) =>
                        onChangeConfig({
                          [key]: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className={`w-full border rounded-lg px-2 py-1.5 font-mono ${inputCls}`}
                    />
                  </label>
                ))}
              </div>
              <p className={`text-[11px] ${mutedCls}`}>
                Cycle EDF Tempo <strong>06:00 → 06:00</strong> (couleur persistée dans{' '}
                <code className="font-mono">.storage/{config.integrationDomain}.tempo_colors</code>).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="block space-y-1">
                <span className={mutedCls}>Prix HC ({sym}/kWh)</span>
                <input
                  type="number"
                  step={0.0001}
                  min={0}
                  value={config.priceHc}
                  onChange={(e) =>
                    onChangeConfig({ priceHc: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className={`w-full border rounded-lg px-2.5 py-1.5 font-mono ${inputCls}`}
                />
              </label>
              <label className="block space-y-1">
                <span className={mutedCls}>Prix HP ({sym}/kWh)</span>
                <input
                  type="number"
                  step={0.0001}
                  min={0}
                  value={config.priceHp}
                  onChange={(e) =>
                    onChangeConfig({ priceHp: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className={`w-full border rounded-lg px-2.5 py-1.5 font-mono ${inputCls}`}
                />
              </label>
            </div>
          )}

          {/* OCPP 1.6 payload preview kept handy inside the planner */}
          <div className="pt-3 border-t border-slate-200/60 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">Payload OCPP 1.6</span>
              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded-md bg-slate-800 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setProfilePurpose('TxDefaultProfile')}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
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
                    className={`px-2 py-0.5 rounded cursor-pointer ${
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
                  className="!bg-slate-800 !border-slate-700 !text-slate-200 hover:!bg-slate-700 !px-2 !py-1 !text-[11px]"
                />
              </div>
            </div>
            <pre className="rounded-xl bg-slate-950 border border-slate-800 p-3 text-[11px] font-mono text-teal-100 overflow-x-auto max-h-[210px] leading-relaxed">
              {payloadJson}
            </pre>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>startPeriod (s), limit (A)</span>
              <button
                type="button"
                onClick={() => (onOpenOverview ? onOpenOverview() : onNavigate('dashboard-preview'))}
                className="text-teal-700 hover:text-teal-800 font-medium cursor-pointer"
              >
                Aperçu dashboard →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
