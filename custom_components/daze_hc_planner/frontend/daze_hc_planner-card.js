/* Carte Lovelace recto-verso auto-enregistrée : custom:daze-hc-planner-card (7 langues) */
const DAZE_CARD_I18N = {
  fr: { flipBack: "Historique", flipFront: "Recto", start: "Démarrer", pause: "Pause", stop: "Arrêter", note: "Consultez le panneau latéral pour l'historique 7 / 30 / 90 j." },
  en: { flipBack: "History", flipFront: "Front", start: "Start", pause: "Pause", stop: "Stop", note: "Open the sidebar panel for the full 7 / 30 / 90 day history." },
  es: { flipBack: "Historial", flipFront: "Anverso", start: "Iniciar", pause: "Pausa", stop: "Detener", note: "Consulte el panel lateral para ver el historial de 7 / 30 / 90 días." },
  it: { flipBack: "Cronologia", flipFront: "Fronte", start: "Avvia", pause: "Pausa", stop: "Ferma", note: "Apri il pannello laterale per la cronologia 7 / 30 / 90 giorni." },
  ja: { flipBack: "履歴", flipFront: "表面", start: "開始", pause: "一時停止", stop: "終了", note: "7 / 30 / 90 日間の履歴はサイドバーパネルで確認できます。" },
  zh: { flipBack: "历史", flipFront: "正面", start: "开始", pause: "暂停", stop: "停止", note: "请在侧边栏面板查看完整的 7 / 30 / 90 天记录。" },
  pt: { flipBack: "Histórico", flipFront: "Frente", start: "Iniciar", pause: "Pausa", stop: "Parar", note: "Consulte o painel lateral para o histórico de 7 / 30 / 90 dias." },
};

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
    this._config = { title: "Daze Home OCPP", cpid: "daze_home", compact: false };
  }

  setConfig(cfg) {
    this._config = { ...this._config, ...cfg };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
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
    });
  }

  _render() {
    if (!this._hass) return;
    const t = DAZE_CARD_I18N[dazeCardLang(this._hass)];
    const cpid = this._config.cpid || "daze_home";
    const status = this._hass.states["sensor." + cpid + "_status_connector"]?.state ?? "—";
    const powerW = Number(this._hass.states["sensor." + cpid + "_power_active_import"]?.state ?? 0);
    const powerKw = powerW > 50 ? powerW / 1000 : powerW;

    this.shadowRoot.innerHTML = `
      <ha-card style="padding:16px;font-family:var(--paper-font-body1_-_font-family, sans-serif);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div>
            <div style="font-weight:600;font-size:15px;">${this._config.title}</div>
            <div style="font-size:12px;opacity:.7;">${cpid} · ${status}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-family:monospace;font-size:18px;font-weight:600;color:#0f766e;">
              ${powerKw.toFixed(1)} kW
            </span>
            <button id="flip" style="border:1px solid var(--divider-color,#cbd5e1);background:transparent;border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer;">
              ${this._flipped ? t.flipFront : t.flipBack}
            </button>
          </div>
        </div>
        ${this._flipped ? `
          <div style="font-size:12px;opacity:.8;padding:8px 0;">${t.note}</div>
        ` : `
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button id="btn-start" style="flex:1;background:#0f766e;color:#fff;border:none;border-radius:8px;padding:8px;font-size:12px;cursor:pointer;">${t.start}</button>
            <button id="btn-pause" style="flex:1;background:var(--secondary-background-color,#f1f5f9);border:none;border-radius:8px;padding:8px;font-size:12px;cursor:pointer;">${t.pause}</button>
            <button id="btn-stop" style="flex:1;background:var(--secondary-background-color,#f1f5f9);border:none;border-radius:8px;padding:8px;font-size:12px;cursor:pointer;">${t.stop}</button>
          </div>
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
  description: "Double-sided card for Daze Home OCPP 1.6 charger (FR/EN/ES/IT/JA/ZH/PT).",
});
