-- Per-user tables: the private apartment tracker.
--
-- user_id defaults to auth.uid() so clients never send it. Ownership is
-- enforced by RLS policies in Phase 1; until then RLS is enabled with no
-- policies, which denies all access to anon and authenticated roles.

-- ---------------------------------------------------------------------------
-- Tracked apartments
-- ---------------------------------------------------------------------------
create table public.apartments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- null = outside every covered micro-market (not scored).
  -- Phase 2 derives this from `location` with a PostGIS trigger.
  micro_market_id text references public.micro_markets (id) on delete set null,

  name text not null check (char_length(name) between 2 and 120),
  builder text not null check (char_length(builder) between 2 and 80),
  location extensions.geography(Point, 4326) not null,
  price_cr numeric(5, 2) not null check (price_cr between 0.2 and 50),
  sqft integer not null check (sqft between 300 and 15000),
  bhk text not null
    check (bhk in ('1 BHK', '2 BHK', '2.5 BHK', '3 BHK', '3.5 BHK', '4 BHK', '4+ BHK')),
  -- Upper bound (current year + 1) depends on the clock, so it is enforced by
  -- a trigger below rather than a CHECK, which must be immutable.
  possession_year smallint not null check (possession_year >= 1995),
  rera_id text not null default '' check (char_length(rera_id) <= 64),

  oc_status public.oc_status not null default 'unknown',
  oc_evidence_url text not null default ''
    check (char_length(oc_evidence_url) <= 500)
    check (oc_evidence_url = '' or oc_evidence_url ~ '^https://\S+$'),
  oc_checked_on date,

  water_source public.water_source not null default 'Unknown',
  status public.apartment_status not null default 'Watching',
  notes text not null default '' check (char_length(notes) <= 1000),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- OC is never "received" without evidence.
  constraint apartments_oc_received_needs_evidence
    check (oc_status <> 'received' or (oc_evidence_url <> '' and oc_checked_on is not null)),
  constraint apartments_oc_not_found_needs_date
    check (oc_status <> 'not_found' or oc_checked_on is not null),

  -- Same Bengaluru metro bounds as the app.
  constraint apartments_location_in_bengaluru check (
    extensions.st_y(location::extensions.geometry) between 12.70 and 13.25
    and extensions.st_x(location::extensions.geometry) between 77.35 and 77.85
  ),

  -- Lets child tables reference (id, user_id) so ownership can't diverge.
  constraint apartments_id_user_unique unique (id, user_id)
);

create index apartments_user_status_idx on public.apartments (user_id, status);
create index apartments_market_idx on public.apartments (micro_market_id);
create index apartments_location_idx on public.apartments using gist (location);

create function public.apartments_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.possession_year > extract(year from now())::int + 1 then
    raise exception 'possession_year % is more than one year in the future', new.possession_year
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger apartments_validate
  before insert or update on public.apartments
  for each row execute function public.apartments_validate();

create trigger apartments_set_updated_at
  before update on public.apartments
  for each row execute function public.set_updated_at();

alter table public.apartments enable row level security;

-- ---------------------------------------------------------------------------
-- Livability weight profile (one per user)
-- ---------------------------------------------------------------------------
create table public.weight_profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  w_water_civic smallint not null default 25 check (w_water_civic between 0 and 100),
  w_commute smallint not null default 25 check (w_commute between 0 and 100),
  w_social_infra smallint not null default 20 check (w_social_infra between 0 and 100),
  w_green_aqi smallint not null default 15 check (w_green_aqi between 0 and 100),
  w_safety smallint not null default 15 check (w_safety between 0 and 100),
  updated_at timestamptz not null default now(),
  constraint weight_profiles_sum_100 check (
    w_water_civic + w_commute + w_social_infra + w_green_aqi + w_safety = 100
  )
);

create trigger weight_profiles_set_updated_at
  before update on public.weight_profiles
  for each row execute function public.set_updated_at();

alter table public.weight_profiles enable row level security;

-- ---------------------------------------------------------------------------
-- Personal verdict + notes per micro-market
-- ---------------------------------------------------------------------------
create table public.market_notes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  market_id text not null references public.micro_markets (id) on delete cascade,
  verdict public.market_verdict not null default 'Consider',
  note text not null default '' check (char_length(note) <= 1200),
  updated_at timestamptz not null default now(),
  primary key (user_id, market_id)
);

create trigger market_notes_set_updated_at
  before update on public.market_notes
  for each row execute function public.set_updated_at();

alter table public.market_notes enable row level security;

-- ---------------------------------------------------------------------------
-- Site visit log (many per apartment)
-- ---------------------------------------------------------------------------
create table public.site_visit_logs (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null,
  user_id uuid not null default auth.uid(),
  visited_on date not null default current_date,
  water_pressure_rating smallint check (water_pressure_rating between 1 and 5),
  sunlight_ventilation_rating smallint check (sunlight_ventilation_rating between 1 and 5),
  peak_traffic_mins smallint check (peak_traffic_mins between 0 and 240),
  observations text not null default '' check (char_length(observations) <= 2000),
  created_at timestamptz not null default now(),
  -- Composite FK: a visit always belongs to the same user as its apartment.
  constraint site_visit_logs_apartment_fk foreign key (apartment_id, user_id)
    references public.apartments (id, user_id) on delete cascade
);

create index site_visit_logs_apartment_idx on public.site_visit_logs (apartment_id);

alter table public.site_visit_logs enable row level security;
