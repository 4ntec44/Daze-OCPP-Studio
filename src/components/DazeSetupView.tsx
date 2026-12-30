import { Check, ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { SETUP_CHECKLIST, TROUBLESHOOTING_ITEMS } from '../data/presets';
import { DazeIntegrationConfig, NavSection, PhaseMode, WebSocketScheme } from '../types/config';
import { ampsToKw } from '../utils/simulation';
import { CopyButton } from './CopyButton';

interface DazeSetupViewProps {
  config: DazeIntegrationConfig;
  onChangeConfig: (patch: Partial<DazeIntegrationConfig>) => void;
  checkedIds: string[];
  onToggleCheck: (id: string) => void;
  onResetChecklist: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenScheduler?: () => void;
}

export function DazeSetupView({
  config,
  onChangeConfig,
  checkedIds,
  onToggleCheck,
  onResetChecklist,
  onNavigate,
  onOpenScheduler,
}: DazeSetupViewProps) {
  const [openTroubleId, setOpenTroubleId] = useState<string>(TROUBLESHOOTING_ITEMS[0].id);

  const wsBaseUrl = `${config.wsScheme}://${config.haHost.trim() || '192.168.1.50'}:${config.ocppPort}`;
  const wsFullUrl = `${wsBaseUrl}/${config.cpid.trim() || 'daze_home'}`;
  const maxPowerKw = ampsToKw(config.maxAmps, config.voltage, config.phases);

  const groups: Array<{ key: 'ha' | 'daze' | 'validation'; title: string; subtitle: string }> = [
    {
      key: 'ha',
      title: 'Étape A · Serveur OCPP dans Home Assistant',
      subtitle: 'Préparation de lbbrhzn/ocpp pour accepter la connexion de la Daze Home',
    },
    {
      key: 'daze',
      title: 'Étape B · Paramétrage de la borne Daze Home',
      subtitle: 'Réglages à effectuer dans l’application mobile Daze (ou Daze Installer)',
    },
    {
      key: 'validation',
      title: 'Étape C · Vérification et mise en service',
      subtitle: 'Contrôle des entités OCPP puis installation du planificateur',
    },
  ];

  const completedCount = checkedIds.length;
  const totalCount = SETUP_CHECKLIST.length;

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <p className="text-xs font-medium text-teal-800">
          Application mobile Daze · WebSocket local · lbbrhzn/ocpp
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 max-w-3xl">
          Configurer la borne Daze Home pour OCPP 1.6
        </h1>
        <p className="text-base text-slate-600 max-w-3xl leading-relaxed">
          Saisissez l’adresse de votre Home Assistant et les caractéristiques électriques de votre installation.
          Les URL exactes à copier dans l’application Daze ainsi que le code Python généré se mettent à jour instantanément.
        </p>
      </section>

      {/* Network & Hardware Parameters + Live Generated Endpoints */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            01. Paramètres réseau et matériels
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600">IP ou nom d’hôte Home Assistant</span>
              <input
                type="text"
                value={config.haHost}
                onChange={(e) => onChangeConfig({ haHost: e.target.value })}
                placeholder="192.168.1.50"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600">Protocole</span>
                <select
                  value={config.wsScheme}
                  onChange={(e) => onChangeConfig({ wsScheme: e.target.value as WebSocketScheme })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                >
                  <option value="ws">ws:// (LAN)</option>
                  <option value="wss">wss:// (TLS)</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600">Port OCPP</span>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={config.ocppPort}
                  onChange={(e) =>
                    onChangeConfig({ ocppPort: Math.max(1, Number.parseInt(e.target.value, 10) || 9000) })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600">ChargePointID (CPID / N° de série)</span>
              <input
                type="text"
                value={config.cpid}
                onChange={(e) => onChangeConfig({ cpid: e.target.value.replace(/\s+/g, '_') })}
                placeholder="daze_home"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600">Connecteur OCPP</span>
              <input
                type="number"
                min={1}
                max={4}
                value={config.connectorId}
                onChange={(e) =>
                  onChangeConfig({ connectorId: Math.max(1, Number.parseInt(e.target.value, 10) || 1) })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600">Alimentation électrique</span>
              <select
                value={config.phases}
                onChange={(e) => onChangeConfig({ phases: e.target.value as PhaseMode })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              >
                <option value="mono">Monophasé (230 V · jusqu’à 7,4 kW)</option>
                <option value="tri">Triphasé (230 V/phase · jusqu’à 22 kW)</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600">Min borne (A)</span>
                <input
                  type="number"
                  min={6}
                  max={16}
                  value={config.minAmps}
                  onChange={(e) =>
                    onChangeConfig({ minAmps: Math.max(6, Number.parseInt(e.target.value, 10) || 6) })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600">Max borne (A)</span>
                <input
                  type="number"
                  min={10}
                  max={32}
                  value={config.maxAmps}
                  onChange={(e) => {
                    const nextMax = Math.min(32, Math.max(10, Number.parseInt(e.target.value, 10) || 32));
                    onChangeConfig({
                      maxAmps: nextMax,
                      hcAmps: Math.min(config.hcAmps, nextMax),
                      hpFallbackAmps: Math.min(config.hpFallbackAmps, nextMax),
                    });
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                />
              </label>
            </div>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-xs font-medium text-slate-600">
                Capteur externe Heures Creuses optionnel (ex. Linky / Tempo)
              </span>
              <input
                type="text"
                value={config.externalTariffEntity}
                onChange={(e) => onChangeConfig({ externalTariffEntity: e.target.value })}
                placeholder="binary_sensor.rte_tempo_heures_creuses (laisser vide pour utiliser les horaires)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </label>
          </div>
        </div>

        {/* Copyable Values Box for Daze App */}
        <div className="xl:col-span-5 bg-slate-900 text-slate-100 rounded-xl p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Valeurs à saisir dans l’application Daze
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Paramètres → OCPP → Activer la connexion, puis enregistrer et redémarrer la Dazebox.
              </p>
            </div>

            <div className="space-y-3">
              <div className="rounded-lg bg-slate-800/80 border border-slate-700 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">URL serveur (sans suffixe)</span>
                  <CopyButton
                    text={wsBaseUrl}
                    className="!bg-slate-900 !border-slate-600 !text-slate-200 hover:!bg-slate-700"
                  />
                </div>
                <code className="block font-mono text-sm text-teal-300 break-all">{wsBaseUrl}</code>
              </div>

              <div className="rounded-lg bg-slate-800/80 border border-slate-700 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">URL complète (si demandée par le firmware)</span>
                  <CopyButton
                    text={wsFullUrl}
                    className="!bg-slate-900 !border-slate-600 !text-slate-200 hover:!bg-slate-700"
                  />
                </div>
                <code className="block font-mono text-sm text-teal-300 break-all">{wsFullUrl}</code>
              </div>

              <div className="rounded-lg bg-slate-800/80 border border-slate-700 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">Charge Box ID / ChargePointID</span>
                  <CopyButton
                    text={config.cpid}
                    className="!bg-slate-900 !border-slate-600 !text-slate-200 hover:!bg-slate-700"
                  />
                </div>
                <code className="block font-mono text-sm text-white break-all">{config.cpid}</code>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span className="tabular-nums">
              Puissance max : {maxPowerKw.toFixed(1)} kW ({config.phases === 'tri' ? '3 ph' : '1 ph'})
            </span>
            <span>OCPP 1.6-J</span>
          </div>
        </div>
      </section>

      {/* Interactive Checklist */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              02. Liste de contrôle d’installation
            </h2>
            <p className="text-sm text-slate-500 tabular-nums">
              {completedCount} sur {totalCount} étapes validées · Sauvegardé automatiquement dans votre navigateur
            </p>
          </div>
          <button
            type="button"
            onClick={onResetChecklist}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 hover:text-slate-900 self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Réinitialiser</span>
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-teal-600 transition-all duration-200"
            style={{ width: `${totalCount > 0 ? (completedCount / totalCount) * 100 : 0}%` }}
          />
        </div>

        <div className="space-y-6">
          {groups.map((group) => {
            const items = SETUP_CHECKLIST.filter((item) => item.phase === group.key);
            return (
              <div key={group.key} className="space-y-2">
                <div className="pb-1 border-b border-slate-100">
                  <h3 className="text-sm font-semibold text-slate-900">{group.title}</h3>
                  <p className="text-xs text-slate-500">{group.subtitle}</p>
                </div>
                <div className="divide-y divide-slate-100">
                  {items.map((item) => {
                    const checked = checkedIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onToggleCheck(item.id)}
                        className="w-full py-3 flex items-start gap-3.5 text-left hover:bg-slate-50/70 rounded-lg px-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                      >
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                            checked
                              ? 'border-teal-600 bg-teal-600 text-white'
                              : 'border-slate-300 bg-white text-transparent'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span
                            className={`block text-sm font-medium ${
                              checked ? 'text-slate-400 line-through' : 'text-slate-900'
                            }`}
                          >
                            {item.title}
                            {item.critical && !checked && (
                              <span className="ml-2 text-xs font-normal text-amber-700">
                                Essentiel
                              </span>
                            )}
                          </span>
                          <span className="block text-xs text-slate-500 leading-relaxed">
                            {item.detail}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Troubleshooting Accordion */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              03. Particularités Daze Home et dépannage OCPP
            </h2>
            <p className="text-sm text-slate-500">
              Problèmes réellement rencontrés avec les bornes Dazebox et lbbrhzn/ocpp, et leurs solutions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => (onOpenScheduler ? onOpenScheduler() : onNavigate('dashboard-preview'))}
            className="text-sm font-medium text-teal-800 hover:text-teal-950 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Passer au planificateur HC →
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          {TROUBLESHOOTING_ITEMS.map((item) => {
            const isOpen = openTroubleId === item.id;
            return (
              <div key={item.id}>
                <button
                  type="button"
                  onClick={() => setOpenTroubleId(isOpen ? '' : item.id)}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600"
                >
                  <span className="text-sm font-semibold text-slate-900">{item.symptom}</span>
                  {isOpen ? (
                    <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 pt-1 space-y-2.5 text-sm bg-slate-50/40">
                    <div>
                      <span className="font-medium text-slate-700">Cause : </span>
                      <span className="text-slate-600">{item.cause}</span>
                    </div>
                    <div>
                      <span className="font-medium text-teal-800">Solution : </span>
                      <span className="text-slate-700">{item.fix}</span>
                    </div>
                    {item.reference && (
                      <div className="text-xs text-slate-500 font-mono">
                        Référence : {item.reference}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
