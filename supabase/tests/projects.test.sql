-- RERA projects: market assignment, location rules and access control.
begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

select has_table('public', 'projects', 'projects exists');

-- Inside the seeded Indiranagar polygon.
insert into public.projects (rera_id, name, promoter, project_type, lat, lng, as_of, oc_received)
values ('PRM/KA/RERA/1251/446/PR/000001', 'Test Residency', 'Test Builders', 'Residential/Group Housing',
        12.9784, 77.6408, '2026-12-02', true);

select is(
  (select micro_market_id from public.projects where rera_id = 'PRM/KA/RERA/1251/446/PR/000001'),
  'indiranagar',
  'a project is assigned the micro-market that contains it');

-- Outside every market, and without coordinates.
insert into public.projects (rera_id, name, project_type, lat, lng, as_of)
values ('PRM/KA/RERA/1251/446/PR/000002', 'Far Away', 'Residential/Group Housing', 12.80, 77.40, '2026-12-02'),
       ('PRM/KA/RERA/1251/446/PR/000003', 'No Pin', 'Residential/Group Housing', null, null, '2026-12-02');

select is(
  (select count(*) from public.projects where micro_market_id is null and rera_id like '%00000_' and rera_id <> 'PRM/KA/RERA/1251/446/PR/000001'),
  2::bigint,
  'projects outside every area or without coordinates have no market');

select throws_ok(
  $$ insert into public.projects (rera_id, name, project_type, lat, lng, as_of)
     values ('PRM/KA/RERA/1251/446/PR/000004', 'Swapped', 'Residential/Group Housing', 77.6, 12.9, '2026-12-02') $$,
  '23514', null,
  'coordinates outside the Bengaluru region (e.g. swapped) are rejected');

select throws_ok(
  $$ insert into public.projects (rera_id, name, project_type, lat, as_of)
     values ('PRM/KA/RERA/1251/446/PR/000005', 'Half', 'Residential/Group Housing', 12.9, '2026-12-02') $$,
  '23514', null,
  'latitude without longitude is rejected');

-- Redrawing an area re-assigns its projects.
update public.micro_markets
   set boundary = extensions.st_geogfromtext('SRID=4326;POLYGON((77.60 12.95, 77.62 12.95, 77.62 12.97, 77.60 12.97, 77.60 12.95))'),
       center = extensions.st_geogfromtext('SRID=4326;POINT(77.61 12.96)')
 where id = 'indiranagar';

select is(
  (select micro_market_id from public.projects where rera_id = 'PRM/KA/RERA/1251/446/PR/000001'),
  null,
  'moving a boundary away from a project unassigns it');

-- Anonymous visitors see nothing; signed-in users can read but not write.
set local role anon;
select throws_ok(
  $$ select count(*) from public.projects $$,
  '42501', null,
  'anon cannot read projects');
reset role;

set local role authenticated;
select is(
  (select count(*) from public.projects),
  3::bigint,
  'signed-in users can read projects');
select throws_ok(
  $$ update public.projects set name = 'x' $$,
  '42501', null,
  'signed-in users cannot edit projects');
select throws_ok(
  $$ insert into public.projects (rera_id, name, project_type, as_of) values ('PRM/KA/RERA/X/000009', 'x', 'y', '2026-12-02') $$,
  '42501', null,
  'signed-in users cannot add projects');
reset role;

select * from finish();
rollback;
