import { useEffect, useState } from 'react';
import { ocLabel } from '../lib/domain';
import { useMicroMarkets } from '../lib/markets';
import {
  ArrowUpRight,
  Building2,
  Pencil,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { LivabilityRadarChart } from './LivabilityRadarChart';
import { MapsGroundingSection } from './MapsGroundingSection';
import { SearchIntelSection } from './SearchIntelSection';
import { GroundedMapPin } from '../lib/mapsGrounding';
import {
  computeCompositeScore,
  formatPricePerSqft,
  getScoreBand,
  normalizeWeights,
  PILLAR_KEYS,
  PILLAR_META,
  STATUS_OPTIONS,
} from '../data/bengaluruData';
import {
  ReraProject,
  ApartmentStatus,
  LivabilityWeights,
  MarketVerdict,
  MicroMarket,
  MicroMarketNote,
  TrackedApartment,
} from '../types/flatscout';
import { formatConfig, formatInr, formatOrDash, formatPct, formatPriceCr } from '../lib/format';
import { formatIsoDate, titleCase } from '../lib/rera';

interface InspectorPanelProps {
  selectedMarket: MicroMarket | null;
  selectedApartment: TrackedApartment | null;
  apartments: TrackedApartment[];
  weights: LivabilityWeights;
  onChangeWeights: (next: LivabilityWeights) => void;
  onSaveWeights?: () => Promise<void>;
  weightsDirty: boolean;
  marketNotes: Record<string, MicroMarketNote>;
  onSaveMarketNote: (marketId: string, verdict: MarketVerdict, note: string) => Promise<void>;
  onSelectMarket: (marketId: string) => void;
  onSelectApartment: (apartmentId: string) => void;
  onQuickUpdateApartment: (
    apartmentId: string,
    status: ApartmentStatus,
    notes: string
  ) => Promise<void>;
  onEditApartment: (apartment: TrackedApartment) => void;
  onDeleteApartment: (apartmentId: string) => Promise<void>;
  onOpenAddForMarket: (marketId: string) => void;
  onGroundedPinsChange: (pins: GroundedMapPin[], sourceLabel: string) => void;
  isSignedIn: boolean;
  /** Karnataka RERA projects (empty when signed out). */
  projects: ReraProject[];
  onFocusProject: (reraId: string) => void;
}

const VERDICT_OPTIONS: MarketVerdict[] = ['Top Pick', 'Consider', 'Watchlist', 'Avoid'];

const SOURCE_LABELS: Record<string, string> = { openstreetmap: 'OpenStreetMap' };

function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

/** "2026-11-30" → "30 Nov 2026" (UTC, so the date never shifts a day). */
function formatAsOf(asOf: string): string {
  const date = new Date(`${asOf}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return asOf;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function InspectorPanel({
  selectedMarket,
  selectedApartment,
  apartments,
  weights,
  onChangeWeights,
  onSaveWeights,
  weightsDirty,
  marketNotes,
  onSaveMarketNote,
  onSelectMarket,
  onSelectApartment,
  onQuickUpdateApartment,
  onEditApartment,
  onDeleteApartment,
  onOpenAddForMarket,
  onGroundedPinsChange,
  isSignedIn,
  projects,
  onFocusProject,
}: InspectorPanelProps) {
  const markets = useMicroMarkets();
  const [showWeightTuner, setShowWeightTuner] = useState(false);
  const [liveIntelTab, setLiveIntelTab] = useState<'search' | 'maps'>('search');

  // Apartment local editing state for inline status & notes
  const [aptStatus, setAptStatus] = useState<ApartmentStatus>('Watching');
  const [aptNotes, setAptNotes] = useState('');
  const [savingApt, setSavingApt] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Micro-market local note state
  const [marketVerdict, setMarketVerdict] = useState<MarketVerdict>('Consider');
  const [marketNoteDraft, setMarketNoteDraft] = useState('');
  const [savingMarketNote, setSavingMarketNote] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (selectedApartment) {
      setAptStatus(selectedApartment.status);
      setAptNotes(selectedApartment.notes);
      setConfirmDeleteId(null);
    }
  }, [selectedApartment]);

  useEffect(() => {
    if (selectedMarket) {
      const existing = marketNotes[selectedMarket.id];
      setMarketVerdict(existing?.verdict ?? 'Consider');
      setMarketNoteDraft(existing?.note ?? '');
    }
  }, [selectedMarket, marketNotes]);

  const flashNotice = (msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice(null), 2200);
  };

  const handleSaveAptInline = async () => {
    if (!selectedApartment || selectedApartment.status === 'Archived') return;
    setSavingApt(true);
    try {
      await onQuickUpdateApartment(selectedApartment.id, aptStatus, aptNotes);
      flashNotice('Listing updated');
    } finally {
      setSavingApt(false);
    }
  };

  const handleSaveMarketInline = async () => {
    if (!selectedMarket) return;
    setSavingMarketNote(true);
    try {
      await onSaveMarketNote(selectedMarket.id, marketVerdict, marketNoteDraft);
      flashNotice('Micro-market note saved');
    } finally {
      setSavingMarketNote(false);
    }
  };

  const parentMarket = selectedApartment
    ? markets.find((m) => m.id === selectedApartment.microMarketId) || null
    : selectedMarket;

  return (
    <aside className="w-full md:w-[350px] lg:w-[400px] xl:w-[420px] shrink-0 bg-white border-t md:border-t-0 md:border-l border-slate-200 flex flex-col md:h-full overflow-hidden">
      {/* Compact Inspector Toolbar */}
      <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
        <div className="text-xs font-medium text-slate-600 truncate">
          {selectedApartment
            ? `Apartment Inspector`
            : selectedMarket
            ? `Micro-Market Inspector`
            : `Bengaluru Overview`}
        </div>
        <button
          type="button"
          onClick={() => setShowWeightTuner((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            showWeightTuner
              ? 'bg-slate-900 text-white'
              : 'text-slate-700 hover:bg-slate-200/70'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Tune Weights</span>
        </button>
      </div>

      {/* Collapsible Live Weight Tuner */}
      {showWeightTuner && (
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/50 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">
              Livability Pillar Weights
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Total: 100%
            </span>
          </div>
          <div className="space-y-2.5">
            {PILLAR_KEYS.map((key) => (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor={`weight-${key}`} className="text-slate-700">
                    {PILLAR_META[key].shortLabel}
                  </label>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {weights[key]}%
                  </span>
                </div>
                <input
                  id={`weight-${key}`}
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={weights[key]}
                  onChange={(e) =>
                    onChangeWeights(
                      normalizeWeights(weights, key, Number(e.target.value))
                    )
                  }
                  className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-teal-700"
                />
              </div>
            ))}
          </div>
          {isSignedIn && weightsDirty && onSaveWeights && (
            <button
              type="button"
              onClick={async () => {
                await onSaveWeights();
                flashNotice('Weights synced');
              }}
              className="w-full py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
            >
              Save Weights to Cloud
            </button>
          )}
        </div>
      )}

      {/* Main Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
        {savedNotice && (
          <div className="px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md">
            {savedNotice}
          </div>
        )}

        {/* APARTMENT DETAIL VIEW */}
        {selectedApartment && (
          <div className="space-y-6">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 leading-snug">
                    {selectedApartment.name}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {selectedApartment.builder}
                    <span aria-hidden="true"> · </span>
                    {parentMarket?.name ?? 'Outside covered markets'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                    {selectedApartment.priceCr === null ? 'Price not added' : formatPriceCr(selectedApartment.priceCr)}
                  </div>
                  {formatPricePerSqft(selectedApartment.priceCr, selectedApartment.sqft) !== null && (
                    <div className="text-xs font-mono tabular-nums text-slate-500">
                      {formatInr(formatPricePerSqft(selectedApartment.priceCr, selectedApartment.sqft))}/sq ft
                    </div>
                  )}
                </div>
              </div>

              {/* Clean Unboxed Metadata Strip */}
              <div className="mt-4 pt-3.5 border-t border-slate-200 grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs">
                <div>
                  <div className="text-slate-500">Configuration</div>
                  <div className="mt-0.5 font-medium text-slate-900 tabular-nums">
                    {formatConfig(selectedApartment.bhk, selectedApartment.sqft)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Handover &amp; OC</div>
                  <div className="mt-0.5 font-medium text-slate-900 tabular-nums">
                    {selectedApartment.possessionYear} ·{' '}
                    {ocLabel(selectedApartment.ocStatus, selectedApartment.ocCheckedOn).label}
                  </div>
                  {selectedApartment.ocStatus !== 'unknown' && selectedApartment.ocEvidenceUrl && (
                    <a
                      href={selectedApartment.ocEvidenceUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="mt-0.5 inline-block text-xs text-teal-800 underline break-all"
                    >
                      OC evidence
                    </a>
                  )}
                </div>
                <div>
                  <div className="text-slate-500">Water Supply</div>
                  <div className="mt-0.5 font-medium text-slate-900">
                    {selectedApartment.waterSource}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Coordinates</div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-700">
                    {selectedApartment.lat.toFixed(4)}, {selectedApartment.lng.toFixed(4)}
                  </div>
                </div>
                {selectedApartment.reraId && (
                  <div className="col-span-2">
                    <div className="text-slate-500">RERA Reference</div>
                    <div className="mt-0.5 font-mono text-xs text-slate-700 break-all">
                      {selectedApartment.reraId}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Parent Micro-Market Context */}
            {parentMarket && (() => {
              const comp = computeCompositeScore(parentMarket.scores, weights);
              const band = getScoreBand(comp);
              return (
                <div className="pt-4 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs text-slate-500">Micro-Market Livability</div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900">
                        {parentMarket.name}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className={`text-base font-semibold font-mono tabular-nums ${band.textClass}`}>
                        {comp.toFixed(1)}
                      </span>
                      <span className="text-xs text-slate-500"> / 10 · {band.label}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectMarket(parentMarket.id)}
                    className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 transition-colors"
                  >
                    <span>Inspect 5-pillar breakdown for {parentMarket.name}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })()}

            {/* Status & Scouting Notes */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <label htmlFor="apt-status-select" className="text-xs font-semibold text-slate-900">
                  Shortlist Stage
                </label>
                {selectedApartment.status === 'Archived' && (
                  <span className="text-xs text-slate-500">
                    Archived records are locked
                  </span>
                )}
              </div>

              <select
                id="apt-status-select"
                value={aptStatus}
                disabled={selectedApartment.status === 'Archived'}
                onChange={(e) => setAptStatus(e.target.value as ApartmentStatus)}
                className="w-full h-9 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === 'Archived' ? 'Archived (Locks Record)' : opt}
                  </option>
                ))}
              </select>

              <div>
                <label htmlFor="apt-notes-textarea" className="block text-xs font-semibold text-slate-900 mb-1.5">
                  Site Visit &amp; Due Diligence Notes
                </label>
                <textarea
                  id="apt-notes-textarea"
                  rows={4}
                  maxLength={1000}
                  disabled={selectedApartment.status === 'Archived'}
                  value={aptNotes}
                  onChange={(e) => setAptNotes(e.target.value)}
                  placeholder="Log water pressure, sunlight, RWA feedback, or price negotiation notes..."
                  className="w-full p-3 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 resize-none disabled:bg-slate-100"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {selectedApartment.status !== 'Archived' && (
                  <button
                    type="button"
                    disabled={savingApt}
                    onClick={handleSaveAptInline}
                    className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-60"
                  >
                    {savingApt ? 'Saving...' : 'Save Changes'}
                  </button>
                )}

                <div className="flex items-center gap-1.5 ml-auto">
                  {selectedApartment.status !== 'Archived' && (
                    <button
                      type="button"
                      onClick={() => onEditApartment(selectedApartment)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  )}

                  {confirmDeleteId === selectedApartment.id ? (
                    <button
                      type="button"
                      onClick={() => onDeleteApartment(selectedApartment.id)}
                      className="px-3 py-2 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors"
                    >
                      Confirm Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedApartment.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Live Location Intelligence: Google Maps & Google Search */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Live Intelligence
                </h3>
                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                  <button
                    type="button"
                    onClick={() => setLiveIntelTab('search')}
                    className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      liveIntelTab === 'search'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    News &amp; Infra
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveIntelTab('maps')}
                    className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      liveIntelTab === 'maps'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Nearby Maps
                  </button>
                </div>
              </div>

              {liveIntelTab === 'maps' ? (
                <MapsGroundingSection
                  locationName={`${selectedApartment.name}, ${parentMarket?.name ?? 'Bengaluru'}`}
                  lat={selectedApartment.lat}
                  lng={selectedApartment.lng}
                  onPinsLoaded={onGroundedPinsChange}
                />
              ) : (
                <SearchIntelSection
                  subject={selectedApartment.name}
                  subjectType="apartment"
                  microMarketName={parentMarket?.name}
                />
              )}
            </div>
          </div>
        )}

        {/* MICRO-MARKET DETAIL VIEW */}
        {!selectedApartment && selectedMarket && (() => {
          const composite = computeCompositeScore(selectedMarket.scores, weights);
          const band = getScoreBand(composite);
          const localApts = apartments.filter(
            (a) => a.microMarketId === selectedMarket.id
          );

          return (
            <div className="space-y-6">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {selectedMarket.name}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedMarket.zone} Bengaluru
                      <span aria-hidden="true"> · </span>
                      Median {formatInr(selectedMarket.medianPricePerSqft)}/sq ft
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-2xl font-bold font-mono tabular-nums ${band.textClass}`}>
                      {composite.toFixed(1)}
                    </div>
                    <div className="text-xs font-medium text-slate-500">
                      {band.label} Livability
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                  {selectedMarket.summary}
                </p>

                {/* Civic & Environmental Telemetry Strip */}
                <div className="mt-4 pt-3.5 border-t border-slate-200 grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <div className="text-slate-500">Cauvery Reach</div>
                    <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                      {formatPct(selectedMarket.bwssbCauveryPct)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Annual AQI</div>
                    <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                      {formatOrDash(selectedMarket.avgAqi)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Flood Risk</div>
                    <div className="mt-0.5 font-semibold text-slate-900">
                      {formatOrDash(selectedMarket.floodRisk)}
                    </div>
                  </div>
                </div>
              </div>

              {/* 5-Pillar Radar & Precision Breakdown */}
              <div className="pt-4 border-t border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    5-Pillar Scorecard
                  </h3>
                  <span className="text-xs text-slate-500">
                    Score · Weight
                  </span>
                </div>
                <LivabilityRadarChart market={selectedMarket} weights={weights} />
                <div className="space-y-3 pt-1">
                  {PILLAR_KEYS.map((key) => {
                    const val = selectedMarket.scores[key];
                    const pBand = getScoreBand(val);
                    const provenance = selectedMarket.scoreProvenance?.[key];
                    return (
                      <div key={key} className="space-y-1">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-slate-700 font-medium">
                            {PILLAR_META[key].label}
                            <span
                              className={`ml-1.5 font-normal ${provenance ? 'text-teal-800' : 'text-slate-500'}`}
                            >
                              ·{' '}
                              {provenance
                                ? `${sourceLabel(provenance.source)}, ${formatAsOf(provenance.asOf)}`
                                : 'Placeholder'}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-900 whitespace-nowrap shrink-0">
                            <span className="font-semibold">{val.toFixed(1)}</span>
                            <span className="text-slate-500"> · {weights[key]}%</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pBand.barClass}`}
                            style={{ width: `${Math.min(100, val * 10)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {Object.values(selectedMarket.scoreProvenance ?? {}).some(
                  (p) => p?.source === 'openstreetmap'
                ) && (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    OpenStreetMap scores measure mapped amenities within walking
                    distance (© OpenStreetMap contributors, ODbL). Newer areas
                    may be under-mapped.
                  </p>
                )}
                <p className="pt-1 text-sm text-slate-600 leading-relaxed">
                  <span className="font-medium text-slate-800">Transit: </span>
                  {selectedMarket.metroAccess}
                </p>
                <p className="text-sm text-slate-600 leading-relaxed">
                  <span className="font-medium text-slate-800">Civic check: </span>
                  {selectedMarket.civicNotes}
                </p>
              </div>

              {/* Live Location Intelligence: Google Maps & Google Search */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Live Intelligence
                  </h3>
                  <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                    <button
                      type="button"
                      onClick={() => setLiveIntelTab('search')}
                      className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        liveIntelTab === 'search'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      News &amp; Infra
                    </button>
                    <button
                      type="button"
                      onClick={() => setLiveIntelTab('maps')}
                      className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        liveIntelTab === 'maps'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Nearby Maps
                    </button>
                  </div>
                </div>

                {liveIntelTab === 'maps' ? (
                  <MapsGroundingSection
                    locationName={selectedMarket.name}
                    lat={selectedMarket.center[0]}
                    lng={selectedMarket.center[1]}
                    onPinsLoaded={onGroundedPinsChange}
                  />
                ) : (
                  <SearchIntelSection
                    subject={selectedMarket.name}
                    subjectType="market"
                  />
                )}
              </div>

              {/* Karnataka RERA projects in this micro-market (signed-in only) */}
              {projects.length > 0 && (
                <ReraProjectList
                  projects={projects.filter((p) => p.microMarketId === selectedMarket.id)}
                  onFocusProject={onFocusProject}
                />
              )}

              {/* Shortlisted flats inside this Micro-Market */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Your shortlist here ({localApts.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => onOpenAddForMarket(selectedMarket.id)}
                    className="text-xs font-medium text-teal-700 hover:text-teal-900"
                  >
                    + Add here
                  </button>
                </div>

                {localApts.length === 0 ? (
                  <div className="py-4 text-xs text-slate-500">
                    Nothing shortlisted in {selectedMarket.name} yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border-t border-b border-slate-200">
                    {localApts.map((apt) => (
                      <button
                        key={apt.id}
                        type="button"
                        onClick={() => onSelectApartment(apt.id)}
                        className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {apt.name}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {formatConfig(apt.bhk, apt.sqft)} · {apt.status}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-semibold tabular-nums text-slate-900">
                            {formatPriceCr(apt.priceCr)}
                          </div>
                          <div className="text-xs text-slate-500">
                            {apt.waterSource.split(' ')[0]}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Personal Micro-Market Verdict & Field Note */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="market-verdict-select" className="text-xs font-semibold text-slate-900">
                    Personal Micro-Market Verdict
                  </label>
                </div>
                <select
                  id="market-verdict-select"
                  value={marketVerdict}
                  onChange={(e) => setMarketVerdict(e.target.value as MarketVerdict)}
                  className="w-full h-9 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                >
                  {VERDICT_OPTIONS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  maxLength={1200}
                  value={marketNoteDraft}
                  onChange={(e) => setMarketNoteDraft(e.target.value)}
                  placeholder={`Record your ground observations for ${selectedMarket.name}...`}
                  className="w-full p-2.5 text-xs text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700 resize-none"
                />
                <button
                  type="button"
                  disabled={savingMarketNote}
                  onClick={handleSaveMarketInline}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-60"
                >
                  {savingMarketNote ? 'Saving...' : 'Save Verdict & Note'}
                </button>
              </div>
            </div>
          );
        })()}

        {/* DEFAULT OVERVIEW WHEN NOTHING SELECTED */}
        {!selectedApartment && !selectedMarket && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Bengaluru Micro-Market Ranking
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Select any polygon or price pin on the map to inspect water reliability, commute, and ready-to-move inventory.
              </p>
            </div>

            <div className="divide-y divide-slate-100 border-t border-b border-slate-200">
              {[...markets]
                .sort(
                  (a, b) =>
                    computeCompositeScore(b.scores, weights) -
                    computeCompositeScore(a.scores, weights)
                )
                .map((market, index) => {
                  const score = computeCompositeScore(market.scores, weights);
                  const band = getScoreBand(score);
                  const count = apartments.filter(
                    (a) => a.microMarketId === market.id
                  ).length;

                  return (
                    <button
                      key={market.id}
                      type="button"
                      onClick={() => onSelectMarket(market.id)}
                      className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          <span className="font-mono text-slate-500 mr-2">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          {market.name}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 pl-6">
                          Cauvery {formatPct(market.bwssbCauveryPct)} · AQI {formatOrDash(market.avgAqi)} · {count}{' '}
                          {count === 1 ? 'unit' : 'units'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className={`text-sm font-mono font-semibold tabular-nums ${band.textClass}`}>
                          {score.toFixed(1)}
                        </div>
                        <div className="text-xs text-slate-500">{band.label}</div>
                      </div>
                    </button>
                  );
                })}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                {apartments.length} shortlisted flats across {markets.length} areas.
              </span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

const RERA_LIST_PREVIEW = 8;

/** RERA projects that applied for completion, OC first, then most units. */
function ReraProjectList({
  projects,
  onFocusProject,
}: {
  projects: ReraProject[];
  onFocusProject: (reraId: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const sorted = [...projects].sort(
    (a, b) =>
      Number(b.ocReceived === true) - Number(a.ocReceived === true) ||
      (b.totalUnits ?? 0) - (a.totalUnits ?? 0)
  );
  const visible = showAll ? sorted : sorted.slice(0, RERA_LIST_PREVIEW);
  const withOc = projects.filter((p) => p.ocReceived === true).length;

  return (
    <div className="pt-4 border-t border-slate-200 space-y-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-xs font-semibold text-slate-900">
          RERA projects applied for completion ({projects.length})
        </h3>
        <span className="text-xs text-slate-500 whitespace-nowrap">{withOc} with OC</span>
      </div>
      {projects.length === 0 ? (
        <p className="text-xs text-slate-500">None filed with RERA inside this area.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {visible.map((p) => (
            <li key={p.reraId}>
              <button
                type="button"
                onClick={() => onFocusProject(p.reraId)}
                className="w-full py-2 flex items-start justify-between gap-3 text-left hover:bg-slate-50 rounded-md"
              >
                <span className="min-w-0">
                  <span className="block text-xs font-medium text-slate-900 truncate">
                    {titleCase(p.name)}
                  </span>
                  <span className="block text-xs text-slate-500 truncate">
                    {titleCase(p.promoter)} · {p.totalUnits ?? '?'} units
                  </span>
                </span>
                <span
                  className={`shrink-0 text-xs font-medium ${
                    p.ocReceived === true ? 'text-indigo-700' : 'text-slate-500'
                  }`}
                >
                  {p.ocReceived === true ? `OC ${formatIsoDate(p.ocDate)}` : 'No OC listed'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sorted.length > RERA_LIST_PREVIEW && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-xs font-medium text-teal-800 underline"
        >
          {showAll ? 'Show fewer' : `Show all ${sorted.length}`}
        </button>
      )}
      <p className="text-xs text-slate-500">
        From Karnataka RERA (as filed by promoters); visible only to you.
      </p>
    </div>
  );
}
