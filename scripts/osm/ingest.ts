/// <reference types="node" />
// OpenStreetMap → Social Infrastructure scores.
//
//   npm run data:osm -- --dry-run   compute and print; writes nothing
//   npm run data:osm                write indicator_values + scores
//   add --refresh to ignore today's cached OSM extract
//
// Reads SUPABASE_URL (or VITE_SUPABASE_URL) and, for writes,
// SUPABASE_SERVICE_ROLE_KEY from the environment / .env.local. The service
// key bypasses row-level security: keep it server-side only, never in a
// VITE_ variable or in Vercel.

import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { geoJsonPolygonToRing } from '../../src/lib/mappers.ts';
import type { Database, Json } from '../../src/types/database.ts';
import {
  computeMarketIndicators,
  METRO_DISTANCE_INDICATOR,
  type Ring,
  SAMPLE_SPACING_KM,
  SOCIAL_INFRA_INDICATORS,
  socialInfraScore,
} from './indicators.ts';
import { type BBox, buildQuery, expandBBox, fetchOverpass, parseOverpass } from './overpass.ts';

const SOURCE = 'openstreetmap';
const ATTRIBUTION = '© OpenStreetMap contributors, ODbL 1.0';
const PILLAR = 'social_infra';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const refresh = args.has('--refresh');
const log = (msg: string) => console.log(msg);

function fail(msg: string): never {
  console.error(`\n${msg}`);
  process.exit(1);
}

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const readKey = serviceKey ?? process.env.VITE_SUPABASE_ANON_KEY;
if (!url) fail('Set SUPABASE_URL (or VITE_SUPABASE_URL) in .env.local.');
if (!dryRun && !serviceKey) {
  fail('Writing needs SUPABASE_SERVICE_ROLE_KEY in .env.local (or run with --dry-run).');
}
if (!readKey) fail('Set SUPABASE_SERVICE_ROLE_KEY or VITE_SUPABASE_ANON_KEY to read micro-markets.');

const supabase = createClient<Database>(url, readKey, { auth: { persistSession: false } });

log(`Target: ${new URL(url).host}${dryRun ? ' (dry run, nothing is written)' : ''}`);

const { data: rows, error } = await supabase
  .from('micro_markets')
  .select('id, name, boundary_geojson, score_social_infra, score_provenance')
  .order('name');
if (error) fail(`Could not load micro-markets: ${error.message}`);
if (!rows?.length) fail('No micro-markets found. Load them first (supabase db push --include-seed).');

const markets = rows.map((r) => {
  const ring = geoJsonPolygonToRing(r.boundary_geojson) as Ring | null;
  if (!ring) fail(`Micro-market ${r.id} has no usable polygon.`);
  return { ...r, ring };
});

const allPoints = markets.flatMap((m) => m.ring);
const areaBox: BBox = {
  south: Math.min(...allPoints.map(([lat]) => lat)),
  north: Math.max(...allPoints.map(([lat]) => lat)),
  west: Math.min(...allPoints.map(([, lng]) => lng)),
  east: Math.max(...allPoints.map(([, lng]) => lng)),
};
const maxThresholdKm = Math.max(...SOCIAL_INFRA_INDICATORS.map((s) => s.withinKm));
const query = buildQuery(expandBBox(areaBox, maxThresholdKm + 0.5));

const overpass = parseOverpass(
  await fetchOverpass(query, { cacheDir: '.cache/osm', refresh, log }).catch((err) =>
    fail(err instanceof Error ? err.message : String(err))
  )
);
const asOf = overpass.osmBase.slice(0, 10);
log(
  `OpenStreetMap data as of ${overpass.osmBase}: ` +
    Object.entries(overpass.pois)
      .map(([k, v]) => `${v.length} ${k}`)
      .join(', ')
);
if (overpass.pois.metro.length === 0) log('Warning: no Namma Metro stations found; metro distance is skipped.');

const results = markets.map((m) => {
  const { values, samplePointCount } = computeMarketIndicators(m.ring, overpass.pois);
  return { market: m, values, samplePointCount, score: socialInfraScore(values) };
});

console.table(
  Object.fromEntries(
    results.map((r) => [
      r.market.name,
      {
        points: r.samplePointCount,
        ...Object.fromEntries(
          SOCIAL_INFRA_INDICATORS.map((s) => [s.id.replace('_share', ''), `${Math.round(r.values[s.id] * 100)}%`])
        ),
        metro_km: r.values[METRO_DISTANCE_INDICATOR],
        before: Number(r.market.score_social_infra),
        after: r.score,
      },
    ])
  )
);

if (dryRun) {
  log('Dry run: nothing written.');
  process.exit(0);
}

function methodFor(indicator: string): string {
  const spec = SOCIAL_INFRA_INDICATORS.find((s) => s.id === indicator);
  const grid = `${SAMPLE_SPACING_KM * 1000} m grid of points inside the micro-market`;
  if (spec) {
    return `Share of a ${grid} within ${spec.withinKm * 1000} m (straight line) of the nearest ${spec.category}. Area features (parks, campuses) are measured to their centre.`;
  }
  return `Median straight-line distance from a ${grid} to the nearest operational Namma Metro station.`;
}

const indicatorRows = results.flatMap((r) =>
  Object.entries(r.values)
    .filter(([, value]) => Number.isFinite(value))
    .map(([indicator, value]) => ({
      micro_market_id: r.market.id,
      indicator,
      value,
      unit: indicator === METRO_DISTANCE_INDICATOR ? 'km' : 'share',
      source: SOURCE,
      attribution: ATTRIBUTION,
      method: methodFor(indicator),
      as_of: asOf,
    }))
);

const writer = createClient<Database>(url, serviceKey!, { auth: { persistSession: false } });

const { error: upsertError } = await writer
  .from('indicator_values')
  .upsert(indicatorRows, { onConflict: 'micro_market_id,indicator' });
if (upsertError) fail(`Could not write indicator values: ${upsertError.message}`);

for (const r of results) {
  const existing =
    r.market.score_provenance && typeof r.market.score_provenance === 'object' && !Array.isArray(r.market.score_provenance)
      ? (r.market.score_provenance as Record<string, Json>)
      : {};
  const { error: updateError } = await writer
    .from('micro_markets')
    .update({
      score_social_infra: r.score,
      score_provenance: { ...existing, [PILLAR]: { source: SOURCE, as_of: asOf } },
    })
    .eq('id', r.market.id);
  if (updateError) fail(`Could not update ${r.market.id}: ${updateError.message}`);
}

log(`Wrote ${indicatorRows.length} indicator values and ${results.length} Social Infrastructure scores (as of ${asOf}).`);
