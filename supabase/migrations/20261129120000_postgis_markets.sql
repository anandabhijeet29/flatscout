-- FlatScout Phase 2: PostGIS does the spatial work.
--
-- 1. Apartments store plain lat/lng (what the app sends); `location` becomes
--    a geography column generated from them, so clients never build PostGIS
--    values and the two can't disagree.
-- 2. micro_market_id is assigned by a trigger with ST_Covers, replacing the
--    app's client-side ray-casting. A client-sent value is ignored.
-- 3. Micro-markets expose center lat/lng and the boundary as GeoJSON for the map.
-- 4. RPCs: micro_market_at(lat, lng) and apartments_near(lat, lng, radius).

-- ---------------------------------------------------------------------------
-- 1. Apartments: lat/lng in, geography generated
-- ---------------------------------------------------------------------------
alter table public.apartments
  add column lat double precision,
  add column lng double precision;

update public.apartments
set lat = extensions.st_y(location::extensions.geometry),
    lng = extensions.st_x(location::extensions.geometry);

alter table public.apartments
  alter column lat set not null,
  alter column lng set not null,
  drop constraint apartments_location_in_bengaluru,
  add constraint apartments_location_in_bengaluru
    check (lat between 12.70 and 13.25 and lng between 77.35 and 77.85);

drop index public.apartments_location_idx;
alter table public.apartments drop column location;

alter table public.apartments
  add column location extensions.geography(Point, 4326)
    generated always as (
      extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
    ) stored;

create index apartments_location_idx on public.apartments using gist (location);

-- ---------------------------------------------------------------------------
-- 2. Micro-market assignment
-- ---------------------------------------------------------------------------
-- Generated columns are computed after BEFORE triggers run, so the trigger
-- builds the point from lat/lng itself.
create function public.apartments_assign_market()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select m.id
    into new.micro_market_id
    from public.micro_markets m
   where extensions.st_covers(
           m.boundary,
           extensions.st_setsrid(extensions.st_makepoint(new.lng, new.lat), 4326)::extensions.geography
         )
   order by m.id
   limit 1;
  -- No match leaves it null: outside every covered market, not scored.
  return new;
end;
$$;

create trigger apartments_assign_market
  before insert or update of lat, lng, micro_market_id on public.apartments
  for each row execute function public.apartments_assign_market();

-- When boundaries change (e.g. the data pipeline redraws a market), reassign
-- every apartment. Deleting a market is already handled by the FK
-- (on delete set null). Runs as whoever changed the boundaries (service_role).
create function public.reassign_apartment_markets()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.apartments a
     set micro_market_id = (
       select m.id
         from public.micro_markets m
        where extensions.st_covers(m.boundary, a.location)
        order by m.id
        limit 1
     );
  return null;
end;
$$;

create trigger micro_markets_reassign_apartments
  after insert or update of boundary on public.micro_markets
  for each statement execute function public.reassign_apartment_markets();

-- ---------------------------------------------------------------------------
-- 3. Map-friendly micro-market columns
-- ---------------------------------------------------------------------------
alter table public.micro_markets
  add column center_lat double precision
    generated always as (extensions.st_y(center::extensions.geometry)) stored,
  add column center_lng double precision
    generated always as (extensions.st_x(center::extensions.geometry)) stored,
  add column boundary_geojson jsonb
    generated always as (extensions.st_asgeojson(boundary, 6, 0)::jsonb) stored;

-- Table-level grants from Phase 1 already cover new columns (select on the
-- whole table for anon/authenticated).

-- ---------------------------------------------------------------------------
-- 4. RPCs
-- ---------------------------------------------------------------------------
-- Which micro-market contains a point? Null when outside coverage.
-- The app calls this live while you move the pin.
create function public.micro_market_at(p_lat double precision, p_lng double precision)
returns text
language sql
stable
set search_path = ''
as $$
  select m.id
    from public.micro_markets m
   where extensions.st_covers(
           m.boundary,
           extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography
         )
   order by m.id
   limit 1;
$$;

-- The signed-in user's apartments within p_radius_m metres of a point,
-- nearest first. SECURITY INVOKER (the default), so RLS still applies:
-- you only ever get your own apartments back.
create function public.apartments_near(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 2000
)
returns table (
  id uuid,
  name text,
  micro_market_id text,
  lat double precision,
  lng double precision,
  distance_m double precision
)
language sql
stable
set search_path = ''
as $$
  with origin as (
    select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g
  )
  select a.id, a.name, a.micro_market_id, a.lat, a.lng,
         extensions.st_distance(a.location, o.g) as distance_m
    from public.apartments a, origin o
   where extensions.st_dwithin(a.location, o.g, least(greatest(p_radius_m, 0), 50000))
   order by distance_m;
$$;

-- New functions are executable by PUBLIC, and Supabase's default privileges
-- also grant anon/authenticated directly. Revoke all three, then grant
-- exactly what each function needs.
revoke execute on function public.micro_market_at(double precision, double precision)
  from public, anon, authenticated;
revoke execute on function public.apartments_near(double precision, double precision, double precision)
  from public, anon, authenticated;
grant execute on function public.micro_market_at(double precision, double precision) to anon, authenticated;
grant execute on function public.apartments_near(double precision, double precision, double precision) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Backfill
-- ---------------------------------------------------------------------------
-- The trigger only fires on future writes; assign rows that already exist.
-- (Setting the column fires the trigger, which computes the same value.)
update public.apartments
   set micro_market_id = public.micro_market_at(lat, lng);

-- Trigger functions are never called directly.
revoke execute on function public.apartments_assign_market() from public, anon, authenticated;
revoke execute on function public.reassign_apartment_markets() from public, anon, authenticated;
