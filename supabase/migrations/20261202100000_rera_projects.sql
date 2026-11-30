-- Karnataka RERA projects that have applied for completion (the ready-to-move
-- pool), imported by scripts/rera (npm run data:rera).
--
-- Only project-level facts are stored. The RERA detail pages also carry
-- promoters' and landowners' personal data (Aadhaar numbers, home
-- addresses); none of it is ever read into this table.
--
-- Visibility: signed-in users only. Karnataka RERA's copyright policy allows
-- reproduction after permission is requested by email, so the data stays
-- private until that permission exists. Writes: service_role (the pipeline).

create table public.projects (
  rera_id text primary key check (rera_id ~ '^[A-Z0-9/]{10,80}$'),
  -- id the RERA portal uses for the project's detail page
  portal_id integer,
  name text not null check (char_length(name) between 1 and 200),
  promoter text not null default '' check (char_length(promoter) <= 200),
  project_type text not null,
  district text not null default '',
  taluk text not null default '',
  address text not null default '' check (char_length(address) <= 500),
  pin_code text check (pin_code ~ '^[0-9]{6}$'),
  lat double precision,
  lng double precision,
  location extensions.geography(Point, 4326) generated always as (
    case when lat is null or lng is null then null
         else extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography
    end
  ) stored,
  micro_market_id text references public.micro_markets (id) on delete set null,
  approving_authority text not null default '',
  total_units integer check (total_units >= 0),
  proposed_completion date,
  completion_applied_on date,
  oc_received boolean,
  oc_date date,
  source text not null default 'karnataka-rera',
  as_of date not null,
  updated_at timestamptz not null default now(),
  constraint projects_location_in_region
    check (lat is null or (lat between 12.5 and 13.6 and lng between 77.1 and 78.1)),
  constraint projects_location_pair check ((lat is null) = (lng is null))
);

comment on table public.projects is
  'Karnataka RERA projects that applied for completion, with location and OC status. No personal data. Signed-in read only.';

create index projects_location_idx on public.projects using gist (location);
create index projects_market_idx on public.projects (micro_market_id);

create trigger projects_set_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

-- Same rule as apartments: the micro-market follows the coordinates.
create function public.projects_assign_market()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.lat is null or new.lng is null then
    new.micro_market_id := null;
    return new;
  end if;
  select m.id
    into new.micro_market_id
    from public.micro_markets m
   where extensions.st_covers(
           m.boundary,
           extensions.st_setsrid(extensions.st_makepoint(new.lng, new.lat), 4326)::extensions.geography
         )
   order by m.id
   limit 1;
  return new;
end;
$$;

create trigger projects_assign_market
  before insert or update of lat, lng, micro_market_id on public.projects
  for each row execute function public.projects_assign_market();

revoke execute on function public.projects_assign_market() from public, anon, authenticated;

-- Boundary changes re-assign projects as well as apartments (only rows
-- whose market changes, so Supabase's safeupdate guard is satisfied).
create or replace function public.reassign_apartment_markets()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.apartments a
     set micro_market_id = target.market_id
    from (
      select ap.id,
             (select m.id
                from public.micro_markets m
               where extensions.st_covers(m.boundary, ap.location)
               order by m.id
               limit 1) as market_id
        from public.apartments ap
    ) target
   where target.id = a.id
     and a.micro_market_id is distinct from target.market_id;

  update public.projects p
     set micro_market_id = target.market_id
    from (
      select pr.rera_id,
             (select m.id
                from public.micro_markets m
               where pr.location is not null
                 and extensions.st_covers(m.boundary, pr.location)
               order by m.id
               limit 1) as market_id
        from public.projects pr
    ) target
   where target.rera_id = p.rera_id
     and p.micro_market_id is distinct from target.market_id;
  return null;
end;
$$;

revoke execute on function public.reassign_apartment_markets() from public, anon, authenticated;

alter table public.projects enable row level security;

revoke all on public.projects from anon, authenticated;
grant select on public.projects to authenticated;

create policy "signed-in users read RERA projects"
  on public.projects for select
  to authenticated
  using (true);
