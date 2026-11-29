-- FlatScout Phase 0: extensions, shared enum types and helpers.
--
-- PostGIS goes in the `extensions` schema (the Supabase convention) so its
-- hundreds of functions stay out of `public` and out of the generated API.
create extension if not exists postgis with schema extensions;

-- Occupancy Certificate status. 'received' needs an evidence link and a
-- checked-on date; 'not_found' needs a date (enforced on public.apartments).
create type public.oc_status as enum ('unknown', 'received', 'not_found');

create type public.water_source as enum (
  'Unknown',
  'Cauvery + Borewell',
  'Cauvery Only',
  'Borewell + Tanker',
  'Tanker Dependent'
);

create type public.apartment_status as enum (
  'Watching',
  'Shortlisted',
  'Site Visit',
  'Negotiating',
  'Archived'
);

create type public.market_verdict as enum ('Top Pick', 'Consider', 'Watchlist', 'Avoid');

create type public.flood_risk as enum ('Low', 'Moderate', 'Elevated');

-- Keeps updated_at honest regardless of what the client sends.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
