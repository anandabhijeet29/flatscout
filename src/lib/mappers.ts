import type { Database } from '../types/database';
import {
  ApartmentFormInput,
  BhkOption,
  LivabilityPillarKey,
  LivabilityWeights,
  MicroMarket,
  MicroMarketNote,
  ReraProject,
  TrackedApartment,
} from '../types/flatscout';
import { UNMAPPED_MARKET_ID } from './domain';

type Tables = Database['public']['Tables'];
export type ApartmentRow = Tables['apartments']['Row'];
export type WeightProfileRow = Tables['weight_profiles']['Row'];
export type MarketNoteRow = Tables['market_notes']['Row'];
export type MicroMarketRow = Tables['micro_markets']['Row'];

/**
 * Columns the app reads. Deliberately excludes `location`: it is generated
 * from lat/lng and would come back as hex-encoded PostGIS binary.
 */
export const APARTMENT_COLUMNS =
  'id, user_id, micro_market_id, name, builder, lat, lng, price_cr, sqft, bhk, possession_year, rera_id, oc_status, oc_evidence_url, oc_checked_on, water_source, status, notes, created_at, updated_at';

/** Subset of ApartmentRow selected by APARTMENT_COLUMNS. */
export type SelectedApartmentRow = Omit<ApartmentRow, 'location'>;

export function rowToApartment(row: SelectedApartmentRow): TrackedApartment {
  return {
    id: row.id,
    ownerId: row.user_id,
    // null = outside every covered micro-market; the UI uses a sentinel id.
    microMarketId: row.micro_market_id ?? UNMAPPED_MARKET_ID,
    name: row.name,
    builder: row.builder,
    lat: row.lat,
    lng: row.lng,
    priceCr: row.price_cr === null ? null : Number(row.price_cr),
    sqft: row.sqft,
    bhk: row.bhk as BhkOption,
    possessionYear: row.possession_year,
    reraId: row.rera_id,
    ocStatus: row.oc_status,
    ocEvidenceUrl: row.oc_evidence_url,
    ocCheckedOn: row.oc_checked_on ?? '',
    waterSource: row.water_source,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Fields the client writes on insert or update. Never includes user_id
 * (defaults to auth.uid()), micro_market_id (assigned by a PostGIS trigger
 * from lat/lng) or location (generated).
 */
export function apartmentToWrite(input: ApartmentFormInput) {
  return {
    name: input.name.trim(),
    builder: input.builder.trim(),
    lat: input.lat,
    lng: input.lng,
    price_cr: input.priceCr === null ? null : Math.round(input.priceCr * 100) / 100,
    sqft: input.sqft === null ? null : Math.round(input.sqft),
    bhk: input.bhk,
    possession_year: Math.round(input.possessionYear),
    rera_id: input.reraId.trim(),
    oc_status: input.ocStatus,
    oc_evidence_url: input.ocEvidenceUrl.trim(),
    oc_checked_on: input.ocCheckedOn === '' ? null : input.ocCheckedOn,
    water_source: input.waterSource,
    status: input.status,
    notes: input.notes.trim(),
  } satisfies Tables['apartments']['Insert'];
}

export function rowToWeights(row: WeightProfileRow): LivabilityWeights {
  return {
    waterCivic: row.w_water_civic,
    commute: row.w_commute,
    socialInfra: row.w_social_infra,
    greenAqi: row.w_green_aqi,
    safety: row.w_safety,
  };
}

/**
 * Integer weights that always sum to 100 (the table enforces it): the safety
 * weight absorbs any rounding remainder, as before.
 */
export function weightsToWrite(weights: LivabilityWeights) {
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  const w_water_civic = clamp(weights.waterCivic);
  const w_commute = clamp(weights.commute);
  const w_social_infra = clamp(weights.socialInfra);
  const w_green_aqi = clamp(weights.greenAqi);
  const w_safety = Math.max(0, 100 - (w_water_civic + w_commute + w_social_infra + w_green_aqi));
  return { w_water_civic, w_commute, w_social_infra, w_green_aqi, w_safety };
}

export function rowToMarketNote(row: MarketNoteRow): MicroMarketNote {
  return {
    marketId: row.market_id,
    ownerId: row.user_id,
    verdict: row.verdict,
    note: row.note,
    updatedAt: row.updated_at,
  };
}

/**
 * Columns the app reads from micro_markets. Uses the generated center_lat /
 * center_lng / boundary_geojson instead of the raw geography columns.
 */
export const MICRO_MARKET_COLUMNS =
  'id, name, zone, center_lat, center_lng, boundary_geojson, median_price_per_sqft, bwssb_cauvery_pct, avg_aqi, metro_access, flood_risk, score_water_civic, score_commute, score_social_infra, score_green_aqi, score_safety, score_provenance, summary, civic_notes';

export type SelectedMicroMarketRow = Pick<
  MicroMarketRow,
  | 'id'
  | 'name'
  | 'zone'
  | 'center_lat'
  | 'center_lng'
  | 'boundary_geojson'
  | 'median_price_per_sqft'
  | 'bwssb_cauvery_pct'
  | 'avg_aqi'
  | 'metro_access'
  | 'flood_risk'
  | 'score_water_civic'
  | 'score_commute'
  | 'score_social_infra'
  | 'score_green_aqi'
  | 'score_safety'
  | 'score_provenance'
  | 'summary'
  | 'civic_notes'
>;

/**
 * Converts a GeoJSON Polygon's outer ring ([lng, lat] pairs, closed) to the
 * app's [lat, lng] ring without the repeated closing point. Returns null for
 * anything that isn't a usable polygon.
 */
export function geoJsonPolygonToRing(geojson: unknown): [number, number][] | null {
  if (
    typeof geojson !== 'object' ||
    geojson === null ||
    (geojson as { type?: unknown }).type !== 'Polygon'
  ) {
    return null;
  }
  const outer = (geojson as { coordinates?: unknown }).coordinates;
  if (!Array.isArray(outer) || !Array.isArray(outer[0])) return null;
  const ring = (outer[0] as unknown[])
    .filter(
      (p): p is [number, number] =>
        Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number'
    )
    .map(([lng, lat]) => [lat, lng] as [number, number]);
  if (ring.length < 4) return null;
  const [first, last] = [ring[0], ring[ring.length - 1]];
  const closed = first[0] === last[0] && first[1] === last[1];
  return closed ? ring.slice(0, -1) : ring;
}

const PROVENANCE_KEYS: Record<string, LivabilityPillarKey> = {
  water_civic: 'waterCivic',
  commute: 'commute',
  social_infra: 'socialInfra',
  green_aqi: 'greenAqi',
  safety: 'safety',
};

/**
 * Reads micro_markets.score_provenance ({"social_infra": {"source": …,
 * "as_of": "YYYY-MM-DD"}}). Unknown pillars and malformed entries are
 * dropped, so a bad row degrades to "placeholder" rather than breaking.
 */
export function parseScoreProvenance(value: unknown): MicroMarket['scoreProvenance'] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const out: NonNullable<MicroMarket['scoreProvenance']> = {};
  for (const [dbKey, entry] of Object.entries(value)) {
    const key = PROVENANCE_KEYS[dbKey];
    if (!key || typeof entry !== 'object' || entry === null) continue;
    const { source, as_of: asOf } = entry as { source?: unknown; as_of?: unknown };
    if (typeof source === 'string' && typeof asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
      out[key] = { source, asOf };
    }
  }
  return out;
}

/** Returns null (and the row is skipped) when the geometry is unusable. */
export function rowToMicroMarket(row: SelectedMicroMarketRow): MicroMarket | null {
  const polygon = geoJsonPolygonToRing(row.boundary_geojson);
  if (!polygon || row.center_lat === null || row.center_lng === null) return null;
  return {
    id: row.id,
    name: row.name,
    zone: row.zone as MicroMarket['zone'],
    medianPricePerSqft: row.median_price_per_sqft,
    bwssbCauveryPct: row.bwssb_cauvery_pct,
    avgAqi: row.avg_aqi,
    metroAccess: row.metro_access,
    floodRisk: row.flood_risk,
    scores: {
      waterCivic: Number(row.score_water_civic),
      commute: Number(row.score_commute),
      socialInfra: Number(row.score_social_infra),
      greenAqi: Number(row.score_green_aqi),
      safety: Number(row.score_safety),
    },
    scoreProvenance: parseScoreProvenance(row.score_provenance),
    summary: row.summary,
    civicNotes: row.civic_notes,
    center: [row.center_lat, row.center_lng],
    polygon,
  };
}

// ---------------------------------------------------------------------------
// RERA projects
// ---------------------------------------------------------------------------

export type ProjectRow = Tables['projects']['Row'];

export const PROJECT_COLUMNS =
  'rera_id, name, promoter, project_type, taluk, address, pin_code, lat, lng, micro_market_id, approving_authority, total_units, proposed_completion, completion_applied_on, oc_received, oc_date, as_of';

export type SelectedProjectRow = Pick<
  ProjectRow,
  | 'rera_id'
  | 'name'
  | 'promoter'
  | 'project_type'
  | 'taluk'
  | 'address'
  | 'pin_code'
  | 'lat'
  | 'lng'
  | 'micro_market_id'
  | 'approving_authority'
  | 'total_units'
  | 'proposed_completion'
  | 'completion_applied_on'
  | 'oc_received'
  | 'oc_date'
  | 'as_of'
>;

/** Projects without coordinates can't be placed on the map and are skipped. */
export function rowToProject(row: SelectedProjectRow): ReraProject | null {
  if (row.lat === null || row.lng === null) return null;
  return {
    reraId: row.rera_id,
    name: row.name,
    promoter: row.promoter,
    projectType: row.project_type,
    taluk: row.taluk,
    address: row.address,
    pinCode: row.pin_code,
    lat: row.lat,
    lng: row.lng,
    microMarketId: row.micro_market_id,
    approvingAuthority: row.approving_authority,
    totalUnits: row.total_units,
    proposedCompletion: row.proposed_completion,
    completionAppliedOn: row.completion_applied_on,
    ocReceived: row.oc_received,
    ocDate: row.oc_date,
    asOf: row.as_of,
  };
}
