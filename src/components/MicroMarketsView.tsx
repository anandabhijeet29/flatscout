import { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  computeCompositeScore,
  getScoreBand,
  normalizeWeights,
  PILLAR_KEYS,
  PILLAR_META,
  WEIGHT_PRESETS,
} from '../data/bengaluruData';
import { useMicroMarkets } from '../lib/markets';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  LivabilityWeights,
  MicroMarketNote,
  TrackedApartment,
} from '../types/flatscout';

interface MicroMarketsViewProps {
  apartments: TrackedApartment[];
  weights: LivabilityWeights;
  onChangeWeights: (next: LivabilityWeights) => void;
  onSaveWeights?: () => Promise<void>;
  weightsDirty: boolean;
  isSignedIn: boolean;
  marketNotes: Record<string, MicroMarketNote>;
  onOpenMarketOnMap: (marketId: string) => void;
}

export function MicroMarketsView({
  apartments,
  weights,
  onChangeWeights,
  onSaveWeights,
  weightsDirty,
  isSignedIn,
  marketNotes,
  onOpenMarketOnMap,
}: MicroMarketsViewProps) {
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const markets = useMicroMarkets();

  const rankedMarkets = useMemo(() => {
    return [...markets]
      .map((market) => ({
        market,
        composite: computeCompositeScore(market.scores, weights),
        unitCount: apartments.filter((a) => a.microMarketId === market.id).length,
      }))
      .sort((a, b) => b.composite - a.composite);
  }, [markets, apartments, weights]);

  const handleSave = async () => {
    if (!onSaveWeights) return;
    setSaving(true);
    try {
      await onSaveWeights();
      setSavedFlag(true);
      window.setTimeout(() => setSavedFlag(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-6 py-6 space-y-6">
      {/* Page Heading */}
      <div className="pb-5 border-b border-slate-200 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Bengaluru Micro-Market Livability Matrix
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Re-weight the five urban livability pillars to rank Bengaluru corridors against your family and commute priorities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {WEIGHT_PRESETS.map((preset) => {
            const active =
              preset.weights.waterCivic === weights.waterCivic &&
              preset.weights.commute === weights.commute &&
              preset.weights.socialInfra === weights.socialInfra &&
              preset.weights.greenAqi === weights.greenAqi &&
              preset.weights.safety === weights.safety;

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeWeights(preset.weights)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Layout: Weight Tuner + Ranked Scorecard Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Weight Tuner Panel */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Custom Pillar Weights
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Sum: 100%
            </span>
          </div>

          <div className="space-y-4">
            {PILLAR_KEYS.map((key) => (
              <div key={key} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor={`matrix-weight-${key}`} className="font-medium text-slate-800">
                    {PILLAR_META[key].label}
                  </label>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {weights[key]}%
                  </span>
                </div>
                <input
                  id={`matrix-weight-${key}`}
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
                <p className="text-[11px] text-slate-500 leading-snug">
                  {PILLAR_META[key].description}
                </p>
              </div>
            ))}
          </div>

          {isSignedIn ? (
            <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                {savedFlag
                  ? 'Weights synced to workspace'
                  : weightsDirty
                  ? 'Unsaved weight changes'
                  : 'Weights up to date'}
              </span>
              <button
                type="button"
                disabled={!weightsDirty || saving}
                onClick={handleSave}
                className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          ) : isSupabaseConfigured ? (
            <p className="pt-3 border-t border-slate-200 text-xs text-slate-500">
              Sign in with an email link (top right) to save weight profiles across sessions.
            </p>
          ) : null}
        </section>

        {/* Ranked Scorecard Table */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 pl-5 pr-2">Rank &amp; Micro-Market</th>
                  <th className="py-2.5 px-2.5 text-right">Composite</th>
                  <th className="py-2.5 px-2.5 text-right">Water</th>
                  <th className="py-2.5 px-2.5 text-right">Commute</th>
                  <th className="py-2.5 px-2.5 text-right">Social</th>
                  <th className="py-2.5 px-2.5 text-right">Green</th>
                  <th className="py-2.5 px-2.5 text-right">Safety</th>
                  <th className="py-2.5 px-2.5 text-right">Cauvery</th>
                  <th className="py-2.5 pl-2.5 pr-5 text-right">Median ₹/sf</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {rankedMarkets.map(({ market, composite, unitCount }, idx) => {
                  const band = getScoreBand(composite);
                  const note = marketNotes[market.id];
                  return (
                    <tr
                      key={market.id}
                      onClick={() => onOpenMarketOnMap(market.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 pl-5 pr-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-400 tabular-nums w-5">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <div>
                            <div className="font-semibold text-slate-900 flex items-center gap-1">
                              <span>{market.name}</span>
                              <ArrowUpRight className="w-3 h-3 text-slate-400" />
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {market.zone} · AQI {market.avgAqi} · {unitCount}{' '}
                              {unitCount === 1 ? 'unit' : 'units'}
                              {note?.verdict ? ` · ${note.verdict}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2.5 text-right whitespace-nowrap">
                        <span className={`font-mono font-semibold tabular-nums ${band.textClass}`}>
                          {composite.toFixed(1)}
                        </span>
                        <div className="text-[10px] text-slate-400">{band.label}</div>
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {market.scores.waterCivic.toFixed(1)}
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {market.scores.commute.toFixed(1)}
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {market.scores.socialInfra.toFixed(1)}
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {market.scores.greenAqi.toFixed(1)}
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {market.scores.safety.toFixed(1)}
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700">
                        {market.bwssbCauveryPct}%
                      </td>
                      <td className="py-3 pl-2.5 pr-5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        ₹{market.medianPricePerSqft.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
