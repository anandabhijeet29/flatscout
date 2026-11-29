-- Phase 1 access-control tests: privileges + row-level security.
--
-- Setup runs as `postgres` (bypasses RLS). Each check then switches to the
-- role the browser would use: `anon` (signed out) or `authenticated` with a
-- JWT whose `sub` is the user's id, which is what auth.uid() reads.
begin;

create extension if not exists pgtap with schema extensions;

select plan(30);

-- ---------------------------------------------------------------------------
-- Setup (as postgres): two users, one apartment each, plus an archived one
-- ---------------------------------------------------------------------------
insert into auth.users (id, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'alice@example.test'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bob@example.test');

insert into public.apartments (id, user_id, name, builder, location, price_cr, sqft, bhk, possession_year, created_at)
values
  ('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001',
   'Alice Tower', 'Builder A', 'SRID=4326;POINT(77.73 12.98)', 2.0, 1500, '3 BHK', 2020, '2026-01-01'),
  ('a0000000-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001',
   'Alice Old Flat', 'Builder A', 'SRID=4326;POINT(77.73 12.98)', 1.5, 1200, '2 BHK', 2015, '2026-01-01'),
  ('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002',
   'Bob Tower', 'Builder B', 'SRID=4326;POINT(77.64 12.97)', 3.0, 1800, '3 BHK', 2019, '2026-01-01');

update public.apartments set status = 'Archived' where id = 'a0000000-0000-0000-0000-0000000000a2';

insert into public.weight_profiles (user_id) values ('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.market_notes (user_id, market_id, note)
values ('bbbbbbbb-0000-0000-0000-000000000002', 'whitefield', 'Bob''s private note');
insert into public.site_visit_logs (apartment_id, user_id, observations)
values ('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'Bob visited');

-- ---------------------------------------------------------------------------
-- Signed out (anon)
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select is((select count(*) from public.micro_markets), 10::bigint,
  'anon can read micro-markets');

select throws_ok($$ select * from public.apartments $$, '42501', null,
  'anon cannot read apartments');

select throws_ok($$ select * from public.market_notes $$, '42501', null,
  'anon cannot read market notes');

select throws_ok(
  $$ update public.micro_markets set avg_aqi = 1 $$, '42501', null,
  'anon cannot modify micro-markets');

reset role;

-- ---------------------------------------------------------------------------
-- Signed in as alice
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- Reference data
select is((select count(*) from public.micro_markets), 10::bigint,
  'alice can read micro-markets');

select throws_ok(
  $$ update public.micro_markets set avg_aqi = 1 $$, '42501', null,
  'alice cannot modify micro-markets');

select throws_ok(
  $$ delete from public.micro_markets $$, '42501', null,
  'alice cannot delete micro-markets');

-- Apartments: read isolation
select results_eq(
  $$ select name from public.apartments order by name $$,
  $$ values ('Alice Old Flat'::text), ('Alice Tower'::text) $$,
  'alice sees only her own apartments');

-- Apartments: insert
select lives_ok(
  $$ insert into public.apartments (name, builder, location, price_cr, sqft, bhk, possession_year)
     values ('Alice New', 'Builder A', 'SRID=4326;POINT(77.73 12.98)', 2.2, 1600, '3 BHK', 2021) $$,
  'alice can add an apartment without sending user_id');

select is(
  (select user_id from public.apartments where name = 'Alice New'),
  'aaaaaaaa-0000-0000-0000-000000000001'::uuid,
  'user_id defaults to the signed-in user');

select throws_ok(
  $$ insert into public.apartments (user_id, name, builder, location, price_cr, sqft, bhk, possession_year)
     values ('bbbbbbbb-0000-0000-0000-000000000002', 'Planted', 'Builder X',
             'SRID=4326;POINT(77.73 12.98)', 2.0, 1500, '3 BHK', 2020) $$,
  '42501', null,
  'alice cannot add an apartment owned by bob');

-- Apartments: update
select results_eq(
  $$ with u as (update public.apartments set notes = 'shortlist'
                where id = 'a0000000-0000-0000-0000-00000000000a' returning 1)
     select count(*)::int from u $$,
  $$ values (1) $$,
  'alice can update her apartment');

select results_eq(
  $$ with u as (update public.apartments set notes = 'hijack'
                where id = 'b0000000-0000-0000-0000-00000000000b' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  'alice cannot update bob''s apartment');

select throws_ok(
  $$ update public.apartments set user_id = 'bbbbbbbb-0000-0000-0000-000000000002'
     where id = 'a0000000-0000-0000-0000-00000000000a' $$,
  '42501', null,
  'alice cannot hand her apartment to bob');

select results_eq(
  $$ with u as (update public.apartments set status = 'Shortlisted'
                where id = 'a0000000-0000-0000-0000-0000000000a2' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  'archived apartments cannot be updated');

update public.apartments set created_at = '1999-01-01'
  where id = 'a0000000-0000-0000-0000-00000000000a';
select is(
  (select created_at from public.apartments where id = 'a0000000-0000-0000-0000-00000000000a'),
  '2026-01-01 00:00:00+00'::timestamptz,
  'created_at cannot be changed');

-- Apartments: delete
select results_eq(
  $$ with d as (delete from public.apartments
                where id = 'b0000000-0000-0000-0000-00000000000b' returning 1)
     select count(*)::int from d $$,
  $$ values (0) $$,
  'alice cannot delete bob''s apartment');

select results_eq(
  $$ with d as (delete from public.apartments
                where id = 'a0000000-0000-0000-0000-0000000000a2' returning 1)
     select count(*)::int from d $$,
  $$ values (1) $$,
  'alice can delete her archived apartment');

-- Weight profiles
select is((select count(*) from public.weight_profiles), 0::bigint,
  'alice cannot see bob''s weights');

select lives_ok(
  $$ insert into public.weight_profiles (w_water_civic, w_commute, w_social_infra, w_green_aqi, w_safety)
     values (40, 15, 15, 15, 15) $$,
  'alice can save her own weights');

select throws_ok(
  $$ delete from public.weight_profiles $$, '42501', null,
  'weights cannot be deleted (no delete privilege)');

-- Market notes
select is((select count(*) from public.market_notes), 0::bigint,
  'alice cannot see bob''s market notes');

select lives_ok(
  $$ insert into public.market_notes (market_id, verdict, note)
     values ('whitefield', 'Watchlist', 'Check summer tanker costs') $$,
  'alice can add her own market note');

select throws_ok(
  $$ insert into public.market_notes (user_id, market_id, note)
     values ('bbbbbbbb-0000-0000-0000-000000000002', 'jayanagar', 'planted') $$,
  '42501', null,
  'alice cannot write a note as bob');

-- Site visits
select is((select count(*) from public.site_visit_logs), 0::bigint,
  'alice cannot see bob''s site visits');

select lives_ok(
  $$ insert into public.site_visit_logs (apartment_id, water_pressure_rating)
     values ('a0000000-0000-0000-0000-00000000000a', 4) $$,
  'alice can log a visit to her apartment');

select throws_ok(
  $$ insert into public.site_visit_logs (apartment_id)
     values ('b0000000-0000-0000-0000-00000000000b') $$,
  '23503', null,
  'alice cannot log a visit to bob''s apartment');

select throws_ok(
  $$ insert into public.site_visit_logs (apartment_id, user_id)
     values ('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002') $$,
  '42501', null,
  'alice cannot log a visit as bob');

reset role;

-- ---------------------------------------------------------------------------
-- Bob's data is untouched (checked as postgres)
-- ---------------------------------------------------------------------------
select is(
  (select notes from public.apartments where id = 'b0000000-0000-0000-0000-00000000000b'),
  '',
  'bob''s apartment notes were not changed by alice');

select is(
  (select count(*) from public.apartments where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'),
  1::bigint,
  'bob still owns exactly one apartment');

select * from finish();
rollback;
