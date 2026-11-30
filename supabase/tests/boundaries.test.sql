-- apply_micro_market_boundaries: building areas from unit linework, upserts,
-- the overlap and connectivity guards, and who may call it.
begin;

create extension if not exists pgtap with schema extensions;

select plan(15);

-- Note: API connections also run Supabase's safeupdate guard (no UPDATE
-- without WHERE). Tests can't load it, so the import script's run through
-- PostgREST is what exercises that path.

-- A flat inside the area that gets redrawn below, to check reassignment.
insert into auth.users (id, email) values ('cccccccc-0000-0000-0000-000000000003', 'carol@example.test');
insert into public.apartments (id, user_id, name, builder, lat, lng, price_cr, sqft, bhk, possession_year)
values ('c0000000-0000-0000-0000-00000000000c', 'cccccccc-0000-0000-0000-000000000003',
        'Carol Jayanagar', 'Builder C', 12.9279, 77.5838, 2.0, 1500, '3 BHK', 2020);

-- A new area far from the seeded ones, built from one unit given as the four
-- sides of a square (the way OSM boundary relations arrive).
select lives_ok(
  $$ select public.apply_micro_market_boundaries(
       '[{"id": "test-north", "name": "Test North", "zone": "North",
          "unit_names": ["Square ward"],
          "units": [{"name": "Square ward", "lines":
            {"type": "MultiLineString", "coordinates": [
              [[77.40, 13.30], [77.42, 13.30]], [[77.42, 13.30], [77.42, 13.32]],
              [[77.42, 13.32], [77.40, 13.32]], [[77.40, 13.32], [77.40, 13.30]]]}}]}]'::jsonb,
       'openstreetmap', '2026-12-01') $$,
  'a new area is built from boundary linework');

select is(
  (select extensions.geometrytype(boundary::extensions.geometry) from public.micro_markets where id = 'test-north'),
  'POLYGON',
  'the area is stored as one polygon');

select ok(
  (select abs(extensions.st_area(boundary) / 1e6 - 4.8) < 0.3 from public.micro_markets where id = 'test-north'),
  'the polygon has the expected size (~4.8 km²)');

select is(
  (select array[score_water_civic, score_social_infra] from public.micro_markets where id = 'test-north'),
  array[5.0, 5.0]::numeric[],
  'new areas start with neutral placeholder scores');

select is(
  (select row(median_price_per_sqft, bwssb_cauvery_pct, avg_aqi, flood_risk)::text
     from public.micro_markets where id = 'test-north'),
  '(,,,)',
  'new areas have no invented civic figures');

select is(
  (select row(boundary_source, boundary_as_of, boundary_units)::text
     from public.micro_markets where id = 'test-north'),
  '(openstreetmap,2026-12-01,"{""Square ward""}")',
  'boundary provenance is recorded');

-- Redrawing an existing area keeps its hand-placed centre if still inside.
select lives_ok(
  $$ select public.apply_micro_market_boundaries(
       '[{"id": "jayanagar", "name": "Jayanagar", "zone": "South", "unit_names": ["Box"],
          "units": [{"name": "Box", "polygon":
            {"type": "Polygon", "coordinates": [[[77.571, 12.911], [77.598, 12.911],
              [77.598, 12.945], [77.571, 12.945], [77.571, 12.911]]]}}]}]'::jsonb,
       'manual', '2026-12-01') $$,
  'an existing area can be redrawn');

select is(
  (select extensions.st_astext(center::extensions.geometry) from public.micro_markets where id = 'jayanagar'),
  'POINT(77.5838 12.9279)',
  'a centre that is still inside the new boundary is kept');

select is(
  (select micro_market_id from public.apartments where id = 'c0000000-0000-0000-0000-00000000000c'),
  'jayanagar',
  'flats inside a redrawn area keep their market');

-- Moving the boundary away from the flat unassigns it (under safeupdate).
select lives_ok(
  $$ select public.apply_micro_market_boundaries(
       '[{"id": "jayanagar", "name": "Jayanagar", "zone": "South", "unit_names": ["Box"],
          "units": [{"name": "Box", "polygon":
            {"type": "Polygon", "coordinates": [[[77.571, 12.935], [77.598, 12.935],
              [77.598, 12.945], [77.571, 12.945], [77.571, 12.935]]]}}]}]'::jsonb,
       'manual', '2026-12-01') $$,
  'shrinking an area still applies');

select is(
  (select micro_market_id from public.apartments where id = 'c0000000-0000-0000-0000-00000000000c'),
  null,
  'a flat left outside every area is unassigned');

-- Guards: overlapping areas and split areas are rejected as a whole.
select throws_like(
  $$ select public.apply_micro_market_boundaries(
       '[{"id": "test-overlap", "name": "Overlap", "zone": "South", "unit_names": [],
          "units": [{"name": "x", "polygon":
            {"type": "Polygon", "coordinates": [[[77.575, 12.937], [77.585, 12.937],
              [77.585, 12.943], [77.575, 12.943], [77.575, 12.937]]]}}]}]'::jsonb,
       'manual', '2026-12-01') $$,
  '%overlap%',
  'an area overlapping another is rejected');

select throws_like(
  $$ select public.apply_micro_market_boundaries(
       '[{"id": "test-split", "name": "Split", "zone": "North", "unit_names": [],
          "units": [
            {"name": "a", "polygon": {"type": "Polygon", "coordinates": [[[77.30, 13.30], [77.31, 13.30], [77.31, 13.31], [77.30, 13.31], [77.30, 13.30]]]}},
            {"name": "b", "polygon": {"type": "Polygon", "coordinates": [[[77.35, 13.30], [77.36, 13.30], [77.36, 13.31], [77.35, 13.31], [77.35, 13.30]]]}}]}]'::jsonb,
       'manual', '2026-12-01') $$,
  '%not one connected shape%',
  'an area made of separate pieces is rejected');

select is(
  (select count(*) from public.micro_markets where id in ('test-overlap', 'test-split')),
  0::bigint,
  'rejected areas are not saved');

-- Only the pipeline (service_role) may call it.
set local role authenticated;
select throws_ok(
  $$ select public.apply_micro_market_boundaries('[]'::jsonb, 'x', null) $$,
  '42501', null,
  'signed-in users cannot redraw boundaries');
reset role;

select * from finish();
rollback;
