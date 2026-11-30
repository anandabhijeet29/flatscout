import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  type AreasFile,
  buildPayload,
  circlePolygon,
  type OverpassRelation,
  relationOuterLines,
  validateAreas,
} from './areas';

const committed = JSON.parse(
  readFileSync(new URL('./areas.json', import.meta.url), 'utf8')
) as AreasFile;

const ward = (osm: number, name = `Ward ${osm}`) => ({ osm, name, kind: 'ward' as const });

describe('areas.json', () => {
  it('is valid: unique ids, known zones, each unit in one area', () => {
    expect(validateAreas(committed)).toEqual([]);
  });

  it('keeps the ten original area ids so tracked flats and notes carry over', () => {
    const ids = committed.areas.map((a) => a.id);
    for (const id of [
      'jayanagar',
      'malleshwaram',
      'indiranagar',
      'koramangala',
      'hsr-layout',
      'hebbal-sahakarnagar',
      'yelahanka',
      'whitefield',
      'bellandur-orr',
      'sarjapur-road',
    ]) {
      expect(ids).toContain(id);
    }
  });
});

describe('validateAreas', () => {
  it('reports duplicate ids, shared units and bad zones', () => {
    const problems = validateAreas({
      areas: [
        { id: 'a', name: 'Area A', zone: 'South', units: [ward(1)] },
        { id: 'a', name: 'Area A2', zone: 'Nowhere' as never, units: [ward(1)] },
      ],
    });
    expect(problems).toEqual(
      expect.arrayContaining([
        'Duplicate area id "a".',
        'a: unknown zone "Nowhere".',
        'Ward 1 (1) is in both a and a.',
      ])
    );
  });

  it('requires exactly one of units or a circle', () => {
    expect(validateAreas({ areas: [{ id: 'x1', name: 'Empty', zone: 'North', units: [] }] })).toEqual([
      'x1: needs units or a circle.',
    ]);
    const circle = { lat: 13, lng: 77, radiusKm: 3, note: 'n' };
    expect(
      validateAreas({ areas: [{ id: 'x2', name: 'Both', zone: 'North', units: [ward(2)], circle }] })
    ).toEqual(['x2: use units or a circle, not both.']);
  });
});

describe('circlePolygon', () => {
  it('builds a closed ring at the requested radius', () => {
    const { coordinates } = circlePolygon({ lat: 13.2473, lng: 77.7116, radiusKm: 3 });
    const ring = coordinates[0];
    expect(ring).toHaveLength(65);
    expect(ring[0]).toEqual(ring[64]);
    // The northernmost point is ~3 km (0.027°) north of the centre.
    expect(Math.max(...ring.map(([, lat]) => lat)) - 13.2473).toBeCloseTo(0.027, 3);
  });
});

describe('relationOuterLines and buildPayload', () => {
  const rel: OverpassRelation = {
    type: 'relation',
    id: 7,
    members: [
      { type: 'way', role: 'outer', geometry: [{ lat: 13, lon: 77 }, { lat: 13.01, lon: 77 }] },
      { type: 'way', role: 'inner', geometry: [{ lat: 13, lon: 77.1 }, { lat: 13.01, lon: 77.1 }] },
      { type: 'node', role: 'admin_centre' },
    ],
  };

  it('keeps only outer ways, in [lng, lat] order', () => {
    expect(relationOuterLines(rel)).toEqual({
      type: 'MultiLineString',
      coordinates: [[[77, 13], [77, 13.01]]],
    });
  });

  it('builds ward areas from relations and circle areas as manual polygons', () => {
    const payload = buildPayload(
      {
        areas: [
          { id: 'w', name: 'Ward area', zone: 'East', units: [ward(7, 'Seven')] },
          { id: 'c', name: 'Town', zone: 'North', units: [], circle: { lat: 13, lng: 77, radiusKm: 1, note: '1 km around the centre' } },
        ],
      },
      new Map([[7, rel]])
    );
    expect(payload[0]).toMatchObject({ id: 'w', unit_names: ['Seven'], units: [{ name: 'Seven' }] });
    expect(payload[0]).not.toHaveProperty('source');
    expect(payload[1]).toMatchObject({ id: 'c', source: 'manual', unit_names: ['1 km around the centre'] });
  });

  it('fails clearly when a relation is missing', () => {
    expect(() =>
      buildPayload({ areas: [{ id: 'w', name: 'Ward area', zone: 'East', units: [ward(99, 'Gone')] }] }, new Map())
    ).toThrow(/99 \(Gone\)/);
  });
});
