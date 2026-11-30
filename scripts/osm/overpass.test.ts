import { describe, expect, it } from 'vitest';
import { buildQuery, expandBBox, parseOverpass } from './overpass';

describe('expandBBox', () => {
  it('grows the box by roughly the requested distance', () => {
    const b = expandBBox({ south: 12.9, west: 77.6, north: 13.0, east: 77.7 }, 1.1132);
    expect(b.south).toBeCloseTo(12.89, 3);
    expect(b.north).toBeCloseTo(13.01, 3);
    // Longitude degrees are shorter at 13°N, so the box widens a bit more.
    expect(b.west).toBeLessThan(77.59);
    expect(b.east).toBeGreaterThan(77.71);
  });
});

describe('buildQuery', () => {
  it('asks for every category and centres for area features', () => {
    const q = buildQuery({ south: 12.9, west: 77.6, north: 13.0, east: 77.7 });
    expect(q).toContain('"leisure"="park"');
    expect(q).toContain('"network"="Namma Metro"');
    expect(q).toContain('12.9000,77.6000,13.0000,77.7000');
    expect(q).toContain('out center tags;');
  });
});

describe('parseOverpass', () => {
  it('buckets nodes and area centres by category', () => {
    const parsed = parseOverpass({
      osm3s: { timestamp_osm_base: '2026-11-30T08:07:12Z' },
      elements: [
        { type: 'node', lat: 12.97, lon: 77.64, tags: { shop: 'supermarket' } },
        { type: 'way', center: { lat: 12.98, lon: 77.65 }, tags: { leisure: 'park' } },
        { type: 'node', lat: 12.99, lon: 77.66, tags: { railway: 'station', network: 'Namma Metro' } },
        { type: 'node', lat: 12.99, lon: 77.66, tags: { shop: 'bakery' } },
        { type: 'way', tags: { amenity: 'school' } },
      ],
    });
    expect(parsed.osmBase).toBe('2026-11-30T08:07:12Z');
    expect(parsed.pois.grocery).toEqual([{ lat: 12.97, lng: 77.64 }]);
    expect(parsed.pois.park).toEqual([{ lat: 12.98, lng: 77.65 }]);
    expect(parsed.pois.metro).toHaveLength(1);
    // A feature without coordinates is skipped rather than placed at 0,0.
    expect(parsed.pois.school).toHaveLength(0);
  });

  it('rejects a response without a data timestamp', () => {
    expect(() => parseOverpass({ elements: [] })).toThrow(/timestamp_osm_base/);
  });
});
