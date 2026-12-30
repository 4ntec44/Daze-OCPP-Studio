import { BookOpen, Code2, LayoutDashboard, X } from 'lucide-react';
import { DazeIntegrationConfig, NavSection } from '../types/config';
import { ampsToKw } from '../utils/simulation';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  config: DazeIntegrationConfig;
  checklistCompleted: number;
  checklistTotal: number;
  fileCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const INTEGRATION_NAV: Array<{
  id: NavSection;
  label: string;
  sublabel: string;
  icon: typeof BookOpen;
}> = [
  {
    id: 'dashboard-preview',
    label: 'Tableau de bord',
    sublabel: 'Aperçu, historique, planif. & diag.',
    icon: LayoutDashboard,
  },
  {
    id: 'code-generator',
    label: 'Code Intégration',
    sublabel: 'Composant Python & JS HA',
    icon: Code2,
  },
];

const DOC_NAV: Array<{
  id: NavSection;
  label: string;
  sublabel: string;
  icon: typeof BookOpen;
}> = [
  {
    id: 'documentation',
    label: 'Documentation',
    sublabel: 'Architecture, Daze & guides',
    icon: BookOpen,
  },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  config,
  checklistCompleted,
  checklistTotal,
  fileCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const maxPowerKw = ampsToKw(config.hcAmps, config.voltage, config.phases);

  const renderNavItem = (item: (typeof INTEGRATION_NAV)[number]) => {
    const Icon = item.icon;
    const isActive = activeSection === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          onSelectSection(item.id);
          onCloseMobile();
        }}
        className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
          isActive
            ? 'bg-teal-50 text-teal-900'
            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <Icon
          className={`h-4 w-4 shrink-0 ${isActive ? 'text-teal-700' : 'text-slate-400'}`}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <span className={`block text-sm truncate ${isActive ? 'font-semibold' : 'font-medium'}`}>
            {item.label}
          </span>
          <span className={`block text-xs truncate ${isActive ? 'text-teal-700/80' : 'text-slate-400'}`}>
            {item.sublabel}
          </span>
        </span>
      </button>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between px-6 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            onSelectSection('dashboard-preview');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded cursor-pointer"
        >
          <img
            src="/src/assets/images/daze_icon_1798662499365.jpg"
            alt="Icône Daze OCPP Studio"
            referrerPolicy="no-referrer"
            className="h-8 w-8 rounded-lg object-cover shrink-0 shadow-xs"
          />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Daze OCPP Studio
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fermer le menu"
          className="lg:hidden rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Navigation principale">
        <div className="space-y-1">
          <div className="px-3 pb-2 text-xs font-medium text-slate-400">
            Intégration
          </div>
          {INTEGRATION_NAV.map(renderNavItem)}
        </div>

        <div className="space-y-1 pt-4 border-t border-slate-100">
          <div className="px-3 pb-2 text-xs font-medium text-slate-400">
            Référence &amp; Installation
          </div>
          {DOC_NAV.map(renderNavItem)}
        </div>
      </nav>

      {/* Active Configuration Summary */}
      <div className="border-t border-slate-200 px-5 py-4 space-y-3 bg-slate-50/60">
        <div className="text-xs font-medium text-slate-500">Configuration active</div>
        <dl className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500">Borne (CPID)</dt>
            <dd className="font-mono font-medium text-slate-900 truncate">{config.cpid}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500">Charge HC</dt>
            <dd className="font-mono tabular-nums font-medium text-slate-900">
              {config.hcAmps} A · {maxPowerKw.toFixed(1)} kW
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500">Prérequis Daze</dt>
            <dd className="font-mono tabular-nums font-medium text-slate-900">
              {checklistCompleted}/{checklistTotal}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500">Version dépôt</dt>
            <dd className="font-mono font-semibold text-teal-800">v0.0.3</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500">Package généré</dt>
            <dd className="font-mono tabular-nums font-medium text-slate-900">
              {fileCount} fichiers
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
