import { useMemo } from 'react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  computeCompositeScore,
  getScoreBand,
  PILLAR_KEYS,
  PILLAR_META,
} from '../data/bengaluruData';
import { useMicroMarkets } from '../lib/markets';
import { LivabilityScores, LivabilityWeights, MicroMarket } from '../types/flatscout';

interface LivabilityRadarChartProps {
  market: MicroMarket;
  weights: LivabilityWeights;
}

interface RadarDatum {
  pillar: string;
  fullLabel: string;
  score: number;
  cityAvg: number;
  weight: number;
}

/** Mean of each pillar across all markets, rounded to one decimal. */
function cityAverageScores(markets: MicroMarket[]): LivabilityScores {
  return PILLAR_KEYS.reduce((acc, key) => {
    const sum = markets.reduce((total, m) => total + m.scores[key], 0);
    acc[key] = markets.length ? Math.round((sum / markets.length) * 10) / 10 : 0;
    return acc;
  }, {} as LivabilityScores);
}

export function LivabilityRadarChart({
  market,
  weights,
}: LivabilityRadarChartProps) {
  const composite = computeCompositeScore(market.scores, weights);
  const band = getScoreBand(composite);
  const markets = useMicroMarkets();
  const cityAverage = useMemo(() => cityAverageScores(markets), [markets]);

  const data: RadarDatum[] = useMemo(
    () =>
      PILLAR_KEYS.map((key) => ({
        pillar: PILLAR_META[key].shortLabel,
        fullLabel: PILLAR_META[key].label,
        score: market.scores[key],
        cityAvg: cityAverage[key],
        weight: weights[key],
      })),
    [market, weights, cityAverage]
  );

  return (
    <div className="space-y-2">
      <div className="w-full h-[225px]" aria-label={`5-pillar livability radar chart for ${market.name}`}>
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart cx="50%" cy="52%" outerRadius="70%" data={data}>
            <PolarGrid stroke="#e2e8f0" strokeDasharray="3 3" />
            <PolarAngleAxis
              dataKey="pillar"
              tick={{
                fill: '#334155',
                fontSize: 12,
                fontWeight: 500,
              }}
            />
            <PolarRadiusAxis
              angle={90}
              domain={[0, 10]}
              tickCount={6}
              // 9px radius ticks collided with the top pillar label; exact
              // values are in the score bars directly below the chart.
              tick={false}
              axisLine={false}
            />
            <Radar
              name="Bengaluru Avg"
              dataKey="cityAvg"
              stroke="#94a3b8"
              strokeWidth={1.25}
              strokeDasharray="4 3"
              fill="#94a3b8"
              fillOpacity={0.08}
              isAnimationActive={false}
            />
            <Radar
              name={market.name}
              dataKey="score"
              stroke={band.hex}
              strokeWidth={2}
              fill={band.hex}
              fillOpacity={0.22}
              dot={{ r: 3, fill: band.hex, strokeWidth: 0 }}
              activeDot={{ r: 4.5, fill: '#0f172a', stroke: '#ffffff', strokeWidth: 1.5 }}
              isAnimationActive={false}
            />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const row = payload[0].payload as RadarDatum;
                const delta = Math.round((row.score - row.cityAvg) * 10) / 10;
                const deltaStr = delta >= 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1);
                return (
                  <div className="bg-slate-900 text-slate-50 border border-slate-700 rounded-md px-3 py-2 shadow-lg text-xs">
                    <div className="font-semibold text-white">{row.fullLabel}</div>
                    <div className="mt-1 font-mono tabular-nums space-y-0.5 text-xs">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-300">{market.name.split(' (')[0]}</span>
                        <span className="font-semibold text-white">
                          {row.score.toFixed(1)} / 10
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-500">Bengaluru Avg</span>
                        <span className="text-slate-300">
                          {row.cityAvg.toFixed(1)} ({deltaStr})
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-slate-500">Active Weight</span>
                        <span className="text-teal-300">{row.weight}%</span>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>

      {/* Compact Unboxed Legend */}
      <div className="flex items-center justify-center gap-5 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-3 h-0.5 inline-block"
            style={{ backgroundColor: band.hex }}
          />
          <span className="font-medium text-slate-700">
            {market.name.split(' (')[0]}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 border-t border-dashed border-slate-400 inline-block" />
          <span>Bengaluru 10-zone avg</span>
        </span>
      </div>
    </div>
  );
}
