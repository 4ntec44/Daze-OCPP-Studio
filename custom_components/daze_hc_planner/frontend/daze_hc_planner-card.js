/* Carte Lovelace recto-verso auto-enregistrée : custom:daze-hc-planner-card (7 langues) */
const DAZE_CARD_I18N = {
  fr: { flipBack: "Historique", flipFront: "Recto", start: "Démarrer", pause: "Pause", stop: "Arrêter", energy: "Énergie", tariff: "Tarif", note: "Ouvrez le panneau latéral pour l'historique 7 / 30 / 90 j et le planificateur.", tempoColors: { blue: "Tempo Bleu", white: "Tempo Blanc", red: "Tempo Rouge" }, redHpBlocked: "HP Rouge bloquées" },
  en: { flipBack: "History", flipFront: "Front", start: "Start", pause: "Pause", stop: "Stop", energy: "Energy", tariff: "Rate", note: "Open the sidebar panel for the 7 / 30 / 90 day history and planner.", tempoColors: { blue: "Tempo Blue", white: "Tempo White", red: "Tempo Red" }, redHpBlocked: "Red peak blocked" },
  es: { flipBack: "Historial", flipFront: "Anverso", start: "Iniciar", pause: "Pausa", stop: "Detener", energy: "Energía", tariff: "Tarifa", note: "Abra el panel lateral para el historial de 7 / 30 / 90 días y el planificador.", tempoColors: { blue: "Tempo Azul", white: "Tempo Blanco", red: "Tempo Rojo" }, redHpBlocked: "Punta Roja bloqueada" },
  it: { flipBack: "Cronologia", flipFront: "Fronte", start: "Avvia", pause: "Pausa", stop: "Ferma", energy: "Energia", tariff: "Tariffa", note: "Apri il pannello laterale per la cronologia 7 / 30 / 90 giorni e il pianificatore.", tempoColors: { blue: "Tempo Blu", white: "Tempo Bianco", red: "Tempo Rosso" }, redHpBlocked: "Piena Rossa bloccata" },
  ja: { flipBack: "履歴", flipFront: "表面", start: "開始", pause: "一時停止", stop: "終了", energy: "電力量", tariff: "単価", note: "7 / 30 / 90 日間の履歴とスケジューラーはサイドバーパネルで確認できます。", tempoColors: { blue: "Tempo 青", white: "Tempo 白", red: "Tempo 赤" }, redHpBlocked: "赤ピーク停止中" },
  zh: { flipBack: "历史", flipFront: "正面", start: "开始", pause: "暂停", stop: "停止", energy: "电量", tariff: "电价", note: "请在侧边栏面板查看 7 / 30 / 90 天记录与计划器。", tempoColors: { blue: "Tempo 蓝日", white: "Tempo 白日", red: "Tempo 红日" }, redHpBlocked: "红日峰电已拦截" },
  pt: { flipBack: "Histórico", flipFront: "Frente", start: "Iniciar", pause: "Pausa", stop: "Parar", energy: "Energia", tariff: "Tarifa", note: "Abra o painel lateral para o histórico de 7 / 30 / 90 dias e o agendador.", tempoColors: { blue: "Tempo Azul", white: "Tempo Branco", red: "Tempo Vermelho" }, redHpBlocked: "Ponta Verm. bloqueada" },
};

function dazeCardEsc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function dazeCardLang(hass) {
  const pref = "auto";
  const raw = pref !== "auto" ? pref : (hass?.language || "fr");
  const code = String(raw).toLowerCase().slice(0, 2);
  return DAZE_CARD_I18N[code] ? code : "fr";
}

class DazeHcCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._flipped = false;
    this._entryId = null;
    this._config = { title: "Daze Home OCPP", cpid: "daze_home", compact: false };
  }

  setConfig(cfg) {
    this._config = { ...this._config, ...cfg };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    const now = Date.now();
    if (hass && (!this._lastFetchTs || now - this._lastFetchTs > 15000)) {
      this._lastFetchTs = now;
      hass.callWS({ type: "daze_hc_planner/get_state" }).then((res) => {
        const list = res?.chargers || [];
        const match =
          list.find((c) => {
            if (c.cpid !== this._config.cpid) return false;
            if (this._config.connector_id && Number(c.connector_id) !== Number(this._config.connector_id)) return false;
            return true;
          }) || list[0];
        if (match) {
          this._entryId = match.entry_id;
          this._charger = match;
          this._render();
        }
      }).catch(() => {});
    }
    this._render();
  }

  getCardSize() {
    return this._config.compact ? 3 : 4;
  }

  _callAction(action) {
    if (!this._hass || !this._entryId) return;
    this._hass.callWS({
      type: "daze_hc_planner/action",
      entry_id: this._entryId,
      action,
    }).catch(() => {});
  }

  _render() {
    if (!this._hass) return;
    const t = DAZE_CARD_I18N[dazeCardLang(this._hass)];
    const c = this._charger;
    const cpid = c?.cpid || this._config.cpid || "daze_home";
    const d = c?.data || {};
    const status = d.ocpp_status || this._hass.states[c?.entities?.status?.entity_id || ("sensor." + cpid + "_status_connector")]?.state || "—";
    const pEid = c?.entities?.power?.entity_id || ("sensor." + cpid + "_power_active_import");
    const pObj = this._hass.states[pEid];
    const pRaw = Number(pObj?.state ?? 0);
    const pUnit = String(pObj?.attributes?.unit_of_measurement || "").toLowerCase();
    const powerKw = d.power_kw !== undefined ? Number(d.power_kw) : (Number.isFinite(pRaw) ? (pUnit === "w" ? pRaw / 1000 : pUnit === "kw" ? pRaw : pRaw > 50 ? pRaw / 1000 : pRaw) : 0);
    const amps = d.live_amps ?? 0;

    const tempoCol = c?.tariff_mode === "tempo" ? (d.tempo_color || c.tempo_default_color || "blue") : null;
    const tempoPalette = {
      blue: "background:#dbeafe;color:#1d4ed8;",
      white: "background:#f1f5f9;color:#334155;",
      red: "background:#fee2e2;color:#b91c1c;",
    };
    const tempoBadge = tempoCol
      ? `<span style="display:inline-block;padding:2px 7px;border-radius:5px;font-size:10.5px;font-weight:700;${tempoPalette[tempoCol] || tempoPalette.blue}">${dazeCardEsc(t.tempoColors[tempoCol] || tempoCol)}</span>`
      : "";
    const redBlockBadge = d.red_hp_blocked
      ? `<span style="display:inline-block;padding:2px 7px;border-radius:5px;font-size:10.5px;font-weight:700;background:#ffe4e6;color:#be123c;">${dazeCardEsc(t.redHpBlocked)}</span>`
      : "";

    this.shadowRoot.innerHTML = `
      <ha-card style="padding:16px;font-family:var(--paper-font-body1_-_font-family, system-ui, sans-serif);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;">
          <div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span style="font-weight:700;font-size:15px;">${dazeCardEsc(this._config.title)}</span>
              ${tempoBadge}
              ${redBlockBadge}
            </div>
            <div style="font-size:12px;opacity:.68;">${dazeCardEsc(cpid)} · ${dazeCardEsc(status)}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="text-align:right;font-family:ui-monospace,monospace;">
              <div style="font-size:18px;font-weight:700;color:#0f766e;">${powerKw.toFixed(1)} kW</div>
              <div style="font-size:11px;opacity:.65;">${Number(amps).toFixed(1)} A</div>
            </div>
            <button id="flip" style="border:1px solid var(--divider-color,#cbd5e1);background:transparent;color:inherit;border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer;">
              ${this._flipped ? t.flipFront : t.flipBack}
            </button>
          </div>
        </div>
        ${this._flipped ? `
          <div style="font-size:12px;opacity:.8;padding:8px 0;">${t.note}</div>
        ` : `
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;padding:10px;border-radius:8px;background:var(--secondary-background-color,#f8fafc);font-size:12px;margin-bottom:10px;">
            <div><span style="opacity:.65;">${t.energy}:</span> <strong style="font-family:ui-monospace,monospace;">${Number(d.session_kwh ?? 0).toFixed(1)} kWh</strong></div>
            <div><span style="opacity:.65;">${t.tariff}:</span> <strong style="font-family:ui-monospace,monospace;">${Number(d.tariff_price ?? 0).toFixed(4)} ${dazeCardEsc(d.currency_symbol ?? "€")}/kWh</strong></div>
          </div>
          ${this._config.compact ? "" : `
            <div style="display:flex;gap:8px;">
              <button id="btn-start" style="flex:1;background:#0f766e;color:#fff;border:none;border-radius:8px;padding:8px;font-size:12px;font-weight:600;cursor:pointer;">${t.start}</button>
              <button id="btn-pause" style="flex:1;background:var(--secondary-background-color,#f1f5f9);color:inherit;border:none;border-radius:8px;padding:8px;font-size:12px;font-weight:600;cursor:pointer;">${t.pause}</button>
              <button id="btn-stop" style="flex:1;background:var(--secondary-background-color,#f1f5f9);color:inherit;border:none;border-radius:8px;padding:8px;font-size:12px;font-weight:600;cursor:pointer;">${t.stop}</button>
            </div>
          `}
        `}
      </ha-card>
    `;

    this.shadowRoot.getElementById("flip")?.addEventListener("click", () => {
      this._flipped = !this._flipped;
      this._render();
    });
    this.shadowRoot.getElementById("btn-start")?.addEventListener("click", () => this._callAction("start"));
    this.shadowRoot.getElementById("btn-pause")?.addEventListener("click", () => this._callAction("pause"));
    this.shadowRoot.getElementById("btn-stop")?.addEventListener("click", () => this._callAction("stop"));
  }
}

if (!customElements.get("daze-hc-planner-card")) {
  customElements.define("daze-hc-planner-card", DazeHcCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "daze-hc-planner-card",
  name: "Daze Home OCPP",
  description: "Daze OCPP Studio double-sided card (FR/EN/ES/IT/JA/ZH/PT).",
});
