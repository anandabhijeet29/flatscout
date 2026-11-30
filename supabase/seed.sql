-- Micro-market seed. Runs on `supabase db reset` locally. It was also loaded
-- once into the hosted project (2026-11-30, `db push --include-seed`) so the
-- app has areas to assign flats to; do not re-run it there, as it would
-- overwrite sourced scores.
--
-- Generated once from src/data/bengaluruData.ts (BENGALURU_MICRO_MARKETS).
-- Every score and civic figure here is a hand-entered PLACEHOLDER, not
-- sourced data (data_source = 'placeholder'). The data pipeline replaces
-- pillar scores as they are sourced (see micro_markets.score_provenance).
--
-- Sample apartments are not seeded: apartments belong to a signed-in user,
-- and the app offers "Load sample units" after sign-in instead.

insert into public.micro_markets (
  id, name, zone, boundary, center,
  median_price_per_sqft, bwssb_cauvery_pct, avg_aqi, metro_access, flood_risk,
  score_water_civic, score_commute, score_social_infra, score_green_aqi, score_safety,
  summary, civic_notes
)
values
  (
    'jayanagar', 'Jayanagar', 'South',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.57150 12.94450, 77.59650 12.94450, 77.59750 12.91250, 77.57200 12.91150, 77.57150 12.94450))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.58380 12.92790)'),
    14800, 96, 61, 'Green Line (Jayanagar / RV Road)', 'Low',
    9.2, 7.9, 9.1, 8.8, 9.3,
    'Grid-planned South Bengaluru benchmark with mature rain trees, reliable Cauvery supply, and walkable civic amenities.',
    'Near-universal BWSSB Cauvery connections; strong storm-water drainage; older builder floors dominate over mega-townships.'
  ),
  (
    'malleshwaram', 'Malleshwaram', 'North-West',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.55650 13.01650, 77.58150 13.01750, 77.58100 12.98900, 77.55700 12.98950, 77.55650 13.01650))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.56930 13.00310)'),
    15200, 95, 64, 'Green Line (Mantri Sq / Mahalakshmi)', 'Low',
    9, 7.6, 8.8, 8.6, 9.2,
    'Heritage residential neighbourhood anchored by Sankey Tank, IISc green belt, and dependable municipal utilities.',
    'Elevated topography limits waterlogging; minimal summer tanker reliance; longer cross-city drive to ORR East.'
  ),
  (
    'indiranagar', 'Indiranagar', 'Central-East',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.62650 12.99050, 77.65400 12.99100, 77.65450 12.96350, 77.62600 12.96400, 77.62650 12.99050))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.64080 12.97840)'),
    17400, 91, 72, 'Purple Line (Indiranagar / Halasuru)', 'Low',
    8.4, 8.8, 9.5, 7.6, 8.5,
    'Prime Central-East hub linking CBD and Whitefield via Purple Line with dense healthcare, dining, and tree-lined residential blocks.',
    'Strong Cauvery supply in Defence Colony & HAL 2nd Stage; localized noise near 100ft Road commercial stretches.'
  ),
  (
    'koramangala', 'Koramangala (Blocks 1–6)', 'South-East',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.61150 12.94850, 77.64100 12.94800, 77.64150 12.92100, 77.61150 12.92150, 77.61150 12.94850))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.62660 12.93450)'),
    15600, 86, 78, 'Upcoming Blue/Red Links (15 min to Indiranagar)', 'Moderate',
    7.5, 7.8, 9.3, 7.4, 8.4,
    'Established South-East neighbourhood with top-tier hospitals, cafes, and startup proximity; block-level elevation matters.',
    '3rd & 6th Blocks offer calmer residential streets; low-lying pockets near ST Bed require flood-history verification.'
  ),
  (
    'hsr-layout', 'HSR Layout', 'South-East',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.62950 12.92050, 77.65900 12.92050, 77.65950 12.89900, 77.62900 12.89950, 77.62950 12.92050))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.64460 12.91210)'),
    11800, 82, 81, 'Blue Line ORR Corridor (Under Construction)', 'Moderate',
    7.4, 8.1, 8.6, 7.5, 8.3,
    'Wide BDA-planned sector grid offering quick access to ORR tech parks, Agara Lake, and vibrant everyday walkability.',
    'Sectors 1–3 have stronger Cauvery uptime; Sector 6/7 border pockets experienced monsoon ponding historically.'
  ),
  (
    'hebbal-sahakarnagar', 'Hebbal / Sahakarnagar', 'North',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.57200 13.06800, 77.61200 13.06850, 77.61300 13.03300, 77.57150 13.03250, 77.57200 13.06800))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.59200 13.05050)'),
    11200, 78, 71, 'Airport Blue Line Interchange (Upcoming)', 'Low',
    7.9, 7.8, 8.1, 8.2, 8.4,
    'North Bengaluru gateway combining Manyata Tech Park and KIA airport proximity with lake views and calmer residential sectors.',
    'Sahakarnagar BDA blocks have steady civic infrastructure; Hebbal flyover peak-hour bottlenecks easing with expansion.'
  ),
  (
    'yelahanka', 'Yelahanka New Town', 'North',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.57300 13.11800, 77.62100 13.11850, 77.62150 13.08150, 77.57350 13.08100, 77.57300 13.11800))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.59630 13.10070)'),
    8900, 74, 57, 'Airport Corridor / Peripheral Rail', 'Low',
    7.8, 6.4, 7.6, 9.1, 8.7,
    'Low-density, cleanest-air micro-market in North Bengaluru surrounded by GKVK green reserve and Yelahanka Lake.',
    'Spacious avenues and low construction dust; best suited for hybrid/airport-side commuters rather than daily ORR trips.'
  ),
  (
    'whitefield', 'Whitefield (ITPL / Hoodi)', 'East',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.70500 13.00100, 77.76400 13.00150, 77.76450 12.95600, 77.70550 12.95550, 77.70500 13.00100))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.73400 12.97950)'),
    10900, 58, 89, 'Purple Line (Kadugodi / Pattandur / Hoodi)', 'Moderate',
    5.9, 8.4, 8.5, 6.6, 7.9,
    'Purple Line Metro transformed East Bengaluru connectivity; deep inventory of ready-to-move gated communities and malls.',
    'Verify Cauvery Phase V pipe activation vs summer tanker surcharge per society; STP greywater recycling is critical.'
  ),
  (
    'bellandur-orr', 'Bellandur / ORR Corridor', 'South-East',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.66000 12.94450, 77.69600 12.94500, 77.69650 12.91550, 77.66000 12.91500, 77.66000 12.94450))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.67650 12.92950)'),
    11400, 48, 96, 'Blue Line ORR (Under Construction)', 'Elevated',
    5.1, 8.6, 8, 5.6, 7.3,
    'Walk-to-work proximity for EcoSpace, Cessna, and Embassy TechVillage campuses with strong rental yields.',
    'High summer water-tanker exposure and severe monsoon bottlenecking near EcoSpace/Iblur; check society OC & STP capacity.'
  ),
  (
    'sarjapur-road', 'Sarjapur Road (Kasavanahalli)', 'South-East',
    extensions.st_geogfromtext('SRID=4326;POLYGON((77.66500 12.91450, 77.71600 12.91450, 77.71650 12.88550, 77.66550 12.88500, 77.66500 12.91450))'),
    extensions.st_geogfromtext('SRID=4326;POINT(77.68800 12.90550)'),
    9800, 42, 92, 'Proposed Red Line (Long Horizon)', 'Moderate',
    5.2, 6.7, 7.9, 6.4, 7.5,
    'Large-format gated communities with international schools and newer clubhouses at lower per-sq-ft entry points.',
    'Most societies rely on borewells plus private tankers in March–May; check rainwater harvesting and narrow interior feeder roads.'
  );
