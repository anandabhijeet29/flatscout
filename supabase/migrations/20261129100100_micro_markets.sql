-- Reference data: Bengaluru micro-markets with PostGIS boundaries.
--
-- Geography (not geometry) so distances come back in metres and coverage
-- tests (ST_Covers) work on lat/lng directly. At city scale the difference
-- between great-circle and planar edges is negligible.
create table public.micro_markets (
  id text primary key check (id ~ '^[a-z0-9-]{2,64}$'),
  name text not null check (char_length(name) between 2 and 80),
  zone text not null
    check (zone in ('Central-East', 'South', 'South-East', 'East', 'North', 'North-West')),
  boundary extensions.geography(Polygon, 4326) not null,
  center extensions.geography(Point, 4326) not null,

  median_price_per_sqft integer not null check (median_price_per_sqft > 0),
  bwssb_cauvery_pct smallint not null check (bwssb_cauvery_pct between 0 and 100),
  avg_aqi smallint not null check (avg_aqi between 0 and 500),
  metro_access text not null default '',
  flood_risk public.flood_risk not null,

  -- Five livability pillars, 0.0-10.0
  score_water_civic numeric(3, 1) not null check (score_water_civic between 0 and 10),
  score_commute numeric(3, 1) not null check (score_commute between 0 and 10),
  score_social_infra numeric(3, 1) not null check (score_social_infra between 0 and 10),
  score_green_aqi numeric(3, 1) not null check (score_green_aqi between 0 and 10),
  score_safety numeric(3, 1) not null check (score_safety between 0 and 10),

  summary text not null default '',
  civic_notes text not null default '',

  -- Provenance. Every figure above is currently a hand-entered placeholder;
  -- the data pipeline will replace these with sourced values and a date.
  data_source text not null default 'placeholder',
  data_as_of date,

  updated_at timestamptz not null default now(),

  constraint micro_markets_boundary_valid
    check (extensions.st_isvalid(boundary::extensions.geometry)),
  constraint micro_markets_center_inside
    check (extensions.st_covers(boundary, center))
);

comment on table public.micro_markets is
  'Bengaluru micro-markets. Scores and civic figures are placeholders until sourced (see data_source).';

create index micro_markets_boundary_idx on public.micro_markets using gist (boundary);

create trigger micro_markets_set_updated_at
  before update on public.micro_markets
  for each row execute function public.set_updated_at();

-- RLS on with no policies = no access for anon/authenticated yet.
-- Phase 1 adds a public read policy and tests.
alter table public.micro_markets enable row level security;
