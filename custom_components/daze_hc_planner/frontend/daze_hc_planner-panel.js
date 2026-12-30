/* Panneau latéral Home Assistant : daze-hc-planner-panel (7 langues & 7 devises) */
const DAZE_PANEL_I18N = {
  fr: { refresh: "Actualiser", session: "Session", tariff: "Tarif", nextHc: "Prochaine HC", start: "Démarrer", pause: "Pause HC", clear: "Purger profil OCPP", empty: "Aucune borne Daze OCPP configurée.", waiting: "En attente" },
  en: { refresh: "Refresh", session: "Session", tariff: "Rate", nextHc: "Next off-peak", start: "Start", pause: "Pause", clear: "Clear OCPP profile", empty: "No Daze OCPP charger configured.", waiting: "Idle" },
  es: { refresh: "Actualizar", session: "Sesión", tariff: "Tarifa", nextHc: "Próximo valle", start: "Iniciar", pause: "Pausa", clear: "Limpiar perfil OCPP", empty: "No hay cargador Daze OCPP configurado.", waiting: "En espera" },
  it: { refresh: "Aggiorna", session: "Sessione", tariff: "Tariffa", nextHc: "Prossima F2/F3", start: "Avvia", pause: "Pausa", clear: "Azzera profilo OCPP", empty: "Nessuna wallbox Daze OCPP configurata.", waiting: "In attesa" },
  ja: { refresh: "更新", session: "セッション", tariff: "単価", nextHc: "次回夜間", start: "開始", pause: "一時停止", clear: "プロファイル消去", empty: "Daze OCPP 充電器が未設定です。", waiting: "待機中" },
  zh: { refresh: "刷新", session: "本次会话", tariff: "电价", nextHc: "下次谷电", start: "开始", pause: "暂停", clear: "清除配置", empty: "尚未配置 Daze OCPP 充电桩。", waiting: "待机中" },
  pt: { refresh: "Atualizar", session: "Sessão", tariff: "Tarifa", nextHc: "Próxima econômica", start: "Iniciar", pause: "Pausa", clear: "Limpar perfil OCPP", empty: "Nenhum carregador Daze OCPP configurado.", waiting: "Aguardando" },
};

function dazePanelLang(hass, uiPref) {
  const pref = uiPref && uiPref !== "auto" ? uiPref : (hass?.language || "fr");
  const code = String(pref).toLowerCase().slice(0, 2);
  return DAZE_PANEL_I18N[code] ? code : "fr";
}

class DazeHcPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._state = null;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._loaded) {
      this._loaded = true;
      this._refresh();
    }
  }

  async _refresh() {
    if (!this._hass) return;
    try {
      this._state = await this._hass.callWS({ type: "daze_hc_planner/get_state" });
    } catch (e) {
      this._state = { chargers: [] };
    }
    this._render();
  }

  async _action(entryId, action) {
    await this._hass.callWS({ type: "daze_hc_planner/action", entry_id: entryId, action });
    await this._refresh();
  }

  _render() {
    const chargers = this._state?.chargers || [];
    const uiPref = chargers[0]?.ui?.dashboard_language || "auto";
    const t = DAZE_PANEL_I18N[dazePanelLang(this._hass, uiPref)];

    const cards = chargers.map((c) => {
      const d = c.data || {};
      const ct = DAZE_PANEL_I18N[dazePanelLang(this._hass, c.ui?.dashboard_language || uiPref)];
      return `
        <div style="background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#e2e8f0);border-radius:12px;padding:20px;margin-bottom:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <div>
              <h2 style="margin:0;font-size:18px;">${c.cpid}</h2>
              <div style="font-size:12px;opacity:.7;">${d.planner_state || d.ocpp_status || ct.waiting}</div>
            </div>
            <div style="font-family:monospace;font-size:20px;font-weight:600;color:#0f766e;">
              ${d.target_amps ?? 0} A
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;font-size:13px;margin-bottom:16px;">
            <div><span style="opacity:.6;">${ct.session}:</span> <strong>${d.session_kwh ?? 0} kWh</strong></div>
            <div><span style="opacity:.6;">${ct.tariff}:</span> <strong>${d.tariff_price ?? "-"} ${d.currency_symbol ?? "€"}/kWh</strong></div>
            <div><span style="opacity:.6;">${ct.nextHc}:</span> <strong>${d.next_hc_start ?? "-"}</strong></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button data-entry="${c.entry_id}" data-act="start" style="background:#0f766e;color:#fff;border:none;border-radius:8px;padding:8px 14px;cursor:pointer;">${ct.start}</button>
            <button data-entry="${c.entry_id}" data-act="pause" style="background:var(--secondary-background-color,#f1f5f9);border:none;border-radius:8px;padding:8px 14px;cursor:pointer;">${ct.pause}</button>
            <button data-entry="${c.entry_id}" data-act="clear_profile" style="background:var(--secondary-background-color,#f1f5f9);border:none;border-radius:8px;padding:8px 14px;cursor:pointer;">${ct.clear}</button>
          </div>
        </div>
      `;
    }).join("");

    this.shadowRoot.innerHTML = `
      <div style="max-width:960px;margin:0 auto;padding:24px;font-family:var(--paper-font-body1_-_font-family, sans-serif);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
          <h1 style="margin:0;font-size:24px;">Daze Home OCPP</h1>
          <button id="refresh" style="border:1px solid var(--divider-color,#cbd5e1);background:transparent;border-radius:8px;padding:6px 12px;cursor:pointer;">${t.refresh}</button>
        </div>
        ${cards || `<p>${t.empty}</p>`}
      </div>
    `;

    this.shadowRoot.getElementById("refresh")?.addEventListener("click", () => this._refresh());
    this.shadowRoot.querySelectorAll("button[data-act]").forEach((btn) => {
      btn.addEventListener("click", () => this._action(btn.dataset.entry, btn.dataset.act));
    });
  }
}

if (!customElements.get("daze-hc-planner-panel")) {
  customElements.define("daze-hc-planner-panel", DazeHcPanel);
}
