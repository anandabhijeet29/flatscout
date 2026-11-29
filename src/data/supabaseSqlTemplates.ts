import { BENGALURU_MICRO_MARKETS, STARTER_APARTMENTS } from './bengaluruData';

export interface SqlTemplateFile {
  id: string;
  filename: string;
  title: string;
  summary: string;
  language: 'sql' | 'tsx';
  content: string;
}

function buildPolygonWkt(polygon: [number, number][]): string {
  // PostGIS WKT uses (lng lat) order and requires closing the ring
  const ring = [...polygon, polygon[0]]
    .map(([lat, lng]) => `${lng.toFixed(5)} ${lat.toFixed(5)}`)
    .join(', ');
  return `SRID=4326;POLYGON((${ring}))`;
}

const SCHEMA_SQL = `-- 01_schema_postgis.sql
-- FlatScout: Supabase (PostgreSQL 15+ & PostGIS) Core Schema
-- Run in Supabase SQL Editor or via: supabase db push

create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto;

-- Domain Enums
do $$ begin
  create type public.water_source_type as enum (
    'Unknown',
    'Cauvery + Borewell',
    'Cauvery Only',
    'Borewell + Tanker',
    'Tanker Dependent'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.apartment_status_type as enum (
    'Watching',
    'Shortlisted',
    'Site Visit',
    'Negotiating',
    'Archived'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.flood_risk_tier as enum ('Low', 'Moderate', 'Elevated');
exception when duplicate_object then null;
end $$;

-- 1. Bengaluru Micro-Markets with PostGIS Polygon Boundary & 5-Pillar Scores
create table if not exists public.micro_markets (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null,
  zone text not null,
  geom extensions.geography(Polygon, 4326) not null,
  centroid extensions.geography(Point, 4326) not null,
  median_price_sqft integer not null check (median_price_sqft > 0),
  bwssb_cauvery_pct smallint not null check (bwssb_cauvery_pct between 0 and 100),
  avg_aqi smallint not null check (avg_aqi between 10 and 500),
  metro_access text not null,
  flood_risk public.flood_risk_tier not null default 'Moderate',
  -- 5 Livability Pillars (0.0 - 10.0)
  score_water_civic numeric(3,1) not null check (score_water_civic between 0 and 10),
  score_commute numeric(3,1) not null check (score_commute between 0 and 10),
  score_social_infra numeric(3,1) not null check (score_social_infra between 0 and 10),
  score_green_aqi numeric(3,1) not null check (score_green_aqi between 0 and 10),
  score_safety numeric(3,1) not null check (score_safety between 0 and 10),
  summary text not null default '',
  civic_notes text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists idx_micro_markets_geom
  on public.micro_markets using gist (geom);

-- 2. Ready-to-Move Apartments (Point Geometry + Auto-Tagged Micro-Market FK)
create table if not exists public.apartments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  micro_market_id text references public.micro_markets(id) on delete set null,
  name text not null check (char_length(name) between 2 and 120),
  builder text not null check (char_length(builder) between 2 and 80),
  location extensions.geography(Point, 4326) not null,
  price_inr bigint not null check (price_inr between 2000000 and 500000000),
  sqft integer not null check (sqft between 300 and 15000),
  price_per_sqft integer generated always as (round(price_inr::numeric / sqft)) stored,
  bhk text not null check (bhk in ('1 BHK','2 BHK','2.5 BHK','3 BHK','3.5 BHK','4 BHK','4+ BHK')),
  possession_year smallint not null
    check (possession_year between 1995 and extract(year from current_date)::int + 1),
  rera_id text not null default '',
  -- OC is never 'received' without evidence (a link and the date checked)
  oc_status text not null default 'unknown'
    check (oc_status in ('unknown', 'received', 'not_found')),
  oc_evidence_url text not null default ''
    check (oc_evidence_url = '' or oc_evidence_url like 'https://%'),
  oc_checked_on date,
  constraint oc_received_needs_evidence check (
    oc_status <> 'received' or (oc_evidence_url <> '' and oc_checked_on is not null)
  ),
  constraint oc_not_found_needs_date check (
    oc_status <> 'not_found' or oc_checked_on is not null
  ),
  water_source public.water_source_type not null default 'Unknown',
  status public.apartment_status_type not null default 'Watching',
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_apartments_location
  on public.apartments using gist (location);

create index if not exists idx_apartments_user_status
  on public.apartments (user_id, status);

create index if not exists idx_apartments_micro_market
  on public.apartments (micro_market_id);

-- 3. User Custom 5-Pillar Livability Weights (Enforced Sum = 100)
create table if not exists public.livability_weight_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  w_water_civic smallint not null default 25 check (w_water_civic between 0 and 100),
  w_commute smallint not null default 25 check (w_commute between 0 and 100),
  w_social_infra smallint not null default 20 check (w_social_infra between 0 and 100),
  w_green_aqi smallint not null default 15 check (w_green_aqi between 0 and 100),
  w_safety smallint not null default 15 check (w_safety between 0 and 100),
  updated_at timestamptz not null default now(),
  constraint weights_sum_to_100 check (
    w_water_civic + w_commute + w_social_infra + w_green_aqi + w_safety = 100
  )
);

-- 4. Site Visit Logs (Normalized History per Apartment)
create table if not exists public.site_visit_logs (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  visited_on date not null default current_date,
  water_pressure_rating smallint check (water_pressure_rating between 1 and 5),
  sunlight_ventilation_rating smallint check (sunlight_ventilation_rating between 1 and 5),
  peak_traffic_mins smallint check (peak_traffic_mins between 0 and 240),
  observations text not null default '',
  created_at timestamptz not null default now()
);
`;

const SPATIAL_RLS_SQL = `-- 02_spatial_functions_rls.sql
-- PostGIS Triggers, Weighted Livability RPCs & Row-Level Security

-- 1. Trigger: Auto-assign micro_market_id using PostGIS ST_Covers (with nearest fallback)
create or replace function public.assign_apartment_micro_market()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  matched_id text;
begin
  select m.id into matched_id
  from public.micro_markets m
  where st_covers(m.geom, new.location)
  limit 1;

  if matched_id is null then
    select m.id into matched_id
    from public.micro_markets m
    order by m.centroid <-> new.location
    limit 1;
  end if;

  new.micro_market_id := matched_id;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_assign_micro_market on public.apartments;
create trigger trg_assign_micro_market
before insert or update of location on public.apartments
for each row execute function public.assign_apartment_micro_market();

-- 2. RPC: Ranked Micro-Markets as GeoJSON + Dynamic Weighted Composite Score
create or replace function public.get_ranked_micro_markets(
  w_water numeric default 25,
  w_commute numeric default 25,
  w_social numeric default 20,
  w_green numeric default 15,
  w_safety numeric default 15
)
returns table (
  id text,
  name text,
  zone text,
  composite_score numeric,
  score_water_civic numeric,
  score_commute numeric,
  score_social_infra numeric,
  score_green_aqi numeric,
  score_safety numeric,
  bwssb_cauvery_pct smallint,
  avg_aqi smallint,
  median_price_sqft integer,
  geojson jsonb
)
language sql
stable
set search_path = public, extensions
as $$
  with weight_sum as (
    select greatest(w_water + w_commute + w_social + w_green + w_safety, 1) as total
  )
  select
    m.id,
    m.name,
    m.zone,
    round((
      m.score_water_civic * w_water +
      m.score_commute * w_commute +
      m.score_social_infra * w_social +
      m.score_green_aqi * w_green +
      m.score_safety * w_safety
    ) / ws.total, 1) as composite_score,
    m.score_water_civic,
    m.score_commute,
    m.score_social_infra,
    m.score_green_aqi,
    m.score_safety,
    m.bwssb_cauvery_pct,
    m.avg_aqi,
    m.median_price_sqft,
    st_asgeojson(m.geom)::jsonb as geojson
  from public.micro_markets m
  cross join weight_sum ws
  order by composite_score desc;
$$;

-- 3. RPC: Radius Search around Workplace / Metro Station (ST_DWithin)
create or replace function public.find_apartments_within_radius(
  origin_lat double precision,
  origin_lng double precision,
  radius_meters integer default 5000
)
returns table (
  id uuid,
  name text,
  builder text,
  micro_market_id text,
  price_inr bigint,
  sqft integer,
  bhk text,
  distance_km numeric
)
language sql
stable
set search_path = public, extensions
as $$
  select
    a.id,
    a.name,
    a.builder,
    a.micro_market_id,
    a.price_inr,
    a.sqft,
    a.bhk,
    round((st_distance(
      a.location,
      st_setsrid(st_makepoint(origin_lng, origin_lat), 4326)::geography
    ) / 1000.0)::numeric, 2) as distance_km
  from public.apartments a
  where a.user_id = auth.uid()
    and st_dwithin(
      a.location,
      st_setsrid(st_makepoint(origin_lng, origin_lat), 4326)::geography,
      radius_meters
    )
  order by distance_km asc;
$$;

-- 4. Row-Level Security (RLS) Policies
alter table public.micro_markets enable row level security;
alter table public.apartments enable row level security;
alter table public.livability_weight_profiles enable row level security;
alter table public.site_visit_logs enable row level security;

-- Micro-markets are readable by all authenticated & anon users; writes restricted to service_role
create policy "Micro-markets public read"
  on public.micro_markets for select using (true);

-- Apartments strictly isolated to owner
create policy "Users manage own apartments"
  on public.apartments for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Weight profiles strictly isolated to owner
create policy "Users manage own livability weights"
  on public.livability_weight_profiles for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Site visit logs strictly isolated to owner
create policy "Users manage own site visits"
  on public.site_visit_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
`;

const SEED_SQL = `-- 03_seed_bengaluru.sql
-- Seed 10 Bengaluru Micro-Markets with PostGIS Geography Polygons & 5-Pillar Scores

insert into public.micro_markets (
  id, name, zone, geom, centroid,
  median_price_sqft, bwssb_cauvery_pct, avg_aqi, metro_access, flood_risk,
  score_water_civic, score_commute, score_social_infra, score_green_aqi, score_safety,
  summary, civic_notes
)
values
${BENGALURU_MICRO_MARKETS.map((m) => {
  const esc = (s: string) => s.replace(/'/g, "''");
  return `  (
    '${m.id}', '${esc(m.name)}', '${m.zone}',
    extensions.st_geogfromtext('${buildPolygonWkt(m.polygon)}'),
    extensions.st_geogfromtext('SRID=4326;POINT(${m.center[1].toFixed(5)} ${m.center[0].toFixed(5)})'),
    ${m.medianPricePerSqft}, ${m.bwssbCauveryPct}, ${m.avgAqi}, '${esc(m.metroAccess)}', '${m.floodRisk}',
    ${m.scores.waterCivic}, ${m.scores.commute}, ${m.scores.socialInfra}, ${m.scores.greenAqi}, ${m.scores.safety},
    '${esc(m.summary)}', '${esc(m.civicNotes)}'
  )`;
}).join(',\n')}
on conflict (id) do update set
  geom = excluded.geom,
  centroid = excluded.centroid,
  score_water_civic = excluded.score_water_civic,
  score_commute = excluded.score_commute,
  score_social_infra = excluded.score_social_infra,
  score_green_aqi = excluded.score_green_aqi,
  score_safety = excluded.score_safety,
  updated_at = now();

-- Sample Ready-to-Move Apartment Insert (replace <YOUR_AUTH_USER_UUID>)
/*
insert into public.apartments (
  user_id, name, builder, location, price_inr, sqft, bhk,
  possession_year, rera_id, oc_status, water_source, status, notes
)
values
${STARTER_APARTMENTS.slice(0, 4)
  .map((a) => {
    const esc = (s: string) => s.replace(/'/g, "''");
    return `  (
    '<YOUR_AUTH_USER_UUID>', '${esc(a.name)}', '${esc(a.builder)}',
    extensions.st_geogfromtext('SRID=4326;POINT(${a.lng.toFixed(5)} ${a.lat.toFixed(5)})'),
    ${Math.round(a.priceCr * 10_000_000)}, ${a.sqft}, '${a.bhk}',
    ${a.possessionYear}, '${esc(a.reraId)}', '${a.ocStatus}', '${a.waterSource}', '${a.status}', '${esc(a.notes)}'
  )`;
  })
  .join(',\n')};
*/
`;

const NEXTJS_STARTER = `// 04_nextjs_leaflet_starter.tsx
// Next.js App Router + Supabase PostGIS RPC + Client-Only Leaflet Map
// Save as: components/BengaluruLivabilityMap.tsx
// Import in page.tsx via: const Map = dynamic(() => import('@/components/BengaluruLivabilityMap'), { ssr: false });

'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface RankedMarketRow {
  id: string;
  name: string;
  zone: string;
  composite_score: number;
  bwssb_cauvery_pct: number;
  avg_aqi: number;
  geojson: GeoJSON.Polygon;
}

export default function BengaluruLivabilityMap() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [markets, setMarkets] = useState<RankedMarketRow[]>([]);
  const [weights, setWeights] = useState({
    water: 25,
    commute: 25,
    social: 20,
    green: 15,
    safety: 15,
  });

  // 1. Fetch PostGIS GeoJSON + dynamically weighted composite scores
  useEffect(() => {
    let active = true;
    supabase
      .rpc('get_ranked_micro_markets', {
        w_water: weights.water,
        w_commute: weights.commute,
        w_social: weights.social,
        w_green: weights.green,
        w_safety: weights.safety,
      })
      .then(({ data, error }) => {
        if (!error && data && active) {
          setMarkets(data as RankedMarketRow[]);
        }
      });
    return () => {
      active = false;
    };
  }, [weights]);

  // 2. Initialize Leaflet map on Bengaluru center
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current).setView([12.9716, 77.5946], 11);
    L.tileLayer('https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; Stadia Maps &copy; OpenMapTiles &copy; OpenStreetMap contributors',
      maxZoom: 20,
    }).addTo(map);

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 3. Render PostGIS GeoJSON choropleth layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || markets.length === 0) return;

    const group = L.layerGroup().addTo(map);

    markets.forEach((m) => {
      const color =
        m.composite_score >= 8.2
          ? '#15803d'
          : m.composite_score >= 7.2
          ? '#0f766e'
          : m.composite_score >= 6.0
          ? '#b45309'
          : '#be123c';

      L.geoJSON(m.geojson, {
        style: {
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.3,
        },
      })
        .bindTooltip(
          \`\${m.name} — \${m.composite_score}/10 (Cauvery \${m.bwssb_cauvery_pct}%)\`,
          { sticky: true }
        )
        .addTo(group);
    });

    return () => {
      group.remove();
    };
  }, [markets]);

  return (
    <div className="relative h-[680px] w-full overflow-hidden rounded-lg border border-slate-200">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
`;

export const SUPABASE_SQL_FILES: SqlTemplateFile[] = [
  {
    id: 'schema',
    filename: '01_schema_postgis.sql',
    title: 'Core PostGIS Tables & Constraints',
    summary:
      'Enables PostGIS, creates micro_markets (Polygon 4326), apartments (Point 4326 + generated ₹/sq ft), GiST spatial indexes, and sum-to-100 livability weight profiles.',
    language: 'sql',
    content: SCHEMA_SQL,
  },
  {
    id: 'functions',
    filename: '02_spatial_functions_rls.sql',
    title: 'Spatial Triggers, RPCs & Supabase RLS',
    summary:
      'Auto-links dropped apartment pins to Bengaluru micro-markets via ST_Covers, exposes weighted GeoJSON & ST_DWithin radius RPCs, and enforces auth.uid() RLS.',
    language: 'sql',
    content: SPATIAL_RLS_SQL,
  },
  {
    id: 'seed',
    filename: '03_seed_bengaluru.sql',
    title: 'Bengaluru Micro-Markets Seed Data',
    summary:
      'Inserts all 10 Bengaluru micro-markets with SRID 4326 polygon geometry, BWSSB Cauvery coverage, AQI baselines, and sample apartment rows.',
    language: 'sql',
    content: SEED_SQL,
  },
  {
    id: 'nextjs',
    filename: '04_nextjs_leaflet_starter.tsx',
    title: 'Next.js App Router + Leaflet Starter',
    summary:
      'Client-side Leaflet component wired to supabase.rpc("get_ranked_micro_markets") with dynamic SSR-safe import instructions.',
    language: 'tsx',
    content: NEXTJS_STARTER,
  },
];
