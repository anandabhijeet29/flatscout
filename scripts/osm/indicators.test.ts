import { describe, expect, it } from 'vitest';
import {
  categorize,
  computeMarketIndicators,
  haversineKm,
  median,
  METRO_DISTANCE_INDICATOR,
  nearestDistancesKm,
  pointInRing,
  type PoisByCategory,
  type Ring,
  samplePoints,
  SOCIAL_INFRA_INDICATORS,
  socialInfraScore,
} from './indicators';

// ~1.1 km × 1.1 km square around Indiranagar.
const SQUARE: Ring = [
  [12.975, 77.635],
  [12.975, 77.645],
  [12.985, 77.645],
  [12.985, 77.635],
];
const CENTRE = { lat: 12.98, lng: 77.64 };

function emptyPois(): PoisByCategory {
  return { grocery: [], pharmacy: [], clinic: [], hospital: [], school: [], park: [], metro: [] };
}

describe('categorize', () => {
  it('maps common OSM tags to categories', () => {
    expect(categorize({ shop: 'supermarket' })).toBe('grocery');
    expect(categorize({ shop: 'chemist' })).toBe('pharmacy');
    expect(categorize({ amenity: 'doctors' })).toBe('clinic');
    expect(categorize({ healthcare: 'clinic' })).toBe('clinic');
    expect(categorize({ amenity: 'school' })).toBe('school');
    expect(categorize({ leisure: 'park' })).toBe('park');
    expect(categorize({ railway: 'station', network: 'Namma Metro' })).toBe('metro');
  });

  it('prefers hospital over the clinic healthcare tag', () => {
    expect(categorize({ amenity: 'hospital', healthcare: 'centre' })).toBe('hospital');
  });

  it('ignores suburban rail stations and unrelated features', () => {
    expect(categorize({ railway: 'station', network: 'IR' })).toBeNull();
    expect(categorize({ shop: 'bakery' })).toBeNull();
    expect(categorize(undefined)).toBeNull();
  });
});

describe('geometry', () => {
  it('measures great-circle distance', () => {
    // 0.01° of latitude ≈ 1.11 km.
    expect(haversineKm({ lat: 12.97, lng: 77.6 }, { lat: 12.98, lng: 77.6 })).toBeCloseTo(1.112, 2);
  });

  it('tests points against a ring', () => {
    expect(pointInRing(CENTRE, SQUARE)).toBe(true);
    expect(pointInRing({ lat: 12.99, lng: 77.64 }, SQUARE)).toBe(false);
  });

  it('samples a grid that stays inside the polygon', () => {
    const points = samplePoints(SQUARE, 0.25);
    // ~1.11 km × 1.08 km at 250 m spacing → 4 × 4 points.
    expect(points.length).toBe(16);
    expect(points.every((p) => pointInRing(p, SQUARE))).toBe(true);
  });

  it('finds nearest distances, with Infinity when there is nothing', () => {
    expect(nearestDistancesKm([CENTRE], [])).toEqual([Infinity]);
    const [d] = nearestDistancesKm([CENTRE], [
      { lat: 13.1, lng: 77.64 },
      { lat: 12.981, lng: 77.64 },
    ]);
    expect(d).toBeCloseTo(0.111, 2);
  });

  it('takes medians of odd and even lists', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('computeMarketIndicators', () => {
  it('reports full coverage when every amenity is at the centre', () => {
    const pois = emptyPois();
    for (const key of Object.keys(pois) as (keyof PoisByCategory)[]) pois[key] = [CENTRE];
    const { values, samplePointCount } = computeMarketIndicators(SQUARE, pois);
    expect(samplePointCount).toBe(16);
    // The square's corners are ~0.75 km from the centre: all within 1 km,
    // only the inner points within 500 m.
    expect(values.school_1km_share).toBe(1);
    expect(values.hospital_1km_share).toBe(1);
    expect(values.grocery_500m_share).toBeGreaterThan(0.2);
    expect(values.grocery_500m_share).toBeLessThan(1);
    expect(values[METRO_DISTANCE_INDICATOR]).toBeLessThan(0.6);
  });

  it('reports zero coverage when amenities are far away', () => {
    const far = { lat: 13.2, lng: 77.9 };
    const pois = emptyPois();
    for (const key of Object.keys(pois) as (keyof PoisByCategory)[]) pois[key] = [far];
    const { values } = computeMarketIndicators(SQUARE, pois);
    for (const spec of SOCIAL_INFRA_INDICATORS) expect(values[spec.id]).toBe(0);
    expect(values[METRO_DISTANCE_INDICATOR]).toBeGreaterThan(30);
  });

  it('rejects polygons too small to sample', () => {
    const tiny: Ring = [
      [12.98, 77.64],
      [12.98, 77.6401],
      [12.9801, 77.6401],
    ];
    expect(() => computeMarketIndicators(tiny, emptyPois())).toThrow(/too small/);
  });
});

describe('socialInfraScore', () => {
  it('is the mean coverage share on a 0–10 scale', () => {
    const values = Object.fromEntries(SOCIAL_INFRA_INDICATORS.map((s) => [s.id, 0.5]));
    expect(socialInfraScore(values)).toBe(5);
    values.grocery_500m_share = 1;
    expect(socialInfraScore(values)).toBe(5.8);
  });

  it('refuses to score with a missing indicator', () => {
    expect(() => socialInfraScore({ grocery_500m_share: 1 })).toThrow(/Missing indicator/);
  });
});
