import { useEffect, useMemo, useState } from 'react';
import { Download, Menu } from 'lucide-react';
import { CodeGeneratorView } from './components/CodeGeneratorView';
import { DashboardPreviewView } from './components/DashboardPreviewView';
import { DocumentationView } from './components/DocumentationView';
import { Sidebar } from './components/Sidebar';
import { DEFAULT_CONFIG, SETUP_CHECKLIST } from './data/presets';
import { DashboardTab, DazeIntegrationConfig, DocTab, NavSection } from './types/config';
import { generateIntegrationFiles } from './utils/haGenerator';
import { downloadIntegrationZip } from './utils/zipExport';

const STORAGE_CONFIG_KEY = 'daze_ocpp_studio_config_v1';
const STORAGE_CHECKLIST_KEY = 'daze_ocpp_studio_checklist_v1';

const SECTION_TITLES: Record<NavSection, string> = {
  'dashboard-preview': 'Tableau de bord',
  'code-generator': 'Code Intégration Home Assistant',
  documentation: 'Documentation (Architecture OCPP & Borne Daze)',
};

function loadSavedConfig(): DazeIntegrationConfig {
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<DazeIntegrationConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      hcSlots:
        Array.isArray(parsed.hcSlots) && parsed.hcSlots.length === 48
          ? parsed.hcSlots
          : DEFAULT_CONFIG.hcSlots,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function loadSavedChecklist(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_CHECKLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard-preview');
  const [activeDashboardTab, setActiveDashboardTab] = useState<DashboardTab>('overview');
  const [activeDocTab, setActiveDocTab] = useState<DocTab>('architecture');
  const [config, setConfig] = useState<DazeIntegrationConfig>(loadSavedConfig);
  const [checkedIds, setCheckedIds] = useState<string[]>(loadSavedChecklist);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CHECKLIST_KEY, JSON.stringify(checkedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [checkedIds]);

  const generatedFiles = useMemo(() => generateIntegrationFiles(config), [config]);

  const handleChangeConfig = (patch: Partial<DazeIntegrationConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleToggleCheck = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleResetChecklist = () => {
    setCheckedIds([]);
  };

  const handleDownloadZip = async () => {
    setDownloadingZip(true);
    try {
      await downloadIntegrationZip(generatedFiles, config.integrationDomain);
      setToastMessage(`Archive ${config.integrationDomain}.zip téléchargée`);
      window.setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        config={config}
        checklistCompleted={checkedIds.length}
        checklistTotal={SETUP_CHECKLIST.length}
        fileCount={generatedFiles.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb + Single Primary CTA */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu"
              className="lg:hidden rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">
                Daze Home · OCPP 1.6
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 truncate">
                {SECTION_TITLES[activeSection]}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={downloadingZip}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{downloadingZip ? 'Export...' : 'Télécharger .zip'}</span>
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-8 sm:py-10 max-w-6xl w-full mx-auto">
          {activeSection === 'dashboard-preview' && (
            <DashboardPreviewView
              activeTab={activeDashboardTab}
              onSelectTab={setActiveDashboardTab}
              config={config}
              onChangeConfig={handleChangeConfig}
              onNavigate={setActiveSection}
            />
          )}
          {activeSection === 'code-generator' && (
            <CodeGeneratorView
              config={config}
              files={generatedFiles}
              onChangeConfig={handleChangeConfig}
              onDownloadZip={handleDownloadZip}
              downloadingZip={downloadingZip}
            />
          )}
          {activeSection === 'documentation' && (
            <DocumentationView
              activeDocTab={activeDocTab}
              onSelectDocTab={setActiveDocTab}
              config={config}
              files={generatedFiles}
              onChangeConfig={handleChangeConfig}
              checkedIds={checkedIds}
              onToggleCheck={handleToggleCheck}
              onResetChecklist={handleResetChecklist}
              onNavigate={setActiveSection}
              onOpenScheduler={() => {
                setActiveDashboardTab('scheduler');
                setActiveSection('dashboard-preview');
              }}
            />
          )}
        </main>

        <footer className="border-t border-slate-200 px-4 sm:px-8 py-4 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 max-w-6xl w-full mx-auto">
          <span>Daze OCPP Studio · Intégration locale pour Home Assistant</span>
          <span className="font-mono">{config.integrationDomain}</span>
        </footer>
      </div>

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
