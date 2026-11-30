-- Indicator values and score provenance: shape and access control.
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

select has_table('public', 'indicator_values', 'indicator_values exists');
select has_column('public', 'micro_markets', 'score_provenance', 'micro_markets has score_provenance');
select is(
  (select bool_and(score_provenance = '{}'::jsonb) from public.micro_markets),
  true,
  'seeded micro-markets start with no sourced pillars');

-- The pipeline (postgres / service_role) can write a value.
insert into public.indicator_values (micro_market_id, indicator, value, unit, source, as_of)
values ('jayanagar', 'grocery_500m_share', 0.94, 'share', 'openstreetmap', '2026-11-30');

select throws_ok(
  $$ insert into public.indicator_values (micro_market_id, indicator, value, unit, source, as_of)
     values ('jayanagar', 'bad_share', 1.5, 'share', 'openstreetmap', '2026-11-30') $$,
  '23514', null,
  'a share above 1 is rejected');

select throws_ok(
  $$ update public.micro_markets set score_provenance = '[]'::jsonb where id = 'jayanagar' $$,
  '23514', null,
  'score_provenance must be a JSON object');

-- Anonymous visitors can read but not write.
set local role anon;

select is(
  (select count(*) from public.indicator_values where micro_market_id = 'jayanagar'),
  1::bigint,
  'anon can read indicator values');

select throws_ok(
  $$ insert into public.indicator_values (micro_market_id, indicator, value, unit, source, as_of)
     values ('jayanagar', 'x_share', 0.5, 'share', 'manual', '2026-11-30') $$,
  '42501', null,
  'anon cannot insert indicator values');

-- Signed-in users can read but not write either.
reset role;
set local role authenticated;

select throws_ok(
  $$ update public.indicator_values set value = 0 $$,
  '42501', null,
  'authenticated cannot update indicator values');

select throws_ok(
  $$ update public.micro_markets set score_provenance = '{}'::jsonb $$,
  '42501', null,
  'authenticated cannot change score provenance');

reset role;

select * from finish();
rollback;
