import { DazeIntegrationConfig, SimulationResult, SlotAllocation, TariffWindow } from '../types/config';

export function formatSlotTime(slotIndex: number): string {
  const normalized = ((slotIndex % 48) + 48) % 48;
  const totalMinutes = normalized * 30;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

export function timeToSlotIndex(time: string): number {
  const [hStr, mStr] = time.split(':');
  const h = Number.parseInt(hStr ?? '0', 10);
  const m = Number.parseInt(mStr ?? '0', 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return Math.floor((h * 60 + m) / 30) % 48;
}

export function ampsToKw(amps: number, voltage: number, phases: 'mono' | 'tri'): number {
  const factor = phases === 'tri' ? 3 : 1;
  return (amps * voltage * factor) / 1000;
}

export function deriveTariffWindows(slots: boolean[]): TariffWindow[] {
  const windows: TariffWindow[] = [];
  if (slots.every(Boolean)) {
    return [{ id: 'hc-full', label: 'HC 24h/24', start: '00:00', end: '00:00' }];
  }
  if (slots.every((v) => !v)) {
    return [];
  }

  let idx = 0;
  while (idx < 48 && slots[idx]) {
    idx += 1;
  }

  let count = 0;
  let visited = 0;
  while (visited < 48) {
    const pos = (idx + visited) % 48;
    if (slots[pos]) {
      const start = pos;
      let len = 0;
      while (visited < 48 && slots[(idx + visited) % 48]) {
        len += 1;
        visited += 1;
      }
      const end = (start + len) % 48;
      count += 1;
      windows.push({
        id: `hc-${count}`,
        label: `Créneau HC ${count}`,
        start: formatSlotTime(start),
        end: formatSlotTime(end),
      });
    } else {
      visited += 1;
    }
  }
  return windows;
}

export function getActiveTempoRates(config: DazeIntegrationConfig): { priceHc: number; priceHp: number } {
  if (config.tempoDefaultColor === 'red') {
    return { priceHc: config.tempoRedHc, priceHp: config.tempoRedHp };
  }
  if (config.tempoDefaultColor === 'white') {
    return { priceHc: config.tempoWhiteHc, priceHp: config.tempoWhiteHp };
  }
  return { priceHc: config.tempoBlueHc, priceHp: config.tempoBlueHp };
}

export function simulateChargingPlan(config: DazeIntegrationConfig): SimulationResult {
  const isTempoMode = config.tariffMode === 'tempo';
  const redHpBlocked =
    isTempoMode && config.tempoDefaultColor === 'red' && !config.tempoAllowRedHp;
  const activePrices = isTempoMode
    ? getActiveTempoRates(config)
    : config.tariffMode === 'fixed'
      ? { priceHc: config.priceFixed, priceHp: config.priceFixed }
      : { priceHc: config.priceHc, priceHp: config.priceHp };

  const socDelta = Math.max(0, config.targetSoc - config.currentSoc);
  const energyNeededBatteryKwh = (config.batteryCapacityKwh * socDelta) / 100;
  const energyNeededGridKwh = config.chargingEfficiency > 0
    ? energyNeededBatteryKwh / config.chargingEfficiency
    : energyNeededBatteryKwh;

  const hcPowerKw = ampsToKw(config.hcAmps, config.voltage, config.phases);
  const hpPowerKw = ampsToKw(config.hpFallbackAmps, config.voltage, config.phases);

  const plugInSlot = timeToSlotIndex(config.plugInTime);
  const departureSlot = timeToSlotIndex(config.departureTime);

  // Ordered sequence of slots from plug-in until departure
  const orderedWindow: number[] = [];
  let cursor = plugInSlot;
  if (plugInSlot === departureSlot) {
    for (let i = 0; i < 48; i += 1) {
      orderedWindow.push((plugInSlot + i) % 48);
    }
  } else {
    while (cursor !== departureSlot && orderedWindow.length < 48) {
      orderedWindow.push(cursor);
      cursor = (cursor + 1) % 48;
    }
  }

  const inWindowSet = new Set(orderedWindow);

  const slotMap = new Map<number, SlotAllocation>();
  for (let i = 0; i < 48; i += 1) {
    slotMap.set(i, {
      slotIndex: i,
      timeLabel: formatSlotTime(i),
      isHc: Boolean(config.hcSlots[i]),
      inWindow: inWindowSet.has(i),
      charging: false,
      usedFallbackHp: false,
      energyKwh: 0,
      powerKw: 0,
      amps: 0,
    });
  }

  let remainingKwh = energyNeededGridKwh;
  let hcEnergyKwh = 0;
  let hpEnergyKwh = 0;

  if (config.defaultMode !== 'paused' && remainingKwh > 0.001) {
    if (config.defaultMode === 'immediate') {
      // Fill from plug-in time onwards immediately (except blocked Tempo Red HP)
      for (const s of orderedWindow) {
        if (remainingKwh <= 0.001) break;
        const alloc = slotMap.get(s)!;
        if (redHpBlocked && !alloc.isHc) continue;
        const pKw = alloc.isHc ? hcPowerKw : hpPowerKw;
        const maxSlotKwh = pKw * 0.5;
        const used = Math.min(remainingKwh, maxSlotKwh);
        alloc.charging = true;
        alloc.usedFallbackHp = !alloc.isHc;
        alloc.energyKwh = used;
        alloc.powerKw = used * 2;
        alloc.amps = alloc.isHc ? config.hcAmps : config.hpFallbackAmps;
        remainingKwh -= used;
        if (alloc.isHc) hcEnergyKwh += used;
        else hpEnergyKwh += used;
      }
    } else {
      // Phase 1: fill all HC slots inside window first
      for (const s of orderedWindow) {
        if (remainingKwh <= 0.001) break;
        const alloc = slotMap.get(s)!;
        if (!alloc.isHc) continue;
        const maxSlotKwh = hcPowerKw * 0.5;
        const used = Math.min(remainingKwh, maxSlotKwh);
        alloc.charging = true;
        alloc.energyKwh = used;
        alloc.powerKw = used * 2;
        alloc.amps = config.hcAmps;
        remainingKwh -= used;
        hcEnergyKwh += used;
      }

      // Phase 2: if hc_deadline and energy remains, backfill HP slots unless Tempo Red HP is blocked
      if (config.defaultMode === 'hc_deadline' && !redHpBlocked && remainingKwh > 0.001) {
        const reversedHp = [...orderedWindow].reverse().filter((s) => !slotMap.get(s)!.isHc);
        for (const s of reversedHp) {
          if (remainingKwh <= 0.001) break;
          const alloc = slotMap.get(s)!;
          const maxSlotKwh = hpPowerKw * 0.5;
          const used = Math.min(remainingKwh, maxSlotKwh);
          alloc.charging = true;
          alloc.usedFallbackHp = true;
          alloc.energyKwh = used;
          alloc.powerKw = used * 2;
          alloc.amps = config.hpFallbackAmps;
          remainingKwh -= used;
          hpEnergyKwh += used;
        }
      }
    }
  }

  const slotAllocations = Array.from({ length: 48 }, (_, i) => slotMap.get(i)!);
  let metricHcEnergy = hcEnergyKwh;
  let metricHpEnergy = hpEnergyKwh;

  // When paused, the timeline shows 0 A (suspended), while KPIs still estimate the session on HC
  if (config.defaultMode === 'paused' && energyNeededGridKwh > 0.001) {
    let simRem = energyNeededGridKwh;
    let simHc = 0;
    for (const s of orderedWindow) {
      if (simRem <= 0.001) break;
      const alloc = slotMap.get(s)!;
      if (!alloc.isHc) continue;
      const used = Math.min(simRem, hcPowerKw * 0.5);
      simRem -= used;
      simHc += used;
    }
    metricHcEnergy = simHc;
    metricHpEnergy = 0;
  }

  const totalDelivered = config.defaultMode === 'paused' ? 0 : hcEnergyKwh + hpEnergyKwh;
  const shortfallKwh = Math.max(0, energyNeededGridKwh - totalDelivered);

  let firstChargeSlot: string | null = null;
  let lastChargeSlot: string | null = null;
  let chargingSlotCount = 0;
  for (const s of orderedWindow) {
    const a = slotMap.get(s)!;
    if (a.charging) {
      chargingSlotCount += 1;
      if (firstChargeSlot === null) firstChargeSlot = a.timeLabel;
      lastChargeSlot = formatSlotTime((a.slotIndex + 1) % 48);
    }
  }

  const totalDurationMinutes = hcPowerKw > 0
    ? Math.round((metricHcEnergy / hcPowerKw + (hpPowerKw > 0 ? metricHpEnergy / hpPowerKw : 0)) * 60)
    : 0;

  const metricDelivered = metricHcEnergy + metricHpEnergy;
  const estimatedCostPlanned =
    metricHcEnergy * activePrices.priceHc + metricHpEnergy * activePrices.priceHp;
  const estimatedCostImmediateHp = metricDelivered * activePrices.priceHp;
  const savingsEur = metricDelivered > 0
    ? Math.max(0, estimatedCostImmediateHp - estimatedCostPlanned)
    : 0;
  const savingsPercent = estimatedCostImmediateHp > 0
    ? (savingsEur / estimatedCostImmediateHp) * 100
    : 0;

  return {
    energyNeededBatteryKwh,
    energyNeededGridKwh,
    hcPowerKw,
    hpPowerKw,
    totalDurationMinutes,
    hcEnergyKwh,
    hpEnergyKwh,
    shortfallKwh,
    targetReached: shortfallKwh < 0.05 && chargingSlotCount >= 0,
    redHpBlocked,
    estimatedCostPlanned,
    estimatedCostImmediateHp,
    savingsEur,
    savingsPercent,
    slotAllocations,
    derivedWindows: deriveTariffWindows(config.hcSlots),
    firstChargeSlot,
    lastChargeSlot,
  };
}

export function buildOcppChargingProfilePayload(
  config: DazeIntegrationConfig,
  purpose: 'TxDefaultProfile' | 'TxProfile' = 'TxDefaultProfile',
) {
  // Build recurring daily 24h schedule starting at 00:00 local (startPeriod in seconds)
  const periods: Array<{ startPeriod: number; limit: number; numberPhases?: number }> = [];
  let prevLimit: number | null = null;

  const redHpBlocked =
    config.tariffMode === 'tempo' &&
    config.tempoDefaultColor === 'red' &&
    !config.tempoAllowRedHp;

  for (let i = 0; i < 48; i += 1) {
    const isHc = Boolean(config.hcSlots[i]);
    const limit = isHc
      ? config.hcAmps
      : config.defaultMode === 'immediate' && !redHpBlocked
        ? config.hpFallbackAmps
        : 0;
    if (limit !== prevLimit) {
      periods.push({
        startPeriod: i * 1800,
        limit,
        numberPhases: config.phases === 'tri' ? 3 : 1,
      });
      prevLimit = limit;
    }
  }

  const profile: Record<string, unknown> = {
    chargingProfileId: purpose === 'TxProfile' ? 2 : 1,
    stackLevel: purpose === 'TxProfile' ? 2 : 1,
    chargingProfilePurpose: purpose,
    chargingProfileKind: purpose === 'TxDefaultProfile' ? 'Recurring' : 'Relative',
    ...(purpose === 'TxDefaultProfile' ? { recurrencyKind: 'Daily' } : {}),
    chargingSchedule: {
      duration: 86400,
      chargingRateUnit: 'A',
      minChargingRate: config.minAmps,
      chargingSchedulePeriod: periods,
    },
  };

  return {
    action: 'ocpp.set_charge_rate',
    data: {
      devid: config.cpid,
      conn_id: purpose === 'TxDefaultProfile' ? 0 : config.connectorId,
      custom_profile: profile,
    },
  };
}

export function formatDurationFr(minutes: number): string {
  if (minutes <= 0) return '0 min';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m.toString().padStart(2, '0')}`;
}
