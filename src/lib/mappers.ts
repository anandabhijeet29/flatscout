import type { Database } from '../types/database';
import {
  ApartmentFormInput,
  BhkOption,
  LivabilityWeights,
  MicroMarketNote,
  TrackedApartment,
} from '../types/flatscout';
import { UNMAPPED_MARKET_ID } from './domain';

type Tables = Database['public']['Tables'];
export type ApartmentRow = Tables['apartments']['Row'];
export type WeightProfileRow = Tables['weight_profiles']['Row'];
export type MarketNoteRow = Tables['market_notes']['Row'];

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
    priceCr: Number(row.price_cr),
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
    price_cr: Math.round(input.priceCr * 100) / 100,
    sqft: Math.round(input.sqft),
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
