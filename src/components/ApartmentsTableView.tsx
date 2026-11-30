import { useMemo, useState } from 'react';
import { ArrowUpDown, MapPin, Plus, Search } from 'lucide-react';
import { ocLabel } from '../lib/domain';
import { formatConfig, formatInr, formatPriceCr } from '../lib/format';
import { useMicroMarkets } from '../lib/markets';
import {
  computeCompositeScore,
  STARTER_APARTMENTS,
  formatPricePerSqft,
  getScoreBand,
  STATUS_OPTIONS,
} from '../data/bengaluruData';
import {
  ApartmentStatus,
  LivabilityWeights,
  TrackedApartment,
} from '../types/flatscout';

interface ApartmentsTableViewProps {
  apartments: TrackedApartment[];
  weights: LivabilityWeights;
  loading: boolean;
  onInspectOnMap: (apartmentId: string) => void;
  onEditApartment: (apartment: TrackedApartment) => void;
  onOpenAdd: () => void;
  onSeedStarter?: () => Promise<void>;
  canSeedStarter?: boolean;
}

type SortKey = 'priceCr' | 'priceSqft' | 'sqft' | 'livability' | 'possessionYear';

export function ApartmentsTableView({
  apartments,
  weights,
  loading,
  onInspectOnMap,
  onEditApartment,
  onOpenAdd,
  onSeedStarter,
  canSeedStarter,
}: ApartmentsTableViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ApartmentStatus>('All');
  const [marketFilter, setMarketFilter] = useState<string>('all');
  const [cauveryOnly, setCauveryOnly] = useState(false);
  const [ocOnly, setOcOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('livability');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [seeding, setSeeding] = useState(false);
  const markets = useMicroMarkets();

  const marketById = useMemo(() => {
    return new Map(markets.map((m) => [m.id, m]));
  }, [markets]);

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return apartments
      .map((apt) => {
        const market = marketById.get(apt.microMarketId);
        const livability = market
          ? computeCompositeScore(market.scores, weights)
          : 0;
        const priceSqft = formatPricePerSqft(apt.priceCr, apt.sqft);
        return { apt, market, livability, priceSqft };
      })
      .filter(({ apt, market }) => {
        if (statusFilter !== 'All' && apt.status !== statusFilter) return false;
        if (marketFilter !== 'all' && apt.microMarketId !== marketFilter) return false;
        if (cauveryOnly && !apt.waterSource.includes('Cauvery')) return false;
        if (ocOnly && apt.ocStatus !== 'received') return false;
        if (q) {
          const hay = `${apt.name} ${apt.builder} ${market?.name ?? ''} ${apt.reraId} ${apt.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const value = (row: typeof a): number | null =>
          sortKey === 'priceCr'
            ? row.apt.priceCr
            : sortKey === 'priceSqft'
            ? row.priceSqft
            : sortKey === 'sqft'
            ? row.apt.sqft
            : sortKey === 'possessionYear'
            ? row.apt.possessionYear
            : row.livability;
        const av = value(a);
        const bv = value(b);
        // Flats whose price or area isn't known yet go last either way.
        if (av === null || bv === null) return av === bv ? 0 : av === null ? 1 : -1;
        return sortDir === 'asc' ? av - bv : bv - av;
      });
  }, [
    apartments,
    marketById,
    weights,
    searchQuery,
    statusFilter,
    marketFilter,
    cauveryOnly,
    ocOnly,
    sortKey,
    sortDir,
  ]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'priceCr' || key === 'priceSqft' ? 'asc' : 'desc');
    }
  };

  // Averaged over the flats whose price and area are both known.
  const avgPriceSqft = useMemo(() => {
    const known = rows.flatMap((r) => (r.priceSqft === null ? [] : [r.priceSqft]));
    if (known.length === 0) return 0;
    return Math.round(known.reduce((sum, v) => sum + v, 0) / known.length);
  }, [rows]);

  const cauveryCount = useMemo(
    () => rows.filter((r) => r.apt.waterSource.includes('Cauvery')).length,
    [rows]
  );

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-6">
      {/* Header & Summary Metrics Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            My Shortlist
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Flats you're considering, with the OC proof you've checked and the price and size once you know them, compared on area livability and Cauvery water.
            To find buildings, browse RERA Projects.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs tabular-nums">
          <div>
            <div className="text-slate-500">Matching Flats</div>
            <div className="mt-0.5 text-base font-mono font-semibold text-slate-900">
              {rows.length}
            </div>
          </div>
          <div className="h-7 w-px bg-slate-200" />
          <div>
            <div className="text-slate-500">Avg Ask / sq ft</div>
            <div className="mt-0.5 text-base font-mono font-semibold text-slate-900">
              {avgPriceSqft > 0 ? `₹${avgPriceSqft.toLocaleString('en-IN')}` : '—'}
            </div>
          </div>
          <div className="h-7 w-px bg-slate-200" />
          <div>
            <div className="text-slate-500">Cauvery Connected</div>
            <div className="mt-0.5 text-base font-mono font-semibold text-slate-900">
              {cauveryCount} / {rows.length}
            </div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search society, builder, RERA..."
              className="h-9 w-64 pl-9 pr-3 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <select
            value={marketFilter}
            onChange={(e) => setMarketFilter(e.target.value)}
            aria-label="Filter by micro-market"
            className="h-9 px-3 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          >
            <option value="all">All {markets.length} areas</option>
            {markets.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 px-3 h-9 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cauveryOnly}
              onChange={(e) => setCauveryOnly(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Cauvery Only</span>
          </label>

          <label className="inline-flex items-center gap-2 px-3 h-9 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer select-none">
            <input
              type="checkbox"
              checked={ocOnly}
              onChange={(e) => setOcOnly(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>OC received (with evidence)</span>
          </label>
        </div>

        {/* Segmented Stage Filter */}
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(['All', ...STATUS_OPTIONS] as const).map((stage) => (
            <button
              key={stage}
              type="button"
              onClick={() => setStatusFilter(stage)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === stage
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {stage}
            </button>
          ))}
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-100">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-12 px-5 flex items-center gap-4">
                <div className="h-3.5 w-44 bg-slate-100 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
                <div className="h-3.5 w-24 bg-slate-100 rounded ml-auto" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <h3 className="text-sm font-semibold text-slate-900">
              {apartments.length === 0
                ? 'Nothing shortlisted yet'
                : 'No shortlisted flats match these filters'}
            </h3>
            <p className="mt-1.5 text-xs text-slate-500 max-w-md mx-auto">
              {apartments.length === 0
                ? 'Add a flat you’re considering, or start from a building in RERA Projects.'
                : 'Try clearing search terms or switching stage and water filters.'}
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Shortlist</span>
              </button>
              {apartments.length === 0 && canSeedStarter && onSeedStarter && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={async () => {
                    setSeeding(true);
                    try {
                      await onSeedStarter();
                    } finally {
                      setSeeding(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                >
                  {seeding
                    ? 'Loading samples...'
                    : `Load ${STARTER_APARTMENTS.length} sample units`}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 pl-5 pr-3">Society &amp; Builder</th>
                  <th className="py-2.5 px-3">Micro-Market</th>
                  <th className="py-2.5 px-3">Config &amp; Water</th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('priceCr')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Ask Price</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('priceSqft')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>₹ / sq ft</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('possessionYear')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Handover</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('livability')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>Zone Score</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3">Stage</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {rows.map(({ apt, market, livability, priceSqft }) => {
                  const band = getScoreBand(livability);
                  return (
                    <tr
                      key={apt.id}
                      className="hover:bg-slate-50/90 transition-colors"
                    >
                      <td className="py-3 pl-5 pr-3">
                        <div className="font-semibold text-slate-900">
                          {apt.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {apt.builder}
                          <span aria-hidden="true"> · </span>
                          {ocLabel(apt.ocStatus, apt.ocCheckedOn).label}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        <div>{market?.name ?? 'Outside covered markets'}</div>
                        <div className="text-xs text-slate-500">
                          {market?.zone}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap tabular-nums">
                        <div>
                          {formatConfig(apt.bhk, apt.sqft)}
                        </div>
                        <div className="text-xs text-slate-500">
                          {apt.waterSource}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatPriceCr(apt.priceCr)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatInr(priceSqft)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {apt.possessionYear}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {market ? (
                          <>
                            <span className={`font-mono font-semibold tabular-nums ${band.textClass}`}>
                              {livability.toFixed(1)}
                            </span>
                            <span className="text-xs text-slate-500"> · {band.label}</span>
                          </>
                        ) : (
                          <span className="text-xs text-slate-500">Not scored</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        {apt.status}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onInspectOnMap(apt.id)}
                            className="inline-flex items-center gap-1 font-medium text-teal-700 hover:text-teal-900"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Map</span>
                          </button>
                          {apt.status !== 'Archived' && (
                            <button
                              type="button"
                              onClick={() => onEditApartment(apt)}
                              className="font-medium text-slate-600 hover:text-slate-900"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
