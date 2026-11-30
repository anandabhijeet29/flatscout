/// <reference types="node" />
// Karnataka RERA → projects table.
//
//   npm run data:rera -- --dry-run      fetch + parse; writes nothing
//   npm run data:rera                   upsert projects inside our areas
//   --limit 20     only the first N candidates (for a quick test)
//   --delay 3000   milliseconds between detail requests (default 3000)
//   --refresh      re-download the project list and details
//   --retry-missing  re-download projects still lacking coordinates, and
//                    in-area projects whose unit count an older parser missed
//
// Polite by design: one request at a time with a pause, retries with
// backoff, and a resumable cache in .cache/rera (git-ignored). The cache
// holds only the parsed project-level fields, never the raw detail pages,
// which contain personal data. Same .env.local as data:osm.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { geoJsonPolygonToRing } from '../../src/lib/mappers.ts';
import type { Database } from '../../src/types/database.ts';
import { pointInRing, type Ring } from '../osm/indicators.ts';
import {
  isCandidate,
  type ListRow,
  locateProject,
  parseCompletedList,
  PARSER_VERSION,
  parseProjectDetails,
  type ProjectDetails,
} from './parse.ts';

const PORTAL = 'https://rera.karnataka.gov.in';
const LIST_URL = `${PORTAL}/viewAllCompletedProjects`;
const DETAIL_URL = `${PORTAL}/projectDetails`;
// Generic on purpose: no personal or project details in outbound requests.
const USER_AGENT = 'Mozilla/5.0 (compatible; rera-import-script/0.1)';
const CACHE = '.cache/rera';

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const option = (name: string, fallback: number) => {
  const i = argv.indexOf(name);
  const v = i >= 0 ? Number(argv[i + 1]) : NaN;
  return Number.isFinite(v) && v >= 0 ? v : fallback;
};
const dryRun = flag('--dry-run');
const refresh = flag('--refresh');
const retryMissing = flag('--retry-missing');
const limit = option('--limit', Infinity);
const delayMs = Math.max(option('--delay', 3000), 1000);
const log = (msg: string) => console.log(msg);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(msg: string): never {
  console.error(`\n${msg}`);
  process.exit(1);
}

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const readKey = serviceKey ?? process.env.VITE_SUPABASE_ANON_KEY;
if (!url || !readKey) fail('Set SUPABASE_URL (or VITE_SUPABASE_URL) and a key in .env.local.');
if (!dryRun && !serviceKey) fail('Writing needs SUPABASE_SERVICE_ROLE_KEY in .env.local (or run with --dry-run).');

async function fetchText(target: string, init?: RequestInit): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(target, {
        ...init,
        headers: { 'User-Agent': USER_AGENT, ...init?.headers },
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // The portal serves ISO-8859-1.
      return new TextDecoder('latin1').decode(await res.arrayBuffer());
    } catch (err) {
      if (attempt >= 4) throw err;
      const wait = attempt * 15_000;
      log(`  ${err instanceof Error ? err.message : err}; retrying in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
}

async function cached<T>(file: string, produce: () => Promise<T>): Promise<T> {
  const full = path.join(CACHE, file);
  if (!refresh) {
    try {
      return JSON.parse(await readFile(full, 'utf8')) as T;
    } catch {
      // Not cached yet.
    }
  }
  const value = await produce();
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, JSON.stringify(value));
  return value;
}

// 1. Project list (one page, cached for the day).
const today = new Date().toISOString().slice(0, 10);
const list = await cached<ListRow[]>(`list-${today}.json`, async () => {
  log(`Downloading the completed-projects list from ${new URL(LIST_URL).host}…`);
  return parseCompletedList(await fetchText(LIST_URL));
});
const candidates = list.filter(isCandidate).slice(0, limit);
log(`${list.length} projects applied for completion; ${candidates.length} residential candidates in our districts.`);

// 2. Our areas, to keep only projects inside them.
const supabase = createClient<Database>(url, readKey, { auth: { persistSession: false } });
const { data: marketRows, error: marketError } = await supabase
  .from('micro_markets')
  .select('id, name, boundary_geojson');
if (marketError) fail(`Could not load micro-markets: ${marketError.message}`);
const markets = (marketRows ?? []).flatMap((m) => {
  const ring = geoJsonPolygonToRing(m.boundary_geojson) as Ring | null;
  return ring ? [{ id: m.id, name: m.name, ring }] : [];
});
const marketAt = (lat: number, lng: number) =>
  markets.find((m) => pointInRing({ lat, lng }, m.ring)) ?? null;

// 3. Details, one at a time.
const results: { row: ListRow; details: ProjectDetails }[] = [];
let fetched = 0;

async function downloadDetails(row: ListRow): Promise<ProjectDetails> {
  if (fetched > 0) await sleep(delayMs);
  fetched++;
  const html = await fetchText(DETAIL_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ action: String(row.portalId) }),
  });
  return parseProjectDetails(html);
}

async function detailsFor(row: ListRow): Promise<ProjectDetails> {
  const file = path.join(CACHE, 'details', `${row.portalId}.json`);
  let cachedDetails: ProjectDetails | null = null;
  if (!refresh) {
    try {
      cachedDetails = JSON.parse(await readFile(file, 'utf8')) as ProjectDetails;
    } catch {
      // Not cached yet.
    }
  }
  if (cachedDetails?.rawCoordinates) {
    // Re-apply the current parser to the filed coordinate text.
    const located = locateProject(cachedDetails.rawCoordinates);
    cachedDetails = { ...cachedDetails, lat: located?.lat ?? null, lng: located?.lng ?? null };
  }
  const noCoordinates = cachedDetails?.lat === null && !cachedDetails.rawCoordinates;
  // Unit counts from older filings need the page again; only worth it for
  // projects that will actually be written (inside one of our areas).
  const noUnits =
    cachedDetails?.totalUnits === null &&
    (cachedDetails.parserVersion ?? 1) < PARSER_VERSION &&
    cachedDetails.lat !== null &&
    cachedDetails.lng !== null &&
    marketAt(cachedDetails.lat, cachedDetails.lng) !== null;
  const stale = retryMissing && (noCoordinates || noUnits);
  if (cachedDetails && !stale) return cachedDetails;
  const details = await downloadDetails(row);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(details));
  return details;
}

for (const [i, row] of candidates.entries()) {
  const details = await detailsFor(row).catch((err) => {
    log(`  skipped ${row.reraId}: ${err instanceof Error ? err.message : err}`);
    return null;
  });
  if (details) results.push({ row, details });
  if ((i + 1) % 25 === 0 || i === candidates.length - 1) {
    log(`  ${i + 1}/${candidates.length} projects (${fetched} downloaded, rest from cache)`);
  }
}

const inArea = results.flatMap(({ row, details }) => {
  if (details.lat === null || details.lng === null) return [];
  const market = marketAt(details.lat, details.lng);
  return market ? [{ row, details, market }] : [];
});

console.table(
  Object.fromEntries(
    markets
      .map((m) => {
        const here = inArea.filter((p) => p.market.id === m.id);
        return [
          m.name,
          {
            projects: here.length,
            with_oc: here.filter((p) => p.details.ocReceived).length,
            units: here.reduce((sum, p) => sum + (p.details.totalUnits ?? 0), 0),
          },
        ] as const;
      })
      .filter(([, v]) => v.projects > 0)
  )
);
log(
  `${results.length} parsed · ${results.filter((r) => r.details.lat === null).length} without usable coordinates · ` +
    `${inArea.length} inside our ${markets.length} areas.`
);

if (dryRun) {
  log('Dry run: nothing written.');
  process.exit(0);
}

// 4. Upsert (the database assigns each project's micro-market itself).
const writer = createClient<Database>(url, serviceKey!, { auth: { persistSession: false } });
const records = inArea.map(({ row, details }) => ({
  rera_id: row.reraId,
  portal_id: row.portalId,
  name: row.name.slice(0, 200),
  promoter: row.promoter.slice(0, 200),
  project_type: row.projectType,
  district: row.district,
  taluk: row.taluk,
  address: details.address,
  pin_code: details.pinCode,
  lat: details.lat,
  lng: details.lng,
  approving_authority: details.approvingAuthority,
  total_units: details.totalUnits,
  proposed_completion: row.proposedCompletion,
  completion_applied_on: row.completionAppliedOn,
  oc_received: details.ocReceived,
  oc_date: details.ocDate,
  as_of: today,
}));
for (let i = 0; i < records.length; i += 200) {
  const { error } = await writer.from('projects').upsert(records.slice(i, i + 200), { onConflict: 'rera_id' });
  if (error) fail(`Could not write projects: ${error.message}`);
}
log(`Wrote ${records.length} RERA projects (as of ${today}).`);
