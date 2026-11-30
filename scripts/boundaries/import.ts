/// <reference types="node" />
// Area boundaries from OpenStreetMap wards and villages.
//
//   npm run data:boundaries -- --dry-run   validate + fetch; writes nothing
//   npm run data:boundaries                redraw every area in one transaction
//
// Same environment as data:osm: SUPABASE_URL (or VITE_SUPABASE_URL) and, for
// writes, SUPABASE_SERVICE_ROLE_KEY in .env.local. Re-run `npm run data:osm`
// afterwards: indicators are measured inside the boundaries.

import { readFileSync } from 'node:fs';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import type { Database, Json } from '../../src/types/database.ts';
import { fetchOverpass } from '../osm/overpass.ts';
import { type AreasFile, buildPayload, type OverpassRelation, validateAreas } from './areas.ts';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const refresh = args.has('--refresh');
const log = (msg: string) => console.log(msg);

function fail(msg: string): never {
  console.error(`\n${msg}`);
  process.exit(1);
}

const config = JSON.parse(
  readFileSync(new URL('./areas.json', import.meta.url), 'utf8')
) as AreasFile;
const problems = validateAreas(config);
if (problems.length) fail(`areas.json has problems:\n  ${problems.join('\n  ')}`);

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!dryRun && (!url || !serviceKey)) {
  fail('Writing needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (or run with --dry-run).');
}

const ids = [...new Set(config.areas.flatMap((a) => a.units.map((u) => u.osm)))];
const json = await fetchOverpass(`[out:json][timeout:180];relation(id:${ids.join(',')});out geom;`, {
  cacheDir: '.cache/osm',
  refresh,
  log,
}).catch((err) => fail(err instanceof Error ? err.message : String(err)));

const relations = new Map<number, OverpassRelation>();
for (const el of json.elements as unknown as OverpassRelation[]) {
  if (el.type === 'relation') relations.set(el.id, el);
}
const missing = ids.filter((id) => !relations.has(id));
if (missing.length) fail(`OpenStreetMap did not return relations: ${missing.join(', ')}`);

const asOf = (json.osm3s?.timestamp_osm_base ?? new Date().toISOString()).slice(0, 10);
const payload = buildPayload(config, relations);

console.table(
  Object.fromEntries(
    config.areas.map((a) => [
      a.name,
      { zone: a.zone, built_from: a.circle ? a.circle.note : a.units.map((u) => u.name).join(', ') },
    ])
  )
);
log(`OpenStreetMap data as of ${asOf}; ${relations.size} wards/villages fetched for ${config.areas.length} areas.`);

if (dryRun) {
  log('Dry run: nothing written.');
  process.exit(0);
}

const supabase = createClient<Database>(url!, serviceKey!, { auth: { persistSession: false } });
const { data, error } = await supabase.rpc('apply_micro_market_boundaries', {
  p_areas: payload as unknown as Json,
  p_source: 'openstreetmap',
  p_as_of: asOf,
});
if (error) fail(`Nothing was changed: ${error.message}`);

console.table(
  Object.fromEntries(
    (data as { id: string; area_km2: number }[]).map((r) => [r.id, { area_km2: r.area_km2 }])
  )
);
log(`Redrew ${config.areas.length} areas. Now run \`npm run data:osm\` to re-measure them.`);
