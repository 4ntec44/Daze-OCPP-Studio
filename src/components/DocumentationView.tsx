import { BookOpen, Cpu, Download, FileText, Settings2 } from 'lucide-react';
import { DazeIntegrationConfig, DocTab, GeneratedFile, NavSection } from '../types/config';
import { downloadSingleFile } from '../utils/zipExport';
import { ArchitectureView } from './ArchitectureView';
import { CopyButton } from './CopyButton';
import { DazeSetupView } from './DazeSetupView';

interface DocumentationViewProps {
  activeDocTab: DocTab;
  onSelectDocTab: (tab: DocTab) => void;
  config: DazeIntegrationConfig;
  files: GeneratedFile[];
  onChangeConfig: (patch: Partial<DazeIntegrationConfig>) => void;
  checkedIds: string[];
  onToggleCheck: (id: string) => void;
  onResetChecklist: () => void;
  onNavigate: (section: NavSection) => void;
  onOpenScheduler?: () => void;
}

const DOC_TABS: Array<{ id: DocTab; label: string; icon: typeof Cpu }> = [
  { id: 'architecture', label: 'Architecture OCPP', icon: Cpu },
  { id: 'daze-setup', label: 'Borne Daze Home', icon: Settings2 },
  { id: 'readme', label: 'README.md', icon: FileText },
  { id: 'documentation', label: 'DOCUMENTATION.md', icon: BookOpen },
];

export function DocumentationView({
  activeDocTab,
  onSelectDocTab,
  config,
  files,
  onChangeConfig,
  checkedIds,
  onToggleCheck,
  onResetChecklist,
  onNavigate,
  onOpenScheduler,
}: DocumentationViewProps) {
  const readmeFile = files.find((f) => f.filename === 'README.md');
  const documentationFile = files.find((f) => f.filename === 'DOCUMENTATION.md');

  const handleInternalNavigate = (section: NavSection) => {
    onNavigate(section);
  };

  const renderMarkdownViewer = (file: GeneratedFile | undefined, subtitle: string) => {
    if (!file) return null;
    const lines = file.content.split('\n');
    return (
      <section className="space-y-4">
        <div className="space-y-2">
          <p className="text-xs font-medium text-teal-800">{subtitle}</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
            {file.filename}
          </h1>
          <p className="text-base text-slate-600 max-w-3xl leading-relaxed">
            {file.description}. Ce fichier est synchronisé avec vos réglages et inclus automatiquement dans l’archive <code className="font-mono text-sm">.zip</code>.
          </p>
        </div>

        <div className="bg-slate-950 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-200 tabular-nums">
              {file.path} · {lines.length} lignes
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <CopyButton
                text={file.content}
                label="Copier le Markdown"
                className="!bg-slate-800 !border-slate-700 !text-slate-200 hover:!bg-slate-700"
              />
              <button
                type="button"
                onClick={() => downloadSingleFile(file)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Télécharger</span>
              </button>
            </div>
          </div>

          <pre className="p-5 text-xs font-mono text-slate-200 overflow-x-auto max-h-[640px] leading-relaxed whitespace-pre-wrap">
            {file.content}
          </pre>
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-8">
      {/* Sub-navigation bar inside Documentation */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap items-center gap-1">
        {DOC_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeDocTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectDocTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeDocTab === 'architecture' && (
        <ArchitectureView
          config={config}
          onChangeConfig={onChangeConfig}
          onNavigate={handleInternalNavigate}
          onOpenDazeSetup={() => onSelectDocTab('daze-setup')}
        />
      )}

      {activeDocTab === 'daze-setup' && (
        <DazeSetupView
          config={config}
          onChangeConfig={onChangeConfig}
          checkedIds={checkedIds}
          onToggleCheck={onToggleCheck}
          onResetChecklist={onResetChecklist}
          onNavigate={handleInternalNavigate}
          onOpenScheduler={onOpenScheduler}
        />
      )}

      {activeDocTab === 'readme' &&
        renderMarkdownViewer(readmeFile, 'Résumé des fonctionnalités · Racine du dépôt')}

      {activeDocTab === 'documentation' &&
        renderMarkdownViewer(
          documentationFile,
          'Documentation exhaustive · Architecture OCPP & Borne Daze Home',
        )}
    </div>
  );
}
