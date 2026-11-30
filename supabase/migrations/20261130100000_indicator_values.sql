-- Sourced indicators per micro-market, and per-pillar score provenance.
--
-- The data pipeline (scripts/osm) measures indicators such as "share of the
-- area within 500 m of a grocery" from OpenStreetMap, stores each value here
-- with its source and date, and derives pillar scores from them. Pillars
-- without sourced data stay on their hand-entered placeholder values.
--
-- Writes come only from service_role (the pipeline); everyone may read.

create table public.indicator_values (
  micro_market_id text not null references public.micro_markets (id) on delete cascade,
  indicator text not null check (indicator ~ '^[a-z0-9_]{2,64}$'),
  value numeric not null check (value >= 0),
  unit text not null check (unit in ('share', 'km')),
  source text not null check (char_length(source) between 2 and 64),
  attribution text not null default '',
  method text not null default '',
  as_of date not null,
  updated_at timestamptz not null default now(),
  primary key (micro_market_id, indicator),
  constraint indicator_values_share_range check (unit <> 'share' or value <= 1)
);

comment on table public.indicator_values is
  'Measured indicators per micro-market with provenance (source, as_of, method). Written by the data pipeline.';

create trigger indicator_values_set_updated_at
  before update on public.indicator_values
  for each row execute function public.set_updated_at();

alter table public.indicator_values enable row level security;

revoke all on public.indicator_values from anon, authenticated;
grant select on public.indicator_values to anon, authenticated;

create policy "indicator values are readable by everyone"
  on public.indicator_values for select
  to anon, authenticated
  using (true);

-- Which pillar scores are sourced. Keys are pillar ids (water_civic, commute,
-- social_infra, green_aqi, safety); each value is {"source": text,
-- "as_of": "YYYY-MM-DD"}. A missing key means the score is still a placeholder.
alter table public.micro_markets
  add column score_provenance jsonb not null default '{}'::jsonb
    constraint micro_markets_score_provenance_object
      check (jsonb_typeof(score_provenance) = 'object');
