import { describe, expect, it } from 'vitest';
import {
  BENGALURU_MICRO_MARKETS,
  DEFAULT_WEIGHTS,
  findEnclosingMicroMarket,
  normalizeWeights,
  PILLAR_KEYS,
  STARTER_APARTMENTS,
} from './bengaluruData';

describe('micro-market polygons', () => {
  it('do not overlap (sampled on a ~50 m grid)', () => {
    const overlaps: string[] = [];
    // Offset start avoids sampling exactly on shared edges.
    for (let lat = 12.85013; lat <= 13.13; lat += 0.0005) {
      for (let lng = 77.54017; lng <= 77.78; lng += 0.0005) {
        const hits = BENGALURU_MICRO_MARKETS.filter((m) => containsPoint(m.polygon, lat, lng));
        if (hits.length > 1) overlaps.push(`${hits.map((h) => h.id).join('&')}@${lat},${lng}`);
      }
    }
    expect(overlaps.slice(0, 5)).toEqual([]);
  });

  it('each contain their own centre', () => {
    for (const m of BENGALURU_MICRO_MARKETS) {
      expect(findEnclosingMicroMarket(m.center[0], m.center[1])?.id).toBe(m.id);
    }
  });
});

describe('findEnclosingMicroMarket', () => {
  it('returns null outside coverage instead of guessing the nearest market', () => {
    expect(findEnclosingMicroMarket(12.845, 77.66)).toBeNull(); // Electronic City
    expect(findEnclosingMicroMarket(13.245, 77.712)).toBeNull(); // Devanahalli
  });
});

describe('sample apartments', () => {
  it('sit inside the micro-market they are tagged with', () => {
    for (const a of STARTER_APARTMENTS) {
      expect(findEnclosingMicroMarket(a.lat, a.lng)?.id, a.id).toBe(a.microMarketId);
    }
  });

  it('make no verification claims about real projects', () => {
    for (const a of STARTER_APARTMENTS) {
      expect(a.name.startsWith('Sample ')).toBe(true);
      expect(a.reraId).toBe('');
      expect(a.ocStatus).toBe('unknown');
      expect(a.ocEvidenceUrl).toBe('');
      expect(a.waterSource).toBe('Unknown');
    }
  });
});

describe('normalizeWeights', () => {
  it('keeps weights non-negative integers summing to 100', () => {
    let w = { ...DEFAULT_WEIGHTS };
    let seed = 42;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let i = 0; i < 5000; i++) {
      const key = PILLAR_KEYS[Math.floor(rand() * PILLAR_KEYS.length)];
      w = normalizeWeights(w, key, rand() * 110 - 5);
      const sum = PILLAR_KEYS.reduce((t, k) => t + w[k], 0);
      expect(sum).toBe(100);
      for (const k of PILLAR_KEYS) {
        expect(Number.isInteger(w[k]) && w[k] >= 0).toBe(true);
      }
    }
  });
});

/** Independent ray-cast used to count every polygon containing a point. */
function containsPoint(poly: [number, number][], lat: number, lng: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > lng !== yj > lng && lat < ((xj - xi) * (lng - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}
