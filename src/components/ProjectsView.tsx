import { useMemo, useState } from 'react';
import { MapPin, Plus, Search } from 'lucide-react';
import { useMicroMarkets } from '../lib/markets';
import {
  filterProjects,
  formatIsoDate,
  type ProjectOcFilter,
  type ProjectSort,
  RERA_COMPLETED_LIST_URL,
  titleCase,
} from '../lib/rera';
import type { ReraProject } from '../types/flatscout';

interface ProjectsViewProps {
  projects: ReraProject[];
  isSignedIn: boolean;
  onShowOnMap: (reraId: string) => void;
  onShortlist: (project: ReraProject) => void;
}

const OC_FILTERS: { id: ProjectOcFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'received', label: 'OC received' },
  { id: 'not-listed', label: 'No OC listed' },
];

/**
 * Every Karnataka RERA project inside our areas that has applied for
 * completion: buildings, not flats for sale. Shortlisting a flat in one
 * pre-fills the shortlist form.
 */
export function ProjectsView({ projects, isSignedIn, onShowOnMap, onShortlist }: ProjectsViewProps) {
  const markets = useMicroMarkets();
  const [search, setSearch] = useState('');
  const [marketId, setMarketId] = useState('all');
  const [oc, setOc] = useState<ProjectOcFilter>('all');
  const [sort, setSort] = useState<ProjectSort>('units');

  const marketName = useMemo(() => new Map(markets.map((m) => [m.id, m.name])), [markets]);
  const rows = useMemo(
    () => filterProjects(projects, { search, marketId, oc, sort }),
    [projects, search, marketId, oc, sort]
  );
  const withOc = rows.filter((p) => p.ocReceived === true).length;
  const units = rows.reduce((sum, p) => sum + (p.totalUnits ?? 0), 0);

  return (
    <div className="max-w-[1360px] mx-auto px-4 md:px-6 py-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">RERA Projects</h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Completed or near-complete buildings in your areas, as filed with Karnataka RERA. These are
            buildings, not flats for sale: RERA doesn't list resale or unsold flats with prices. Found a flat
            in one? Add it to your shortlist.
          </p>
        </div>
        {isSignedIn && (
          <div className="flex flex-wrap items-center gap-6 text-xs tabular-nums">
            <Stat label="Projects" value={rows.length.toLocaleString('en-IN')} />
            <div className="h-7 w-px bg-slate-200" />
            <Stat label="With OC" value={`${withOc} / ${rows.length}`} />
            <div className="h-7 w-px bg-slate-200" />
            <Stat label="Flats in them" value={units.toLocaleString('en-IN')} />
          </div>
        )}
      </div>

      {!isSignedIn ? (
        <div className="px-6 py-14 text-center bg-white border border-slate-200 rounded-lg">
          <h3 className="text-sm font-semibold text-slate-900">Sign in to see RERA projects</h3>
          <p className="mt-1.5 text-xs text-slate-500 max-w-md mx-auto">
            The project list is private for now. Use "Email me a sign-in link" at the top.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search project, builder, RERA no..."
                  aria-label="Search projects"
                  className="h-9 w-64 pl-9 pr-3 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                />
              </div>
              <select
                value={marketId}
                onChange={(e) => setMarketId(e.target.value)}
                aria-label="Filter by area"
                className="h-9 px-3 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                <option value="all">All {markets.length} areas</option>
                {markets.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({projects.filter((p) => p.microMarketId === m.id).length})
                  </option>
                ))}
              </select>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as ProjectSort)}
                aria-label="Sort projects"
                className="h-9 px-3 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                <option value="units">Most flats first</option>
                <option value="applied">Recently completed first</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {OC_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={oc === f.id}
                  onClick={() => setOc(f.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    oc === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {rows.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <h3 className="text-sm font-semibold text-slate-900">
                  {projects.length === 0 ? 'No RERA projects loaded' : 'No projects match these filters'}
                </h3>
                <p className="mt-1.5 text-xs text-slate-500">
                  {projects.length === 0 ? 'Run npm run data:rera to import them.' : 'Try another area or clear the search.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 pl-5 pr-3">Project &amp; builder</th>
                      <th className="py-2.5 px-3">Area</th>
                      <th className="py-2.5 px-3 text-right">Flats</th>
                      <th className="py-2.5 px-3">Occupancy certificate</th>
                      <th className="py-2.5 px-3">Applied for completion</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {rows.map((p) => (
                      <tr key={p.reraId} className="hover:bg-slate-50/90 transition-colors">
                        <td className="py-3 pl-5 pr-3 max-w-[320px]">
                          <div className="font-semibold text-slate-900">{titleCase(p.name)}</div>
                          <div className="text-slate-500 truncate">{titleCase(p.promoter)}</div>
                          <div className="font-mono text-[11px] text-slate-400 truncate">{p.reraId}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                          {(p.microMarketId && marketName.get(p.microMarketId)) ?? '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                          {p.totalUnits?.toLocaleString('en-IN') ?? '—'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {p.ocReceived === true ? (
                            <span className="font-medium text-indigo-700">Received {formatIsoDate(p.ocDate)}</span>
                          ) : p.ocReceived === false ? (
                            <span className="text-slate-600">Not received</span>
                          ) : (
                            <span className="text-slate-500">Not listed</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap tabular-nums">
                          {formatIsoDate(p.completionAppliedOn)}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => onShowOnMap(p.reraId)}
                              className="inline-flex items-center gap-1 font-medium text-teal-700 hover:text-teal-900"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              <span>Map</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onShortlist(p)}
                              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Shortlist a flat</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Source:{' '}
            <a href={RERA_COMPLETED_LIST_URL} target="_blank" rel="noopener noreferrer" className="underline">
              Karnataka RERA, projects applied for completion
            </a>
            . Self-reported by promoters; verify the OC with the builder or BBMP before buying.
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-slate-500">{label}</div>
      <div className="mt-0.5 text-base font-mono font-semibold text-slate-900">{value}</div>
    </div>
  );
}
