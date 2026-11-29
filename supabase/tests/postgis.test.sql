-- Phase 2 tests: micro-market assignment, generated geography, map columns
-- and spatial RPCs.
begin;

create extension if not exists pgtap with schema extensions;

select plan(20);

-- Points used below (inside the seeded polygons unless noted)
--   Whitefield centre    12.9795, 77.7340
--   Indiranagar centre   12.9784, 77.6408
--   Electronic City      12.8450, 77.6600   (outside every market)

insert into auth.users (id, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'alice@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bob@example.test');

-- ---------------------------------------------------------------------------
-- Assignment trigger (as postgres)
-- ---------------------------------------------------------------------------
insert into public.apartments (id, user_id, name, builder, lat, lng, price_cr, sqft, bhk, possession_year)
values ('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001',
        'Alice Whitefield', 'Builder A', 12.9795, 77.7340, 2.0, 1500, '3 BHK', 2020);

select is(
  (select micro_market_id from public.apartments where id = 'a0000000-0000-0000-0000-00000000000a'),
  'whitefield',
  'an apartment is assigned the micro-market that contains it');

insert into public.apartments (id, user_id, name, builder, lat, lng, price_cr, sqft, bhk, possession_year, micro_market_id)
values ('a0000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001',
        'Alice Mislabelled', 'Builder A', 12.9795, 77.7340, 2.0, 1500, '3 BHK', 2020, 'jayanagar');

select is(
  (select micro_market_id from public.apartments where id = 'a0000000-0000-0000-0000-0000000000a2'),
  'whitefield',
  'a client-sent micro_market_id is overridden by the location');

insert into public.apartments (id, user_id, name, builder, lat, lng, price_cr, sqft, bhk, possession_year)
values ('a0000000-0000-0000-0000-0000000000a3', 'aaaaaaaa-0000-0000-0000-000000000001',
        'Alice E-City', 'Builder A', 12.8450, 77.6600, 1.2, 1200, '2 BHK', 2021);

select is(
  (select micro_market_id from public.apartments where id = 'a0000000-0000-0000-0000-0000000000a3'),
  null,
  'a point outside every market gets no micro-market');

update public.apartments set lat = 12.9784, lng = 77.6408
 where id = 'a0000000-0000-0000-0000-0000000000a3';

select is(
  (select micro_market_id from public.apartments where id = 'a0000000-0000-0000-0000-0000000000a3'),
  'indiranagar',
  'moving an apartment reassigns its micro-market');

update public.apartments set micro_market_id = 'jayanagar'
 where id = 'a0000000-0000-0000-0000-00000000000a';

select is(
  (select micro_market_id from public.apartments where id = 'a0000000-0000-0000-0000-00000000000a'),
  'whitefield',
  'micro_market_id cannot be set directly on update');

-- ---------------------------------------------------------------------------
-- Generated geography
-- ---------------------------------------------------------------------------
select ok(
  (select extensions.st_y(location::extensions.geometry) = lat
      and extensions.st_x(location::extensions.geometry) = lng
     from public.apartments where id = 'a0000000-0000-0000-0000-00000000000a'),
  'location is generated from lat/lng');

select throws_ok(
  $$ update public.apartments set location = 'SRID=4326;POINT(77.6 12.9)'
      where id = 'a0000000-0000-0000-0000-00000000000a' $$,
  '428C9', null,
  'location cannot be written directly');

select throws_ok(
  $$ update public.apartments set lng = 78.5
      where id = 'a0000000-0000-0000-0000-00000000000a' $$,
  '23514', null,
  'lat/lng outside Bengaluru are still rejected');

-- ---------------------------------------------------------------------------
-- Map columns on micro_markets
-- ---------------------------------------------------------------------------
select is(
  (select round(center_lat::numeric, 4)::text || ',' || round(center_lng::numeric, 4)::text
     from public.micro_markets where id = 'whitefield'),
  '12.9795,77.7340',
  'micro-markets expose center lat/lng');

select is(
  (select boundary_geojson ->> 'type' from public.micro_markets where id = 'whitefield'),
  'Polygon',
  'micro-markets expose the boundary as GeoJSON');

-- ---------------------------------------------------------------------------
-- Boundary changes reassign apartments (as postgres / service role)
-- ---------------------------------------------------------------------------
-- Shrink Whitefield to a small box in its north-east corner, away from
-- Alice's apartments at its centre.
update public.micro_markets
   set boundary = 'SRID=4326;POLYGON((77.7500 13.0000, 77.7600 13.0000, 77.7600 12.9900, 77.7500 12.9900, 77.7500 13.0000))',
       center   = 'SRID=4326;POINT(77.7550 12.9950)'
 where id = 'whitefield';

select is(
  (select count(*) from public.apartments
    where id in ('a0000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-0000000000a2')
      and micro_market_id is null),
  2::bigint,
  'redrawing a boundary reassigns the apartments it no longer covers');

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
insert into public.apartments (id, user_id, name, builder, lat, lng, price_cr, sqft, bhk, possession_year)
values ('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002',
        'Bob Indiranagar', 'Builder B', 12.9790, 77.6410, 3.0, 1800, '3 BHK', 2019);

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select is(public.micro_market_at(12.9784, 77.6408), 'indiranagar',
  'micro_market_at finds the containing market (anon)');

select is(public.micro_market_at(12.8450, 77.6600), null,
  'micro_market_at returns null outside coverage');

select throws_ok(
  $$ select * from public.apartments_near(12.9784, 77.6408) $$,
  '42501', null,
  'anon cannot call apartments_near');

reset role;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

select results_eq(
  $$ select name from public.apartments_near(12.9784, 77.6408, 1000) $$,
  $$ values ('Alice E-City'::text) $$,
  'apartments_near returns only the caller''s apartments (RLS applies)');

select ok(
  (select distance_m < 1 from public.apartments_near(12.9784, 77.6408, 1000) limit 1),
  'apartments_near reports distance in metres');

-- (The two Whitefield flats share a point, so only the head of the list is
-- deterministic.)
select results_eq(
  $$ select name from public.apartments_near(12.9784, 77.6408, 20000) limit 1 $$,
  $$ values ('Alice E-City'::text) $$,
  'apartments_near orders results nearest first');

select is(
  (select count(*) from public.apartments_near(12.9784, 77.6408, 100)),
  1::bigint,
  'apartments_near respects the radius');

select lives_ok(
  $$ insert into public.apartments (name, builder, lat, lng, price_cr, sqft, bhk, possession_year)
     values ('Alice Signed-in Insert', 'Builder A', 12.9795, 77.7340, 2.0, 1500, '3 BHK', 2020) $$,
  'the assignment trigger runs for a signed-in user');

select is(
  (select micro_market_id from public.apartments where name = 'Alice Signed-in Insert'),
  null,
  'a signed-in insert gets the trigger''s assignment (shrunken Whitefield no longer covers it)');

reset role;

select * from finish();
rollback;
