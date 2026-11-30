// Pure indicator math for the OpenStreetMap pipeline: categorising OSM
// features, sampling a micro-market polygon, and turning distances into
// coverage shares and a 0–10 Social Infrastructure score. No I/O here, so
// it is unit-tested directly (indicators.test.ts).

export type Category =
  | 'grocery'
  | 'pharmacy'
  | 'clinic'
  | 'hospital'
  | 'school'
  | 'park'
  | 'metro';

export interface Poi {
  lat: number;
  lng: number;
}

export type PoisByCategory = Record<Category, Poi[]>;

/** [lat, lng] ring, as used by the app (open or closed). */
export type Ring = [number, number][];

export interface IndicatorSpec {
  /** Stored indicator id (indicator_values.indicator). */
  id: string;
  category: Category;
  label: string;
  /** Walking-distance threshold for coverage indicators. */
  withinKm: number;
}

/**
 * Coverage indicators feeding the Social Infrastructure score: the share of
 * the micro-market (sampled on a grid) within walking distance of each
 * amenity. Thresholds were chosen so they separate Bengaluru areas: at the
 * looser 1–3 km distances in design v2, schools, hospitals and parks reach
 * ~100% everywhere and carry no signal.
 */
export const SOCIAL_INFRA_INDICATORS: IndicatorSpec[] = [
  { id: 'grocery_500m_share', category: 'grocery', label: 'Grocery within 500 m', withinKm: 0.5 },
  { id: 'pharmacy_500m_share', category: 'pharmacy', label: 'Pharmacy within 500 m', withinKm: 0.5 },
  { id: 'clinic_500m_share', category: 'clinic', label: 'Clinic or doctor within 500 m', withinKm: 0.5 },
  { id: 'park_500m_share', category: 'park', label: 'Park within 500 m', withinKm: 0.5 },
  { id: 'school_1km_share', category: 'school', label: 'School within 1 km', withinKm: 1 },
  { id: 'hospital_1km_share', category: 'hospital', label: 'Hospital within 1 km', withinKm: 1 },
];

/** Stored but not yet scored: Commute also needs peak-hour drive times. */
export const METRO_DISTANCE_INDICATOR = 'metro_station_median_km';

/** Grid spacing for sample points inside each polygon. */
export const SAMPLE_SPACING_KM = 0.25;

const GROCERY_SHOPS = new Set(['supermarket', 'convenience', 'greengrocer', 'grocery']);
const CLINIC_AMENITIES = new Set(['clinic', 'doctors']);
const CLINIC_HEALTHCARE = new Set(['clinic', 'doctor', 'centre']);

/**
 * Maps an OSM feature's tags to one category, or null. Order matters for
 * features carrying several tags (a hospital tagged healthcare=centre is a
 * hospital, not a clinic).
 */
export function categorize(tags: Record<string, string> | undefined): Category | null {
  if (!tags) return null;
  if (tags.railway === 'station' && tags.network === 'Namma Metro') return 'metro';
  if (tags.amenity === 'hospital') return 'hospital';
  if (tags.amenity === 'pharmacy' || tags.shop === 'chemist') return 'pharmacy';
  if (CLINIC_AMENITIES.has(tags.amenity ?? '') || CLINIC_HEALTHCARE.has(tags.healthcare ?? '')) {
    return 'clinic';
  }
  if (GROCERY_SHOPS.has(tags.shop ?? '')) return 'grocery';
  if (tags.amenity === 'school') return 'school';
  if (tags.leisure === 'park') return 'park';
  return null;
}

const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in km. */
export function haversineKm(a: Poi, b: Poi): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Ray-casting point-in-polygon on a [lat, lng] ring. */
export function pointInRing(point: Poi, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [latI, lngI] = ring[i];
    const [latJ, lngJ] = ring[j];
    if (
      latI > point.lat !== latJ > point.lat &&
      point.lng < ((lngJ - lngI) * (point.lat - latI)) / (latJ - latI) + lngI
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Grid of points spaced ~spacingKm apart that fall inside the ring. */
export function samplePoints(ring: Ring, spacingKm = SAMPLE_SPACING_KM): Poi[] {
  const lats = ring.map(([lat]) => lat);
  const lngs = ring.map(([, lng]) => lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const dLat = spacingKm / 111.32;
  const dLng = spacingKm / (111.32 * Math.cos((midLat * Math.PI) / 180));
  const points: Poi[] = [];
  for (let lat = Math.min(...lats) + dLat / 2; lat < Math.max(...lats); lat += dLat) {
    for (let lng = Math.min(...lngs) + dLng / 2; lng < Math.max(...lngs); lng += dLng) {
      const p = { lat, lng };
      if (pointInRing(p, ring)) points.push(p);
    }
  }
  return points;
}

/** Distance from each point to its nearest POI (Infinity if there are none). */
export function nearestDistancesKm(points: Poi[], pois: Poi[]): number[] {
  return points.map((p) => {
    let best = Infinity;
    for (const q of pois) {
      // Cheap reject before the trig: 1° of latitude is ~111 km.
      if (Math.abs(q.lat - p.lat) * 111 > best) continue;
      const d = haversineKm(p, q);
      if (d < best) best = d;
    }
    return best;
  });
}

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface MarketIndicators {
  samplePointCount: number;
  /** indicator id → value (share 0–1, or km for the metro distance). */
  values: Record<string, number>;
}

export function computeMarketIndicators(ring: Ring, pois: PoisByCategory): MarketIndicators {
  const points = samplePoints(ring);
  if (points.length === 0) {
    throw new Error('Polygon is too small to sample at the configured spacing.');
  }
  const values: Record<string, number> = {};
  for (const spec of SOCIAL_INFRA_INDICATORS) {
    const distances = nearestDistancesKm(points, pois[spec.category]);
    const covered = distances.filter((d) => d <= spec.withinKm).length;
    values[spec.id] = round(covered / points.length, 3);
  }
  values[METRO_DISTANCE_INDICATOR] = round(median(nearestDistancesKm(points, pois.metro)), 2);
  return { samplePointCount: points.length, values };
}

/** Social Infrastructure 0–10: the mean coverage share across indicators × 10. */
export function socialInfraScore(values: Record<string, number>): number {
  const shares = SOCIAL_INFRA_INDICATORS.map((spec) => {
    const v = values[spec.id];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new Error(`Missing indicator ${spec.id}`);
    }
    return v;
  });
  const mean = shares.reduce((sum, v) => sum + v, 0) / shares.length;
  return round(mean * 10, 1);
}

function round(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
