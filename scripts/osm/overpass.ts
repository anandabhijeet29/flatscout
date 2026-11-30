/// <reference types="node" />
// Fetches amenities and Namma Metro stations from the Overpass API, with
// endpoint fallback, retries for busy servers, and a same-day local cache
// (.cache/osm, git-ignored: raw OSM extracts are never committed).

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { categorize, type PoisByCategory } from './indicators.ts';

export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const ATTEMPTS_PER_ENDPOINT = 3;
const BACKOFF_MS = 20_000;

// Generic on purpose: no personal or project details in outbound requests.
const USER_AGENT = 'osm-indicator-script/0.1';

export interface BBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

/** Greater Bengaluru: wide enough to find the nearest metro for any area. */
export const METRO_BBOX: BBox = { south: 12.7, west: 77.3, north: 13.35, east: 77.95 };

export function expandBBox(b: BBox, km: number): BBox {
  const dLat = km / 111.32;
  const dLng = km / (111.32 * Math.cos((((b.south + b.north) / 2) * Math.PI) / 180));
  return { south: b.south - dLat, west: b.west - dLng, north: b.north + dLat, east: b.east + dLng };
}

const fmt = (b: BBox) =>
  [b.south, b.west, b.north, b.east].map((v) => v.toFixed(4)).join(',');

/** One query for every category; `out center` gives area features a point. */
export function buildQuery(amenities: BBox, metro: BBox = METRO_BBOX): string {
  const a = fmt(amenities);
  return `[out:json][timeout:180];
(
  nwr["shop"~"^(supermarket|convenience|greengrocer|grocery|chemist)$"](${a});
  nwr["amenity"~"^(pharmacy|clinic|doctors|hospital|school)$"](${a});
  nwr["healthcare"~"^(clinic|doctor|centre)$"](${a});
  nwr["leisure"="park"](${a});
  nwr["railway"="station"]["network"="Namma Metro"](${fmt(metro)});
);
out center tags;`;
}

interface OverpassElement {
  type: string;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface OverpassJson {
  osm3s?: { timestamp_osm_base?: string };
  elements: OverpassElement[];
}

export interface ParsedOverpass {
  /** When the OSM data was last synced on the server (ISO timestamp). */
  osmBase: string;
  pois: PoisByCategory;
}

export function parseOverpass(json: OverpassJson): ParsedOverpass {
  const pois: PoisByCategory = {
    grocery: [],
    pharmacy: [],
    clinic: [],
    hospital: [],
    school: [],
    park: [],
    metro: [],
  };
  for (const el of json.elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const category = categorize(el.tags);
    if (category && typeof lat === 'number' && typeof lng === 'number') {
      pois[category].push({ lat, lng });
    }
  }
  const osmBase = json.osm3s?.timestamp_osm_base;
  if (!osmBase) throw new Error('Overpass response has no timestamp_osm_base.');
  return { osmBase, pois };
}

interface FetchOptions {
  cacheDir: string;
  refresh: boolean;
  log: (msg: string) => void;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Returns the Overpass JSON, from today's cache when available. */
export async function fetchOverpass(query: string, opts: FetchOptions): Promise<OverpassJson> {
  const day = new Date().toISOString().slice(0, 10);
  const hash = createHash('sha256').update(query).digest('hex').slice(0, 12);
  const cacheFile = path.join(opts.cacheDir, `overpass-${day}-${hash}.json`);

  if (!opts.refresh) {
    try {
      const cached = JSON.parse(await readFile(cacheFile, 'utf8')) as OverpassJson;
      opts.log(`Using cached OpenStreetMap extract ${path.basename(cacheFile)}`);
      return cached;
    } catch {
      // No cache for today: fetch below.
    }
  }

  const errors: string[] = [];
  for (const endpoint of OVERPASS_ENDPOINTS) {
    for (let attempt = 1; attempt <= ATTEMPTS_PER_ENDPOINT; attempt++) {
      opts.log(`Querying ${new URL(endpoint).host} (attempt ${attempt})…`);
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(240_000),
        });
        const text = await res.text();
        // Busy servers answer 200/429/504 with an HTML error page.
        if (!res.ok || !text.trimStart().startsWith('{')) {
          throw new Error(`HTTP ${res.status}: ${text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 160)}`);
        }
        const json = JSON.parse(text) as OverpassJson;
        await mkdir(opts.cacheDir, { recursive: true });
        await writeFile(cacheFile, text);
        return json;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${new URL(endpoint).host}: ${msg}`);
        opts.log(`  failed: ${msg}`);
        if (attempt < ATTEMPTS_PER_ENDPOINT) await sleep(attempt * BACKOFF_MS);
      }
    }
  }
  throw new Error(`All Overpass endpoints failed:\n  ${errors.join('\n  ')}`);
}
