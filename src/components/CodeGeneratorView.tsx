import { Download, FileCode2, FileJson, FileText, Image as ImageIcon, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DazeIntegrationConfig, GeneratedFile } from '../types/config';
import { downloadSingleFile } from '../utils/zipExport';
import { CopyButton } from './CopyButton';

interface CodeGeneratorViewProps {
  config: DazeIntegrationConfig;
  files: GeneratedFile[];
  onChangeConfig: (patch: Partial<DazeIntegrationConfig>) => void;
  onDownloadZip: () => void;
  downloadingZip: boolean;
}

type FileCategoryFilter =
  | 'all'
  | 'core'
  | 'platforms'
  | 'frontend'
  | 'translations'
  | 'validation'
  | 'assets'
  | 'docs';

function FileIcon({ language }: { language: GeneratedFile['language'] }) {
  if (language === 'json') {
    return <FileJson className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />;
  }
  if (language === 'python') {
    return <FileCode2 className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />;
  }
  if (language === 'javascript') {
    return <FileCode2 className="h-4 w-4 text-sky-700 shrink-0" aria-hidden="true" />;
  }
  if (language === 'yaml' || language === 'toml') {
    return <FileCode2 className="h-4 w-4 text-violet-600 shrink-0" aria-hidden="true" />;
  }
  if (language === 'image') {
    return <ImageIcon className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />;
  }
  return <FileText className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />;
}

export function CodeGeneratorView({
  config,
  files,
  onChangeConfig,
  onDownloadZip,
  downloadingZip,
}: CodeGeneratorViewProps) {
  const [selectedPath, setSelectedPath] = useState<string>(() => files[3]?.path ?? files[0]?.path ?? '');
  const [categoryFilter, setCategoryFilter] = useState<FileCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((file) => {
      const catOk = categoryFilter === 'all' || file.category === categoryFilter;
      const queryOk =
        !q ||
        file.filename.toLowerCase().includes(q) ||
        file.path.toLowerCase().includes(q) ||
        file.description.toLowerCase().includes(q);
      return catOk && queryOk;
    });
  }, [files, categoryFilter, searchQuery]);

  const activeFile = useMemo(() => {
    return (
      files.find((f) => f.path === selectedPath) ??
      filteredFiles[0] ??
      files[0]
    );
  }, [files, filteredFiles, selectedPath]);

  const lines = useMemo(() => (activeFile ? activeFile.content.split('\n') : []), [activeFile]);

  return (
    <div className="space-y-8">
      <section className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
        <div className="space-y-3">
          <p className="text-xs font-medium text-teal-800">
            custom_components/{config.integrationDomain}/ · Prêt à copier dans Home Assistant
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 max-w-3xl">
            Code source de l’intégration générée
          </h1>
          <p className="text-base text-slate-600 max-w-3xl leading-relaxed">
            Ce composant complet s’appuie sur <code className="font-mono text-sm">lbbrhzn/ocpp</code> via
            le bus Home Assistant standard (<code className="font-mono text-sm">after_dependencies: ["ocpp", "recorder"]</code>),
            inclut le moteur tarifaire (<code className="font-mono text-sm">tariff.py</code>), le panneau latéral et la carte Lovelace recto-verso.
          </p>
        </div>

        <button
          type="button"
          onClick={onDownloadZip}
          disabled={downloadingZip}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>{downloadingZip ? 'Création du ZIP...' : 'Télécharger le package .zip'}</span>
        </button>
      </section>

      {/* Integration Identity Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-600">Nom affiché dans HA</span>
          <input
            type="text"
            value={config.integrationName}
            onChange={(e) => onChangeConfig({ integrationName: e.target.value })}
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-600">Domaine (dossier Python)</span>
          <input
            type="text"
            value={config.integrationDomain}
            onChange={(e) =>
              onChangeConfig({
                integrationDomain: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
              })
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
        </label>

        <label className="flex items-center gap-2.5 pt-5 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={config.useTxDefaultProfile}
            onChange={(e) => onChangeConfig({ useTxDefaultProfile: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 accent-teal-700"
          />
          <span>Forcer TxDefaultProfile (conn_id=0)</span>
        </label>

        <label className="flex items-center gap-2.5 pt-5 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={config.clearProfileOnStop}
            onChange={(e) => onChangeConfig({ clearProfileOnStop: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 accent-teal-700"
          />
          <span>Purger le profil à l’arrêt HC</span>
        </label>
      </section>

      {/* Code Explorer Split View */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px]">
        {/* Left File Tree */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-slate-50/50">
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="relative">
              <Search
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrer les fichiers..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'all', label: 'Tous' },
                  { id: 'core', label: 'Cœur' },
                  { id: 'platforms', label: 'Entités' },
                  { id: 'frontend', label: 'UI JS' },
                  { id: 'translations', label: 'i18n' },
                  { id: 'validation', label: 'CI / HACS' },
                  { id: 'assets', label: 'Images' },
                  { id: 'docs', label: 'Docs' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === cat.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-[300px] lg:max-h-[540px]">
            {filteredFiles.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Aucun fichier ne correspond à votre filtre.
              </div>
            ) : (
              filteredFiles.map((file) => {
                const isSelected = activeFile?.path === file.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`w-full px-4 py-3 text-left transition-colors flex items-start gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600 ${
                      isSelected ? 'bg-teal-50/90' : 'hover:bg-white'
                    }`}
                  >
                    <span className="mt-0.5">
                      <FileIcon language={file.language} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block font-mono text-xs truncate ${
                          isSelected ? 'font-semibold text-teal-950' : 'font-medium text-slate-800'
                        }`}
                      >
                        {file.filename}
                      </span>
                      <span className="block text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                        {file.description}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Code Viewer */}
        <div className="lg:col-span-8 flex flex-col bg-slate-950 text-slate-100 min-w-0">
          {activeFile && (
            <>
              <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-medium text-white truncate">
                    {activeFile.path}
                  </div>
                  <div className="text-xs text-slate-400 truncate mt-0.5 tabular-nums">
                    {activeFile.language === 'image'
                      ? `Image PNG · ${activeFile.description}`
                      : `${lines.length} lignes · ${activeFile.description}`}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeFile.language !== 'image' && (
                    <CopyButton
                      text={activeFile.content}
                      label="Copier"
                      className="!bg-slate-800 !border-slate-700 !text-slate-200 hover:!bg-slate-700"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => downloadSingleFile(activeFile)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Fichier</span>
                  </button>
                </div>
              </div>

              {activeFile.language === 'image' && activeFile.assetUrl ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 gap-4 max-h-[540px]">
                  <img
                    src={activeFile.assetUrl}
                    alt={activeFile.description}
                    referrerPolicy="no-referrer"
                    className="max-h-[420px] w-auto rounded-xl border border-slate-800 shadow-lg object-contain bg-slate-900"
                  />
                  <p className="text-xs text-slate-400 text-center max-w-md">
                    {activeFile.description} — chemin dans le dépôt GitHub :{' '}
                    <code className="font-mono text-teal-300">{activeFile.path}</code>
                  </p>
                </div>
              ) : (
                <div className="flex-1 overflow-auto max-h-[540px] p-4">
                  <table className="w-full border-collapse font-mono text-xs leading-6">
                    <tbody>
                      {lines.map((line, i) => (
                        <tr key={i} className="hover:bg-slate-900/80">
                          <td className="select-none pr-4 text-right align-top text-slate-600 tabular-nums w-10">
                            {i + 1}
                          </td>
                          <td className="whitespace-pre text-slate-200">{line || ' '}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
