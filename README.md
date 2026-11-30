# FlatScout

A personal research tool for buying a **ready-to-move apartment in Bengaluru**.
Track the flats you are considering, check their Occupancy Certificate (OC)
status, and compare micro-markets on a weighted, five-pillar livability score:

| Pillar | What it covers |
| --- | --- |
| Water / Civic | Cauvery reach, borewell or tanker dependence, flooding, civic upkeep |
| Commute | Metro and road access to the main job hubs |
| Social Infra | Hospitals, schools, daily needs |
| Green / AQI | Parks, tree cover, annual air quality |
| Safety | Streetscape and safety perception |

You set the pillar weights; the map, scorecards and rankings follow them. Live
Google Search and Google Maps briefs (via Gemini grounding) add current news
and nearby places for any market.

> **Data status.** The 13 micro-market boundaries are built from GBA wards
> and villages in OpenStreetMap, and **Social Infra** is measured from
> OpenStreetMap (both below). The other pillar scores and the civic figures
> (price, Cauvery, AQI, flood risk) are still hand-made placeholders, or "—"
> for newer areas; the inspector labels every pillar as sourced or placeholder.

## Stack

- **Frontend:** React 19, TypeScript 7, Vite 8, Tailwind CSS 4, Leaflet, Recharts
- **Backend:** Supabase: Postgres + PostGIS, Row Level Security, magic-link auth
- **Live intelligence:** Supabase Edge Functions (Deno) calling Gemini with
  Google Search and Google Maps grounding
- **Tooling:** Bun, Vitest, oxlint, pgTAP, GitHub Actions

## How it fits together

```
Browser (Vite app, anon key)
  ├─ supabase-js ──► Postgres (RLS: you only ever see your own rows)
  │                    micro_markets  ← public read, PostGIS polygons
  │                    apartments     ← location is a generated geography point;
  │                                     a trigger assigns the micro-market
  │                    weight_profiles, market_notes, site_visit_logs
  └─ functions.invoke ─► Edge Functions (signed-in users only)
                           maps-grounding / search-grounding ──► Gemini API
```

- The Gemini key lives only in Edge Function secrets, never in the browser.
- Spatial logic is in the database: `micro_market_at(lat, lng)` and
  `apartments_near(lat, lng, radius_m)` RPCs, plus triggers that keep each
  flat's market in sync when a boundary changes.
- Without Supabase env vars the app runs in a **preview mode** on the
  bundled sample data.

## Run it locally

Prerequisites: Node 22+, Docker, and the [Supabase CLI](https://supabase.com/docs/guides/cli).
The repo pins Bun via `packageManager`; `npx bun@1.4.5` works if you don't have it.

```bash
bun install
```

```bash
npm run db:start
```

`db:start` boots Postgres, Auth, Studio and a mail catcher in Docker, applies
`supabase/migrations`, and loads `supabase/seed.sql`.

```bash
cp .env.example .env.local
```

Fill `VITE_SUPABASE_ANON_KEY` from `supabase status`, then:

```bash
npm run dev
```

Open http://localhost:3000 and sign in with any email. The magic link lands in
the local mail catcher (Mailpit) at http://127.0.0.1:54324.

### Live Google briefs (optional)

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

Put a `GEMINI_API_KEY` from a **billing-enabled** Google Cloud project in that
file (free-tier keys have no quota for grounded calls), then:

```bash
supabase functions serve --env-file supabase/functions/.env
```

## Area boundaries

Each micro-market is a set of whole administrative units from OpenStreetMap:
the new Greater Bengaluru Authority wards, plus villages outside the city
where an area runs past it (Sarjapur Road). They are listed by OSM relation
id in `scripts/boundaries/areas.json`; an area can instead be a circle where
OSM has no boundary (Devanahalli: 3 km around the town centre, marked
`manual`). Each unit may belong to one area only.

```bash
npm run data:boundaries -- --dry-run
```

checks the config and fetches the units. `npm run data:boundaries` (same
`.env.local` as below) sends them to `apply_micro_market_boundaries()`, which
merges each area's units in PostGIS and redraws every area in **one
transaction**: if an area would be split in pieces or two areas would
overlap, nothing is saved. New areas start with neutral 5.0 placeholder
scores and no civic figures. Tracked flats move to their new area
automatically. Run `npm run data:osm` afterwards, as indicators are
measured inside the boundaries.

## RERA projects (Karnataka RERA)

`npm run data:rera` imports the ready-to-move pool: projects that have
**applied for completion** on the Karnataka RERA portal. It reads the public
list, keeps residential and mixed-use projects in Bengaluru Urban and
Devanahalli taluk, fetches each project's details (address, coordinates,
units, Occupancy Certificate status and date), and stores the ones inside
our areas in `projects`. PostGIS assigns each project's area, as it does for
flats.

- **Private for now.** Karnataka RERA's copyright policy allows reproduction
  after permission is requested by email, so `projects` is readable only
  when signed in. Every project links back to the RERA list.
- **No personal data.** Detail pages also carry promoters' and landowners'
  Aadhaar numbers and home addresses; the parser reads only project-level
  fields, and the cache (`.cache/rera`, git-ignored) stores only those.
- **Polite.** One request at a time, 3 s apart (`--delay`), with retries and
  a resumable cache. A full run is ~1,250 pages, roughly 1.5–2 hours;
  `--limit 20` for a quick test, `--dry-run` to preview without writing.
- **Self-reported locations.** Coordinates are as filed by promoters, in
  many formats (decimal, degrees-minutes-seconds, or four plot corners, of
  which the median is used); the app shows the filed address and PIN
  alongside. The cache keeps the filed coordinate text, so parser fixes
  apply without re-downloading; `--retry-missing` re-fetches only projects
  cached before that and still lacking coordinates.

In the app, RERA projects appear as diamonds on the map (filled = OC
received), are listed per area in the inspector, and "Track a flat here"
opens the Track form pre-filled with the project's details.

## Data pipeline (OpenStreetMap)

`npm run data:osm` replaces the placeholder **Social Infra** scores with
measured ones. It downloads groceries, pharmacies, clinics, hospitals,
schools, parks and Namma Metro stations from the Overpass API, lays a 250 m
grid of points over each micro-market, and measures the share of points
within walking distance of each amenity:

| Indicator | Within |
| --- | --- |
| Grocery, pharmacy, clinic or doctor, park | 500 m |
| School, hospital | 1 km |

Social Infra (0–10) is the mean of those six shares × 10. The median
distance to a metro station is stored too, but doesn't change Commute yet
(that pillar also needs peak-hour drive times). Thresholds live in
`scripts/osm/indicators.ts`; looser distances score ~100% everywhere and stop
telling areas apart.

Each value is written to `indicator_values` with its source, method and the
OSM data date; `micro_markets.score_provenance` records which pillars are
sourced. Results reflect what is **mapped** in OSM, so newer suburbs can
score low partly because they are under-mapped.

```bash
npm run data:osm -- --dry-run
```

prints the results without writing. To write, put the project's
**service_role** key in `.env.local` as `SUPABASE_SERVICE_ROLE_KEY` (with
`SUPABASE_URL` or `VITE_SUPABASE_URL`), then run `npm run data:osm`. That key
bypasses Row Level Security: keep it local, never in a `VITE_` variable or in
Vercel. Raw OSM extracts are cached for the day in `.cache/osm/` (git-ignored;
`--refresh` re-downloads). OSM data is © OpenStreetMap contributors, ODbL.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 3000 |
| `npm run build` | Production build to `dist/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | oxlint (TypeScript, React hooks, Vitest rules) |
| `npm run test` | Vitest unit tests (app logic and Edge Function helpers) |
| `npm run check` | typecheck + lint + unit tests |
| `npm run db:test` | pgTAP tests for schema, RLS and PostGIS (needs `db:start`) |
| `npm run db:reset` | Rebuild the local database from migrations + seed |
| `npm run db:types` | Regenerate `src/types/database.ts` from the local schema |
| `npm run data:boundaries` | Redraw areas from OSM wards and villages (`-- --dry-run` to preview) |
| `npm run data:rera` | Import Karnataka RERA projects that applied for completion (`-- --dry-run`, `--limit N`) |
| `npm run data:osm` | Measure Social Infra from OpenStreetMap (`-- --dry-run` to preview) |

CI (`.github/workflows/ci.yml`) runs the app checks and build, a Deno type
check of the Edge Functions, and the pgTAP suite against a fresh Postgres.

## Project layout

```
src/
  App.tsx                 auth, data subscriptions, views
  components/             map, inspector, apartments table, drawer, briefs
  lib/data.ts             all Supabase reads and writes
  lib/mappers.ts          row <-> domain model mapping
  lib/domain.ts           validation shared with the DB constraints
  data/bengaluruData.ts   pillar metadata, presets, placeholder markets
scripts/boundaries/       area definitions (areas.json) and the boundary import
scripts/rera/             Karnataka RERA list and detail parsers, project import
scripts/osm/              OpenStreetMap data pipeline (Overpass → indicators → scores)
supabase/
  migrations/             schema, RLS, PostGIS (source of truth)
  tests/                  pgTAP tests
  functions/              maps-grounding, search-grounding, _shared helpers
  seed.sql                placeholder micro-markets
```

## Scope

FlatScout is a personal, non-commercial research tool. It does not list
properties for sale, take leads or commissions, or act as a real-estate agent.
Any public version would use only publicly available data with sources and
dates shown.
