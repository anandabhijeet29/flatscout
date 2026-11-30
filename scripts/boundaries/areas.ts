// Area definitions (areas.json) → validated config and the payload for
// public.apply_micro_market_boundaries(). Pure, so it is unit-tested
// (areas.test.ts); fetching and writing live in import.ts.

export const ZONES = ['Central-East', 'South', 'South-East', 'East', 'North', 'North-West'] as const;
export type Zone = (typeof ZONES)[number];

export interface AreaUnit {
  /** OpenStreetMap relation id of a ward (admin_level 10) or village (9). */
  osm: number;
  name: string;
  kind: 'ward' | 'village';
}

export interface AreaCircle {
  lat: number;
  lng: number;
  radiusKm: number;
  note: string;
}

export interface AreaDef {
  id: string;
  name: string;
  zone: Zone;
  units: AreaUnit[];
  /** Stand-in shape where OSM has no boundary (e.g. Devanahalli town). */
  circle?: AreaCircle;
}

export interface AreasFile {
  areas: AreaDef[];
}

/** Returns every problem found; an empty list means the config is usable. */
export function validateAreas(file: AreasFile): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const unitOwner = new Map<number, string>();
  if (!Array.isArray(file.areas) || file.areas.length === 0) return ['No areas defined.'];
  for (const area of file.areas) {
    if (!/^[a-z0-9-]{2,64}$/.test(area.id)) problems.push(`Bad id "${area.id}".`);
    if (ids.has(area.id)) problems.push(`Duplicate area id "${area.id}".`);
    ids.add(area.id);
    if (!area.name || area.name.length < 2 || area.name.length > 80) {
      problems.push(`${area.id}: name must be 2–80 characters.`);
    }
    if (!ZONES.includes(area.zone)) problems.push(`${area.id}: unknown zone "${area.zone}".`);
    if (area.units.length === 0 && !area.circle) problems.push(`${area.id}: needs units or a circle.`);
    if (area.units.length > 0 && area.circle) problems.push(`${area.id}: use units or a circle, not both.`);
    if (area.circle && !(area.circle.radiusKm > 0 && area.circle.radiusKm <= 10)) {
      problems.push(`${area.id}: circle radius must be between 0 and 10 km.`);
    }
    for (const unit of area.units) {
      const owner = unitOwner.get(unit.osm);
      if (owner) problems.push(`${unit.name} (${unit.osm}) is in both ${owner} and ${area.id}.`);
      unitOwner.set(unit.osm, area.id);
    }
  }
  return problems;
}

/** Closed GeoJSON ring approximating a circle (64 points). */
export function circlePolygon(c: Pick<AreaCircle, 'lat' | 'lng' | 'radiusKm'>, steps = 64) {
  const dLat = c.radiusKm / 111.32;
  const dLng = c.radiusKm / (111.32 * Math.cos((c.lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const t = (2 * Math.PI * i) / steps;
    ring.push([round(c.lng + dLng * Math.cos(t)), round(c.lat + dLat * Math.sin(t))]);
  }
  ring.push(ring[0]);
  return { type: 'Polygon' as const, coordinates: [ring] };
}

interface OverpassMember {
  type: string;
  role: string;
  geometry?: { lat: number; lon: number }[];
}

export interface OverpassRelation {
  type: 'relation';
  id: number;
  members: OverpassMember[];
  tags?: Record<string, string>;
}

/** A relation's outer ways as a GeoJSON MultiLineString ([lng, lat]). */
export function relationOuterLines(rel: OverpassRelation) {
  const coordinates = rel.members
    .filter((m) => m.type === 'way' && m.role === 'outer' && (m.geometry?.length ?? 0) > 1)
    .map((m) => m.geometry!.map((p) => [p.lon, p.lat] as [number, number]));
  if (coordinates.length === 0) throw new Error(`Relation ${rel.id} has no outer ways.`);
  return { type: 'MultiLineString' as const, coordinates };
}

/** The jsonb array apply_micro_market_boundaries() expects. */
export function buildPayload(file: AreasFile, relations: Map<number, OverpassRelation>) {
  return file.areas.map((area) => {
    if (area.circle) {
      return {
        id: area.id,
        name: area.name,
        zone: area.zone,
        source: 'manual',
        unit_names: [area.circle.note],
        units: [{ name: area.name, polygon: circlePolygon(area.circle) }],
      };
    }
    return {
      id: area.id,
      name: area.name,
      zone: area.zone,
      unit_names: area.units.map((u) => u.name),
      units: area.units.map((u) => {
        const rel = relations.get(u.osm);
        if (!rel) throw new Error(`OpenStreetMap relation ${u.osm} (${u.name}) was not returned.`);
        return { name: u.name, lines: relationOuterLines(rel) };
      }),
    };
  });
}

function round(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}
