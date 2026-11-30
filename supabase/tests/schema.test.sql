-- Phase 0 schema tests: structure, seed data and data-integrity constraints.
-- Run with `supabase test db` (pgTAP). Access-control (RLS) tests come in Phase 1.
begin;

create extension if not exists pgtap with schema extensions;

select plan(27);

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------
select has_table('public', 'micro_markets', 'micro_markets exists');
select has_table('public', 'apartments', 'apartments exists');
select has_table('public', 'weight_profiles', 'weight_profiles exists');
select has_table('public', 'market_notes', 'market_notes exists');
select has_table('public', 'site_visit_logs', 'site_visit_logs exists');

select ok(
  (select bool_and(c.relrowsecurity)
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'),
  'RLS is enabled on every public table'
);

-- ---------------------------------------------------------------------------
-- Seed data
-- ---------------------------------------------------------------------------
select is((select count(*) from public.micro_markets), 10::bigint, 'seed loads 10 micro-markets');

select is(
  (select count(*)
     from public.micro_markets a
     join public.micro_markets b
       on a.id < b.id
      and extensions.st_intersects(a.boundary, b.boundary)),
  0::bigint,
  'no two micro-market boundaries overlap'
);

select ok(
  (select bool_and(data_source = 'placeholder') from public.micro_markets),
  'seeded market figures are labelled as placeholders'
);

-- ---------------------------------------------------------------------------
-- Apartment constraints
-- ---------------------------------------------------------------------------
insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.test');

-- Inserts a valid apartment for alice; each test overrides one thing.
create function pg_temp.insert_apartment(
  p_oc_status public.oc_status default 'unknown',
  p_evidence text default '',
  p_checked_on date default null,
  p_lng float8 default 77.73,
  p_lat float8 default 12.98,
  p_possession_year int default 2020,
  p_bhk text default '3 BHK'
) returns uuid
language sql
as $$
  insert into public.apartments (
    user_id, name, builder, lat, lng, price_cr, sqft, bhk, possession_year,
    oc_status, oc_evidence_url, oc_checked_on
  )
  values (
    '11111111-1111-1111-1111-111111111111', 'Test Tower', 'Test Builder',
    p_lat, p_lng,
    2.10, 1600, p_bhk, p_possession_year,
    p_oc_status, p_evidence, p_checked_on
  )
  returning id;
$$;

select lives_ok(
  $$ select pg_temp.insert_apartment() $$,
  'a valid apartment can be inserted'
);

select lives_ok(
  $$ insert into public.apartments (user_id, name, builder, lat, lng, bhk, possession_year)
     values ('11111111-1111-1111-1111-111111111111', 'No Price Yet', 'Test Builder',
             12.98, 77.73, '3 BHK', 2020) $$,
  'an apartment without a price or area can be inserted'
);

select throws_ok(
  $$ insert into public.apartments (user_id, name, builder, lat, lng, price_cr, sqft, bhk, possession_year)
     values ('11111111-1111-1111-1111-111111111111', 'Too Cheap', 'Test Builder',
             12.98, 77.73, 0.05, null, '3 BHK', 2020) $$,
  '23514', null,
  'a price, when given, must still be in range'
);

select is(
  (select oc_status::text || '/' || water_source::text || '/' || status::text
     from public.apartments
    where user_id = '11111111-1111-1111-1111-111111111111'
    limit 1),
  'unknown/Unknown/Watching',
  'new apartments default to OC unknown, water Unknown, stage Watching'
);

select lives_ok(
  $$ select pg_temp.insert_apartment('received', 'https://rera.karnataka.gov.in/p/1', '2026-11-29') $$,
  'OC received with an https link and a date is accepted'
);

select throws_ok(
  $$ select pg_temp.insert_apartment('received', '', '2026-11-29') $$,
  '23514', null,
  'OC received without an evidence link is rejected'
);

select throws_ok(
  $$ select pg_temp.insert_apartment('received', 'https://example.com/oc.pdf', null) $$,
  '23514', null,
  'OC received without a checked-on date is rejected'
);

select throws_ok(
  $$ select pg_temp.insert_apartment('received', 'http://example.com/oc.pdf', '2026-11-29') $$,
  '23514', null,
  'OC evidence must be https'
);

select throws_ok(
  $$ select pg_temp.insert_apartment('not_found') $$,
  '23514', null,
  'OC not_found without a date is rejected'
);

select throws_ok(
  $$ select pg_temp.insert_apartment(p_lng => 78.50) $$,
  '23514', null,
  'a location outside Bengaluru is rejected'
);

select throws_ok(
  $$ select pg_temp.insert_apartment(p_bhk => '9 BHK') $$,
  '23514', null,
  'an unknown BHK value is rejected'
);

select lives_ok(
  format($$ select pg_temp.insert_apartment(p_possession_year => %s) $$,
         extract(year from now())::int + 1),
  'possession year up to next year is accepted'
);

select throws_ok(
  format($$ select pg_temp.insert_apartment(p_possession_year => %s) $$,
         extract(year from now())::int + 2),
  '23514', null,
  'possession year more than a year ahead is rejected'
);

-- updated_at is owned by the trigger: a client-supplied value is overridden
update public.apartments set updated_at = '2020-01-01' where name = 'Test Tower';
select ok(
  (select bool_and(updated_at = now()) from public.apartments where name = 'Test Tower'),
  'a client-supplied updated_at is overridden by the trigger'
);

-- ---------------------------------------------------------------------------
-- Other tables
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ insert into public.weight_profiles (user_id, w_water_civic, w_commute, w_social_infra, w_green_aqi, w_safety)
     values ('11111111-1111-1111-1111-111111111111', 40, 40, 20, 20, 20) $$,
  '23514', null,
  'weights that do not sum to 100 are rejected'
);

select lives_ok(
  $$ insert into public.weight_profiles (user_id) values ('11111111-1111-1111-1111-111111111111') $$,
  'default weights (sum 100) are accepted'
);

select throws_ok(
  $$ insert into public.site_visit_logs (apartment_id, user_id)
     select id, '22222222-2222-2222-2222-222222222222' from public.apartments
      where user_id = '11111111-1111-1111-1111-111111111111' limit 1 $$,
  '23503', null,
  'a site visit cannot belong to a different user than its apartment'
);

select lives_ok(
  $$ insert into public.site_visit_logs (apartment_id, user_id, water_pressure_rating)
     select id, user_id, 4 from public.apartments
      where user_id = '11111111-1111-1111-1111-111111111111' limit 1 $$,
  'a site visit for the owner''s apartment is accepted'
);

select * from finish();
rollback;
