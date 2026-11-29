import { useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { SUPABASE_SQL_FILES } from '../data/supabaseSqlTemplates';

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function SchemaWorkbenchView() {
  const [activeFileId, setActiveFileId] = useState(SUPABASE_SQL_FILES[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeFile =
    SUPABASE_SQL_FILES.find((f) => f.id === activeFileId) || SUPABASE_SQL_FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedId(activeFile.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Fallback copy via textarea if clipboard permission is blocked
      const el = document.createElement('textarea');
      el.value = activeFile.content;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedId(activeFile.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handleDownloadAllSql = () => {
    const bundle = SUPABASE_SQL_FILES.filter((f) => f.language === 'sql')
      .map((f) => f.content)
      .join('\n\n');
    downloadTextFile('flatscout_supabase_postgis_all.sql', bundle);
  };

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-6">
      {/* Header */}
      <div className="pb-5 border-b border-slate-200 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Supabase (PostgreSQL + PostGIS) Schema &amp; Starter Kit
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Production SQL migrations, GiST spatial indexes, ST_Covers auto-tagging triggers, weighted GeoJSON RPCs, RLS policies, and Next.js + Leaflet client starter.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadAllSql}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download Combined SQL</span>
        </button>
      </div>

      {/* Spatial Architecture Overview Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div className="p-4 bg-white border border-slate-200 rounded-lg">
          <div className="font-mono font-semibold text-slate-900">
            public.micro_markets
          </div>
          <div className="mt-1 text-slate-500">
            geography(Polygon, 4326) · GiST index · 5 pillar columns · Cauvery % &amp; AQI
          </div>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-lg">
          <div className="font-mono font-semibold text-slate-900">
            public.apartments
          </div>
          <div className="mt-1 text-slate-500">
            geography(Point, 4326) · Generated ₹/sq ft · Auto-linked via ST_Covers trigger
          </div>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-lg">
          <div className="font-mono font-semibold text-slate-900">
            get_ranked_micro_markets()
          </div>
          <div className="mt-1 text-slate-500">
            SQL RPC returning ST_AsGeoJSON polygons + dynamic 5-pillar weighted score
          </div>
        </div>
        <div className="p-4 bg-white border border-slate-200 rounded-lg">
          <div className="font-mono font-semibold text-slate-900">
            find_apartments_within_radius()
          </div>
          <div className="mt-1 text-slate-500">
            ST_DWithin commute radius filter around workplace or Namma Metro station
          </div>
        </div>
      </div>

      {/* 2-Column Code Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left File Selector */}
        <nav className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 overflow-hidden">
          {SUPABASE_SQL_FILES.map((file) => {
            const isActive = file.id === activeFile.id;
            return (
              <button
                key={file.id}
                type="button"
                onClick={() => setActiveFileId(file.id)}
                className={`w-full p-4 text-left transition-colors ${
                  isActive ? 'bg-slate-900 text-white' : 'bg-white hover:bg-slate-50 text-slate-900'
                }`}
              >
                <div className="flex items-center gap-2 font-mono text-xs font-semibold">
                  <FileCode2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-teal-400' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{file.filename}</span>
                </div>
                <div
                  className={`mt-1 text-xs font-medium ${
                    isActive ? 'text-slate-200' : 'text-slate-700'
                  }`}
                >
                  {file.title}
                </div>
                <p
                  className={`mt-1 text-[11px] leading-relaxed ${
                    isActive ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {file.summary}
                </p>
              </button>
            );
          })}
        </nav>

        {/* Right Code Viewer */}
        <div className="lg:col-span-8 bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-mono text-xs font-medium text-slate-100 truncate">
                {activeFile.filename}
              </div>
              <div className="text-[11px] text-slate-400">
                {activeFile.content.split('\n').length} lines ·{' '}
                {activeFile.language.toUpperCase()}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
              >
                {copiedId === activeFile.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile(activeFile.filename, activeFile.content)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-600 rounded-md transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>

          <pre className="p-4 text-[12px] leading-6 font-mono text-slate-200 overflow-x-auto max-h-[640px] overflow-y-auto">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
