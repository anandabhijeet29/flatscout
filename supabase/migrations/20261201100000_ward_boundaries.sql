-- Real micro-market boundaries built from OpenStreetMap administrative units.
--
-- scripts/boundaries (npm run data:boundaries) sends every area as a list of
-- units (each a GeoJSON MultiLineString of its OSM boundary ways, or a ready
-- polygon) to apply_micro_market_boundaries(). PostGIS turns each unit into a
-- polygon, unions the units, and upserts the areas, all in one transaction:
-- if any area is not one connected shape, or two areas overlap, nothing is
-- saved. Apartments follow automatically (micro_markets_reassign_apartments).

-- Civic figures are optional: areas added from ward data have no sourced
-- price, Cauvery, AQI or flood figures yet, and the app shows "—" rather
-- than an invented number.
alter table public.micro_markets
  alter column median_price_per_sqft drop not null,
  alter column bwssb_cauvery_pct drop not null,
  alter column avg_aqi drop not null,
  alter column flood_risk drop not null;

-- Where each boundary came from.
alter table public.micro_markets
  add column boundary_source text not null default 'placeholder',
  add column boundary_as_of date,
  add column boundary_units text[] not null default '{}';

comment on column public.micro_markets.boundary_units is
  'Names of the administrative units (wards, villages) that make up the boundary, or a note for manual shapes.';

-- Re-assign apartments after a boundary change, touching only the rows whose
-- market actually changes. The original version updated every row without a
-- WHERE clause, which Supabase's safeupdate guard rejects on API connections.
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
  return null;
end;
$$;

revoke execute on function public.reassign_apartment_markets() from public, anon, authenticated;

create function public.apply_micro_market_boundaries(p_areas jsonb, p_source text, p_as_of date)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  area jsonb;
  unit jsonb;
  unit_geom extensions.geometry;
  area_geom extensions.geometry;
  centre extensions.geometry;
  overlap record;
  results jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_areas) <> 'array' or jsonb_array_length(p_areas) = 0 then
    raise exception 'p_areas must be a non-empty array';
  end if;

  for area in select * from jsonb_array_elements(p_areas)
  loop
    area_geom := null;
    for unit in select * from jsonb_array_elements(area -> 'units')
    loop
      if unit ? 'polygon' then
        unit_geom := extensions.st_geomfromgeojson(unit ->> 'polygon');
      else
        -- An OSM boundary relation arrives as its ways; node them and
        -- rebuild the enclosed faces.
        select extensions.st_union(d.geom)
          into unit_geom
          from extensions.st_dump(
                 (select extensions.st_polygonize(
                           extensions.st_node(extensions.st_geomfromgeojson(unit ->> 'lines'))))
               ) d;
      end if;
      if unit_geom is null or extensions.st_isempty(unit_geom) then
        raise exception 'Unit % of area % has no closed boundary', unit ->> 'name', area ->> 'id';
      end if;
      area_geom := coalesce(extensions.st_union(area_geom, unit_geom), unit_geom);
    end loop;

    area_geom := extensions.st_makevalid(extensions.st_setsrid(area_geom, 4326));
    if extensions.geometrytype(area_geom) <> 'POLYGON' then
      -- Close hairline gaps between units whose borders don't share points.
      area_geom := extensions.st_buffer(extensions.st_buffer(area_geom, 0.0003), -0.0003);
    end if;
    if extensions.geometrytype(area_geom) <> 'POLYGON' then
      raise exception 'Area % is not one connected shape', area ->> 'id';
    end if;
    centre := extensions.st_pointonsurface(area_geom);

    insert into public.micro_markets as m (
      id, name, zone, boundary, center,
      score_water_civic, score_commute, score_social_infra, score_green_aqi, score_safety,
      boundary_source, boundary_as_of, boundary_units
    )
    values (
      area ->> 'id', area ->> 'name', area ->> 'zone',
      area_geom::extensions.geography, centre::extensions.geography,
      5, 5, 5, 5, 5,
      coalesce(area ->> 'source', p_source), p_as_of,
      array(select jsonb_array_elements_text(area -> 'unit_names'))
    )
    on conflict (id) do update set
      name = excluded.name,
      zone = excluded.zone,
      boundary = excluded.boundary,
      -- Keep a hand-placed centre while it still falls inside the area.
      center = case
        when extensions.st_covers(excluded.boundary, m.center) then m.center
        else excluded.center
      end,
      boundary_source = excluded.boundary_source,
      boundary_as_of = excluded.boundary_as_of,
      boundary_units = excluded.boundary_units;

    results := results || jsonb_build_object(
      'id', area ->> 'id',
      'area_km2', round((extensions.st_area(area_geom::extensions.geography) / 1e6)::numeric, 2)
    );
  end loop;

  -- No two micro-markets may overlap (shared borders are fine).
  for overlap in
    select a.id as a_id, b.id as b_id,
           extensions.st_area(extensions.st_intersection(a.boundary, b.boundary)) / 1e6 as km2
      from public.micro_markets a
      join public.micro_markets b on a.id < b.id
     where extensions.st_intersects(a.boundary, b.boundary)
  loop
    if overlap.km2 > 0.01 then
      raise exception 'Areas % and % overlap by % km²', overlap.a_id, overlap.b_id, round(overlap.km2::numeric, 2);
    end if;
  end loop;

  return results;
end;
$$;

comment on function public.apply_micro_market_boundaries(jsonb, text, date) is
  'Upserts micro-market boundaries from OSM unit linework in one transaction. Pipeline only (service_role).';

revoke execute on function public.apply_micro_market_boundaries(jsonb, text, date)
  from public, anon, authenticated;
grant execute on function public.apply_micro_market_boundaries(jsonb, text, date) to service_role;

-- Devanahalli (added above) reaches latitude ~13.27, beyond the original
-- "inside Bengaluru" box for tracked flats. Widen it to the metro region.
alter table public.apartments
  drop constraint apartments_location_in_bengaluru,
  add constraint apartments_location_in_bengaluru
    check (lat between 12.70 and 13.40 and lng between 77.35 and 77.95);
