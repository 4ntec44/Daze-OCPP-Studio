/* Panneau latéral Home Assistant 4 onglets : daze-hc-planner-panel (Aperçu, Historiques, Planificateur, Diagnostiques) */
const DAZE_PANEL_I18N = {
  fr: {
    overview: "Aperçu",
    history: "Historiques",
    planner: "Planificateur",
    diagnostics: "Diagnostiques",
    refresh: "Actualiser",
    session: "Session",
    target: "Consigne",
    savings: "Économie",
    start: "Démarrer",
    resume: "Reprendre",
    pauseHc: "Pause HC",
    stop: "Arrêter",
    clearProfile: "Purger profil OCPP",
    powerCurve: "Courbe de puissance (30 min)",
    current: "actuel",
    phase: "Phase",
    active: "Active",
    notWired: "Non câblé",
    nextHc: "Prochaine HC",
    tariff: "Tarif",
    empty: "Aucune borne Daze OCPP configurée.",
    waiting: "En attente",
    daysSuffix: "j",
    filterPlaceholder: "Filtrer (date, HC/HP)…",
    sessionsCount: "Sessions",
    totalEnergy: "Énergie totale",
    estimatedCost: "Coût estimé",
    noSessions: "Aucune session enregistrée sur cette période dans recorder.",
    date: "Date",
    window: "Plage horaire",
    mode: "Mode",
    duration: "Durée",
    energy: "Énergie",
    plannerTitle: "Planificateur Heures Creuses",
    plannerDesc: "Cliquez sur les créneaux de 30 min (vert = Heures Creuses) ou ajustez les horaires ci-dessous, puis enregistrez dans Home Assistant.",
    hc1: "Plage HC 1 (principale)",
    hc2: "Plage HC 2 (optionnelle)",
    departure: "Heure de départ",
    chargeMode: "Mode de charge",
    hcAmps: "Courant HC (A)",
    hpAmps: "Courant secours HP (A)",
    targetKwh: "Énergie cible (kWh)",
    enabled: "Planificateur actif",
    allowHp: "Autoriser complément HP avant départ",
    save: "Enregistrer dans Home Assistant",
    saved: "Planification enregistrée et appliquée.",
    pushDaily: "Envoyer TxDefaultProfile 24h",
    pushed: "Profil quotidien TxDefaultProfile envoyé à la borne.",
    diagTitle: "Diagnostiques OCPP",
    diagEntities: "Entités lbbrhzn/ocpp observées",
    diagConfig: "Paramètres de pilotage",
    forceRefresh: "Réévaluer maintenant",
    modes: { hc_only: "HC uniquement", hc_deadline: "HC + départ assuré", immediate: "Immédiate", paused: "Arrêt" },
    errAction: "Action refusée ou erreur WebSocket.",
    offPeakHours: "heures HC / 24h",
    maxPower: "Puissance max",
    estSavingsDay: "Économie / charge cible",
  },
  en: {
    overview: "Overview",
    history: "History",
    planner: "Planner",
    diagnostics: "Diagnostics",
    refresh: "Refresh",
    session: "Session",
    target: "Setpoint",
    savings: "Savings",
    start: "Start",
    resume: "Resume",
    pauseHc: "Pause off-peak",
    stop: "Stop",
    clearProfile: "Clear OCPP profile",
    powerCurve: "Power curve (30 min)",
    current: "current",
    phase: "Phase",
    active: "Active",
    notWired: "Not wired",
    nextHc: "Next off-peak",
    tariff: "Rate",
    empty: "No Daze OCPP charger configured.",
    waiting: "Idle",
    daysSuffix: "d",
    filterPlaceholder: "Filter (date, mode)…",
    sessionsCount: "Sessions",
    totalEnergy: "Total energy",
    estimatedCost: "Estimated cost",
    noSessions: "No completed sessions recorded for this period.",
    date: "Date",
    window: "Time window",
    mode: "Mode",
    duration: "Duration",
    energy: "Energy",
    plannerTitle: "Off-peak Planner",
    plannerDesc: "Click 30-min slots (teal = off-peak) or edit the times below, then save to Home Assistant.",
    hc1: "Off-peak window 1 (main)",
    hc2: "Off-peak window 2 (optional)",
    departure: "Departure time",
    chargeMode: "Charge mode",
    hcAmps: "Off-peak current (A)",
    hpAmps: "Peak fallback (A)",
    targetKwh: "Target energy (kWh)",
    enabled: "Scheduler enabled",
    allowHp: "Allow peak fallback before departure",
    save: "Save to Home Assistant",
    saved: "Schedule saved and applied.",
    pushDaily: "Send 24h TxDefaultProfile",
    pushed: "Daily TxDefaultProfile sent to charger.",
    diagTitle: "OCPP Diagnostics",
    diagEntities: "Observed lbbrhzn/ocpp entities",
    diagConfig: "Control parameters",
    forceRefresh: "Re-evaluate now",
    modes: { hc_only: "Off-peak only", hc_deadline: "Off-peak + deadline", immediate: "Immediate", paused: "Paused" },
    errAction: "Action denied or WebSocket error.",
    offPeakHours: "off-peak h / 24h",
    maxPower: "Max power",
    estSavingsDay: "Savings / target charge",
  },
  es: {
    overview: "Resumen", history: "Historial", planner: "Planificador", diagnostics: "Diagnósticos",
    refresh: "Actualizar", session: "Sesión", target: "Consigna", savings: "Ahorro",
    start: "Iniciar", resume: "Reanudar", pauseHc: "Pausa valle", stop: "Detener", clearProfile: "Limpiar perfil OCPP",
    powerCurve: "Curva de potencia (30 min)", current: "actual", phase: "Fase", active: "Activa", notWired: "Sin cable",
    nextHc: "Próximo valle", tariff: "Tarifa", empty: "No hay cargador Daze OCPP configurado.", waiting: "En espera",
    daysSuffix: "d", filterPlaceholder: "Filtrar…", sessionsCount: "Sesiones", totalEnergy: "Energía total", estimatedCost: "Coste est.",
    noSessions: "No hay sesiones registradas en este periodo.", date: "Fecha", window: "Franja", mode: "Modo", duration: "Duración", energy: "Energía",
    plannerTitle: "Planificador Horas Valle", plannerDesc: "Pulse los bloques de 30 min o edite los horarios y guarde en Home Assistant.",
    hc1: "Franja valle 1", hc2: "Franja valle 2 (opcional)", departure: "Hora de salida", chargeMode: "Modo de carga",
    hcAmps: "Corriente valle (A)", hpAmps: "Respaldo punta (A)", targetKwh: "Energía objetivo (kWh)", enabled: "Planificador activo",
    allowHp: "Permitir punta antes de salir", save: "Guardar en Home Assistant", saved: "Planificación guardada.",
    pushDaily: "Enviar TxDefaultProfile 24h", pushed: "Perfil diario enviado.", diagTitle: "Diagnósticos OCPP",
    diagEntities: "Entidades lbbrhzn/ocpp", diagConfig: "Parámetros", forceRefresh: "Reevaluar",
    modes: { hc_only: "Solo valle", hc_deadline: "Valle + salida", immediate: "Inmediata", paused: "Pausa" },
    errAction: "Acción rechazada.", offPeakHours: "h valle / 24h", maxPower: "Potencia máx.", estSavingsDay: "Ahorro / objetivo",
  },
  it: {
    overview: "Panoramica", history: "Cronologia", planner: "Pianificatore", diagnostics: "Diagnostica",
    refresh: "Aggiorna", session: "Sessione", target: "Setpoint", savings: "Risparmio",
    start: "Avvia", resume: "Riprendi", pauseHc: "Pausa", stop: "Ferma", clearProfile: "Azzera profilo OCPP",
    powerCurve: "Curva potenza (30 min)", current: "attuale", phase: "Fase", active: "Attiva", notWired: "Non cablata",
    nextHc: "Prossima F2/F3", tariff: "Tariffa", empty: "Nessuna wallbox Daze OCPP configurata.", waiting: "In attesa",
    daysSuffix: "gg", filterPlaceholder: "Filtra…", sessionsCount: "Sessioni", totalEnergy: "Energia totale", estimatedCost: "Costo st.",
    noSessions: "Nessuna sessione registrata in questo periodo.", date: "Data", window: "Fascia", mode: "Modalità", duration: "Durata", energy: "Energia",
    plannerTitle: "Pianificatore Fasce", plannerDesc: "Seleziona gli slot da 30 min o modifica gli orari e salva in Home Assistant.",
    hc1: "Fascia ridotta 1", hc2: "Fascia ridotta 2 (opzionale)", departure: "Partenza", chargeMode: "Modalità",
    hcAmps: "Corrente ridotta (A)", hpAmps: "Riserva piena (A)", targetKwh: "Energia target (kWh)", enabled: "Attivo",
    allowHp: "Consenti fascia piena prima della partenza", save: "Salva in Home Assistant", saved: "Pianificazione salvata.",
    pushDaily: "Invia TxDefaultProfile 24h", pushed: "Profilo giornaliero inviato.", diagTitle: "Diagnostica OCPP",
    diagEntities: "Entità lbbrhzn/ocpp", diagConfig: "Parametri", forceRefresh: "Rivaluta",
    modes: { hc_only: "Solo ridotta", hc_deadline: "Ridotta + partenza", immediate: "Immediata", paused: "Pausa" },
    errAction: "Azione rifiutata.", offPeakHours: "h ridotte / 24h", maxPower: "Potenza max", estSavingsDay: "Risparmio / target",
  },
  ja: {
    overview: "概要", history: "履歴", planner: "プランナー", diagnostics: "診断",
    refresh: "更新", session: "セッション", target: "設定値", savings: "節約額",
    start: "開始", resume: "再開", pauseHc: "一時停止", stop: "停止", clearProfile: "プロファイル消去",
    powerCurve: "電力カーブ (30分)", current: "現在", phase: "相", active: "有効", notWired: "未接続",
    nextHc: "次回割引", tariff: "単価", empty: "Daze OCPP 充電器が未設定です。", waiting: "待機中",
    daysSuffix: "日", filterPlaceholder: "絞り込み…", sessionsCount: "回数", totalEnergy: "合計電力量", estimatedCost: "推定費用",
    noSessions: "この期間の記録はありません。", date: "日付", window: "時間帯", mode: "モード", duration: "時間", energy: "電力量",
    plannerTitle: "夜間割引プランナー", plannerDesc: "30分枠をクリックまたは時刻を編集し、Home Assistant に保存します。",
    hc1: "割引時間帯 1", hc2: "割引時間帯 2（任意）", departure: "出発時刻", chargeMode: "充電モード",
    hcAmps: "割引電流 (A)", hpAmps: "通常補助 (A)", targetKwh: "目標電力量 (kWh)", enabled: "有効",
    allowHp: "出発前の通常補充電を許可", save: "Home Assistant に保存", saved: "保存しました。",
    pushDaily: "24時間 TxDefaultProfile を送信", pushed: "送信しました。", diagTitle: "OCPP 診断",
    diagEntities: "lbbrhzn/ocpp エンティティ", diagConfig: "制御設定", forceRefresh: "再評価",
    modes: { hc_only: "夜間のみ", hc_deadline: "夜間＋出発保証", immediate: "即時", paused: "停止" },
    errAction: "操作に失敗しました。", offPeakHours: "時間 / 24h", maxPower: "最大電力", estSavingsDay: "節約目安",
  },
  zh: {
    overview: "概览", history: "历史", planner: "计划器", diagnostics: "诊断",
    refresh: "刷新", session: "本次会话", target: "设定值", savings: "节省",
    start: "开始", resume: "继续", pauseHc: "暂停", stop: "停止", clearProfile: "清除配置",
    powerCurve: "功率曲线 (30分钟)", current: "当前", phase: "相位", active: "启用", notWired: "未接线",
    nextHc: "下次谷电", tariff: "电价", empty: "尚未配置 Daze OCPP 充电桩。", waiting: "待机中",
    daysSuffix: "天", filterPlaceholder: "筛选…", sessionsCount: "次数", totalEnergy: "总电量", estimatedCost: "预计费用",
    noSessions: "该时间段暂无充电记录。", date: "日期", window: "时段", mode: "模式", duration: "时长", energy: "电量",
    plannerTitle: "谷电计划器", plannerDesc: "点击 30 分钟时段或修改时间后保存到 Home Assistant。",
    hc1: "谷电时段 1", hc2: "谷电时段 2（可选）", departure: "出发时间", chargeMode: "充电模式",
    hcAmps: "谷电电流 (A)", hpAmps: "峰电补电 (A)", targetKwh: "目标电量 (kWh)", enabled: "启用计划器",
    allowHp: "允许出发前峰电补电", save: "保存到 Home Assistant", saved: "计划已保存并应用。",
    pushDaily: "发送 24h TxDefaultProfile", pushed: "已发送。", diagTitle: "OCPP 诊断",
    diagEntities: "lbbrhzn/ocpp 实体", diagConfig: "控制参数", forceRefresh: "重新评估",
    modes: { hc_only: "仅谷电", hc_deadline: "谷电+按时出发", immediate: "立即", paused: "暂停" },
    errAction: "操作失败。", offPeakHours: "小时 / 24h", maxPower: "最大功率", estSavingsDay: "预计节省",
  },
  pt: {
    overview: "Visão geral", history: "Histórico", planner: "Agendador", diagnostics: "Diagnósticos",
    refresh: "Atualizar", session: "Sessão", target: "Ajuste", savings: "Economia",
    start: "Iniciar", resume: "Retomar", pauseHc: "Pausa", stop: "Parar", clearProfile: "Limpar perfil OCPP",
    powerCurve: "Curva de potência (30 min)", current: "atual", phase: "Fase", active: "Ativa", notWired: "Não ligada",
    nextHc: "Próxima econ.", tariff: "Tarifa", empty: "Nenhum carregador Daze OCPP configurado.", waiting: "Aguardando",
    daysSuffix: "d", filterPlaceholder: "Filtrar…", sessionsCount: "Sessões", totalEnergy: "Energia total", estimatedCost: "Custo est.",
    noSessions: "Nenhuma sessão registrada neste período.", date: "Data", window: "Janela", mode: "Modo", duration: "Duração", energy: "Energia",
    plannerTitle: "Agendador Fora de Ponta", plannerDesc: "Clique nos blocos de 30 min ou ajuste os horários e salve no Home Assistant.",
    hc1: "Janela econômica 1", hc2: "Janela econômica 2 (opcional)", departure: "Hora de partida", chargeMode: "Modo",
    hcAmps: "Corrente econ. (A)", hpAmps: "Apoio ponta (A)", targetKwh: "Energia alvo (kWh)", enabled: "Ativo",
    allowHp: "Permitir ponta antes da partida", save: "Salvar no Home Assistant", saved: "Agendamento salvo.",
    pushDaily: "Enviar TxDefaultProfile 24h", pushed: "Perfil diário enviado.", diagTitle: "Diagnósticos OCPP",
    diagEntities: "Entidades lbbrhzn/ocpp", diagConfig: "Parâmetros", forceRefresh: "Reavaliar",
    modes: { hc_only: "Só fora de ponta", hc_deadline: "Econ. + partida", immediate: "Imediata", paused: "Pausa" },
    errAction: "Ação recusada.", offPeakHours: "h econ. / 24h", maxPower: "Potência máx.", estSavingsDay: "Economia / alvo",
  },
};

function dazeEsc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function dazePanelLang(hass, uiPref) {
  const pref = uiPref && uiPref !== "auto" ? uiPref : (hass?.language || "fr");
  const code = String(pref).toLowerCase().slice(0, 2);
  return DAZE_PANEL_I18N[code] ? code : "fr";
}

function dazeFormatDuration(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

function dazeHhmmToSlot(hhmm) {
  if (!hhmm || typeof hhmm !== "string") return -1;
  const parts = hhmm.split(":");
  if (parts.length < 2) return -1;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return ((h * 2) + (m >= 30 ? 1 : 0)) % 48;
}

function dazeSlotToHhmm(slot) {
  const s = ((slot % 48) + 48) % 48;
  const h = Math.floor(s / 2);
  const m = (s % 2) * 30;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function dazeBuildSlots(s1, e1, s2, e2) {
  const slots = new Array(48).fill(false);
  const mark = (a, b) => {
    const start = dazeHhmmToSlot(a);
    const end = dazeHhmmToSlot(b);
    if (start < 0 || end < 0 || start === end) return;
    let i = start;
    let guard = 0;
    while (i !== end && guard < 48) {
      slots[i] = true;
      i = (i + 1) % 48;
      guard++;
    }
  };
  mark(s1, e1);
  if (s2 && e2) mark(s2, e2);
  return slots;
}

function dazeDeriveWindows(slots) {
  const windows = [];
  const hasFalse = slots.some((v) => !v);
  if (!hasFalse) return [{ start: "00:00", end: "23:30" }];
  let i = 0;
  // Find first transition from false -> true
  let offset = 0;
  for (let k = 0; k < 48; k++) {
    if (!slots[(k + 47) % 48] && slots[k]) {
      offset = k;
      break;
    }
  }
  while (i < 48) {
    const idx = (offset + i) % 48;
    if (slots[idx]) {
      const startIdx = idx;
      let len = 0;
      while (i < 48 && slots[(offset + i) % 48]) {
        len++;
        i++;
      }
      const endIdx = (startIdx + len) % 48;
      windows.push({ start: dazeSlotToHhmm(startIdx), end: dazeSlotToHhmm(endIdx) });
    } else {
      i++;
    }
  }
  return windows;
}

function dazeBuildPolyline(points, maxKw) {
  const w = 320;
  const h = 84;
  const pad = 8;
  const usable = h - pad * 2;
  const list = points.length >= 2 ? points : [0, points[0] ?? 0];
  const denom = Math.max(1, maxKw);
  return list.map((v, idx) => {
    const x = (idx / (list.length - 1)) * w;
    const y = h - pad - Math.min(1, Math.max(0, v / denom)) * usable;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

class DazeHcPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._state = null;
    this._activeTab = "overview";
    this._selectedIdx = 0;
    this._historyDays = 30;
    this._historyQuery = "";
    this._historyData = { sessions: [], power_points: [], total_kwh: 0, total_cost: 0 };
    this._draft = null;
    this._notice = "";
    this._noticeKind = "ok";
    this._liveSamples = [];
  }

  connectedCallback() {
    this._timer = setInterval(() => {
      if (this._hass && this.isConnected && this._activeTab === "overview") {
        this._refresh(true);
      }
    }, 20000);
  }

  disconnectedCallback() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._loaded) {
      this._loaded = true;
      this._refresh(false);
    }
  }

  _currentCharger() {
    const list = this._state?.chargers || [];
    if (!list.length) return null;
    return list[Math.min(this._selectedIdx, list.length - 1)];
  }

  _syncDraft(c, force) {
    if (!c) return;
    if (!force && this._draft && this._draft.entry_id === c.entry_id) return;
    this._draft = {
      entry_id: c.entry_id,
      hc_start_1: c.hc_start_1 || "22:00",
      hc_end_1: c.hc_end_1 || "06:00",
      hc_start_2: c.hc_start_2 || "",
      hc_end_2: c.hc_end_2 || "",
      departure_time: c.departure_time || "07:30",
      mode: c.mode || "hc_deadline",
      hc_amps: Number(c.hc_amps ?? 16),
      hp_fallback_amps: Number(c.hp_fallback_amps ?? 10),
      target_energy_kwh: Number(c.target_energy_kwh ?? 30),
      enabled: Boolean(c.enabled),
      allow_hp_fallback: Boolean(c.allow_hp_fallback),
      slots: dazeBuildSlots(c.hc_start_1 || "22:00", c.hc_end_1 || "06:00", c.hc_start_2, c.hc_end_2),
    };
  }

  async _refresh(silent) {
    if (!this._hass) return;
    try {
      this._state = await this._hass.callWS({ type: "daze_hc_planner/get_state" });
      const c = this._currentCharger();
      if (c) {
        this._syncDraft(c, !silent && !this._draft);
        const p = Number(c.data?.power_kw ?? 0);
        this._liveSamples = [...this._liveSamples.slice(-23), p];
        if (!silent || this._activeTab === "history") {
          await this._loadHistory(c.entry_id, this._historyDays);
        }
      }
    } catch (e) {
      this._state = { chargers: [] };
    }
    this._render();
  }

  async _loadHistory(entryId, days) {
    if (!this._hass || !entryId) return;
    try {
      this._historyData = await this._hass.callWS({
        type: "daze_hc_planner/get_history",
        entry_id: entryId,
        days,
      });
    } catch (e) {
      this._historyData = { sessions: [], power_points: [], total_kwh: 0, total_cost: 0 };
    }
  }

  async _action(entryId, action, okMessage) {
    try {
      await this._hass.callWS({ type: "daze_hc_planner/action", entry_id: entryId, action });
      if (okMessage) this._flash(okMessage, "ok");
      await this._refresh(false);
    } catch (e) {
      const c = this._currentCharger();
      const t = DAZE_PANEL_I18N[dazePanelLang(this._hass, c?.ui?.dashboard_language)];
      this._flash(t.errAction, "err");
    }
  }

  async _savePlanner(c, t) {
    if (!this._draft) return;
    try {
      await this._hass.callWS({
        type: "daze_hc_planner/update_planner",
        entry_id: c.entry_id,
        hc_start_1: this._draft.hc_start_1,
        hc_end_1: this._draft.hc_end_1,
        hc_start_2: this._draft.hc_start_2,
        hc_end_2: this._draft.hc_end_2,
        departure_time: this._draft.departure_time,
        mode: this._draft.mode,
        hc_amps: Number(this._draft.hc_amps),
        hp_fallback_amps: Number(this._draft.hp_fallback_amps),
        target_energy_kwh: Number(this._draft.target_energy_kwh),
        enabled: Boolean(this._draft.enabled),
        allow_hp_fallback: Boolean(this._draft.allow_hp_fallback),
      });
      this._flash(t.saved, "ok");
      setTimeout(() => this._refresh(false), 1200);
    } catch (e) {
      this._flash(t.errAction, "err");
    }
  }

  _flash(msg, kind) {
    this._notice = msg;
    this._noticeKind = kind || "ok";
    this._render();
    if (this._noticeTimer) clearTimeout(this._noticeTimer);
    this._noticeTimer = setTimeout(() => {
      this._notice = "";
      this._render();
    }, 3500);
  }

  _isDark(ui) {
    const pref = ui?.dashboard_theme || "auto";
    if (pref === "dark") return true;
    if (pref === "light") return false;
    return Boolean(this._hass?.themes?.darkMode);
  }

  _render() {
    const chargers = this._state?.chargers || [];
    const c = this._currentCharger();
    const ui = c?.ui || {};
    const t = DAZE_PANEL_I18N[dazePanelLang(this._hass, ui.dashboard_language)];
    const dark = this._isDark(ui);

    const bgPage = dark ? "#020617" : "#f8fafc";
    const bgCard = dark ? "#0f172a" : "#ffffff";
    const bgSub = dark ? "#1e293b" : "#f8fafc";
    const border = dark ? "#1e293b" : "#e2e8f0";
    const textMain = dark ? "#f8fafc" : "#0f172a";
    const textMuted = dark ? "#94a3b8" : "#64748b";
    const btnBg = dark ? "#1e293b" : "#f1f5f9";

    const css = `
      <style>
        :host { display:block; background:${bgPage}; min-height:100vh; color:${textMain}; font-family:var(--paper-font-body1_-_font-family, system-ui, -apple-system, sans-serif); }
        * { box-sizing:border-box; }
        .wrap { max-width:1120px; margin:0 auto; padding:24px 20px 48px; }
        .tabbar { display:flex; flex-wrap:wrap; gap:6px; background:${bgCard}; border:1px solid ${border}; border-radius:12px; padding:6px; margin-bottom:24px; }
        .tab { display:inline-flex; align-items:center; gap:7px; padding:9px 14px; border-radius:8px; border:none; background:transparent; color:${textMuted}; font-size:12.5px; font-weight:600; cursor:pointer; white-space:nowrap; }
        .tab:hover { background:${btnBg}; color:${textMain}; }
        .tab.active { background:#0f766e; color:#fff; }
        .card { background:${bgCard}; border:1px solid ${border}; border-radius:14px; overflow:hidden; margin-bottom:20px; }
        .card-hd { padding:16px 22px; border-bottom:1px solid ${border}; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; }
        .card-bd { padding:22px; }
        .brand { display:flex; align-items:center; gap:12px; }
        .brand img { width:38px; height:38px; border-radius:9px; object-fit:cover; }
        .title { font-size:17px; font-weight:700; margin:0; }
        .sub { font-size:12px; color:${textMuted}; margin-top:2px; }
        .badge { font-size:11.5px; font-weight:600; padding:5px 10px; border-radius:7px; background:${bgSub}; border:1px solid ${border}; color:${textMuted}; font-family:ui-monospace,monospace; }
        .hero { display:flex; flex-wrap:wrap; align-items:center; gap:26px; }
        .gauge { position:relative; width:148px; height:148px; flex-shrink:0; display:flex; align-items:center; justify-content:center; }
        .gauge svg { width:100%; height:100%; transform:rotate(-90deg); }
        .gauge-txt { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; }
        .gauge-val { font-family:ui-monospace,monospace; font-size:25px; font-weight:700; }
        .gauge-max { font-size:11.5px; color:${textMuted}; }
        .kpis { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:12px; width:100%; }
        .kpi { background:${bgSub}; border:1px solid ${border}; border-radius:10px; padding:12px 14px; }
        .kpi-lbl { font-size:11.5px; color:${textMuted}; }
        .kpi-val { font-family:ui-monospace,monospace; font-size:17px; font-weight:700; margin-top:4px; }
        .actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:16px; }
        .btn { display:inline-flex; align-items:center; gap:6px; border:1px solid transparent; border-radius:8px; padding:9px 14px; font-size:12.5px; font-weight:600; cursor:pointer; background:${btnBg}; color:${textMain}; }
        .btn:hover { filter:brightness(0.96); }
        .btn-primary { background:#0f766e; color:#fff; }
        .btn-warn { background:#d97706; color:#fff; }
        .btn-outline { background:transparent; border-color:${border}; color:${textMain}; }
        .chart-box { background:${bgSub}; border:1px solid ${border}; border-radius:10px; padding:14px 16px; margin-top:20px; }
        .phases { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:12px; margin-top:16px; }
        .phase { background:${bgSub}; border:1px solid ${border}; border-radius:10px; padding:12px 14px; }
        .row-between { display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12px; }
        .mono { font-family:ui-monospace,monospace; }
        .seg { display:inline-flex; background:${bgSub}; border:1px solid ${border}; padding:3px; border-radius:9px; gap:2px; }
        .seg button { border:none; background:transparent; color:${textMuted}; font-size:12px; font-weight:600; padding:6px 12px; border-radius:6px; cursor:pointer; }
        .seg button.active { background:${bgCard}; color:${textMain}; box-shadow:0 1px 2px rgba(0,0,0,.08); }
        input, select { background:${bgSub}; border:1px solid ${border}; color:${textMain}; border-radius:8px; padding:8px 10px; font-size:13px; width:100%; }
        input[type="checkbox"] { width:16px; height:16px; accent-color:#0f766e; }
        table { width:100%; border-collapse:collapse; font-size:12.5px; }
        th, td { text-align:left; padding:11px 14px; border-bottom:1px solid ${border}; }
        th { background:${bgSub}; color:${textMuted}; font-weight:600; font-size:11.5px; }
        tr:last-child td { border-bottom:none; }
        .slots { display:grid; grid-template-columns:repeat(24, minmax(0, 1fr)); gap:3px; margin-top:10px; }
        .slot { height:28px; border-radius:4px; border:1px solid ${border}; background:${bgSub}; cursor:pointer; padding:0; }
        .slot.on { background:#0f766e; border-color:#0f766e; }
        .slot-hours { display:flex; justify-content:space-between; font-size:10px; color:${textMuted}; margin-top:5px; font-family:ui-monospace,monospace; }
        .grid-2 { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:14px; }
        .grid-3 { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:14px; }
        .field label { display:block; font-size:11.5px; color:${textMuted}; font-weight:600; margin-bottom:5px; }
        .notice { padding:10px 14px; border-radius:9px; font-size:12.5px; font-weight:600; margin-bottom:16px; }
        .notice.ok { background:#ccfbf1; color:#115e59; border:1px solid #99f6e4; }
        .notice.err { background:#fee2e2; color:#991b1b; border:1px solid #fecaca; }
        @media (max-width: 720px) {
          .kpis, .phases, .grid-2, .grid-3 { grid-template-columns:1fr; }
          .slots { grid-template-columns:repeat(12, minmax(0, 1fr)); }
        }
      </style>
    `;

    if (!c) {
      this.shadowRoot.innerHTML = `${css}<div class="wrap"><div class="card"><div class="card-bd">${dazeEsc(t.empty)}</div></div></div>`;
      return;
    }

    const tabs = [
      { id: "overview", label: t.overview },
      ...(ui.show_history !== false ? [{ id: "history", label: t.history }] : []),
      { id: "scheduler", label: t.planner },
      ...(ui.show_diagnostics !== false ? [{ id: "diagnostics", label: t.diagnostics }] : []),
    ];
    if (!tabs.some((x) => x.id === this._activeTab)) this._activeTab = "overview";

    const d = c.data || {};
    const sym = d.currency_symbol || "€";
    const powerKw = Number(d.power_kw ?? 0);
    const maxKw = Math.max(0.1, Number(d.max_power_kw ?? 7.4));
    const ratio = Math.min(1, Math.max(0, powerKw / maxKw));
    const radius = 58;
    const circ = 2 * Math.PI * radius;
    const offset = circ * (1 - ratio);
    const gaugeColor = d.charging ? "#0d9488" : (!c.enabled && d.plugged) ? "#d97706" : (dark ? "#334155" : "#cbd5e1");
    const chartPoints = this._historyData.power_points?.length >= 2 ? this._historyData.power_points : this._liveSamples;

    let bodyHtml = "";

    if (this._activeTab === "overview") {
      const modeBtns = ["hc_only", "hc_deadline", "immediate", "paused"].map((m) => `
        <button class="btn ${c.mode === m ? "btn-primary" : "btn-outline"}" data-mode="${m}" style="padding:6px 10px;font-size:11.5px;">${dazeEsc(t.modes[m])}</button>
      `).join("");

      bodyHtml = `
        <div class="card">
          <div class="card-hd">
            <div class="brand">
              <img src="/api/brands/integration/daze_hc_planner/icon.png" alt="Daze" onerror="this.style.display='none'" />
              <div>
                <h1 class="title">${dazeEsc(ui.panel_title || "Daze Home OCPP")}</h1>
                <div class="sub">${dazeEsc(c.cpid)} · ${dazeEsc(d.planner_state || d.ocpp_status || t.waiting)} · ${dazeEsc(Number(d.tariff_price ?? 0).toFixed(4))} ${dazeEsc(sym)}/kWh</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              ${chargers.length > 1 ? `<select id="charger-sel" style="width:auto;">${chargers.map((x, idx) => `<option value="${idx}" ${idx === this._selectedIdx ? "selected" : ""}>${dazeEsc(x.cpid)}</option>`).join("")}</select>` : ""}
              <span class="badge">OCPP 1.6 · #${dazeEsc(c.connector_id)}</span>
              <button class="btn btn-outline" id="btn-refresh">${dazeEsc(t.refresh)}</button>
            </div>
          </div>
          <div class="card-bd">
            <div class="hero">
              <div class="gauge">
                <svg viewBox="0 0 140 140">
                  <circle cx="70" cy="70" r="${radius}" fill="none" stroke="${dark ? "#1e293b" : "#e2e8f0"}" stroke-width="10"></circle>
                  <circle cx="70" cy="70" r="${radius}" fill="none" stroke="${gaugeColor}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"></circle>
                </svg>
                <div class="gauge-txt">
                  <div class="gauge-val">${powerKw.toFixed(1)}</div>
                  <div class="gauge-max">kW / ${maxKw.toFixed(1)}</div>
                </div>
              </div>
              <div style="flex:1;min-width:260px;">
                <div class="kpis">
                  <div class="kpi"><div class="kpi-lbl">${dazeEsc(t.session)}</div><div class="kpi-val">${Number(d.session_kwh ?? 0).toFixed(1)} kWh</div></div>
                  <div class="kpi"><div class="kpi-lbl">${dazeEsc(t.target)}</div><div class="kpi-val">${Number(d.target_amps ?? 0).toFixed(1)} A</div></div>
                  <div class="kpi"><div class="kpi-lbl">${dazeEsc(t.nextHc)}</div><div class="kpi-val" style="font-size:14px;">${dazeEsc(d.next_hc_start || "—")}</div></div>
                </div>
                <div class="actions">
                  <button class="btn ${d.charging || c.force_boost ? "btn-primary" : ""}" data-act="start">${dazeEsc(c.enabled ? t.start : t.resume)}</button>
                  <button class="btn ${!c.enabled ? "btn-warn" : ""}" data-act="pause">${dazeEsc(t.pauseHc)}</button>
                  <button class="btn" data-act="stop">${dazeEsc(t.stop)}</button>
                  <button class="btn btn-outline" data-act="clear_profile">${dazeEsc(t.clearProfile)}</button>
                </div>
                <div class="actions" style="margin-top:10px;">${modeBtns}</div>
              </div>
            </div>

            ${ui.show_chart !== false ? `
              <div class="chart-box">
                <div class="row-between" style="margin-bottom:8px;">
                  <strong>${dazeEsc(t.powerCurve)}</strong>
                  <span class="mono" style="color:${textMuted};">${powerKw.toFixed(1)} kW ${dazeEsc(t.current)}</span>
                </div>
                <svg viewBox="0 0 320 84" style="width:100%;height:84px;" preserveAspectRatio="none">
                  <line x1="0" y1="22" x2="320" y2="22" stroke="${border}" stroke-dasharray="3 3"></line>
                  <line x1="0" y1="50" x2="320" y2="50" stroke="${border}" stroke-dasharray="3 3"></line>
                  <polyline fill="none" stroke="${!c.enabled ? "#d97706" : "#0d9488"}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${dazeBuildPolyline(chartPoints, maxKw)}"></polyline>
                </svg>
              </div>
            ` : ""}

            ${ui.show_phases !== false ? `
              <div class="phases">
                ${["L1", "L2", "L3"].map((ph, i) => {
                  const activePh = Number(c.phases) === 3 || i === 0;
                  const amps = activePh ? Number(d.live_amps ?? 0) : 0;
                  const volt = activePh ? Number(c.voltage ?? 230) : 0;
                  return `
                    <div class="phase">
                      <div class="row-between"><strong>${dazeEsc(t.phase)} ${ph}</strong><span style="color:${textMuted};">${dazeEsc(activePh ? t.active : t.notWired)}</span></div>
                      <div class="mono" style="font-size:15px;font-weight:700;margin-top:6px;">${amps.toFixed(1)} A</div>
                      <div class="mono" style="font-size:11.5px;color:${textMuted};">${volt} V</div>
                    </div>
                  `;
                }).join("")}
              </div>
            ` : ""}
          </div>
        </div>
      `;
    } else if (this._activeTab === "history") {
      const q = this._historyQuery.trim().toLowerCase();
      const filtered = (this._historyData.sessions || []).filter((s) => !q || String(s.date).toLowerCase().includes(q) || String(s.mode).toLowerCase().includes(q));
      const sumKwh = filtered.reduce((a, s) => a + Number(s.energy_kwh || 0), 0);
      const sumCost = filtered.reduce((a, s) => a + Number(s.cost || 0), 0);
      bodyHtml = `
        <div class="card">
          <div class="card-hd">
            <div class="seg">
              ${[7, 30, 90].map((days) => `<button class="${this._historyDays === days ? "active" : ""}" data-days="${days}">${days} ${dazeEsc(t.daysSuffix)}</button>`).join("")}
            </div>
            <input id="hist-q" type="search" value="${dazeEsc(this._historyQuery)}" placeholder="${dazeEsc(t.filterPlaceholder)}" style="max-width:240px;" />
          </div>
          <div class="card-bd">
            <div class="kpis" style="margin-bottom:18px;">
              <div class="kpi"><div class="kpi-lbl">${dazeEsc(t.sessionsCount)}</div><div class="kpi-val">${filtered.length}</div></div>
              <div class="kpi"><div class="kpi-lbl">${dazeEsc(t.totalEnergy)}</div><div class="kpi-val">${sumKwh.toFixed(1)} kWh</div></div>
              <div class="kpi"><div class="kpi-lbl">${dazeEsc(t.estimatedCost)}</div><div class="kpi-val">${sumCost.toFixed(2)} ${dazeEsc(sym)}</div></div>
            </div>
            <div style="overflow-x:auto;border:1px solid ${border};border-radius:10px;">
              <table>
                <thead><tr><th>${dazeEsc(t.date)}</th><th>${dazeEsc(t.window)}</th><th>${dazeEsc(t.mode)}</th><th>${dazeEsc(t.duration)}</th><th>${dazeEsc(t.energy)}</th><th>${dazeEsc(t.estimatedCost)}</th></tr></thead>
                <tbody>
                  ${filtered.length === 0 ? `<tr><td colspan="6" style="text-align:center;color:${textMuted};padding:24px;">${dazeEsc(t.noSessions)}</td></tr>` : filtered.map((s) => `
                    <tr>
                      <td><strong>${dazeEsc(s.date)}</strong></td>
                      <td class="mono" style="color:${textMuted};">${dazeEsc(s.window)}</td>
                      <td>${dazeEsc(s.mode)}</td>
                      <td class="mono">${dazeEsc(dazeFormatDuration(s.duration_min))}</td>
                      <td class="mono"><strong>${Number(s.energy_kwh).toFixed(1)} kWh</strong></td>
                      <td class="mono">${Number(s.cost).toFixed(2)} ${dazeEsc(sym)}</td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    } else if (this._activeTab === "scheduler") {
      this._syncDraft(c, false);
      const dr = this._draft;
      const hcSlotsCount = dr.slots.filter(Boolean).length;
      const hcHours = (hcSlotsCount * 0.5).toFixed(1);
      const hcPowerKw = ((Number(dr.hc_amps) * Number(c.voltage) * Number(c.phases)) / 1000).toFixed(1);
      const estSavings = (Number(dr.target_energy_kwh) * Math.max(0, Number(c.price_hp) - Number(c.price_hc))).toFixed(2);
      bodyHtml = `
        <div class="card">
          <div class="card-hd">
            <div>
              <h2 class="title">${dazeEsc(t.plannerTitle)}</h2>
              <div class="sub">${dazeEsc(t.plannerDesc)}</div>
            </div>
            <span class="badge">${hcHours} ${dazeEsc(t.offPeakHours)}</span>
          </div>
          <div class="card-bd">
            <div class="kpis" style="margin-bottom:18px;">
              <div class="kpi"><div class="kpi-lbl">${dazeEsc(t.maxPower)}</div><div class="kpi-val">${hcPowerKw} kW</div></div>
              <div class="kpi"><div class="kpi-lbl">${dazeEsc(t.targetKwh)}</div><div class="kpi-val">${Number(dr.target_energy_kwh).toFixed(1)} kWh</div></div>
              <div class="kpi"><div class="kpi-lbl">${dazeEsc(t.estSavingsDay)}</div><div class="kpi-val">${estSavings} ${dazeEsc(sym)}</div></div>
            </div>

            <div class="slots">
              ${dr.slots.map((on, i) => `<button class="slot ${on ? "on" : ""}" data-slot="${i}" title="${dazeSlotToHhmm(i)}"></button>`).join("")}
            </div>
            <div class="slot-hours"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:30</span></div>

            <div class="grid-2" style="margin-top:20px;">
              <div class="field"><label>${dazeEsc(t.hc1)}</label><div style="display:flex;gap:8px;"><input type="time" id="pl-s1" value="${dazeEsc(dr.hc_start_1)}" /><input type="time" id="pl-e1" value="${dazeEsc(dr.hc_end_1)}" /></div></div>
              <div class="field"><label>${dazeEsc(t.hc2)}</label><div style="display:flex;gap:8px;"><input type="time" id="pl-s2" value="${dazeEsc(dr.hc_start_2)}" /><input type="time" id="pl-e2" value="${dazeEsc(dr.hc_end_2)}" /></div></div>
            </div>

            <div class="grid-3" style="margin-top:16px;">
              <div class="field"><label>${dazeEsc(t.departure)}</label><input type="time" id="pl-dep" value="${dazeEsc(dr.departure_time)}" /></div>
              <div class="field"><label>${dazeEsc(t.chargeMode)}</label><select id="pl-mode">${["hc_only", "hc_deadline", "immediate", "paused"].map((m) => `<option value="${m}" ${dr.mode === m ? "selected" : ""}>${dazeEsc(t.modes[m])}</option>`).join("")}</select></div>
              <div class="field"><label>${dazeEsc(t.targetKwh)}</label><input type="number" step="0.5" min="0" max="150" id="pl-kwh" value="${dazeEsc(dr.target_energy_kwh)}" /></div>
            </div>

            <div class="grid-2" style="margin-top:16px;">
              <div class="field"><label>${dazeEsc(t.hcAmps)} (${c.min_amps}–${c.max_amps} A)</label><input type="number" step="1" min="${c.min_amps}" max="${c.max_amps}" id="pl-hc-a" value="${dazeEsc(dr.hc_amps)}" /></div>
              <div class="field"><label>${dazeEsc(t.hpAmps)} (${c.min_amps}–${c.max_amps} A)</label><input type="number" step="1" min="${c.min_amps}" max="${c.max_amps}" id="pl-hp-a" value="${dazeEsc(dr.hp_fallback_amps)}" /></div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:18px;margin-top:18px;font-size:12.5px;">
              <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" id="pl-en" ${dr.enabled ? "checked" : ""} /><span>${dazeEsc(t.enabled)}</span></label>
              <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" id="pl-allow-hp" ${dr.allow_hp_fallback ? "checked" : ""} /><span>${dazeEsc(t.allowHp)}</span></label>
            </div>

            <div class="actions" style="margin-top:22px;">
              <button class="btn btn-primary" id="btn-save-plan">${dazeEsc(t.save)}</button>
              <button class="btn btn-outline" id="btn-push-daily">${dazeEsc(t.pushDaily)}</button>
            </div>
          </div>
        </div>
      `;
    } else {
      const entityRows = Object.entries(c.entities || {}).map(([k, info]) => `
        <tr>
          <td><strong>${dazeEsc(k)}</strong></td>
          <td class="mono" style="color:${textMuted};">${dazeEsc(info?.entity_id || "—")}</td>
          <td class="mono">${dazeEsc(info?.state ?? "—")} ${dazeEsc(info?.unit || "")}</td>
        </tr>
      `).join("");

      const cfgRows = [
        ["ChargePointID", c.cpid],
        ["Connecteur", "#" + c.connector_id],
        ["Stratégie OCPP", c.control_strategy],
        ["Tarif actif", `${c.tariff_mode.toUpperCase()} (${Number(d.tariff_price ?? 0).toFixed(4)} ${sym}/kWh)`],
        ["Installation", `${Number(c.phases) === 3 ? "Triphasé" : "Monophasé"} · ${c.voltage} V (${c.min_amps}–${c.max_amps} A)`],
        ["TxDefaultProfile", c.use_tx_default_profile ? "Oui" : "Non"],
        ["Purge profil à l'arrêt", c.clear_profile_on_stop ? "Oui" : "Non"],
        ["Transaction ID", d.transaction_id || "—"],
      ].map(([l, v]) => `<tr><td>${dazeEsc(l)}</td><td class="mono">${dazeEsc(v)}</td></tr>`).join("");

      bodyHtml = `
        <div class="card">
          <div class="card-hd">
            <div>
              <h2 class="title">${dazeEsc(t.diagTitle)}</h2>
              <div class="sub">${dazeEsc(c.cpid)} · ${dazeEsc(d.ocpp_status || "—")}</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-primary" data-act="refresh_plan">${dazeEsc(t.forceRefresh)}</button>
              <button class="btn btn-outline" data-act="clear_profile">${dazeEsc(t.clearProfile)}</button>
            </div>
          </div>
          <div class="card-bd">
            <h3 style="font-size:13px;margin:0 0 10px;">${dazeEsc(t.diagConfig)}</h3>
            <div style="overflow-x:auto;border:1px solid ${border};border-radius:10px;margin-bottom:20px;">
              <table><tbody>${cfgRows}</tbody></table>
            </div>
            <h3 style="font-size:13px;margin:0 0 10px;">${dazeEsc(t.diagEntities)}</h3>
            <div style="overflow-x:auto;border:1px solid ${border};border-radius:10px;">
              <table><thead><tr><th>Clé</th><th>Entité HA</th><th>État</th></tr></thead><tbody>${entityRows}</tbody></table>
            </div>
          </div>
        </div>
      `;
    }

    this.shadowRoot.innerHTML = `
      ${css}
      <div class="wrap">
        <div class="tabbar">
          ${tabs.map((tab) => `<button class="tab ${this._activeTab === tab.id ? "active" : ""}" data-tab="${tab.id}">${dazeEsc(tab.label)}</button>`).join("")}
        </div>
        ${this._notice ? `<div class="notice ${this._noticeKind}">${dazeEsc(this._notice)}</div>` : ""}
        ${bodyHtml}
      </div>
    `;

    // Bind tab switcher
    this.shadowRoot.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        this._activeTab = btn.dataset.tab;
        if (this._activeTab === "history") await this._loadHistory(c.entry_id, this._historyDays);
        if (this._activeTab === "scheduler") this._syncDraft(c, false);
        this._render();
      });
    });

    this.shadowRoot.getElementById("btn-refresh")?.addEventListener("click", () => this._refresh(false));
    this.shadowRoot.getElementById("charger-sel")?.addEventListener("change", async (e) => {
      this._selectedIdx = Number(e.target.value) || 0;
      this._draft = null;
      await this._refresh(false);
    });

    this.shadowRoot.querySelectorAll("[data-act]").forEach((btn) => {
      btn.addEventListener("click", () => this._action(c.entry_id, btn.dataset.act));
    });

    this.shadowRoot.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await this._hass.callWS({ type: "daze_hc_planner/update_planner", entry_id: c.entry_id, mode: btn.dataset.mode });
        setTimeout(() => this._refresh(false), 900);
      });
    });

    // History bindings
    this.shadowRoot.querySelectorAll("[data-days]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        this._historyDays = Number(btn.dataset.days);
        await this._loadHistory(c.entry_id, this._historyDays);
        this._render();
      });
    });
    this.shadowRoot.getElementById("hist-q")?.addEventListener("input", (e) => {
      this._historyQuery = e.target.value;
      this._render();
    });

    // Planner bindings
    if (this._activeTab === "scheduler" && this._draft) {
      this.shadowRoot.querySelectorAll("[data-slot]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.dataset.slot);
          this._draft.slots[i] = !this._draft.slots[i];
          const wins = dazeDeriveWindows(this._draft.slots);
          if (wins[0]) {
            this._draft.hc_start_1 = wins[0].start;
            this._draft.hc_end_1 = wins[0].end;
          }
          if (wins[1]) {
            this._draft.hc_start_2 = wins[1].start;
            this._draft.hc_end_2 = wins[1].end;
          } else {
            this._draft.hc_start_2 = "";
            this._draft.hc_end_2 = "";
          }
          this._render();
        });
      });

      const syncTimesToSlots = () => {
        this._draft.slots = dazeBuildSlots(this._draft.hc_start_1, this._draft.hc_end_1, this._draft.hc_start_2, this._draft.hc_end_2);
        this._render();
      };
      this.shadowRoot.getElementById("pl-s1")?.addEventListener("change", (e) => { this._draft.hc_start_1 = e.target.value; syncTimesToSlots(); });
      this.shadowRoot.getElementById("pl-e1")?.addEventListener("change", (e) => { this._draft.hc_end_1 = e.target.value; syncTimesToSlots(); });
      this.shadowRoot.getElementById("pl-s2")?.addEventListener("change", (e) => { this._draft.hc_start_2 = e.target.value; syncTimesToSlots(); });
      this.shadowRoot.getElementById("pl-e2")?.addEventListener("change", (e) => { this._draft.hc_end_2 = e.target.value; syncTimesToSlots(); });
      this.shadowRoot.getElementById("pl-dep")?.addEventListener("change", (e) => { this._draft.departure_time = e.target.value; });
      this.shadowRoot.getElementById("pl-mode")?.addEventListener("change", (e) => { this._draft.mode = e.target.value; });
      this.shadowRoot.getElementById("pl-kwh")?.addEventListener("input", (e) => { this._draft.target_energy_kwh = Number(e.target.value) || 0; });
      this.shadowRoot.getElementById("pl-hc-a")?.addEventListener("input", (e) => { this._draft.hc_amps = Number(e.target.value) || c.min_amps; });
      this.shadowRoot.getElementById("pl-hp-a")?.addEventListener("input", (e) => { this._draft.hp_fallback_amps = Number(e.target.value) || c.min_amps; });
      this.shadowRoot.getElementById("pl-en")?.addEventListener("change", (e) => { this._draft.enabled = e.target.checked; });
      this.shadowRoot.getElementById("pl-allow-hp")?.addEventListener("change", (e) => { this._draft.allow_hp_fallback = e.target.checked; });
      this.shadowRoot.getElementById("btn-save-plan")?.addEventListener("click", () => this._savePlanner(c, t));
      this.shadowRoot.getElementById("btn-push-daily")?.addEventListener("click", () => this._action(c.entry_id, "apply_daily_schedule", t.pushed));
    }
  }
}

if (!customElements.get("daze-hc-planner-panel")) {
  customElements.define("daze-hc-planner-panel", DazeHcPanel);
}
