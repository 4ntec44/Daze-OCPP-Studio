import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { OCPP_CONTRACT } from '../data/presets';
import { ControlStrategy, DazeIntegrationConfig, NavSection } from '../types/config';

interface ArchitectureViewProps {
  config: DazeIntegrationConfig;
  onChangeConfig: (patch: Partial<DazeIntegrationConfig>) => void;
  onNavigate: (section: NavSection) => void;
  onOpenDazeSetup?: () => void;
}

type ArchNodeId = 'daze' | 'ws' | 'ocpp' | 'bus' | 'planner';

const NODE_DETAILS: Record<
  ArchNodeId,
  {
    title: string;
    subtitle: string;
    summary: string;
    specs: Array<{ label: string; value: string }>;
  }
> = {
  daze: {
    title: 'Borne Daze Home (Dazebox)',
    subtitle: 'Client OCPP 1.6-J · Réseau local',
    summary:
      'La borne initie une connexion WebSocket persistante vers Home Assistant. Elle envoie BootNotification, StatusNotification et MeterValues, et applique les consignes SetChargingProfile ou RemoteStopTransaction.',
    specs: [
      { label: 'Protocole', value: 'OCPP 1.6-J (JSON sur WebSocket)' },
      { label: 'Configuration', value: 'Application mobile Daze → OCPP' },
      { label: 'Réseau conseillé', value: 'Ethernet RJ45 (stabilité nocturne)' },
      { label: 'Identifiant', value: 'Charge Box ID = cpid (sensible à la casse)' },
    ],
  },
  ws: {
    title: 'Tunnel WebSocket local',
    subtitle: 'Port TCP 9000 · LAN privé',
    summary:
      'Transport bidirectionnel temps réel entre la Daze Home et le serveur central OCPP hébergé par Home Assistant. En réseau local sans certificat SSL, utiliser ws:// (Profil de sécurité 0/1).',
    specs: [
      { label: 'Schéma recommandé', value: 'ws://<IP_HA>:9000' },
      { label: 'Sécurisé (TLS)', value: 'wss://<domaine>:9000 (certificat valide)' },
      { label: 'Flux sortant borne', value: 'BootNotification, Heartbeat, MeterValues' },
      { label: 'Flux entrant borne', value: 'SetChargingProfile, ClearChargingProfile, RemoteStop' },
    ],
  },
  ocpp: {
    title: 'Intégration lbbrhzn/ocpp',
    subtitle: 'Serveur Central (CSMS) dans Home Assistant',
    summary:
      'Gère le serveur WebSocket OCPP 1.6, la session avec la Daze Home et expose les entités standard Home Assistant ainsi que les services du domaine ocpp.',
    specs: [
      { label: 'Source', value: 'HACS · lbbrhzn/ocpp' },
      { label: 'Option clé Daze', value: 'Force Smart Charging feature profile' },
      { label: 'Entités clés', value: 'status_connector, transaction_id, charge_control' },
      { label: 'Services clés', value: 'ocpp.set_charge_rate, ocpp.clear_profile' },
    ],
  },
  bus: {
    title: 'Bus d’états et services Home Assistant',
    subtitle: 'Découplage propre sans import privé',
    summary:
      'Votre nouvelle intégration n’a pas besoin de modifier ni d’importer le code Python de lbbrhzn/ocpp. Elle reste résiliente aux mises à jour en utilisant uniquement hass.states et hass.services.async_call.',
    specs: [
      { label: 'Écoute temps réel', value: 'async_track_state_change_event' },
      { label: 'Découverte entités', value: 'entity_registry (plateforme ocpp + cpid)' },
      { label: 'Ordre de chargement', value: 'after_dependencies: ["ocpp"]' },
      { label: 'Appels commandes', value: 'hass.services.async_call("ocpp", ...)' },
    ],
  },
  planner: {
    title: 'Nouvelle intégration daze_hc_planner',
    subtitle: 'Coordinateur Heures Creuses & sécurité flash',
    summary:
      'Observe l’état de branchement, les fenêtres Heures Creuses (ou un capteur tarifaire externe) et l’énergie cible. Applique un délai minimum de 60 s et un hystérésis de 1 A pour protéger la borne.',
    specs: [
      { label: 'Entités créées', value: 'switch, number, select, sensor, time' },
      { label: 'Modes', value: 'HC uniquement, HC + départ, Immédiate, Arrêt' },
      { label: 'Protection borne', value: 'Cooldown 60 s + hystérésis ≥ 1 A' },
      { label: 'Configuration UI', value: 'ConfigFlow + OptionsFlow en français' },
    ],
  },
};

const STRATEGIES: Array<{
  id: ControlStrategy;
  title: string;
  apiUsed: string;
  wear: string;
  pros: string;
  cons: string;
}> = [
  {
    id: 'hybrid',
    title: 'Hybride (recommandé)',
    apiUsed: 'ocpp.set_charge_rate + switch.charge_control',
    wear: 'Faible',
    pros: 'Garantit le démarrage propre de la session, module en RAM via profil OCPP et coupe proprement en fin de créneau HC.',
    cons: 'Requiert « Force Smart Charging feature profile » actif dans lbbrhzn/ocpp.',
  },
  {
    id: 'smart_profile',
    title: 'Profils OCPP seuls (Smart Charging)',
    apiUsed: 'ocpp.set_charge_rate (TxProfile / TxDefaultProfile)',
    wear: 'Très faible',
    pros: 'Évite les RemoteStart/RemoteStop répétés et n’écrit pas dans la flash via number.maximum_current.',
    cons: 'Selon le véhicule, une pause prolongée à 0 A peut mettre le BMS en veille profonde.',
  },
  {
    id: 'charge_control',
    title: 'Interrupteur direct (fallback)',
    apiUsed: 'switch.<cpid>_charge_control (turn_on / turn_off)',
    wear: 'Faible',
    pros: 'Fonctionne même si le firmware Daze refuse les profils SetChargingProfile.',
    cons: 'Tout-ou-rien (ne permet pas de limiter le courant en secours HP).',
  },
];

export function ArchitectureView({
  config,
  onChangeConfig,
  onNavigate,
  onOpenDazeSetup,
}: ArchitectureViewProps) {
  const [selectedNode, setSelectedNode] = useState<ArchNodeId>('ocpp');
  const [contractFilter, setContractFilter] = useState<'all' | 'entity' | 'service'>('all');

  const activeNode = NODE_DETAILS[selectedNode];
  const filteredContract = OCPP_CONTRACT.filter((item) =>
    contractFilter === 'all' ? true : item.kind === contractFilter,
  );

  return (
    <div className="space-y-10">
      {/* Intro & Single Focal Headline */}
      <section className="space-y-3">
        <p className="text-xs font-medium text-teal-800">
          OCPP 1.6-J · Intégration lbbrhzn/ocpp · Architecture locale sans cloud
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 max-w-3xl">
          Connecter une borne Daze Home à votre planificateur Heures Creuses
        </h1>
        <p className="text-base text-slate-600 max-w-3xl leading-relaxed">
          L’intégration personnalisée <code className="font-mono text-sm text-slate-800">lbbrhzn/ocpp</code> agit
          comme serveur central OCPP 1.6 dans Home Assistant. Votre nouvelle intégration la pilote proprement
          via le bus standard d’états et de services, sans dépendance interne fragile.
        </p>
      </section>

      {/* Interactive Architecture Flow */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              01. Chaîne de communication complète
            </h2>
            <p className="text-sm text-slate-500">
              Sélectionnez un maillon pour inspecter son rôle exact et les messages échangés.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {config.wsScheme}://{config.haHost}:{config.ocppPort} · {config.cpid}
          </span>
        </div>

        {/* Clean SVG + Interactive Node Grid */}
        <div className="overflow-x-auto pb-2">
          <div className="min-w-[780px] grid grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr] items-center gap-2">
            {(
              [
                { id: 'daze' as ArchNodeId, title: 'Daze Home', sub: 'Client OCPP 1.6' },
                { id: 'ws' as ArchNodeId, title: `${config.wsScheme}:// :${config.ocppPort}`, sub: 'WebSocket LAN' },
                { id: 'ocpp' as ArchNodeId, title: 'lbbrhzn/ocpp', sub: 'Serveur CSMS' },
                { id: 'bus' as ArchNodeId, title: 'Bus HA', sub: 'États & services' },
                { id: 'planner' as ArchNodeId, title: config.integrationDomain, sub: 'Planificateur HC' },
              ] as const
            ).map((node, index) => {
              const isSelected = selectedNode === node.id;
              return (
                <div key={node.id} className="contents">
                  <button
                    type="button"
                    onClick={() => setSelectedNode(node.id)}
                    className={`rounded-lg border px-4 py-4 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/70 text-teal-950'
                        : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <span className="block text-sm font-semibold truncate">{node.title}</span>
                    <span className="block mt-1 text-xs text-slate-500 truncate">{node.sub}</span>
                  </button>
                  {index < 4 && (
                    <div className="flex items-center justify-center text-slate-300" aria-hidden="true">
                      <svg width="26" height="16" viewBox="0 0 26 16" fill="none">
                        <path
                          d="M2 8H24M24 8L19 3M24 8L19 13M2 8L7 3M2 8L7 13"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Node Details */}
        <div className="border-t border-slate-200 pt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 space-y-2">
            <div className="text-xs text-slate-500">{activeNode.subtitle}</div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              {activeNode.title}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">{activeNode.summary}</p>
          </div>
          <div className="lg:col-span-6">
            <dl className="divide-y divide-slate-100 border-t border-b border-slate-100">
              {activeNode.specs.map((spec) => (
                <div
                  key={spec.label}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm"
                >
                  <dt className="text-slate-500 shrink-0">{spec.label}</dt>
                  <dd className="font-mono text-xs text-slate-900 sm:text-right">{spec.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* Control Strategy Selector */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            02. Stratégie de commande vers lbbrhzn/ocpp
          </h2>
          <p className="text-sm text-slate-500">
            La stratégie sélectionnée est immédiatement répercutée dans <code className="font-mono text-xs">coordinator.py</code> et dans le package ZIP généré.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {STRATEGIES.map((strategy) => {
            const active = config.controlStrategy === strategy.id;
            return (
              <button
                key={strategy.id}
                type="button"
                onClick={() => onChangeConfig({ controlStrategy: strategy.id })}
                className={`rounded-xl border p-5 text-left transition-colors flex flex-col h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                  active
                    ? 'border-teal-600 bg-white ring-1 ring-teal-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-slate-900">
                    {strategy.title}
                  </span>
                  <span className={`text-xs font-medium ${active ? 'text-teal-700' : 'text-slate-400'}`}>
                    {active ? 'Active' : 'Choisir'}
                  </span>
                </div>
                <code className="mt-2 block text-xs font-mono text-slate-600 break-words">
                  {strategy.apiUsed}
                </code>
                <p className="mt-3 text-sm text-slate-600 leading-relaxed flex-1">{strategy.pros}</p>
                <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
                  <span>Usure flash : {strategy.wear}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{strategy.cons}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Entities & Services Contract Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              03. Contrat d’interface avec lbbrhzn/ocpp
            </h2>
            <p className="text-sm text-slate-500">
              Entités observées et services invoqués par <code className="font-mono text-xs">{config.integrationDomain}</code>.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(
              [
                { id: 'all', label: 'Tout' },
                { id: 'entity', label: 'Entités' },
                { id: 'service', label: 'Services' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setContractFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  contractFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-6 py-3">Identifiant (cpid = {config.cpid})</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Rôle &amp; usage dans la planification</th>
                <th className="px-6 py-3">Point de vigilance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredContract.map((row) => {
                const resolvedName = row.name.replace('<cpid>', config.cpid);
                return (
                  <tr key={row.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-6 py-3.5 align-top">
                      <code className="font-mono text-xs text-slate-900 font-medium whitespace-nowrap">
                        {resolvedName}
                      </code>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-slate-500 whitespace-nowrap">
                      {row.type}
                    </td>
                    <td className="px-4 py-3.5 align-top text-slate-700 leading-relaxed max-w-md">
                      <div>{row.role}</div>
                      <div className="mt-1 text-xs text-slate-500">{row.usage}</div>
                    </td>
                    <td className="px-6 py-3.5 align-top text-xs text-amber-800 leading-relaxed max-w-xs">
                      {row.caveat}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Remarque : l’écriture répétée sur <code className="font-mono">number.{config.cpid}_maximum_current</code> est volontairement évitée au profit des profils <code className="font-mono">ocpp.set_charge_rate</code>.
          </p>
          <button
            type="button"
            onClick={() => (onOpenDazeSetup ? onOpenDazeSetup() : onNavigate('documentation'))}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-800 hover:text-teal-950 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Configurer la borne Daze</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}
