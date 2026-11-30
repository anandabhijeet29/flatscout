import { describe, expect, it } from 'vitest';
import { BENGALURU_MICRO_MARKETS } from '../data/bengaluruData';
import { ApartmentFormInput } from '../types/flatscout';
import { UNMAPPED_MARKET_ID } from './domain';
import {
  apartmentToWrite,
  geoJsonPolygonToRing,
  parseScoreProvenance,
  rowToApartment,
  rowToMarketNote,
  rowToMicroMarket,
  rowToWeights,
  SelectedApartmentRow,
  SelectedMicroMarketRow,
  weightsToWrite,
} from './mappers';

const row: SelectedApartmentRow = {
  id: '0b7c0000-0000-0000-0000-000000000001',
  user_id: 'aaaaaaaa-0000-0000-0000-000000000001',
  micro_market_id: 'whitefield',
  name: 'Test Tower',
  builder: 'Test Builder',
  lat: 12.9795,
  lng: 77.734,
  price_cr: 2.1,
  sqft: 1600,
  bhk: '3 BHK',
  possession_year: 2020,
  rera_id: '',
  oc_status: 'received',
  oc_evidence_url: 'https://rera.karnataka.gov.in/p/1',
  oc_checked_on: '2026-11-29',
  water_source: 'Cauvery Only',
  status: 'Shortlisted',
  notes: 'good light',
  created_at: '2026-11-29T10:00:00+00:00',
  updated_at: '2026-11-29T11:00:00+00:00',
};

const form: ApartmentFormInput = {
  name: '  Test Tower ',
  builder: 'Test Builder',
  microMarketId: 'jayanagar',
  lat: 12.9795,
  lng: 77.734,
  priceCr: 2.105,
  sqft: 1600.4,
  bhk: '3 BHK',
  possessionYear: 2020,
  reraId: ' PRM/KA/1 ',
  ocStatus: 'unknown',
  ocEvidenceUrl: '',
  ocCheckedOn: '',
  waterSource: 'Unknown',
  status: 'Watching',
  notes: ' note ',
};

describe('rowToApartment', () => {
  it('maps snake_case columns to the app type', () => {
    const apt = rowToApartment(row);
    expect(apt).toMatchObject({
      id: row.id,
      ownerId: row.user_id,
      microMarketId: 'whitefield',
      priceCr: 2.1,
      possessionYear: 2020,
      ocStatus: 'received',
      ocCheckedOn: '2026-11-29',
      waterSource: 'Cauvery Only',
    });
  });

  it('maps a null market (outside coverage) to the unmapped sentinel', () => {
    expect(rowToApartment({ ...row, micro_market_id: null }).microMarketId).toBe(UNMAPPED_MARKET_ID);
  });

  it('maps a null checked-on date to an empty string', () => {
    expect(rowToApartment({ ...row, oc_checked_on: null }).ocCheckedOn).toBe('');
  });

  it('keeps an unknown price and area as null', () => {
    const apt = rowToApartment({ ...row, price_cr: null, sqft: null });
    expect(apt.priceCr).toBeNull();
    expect(apt.sqft).toBeNull();
  });
});

describe('apartmentToWrite', () => {
  const write = apartmentToWrite(form);

  it('never sends user_id, micro_market_id or location', () => {
    expect(write).not.toHaveProperty('user_id');
    expect(write).not.toHaveProperty('micro_market_id');
    expect(write).not.toHaveProperty('location');
  });

  it('sends an empty checked-on date as null', () => {
    expect(write.oc_checked_on).toBeNull();
    expect(apartmentToWrite({ ...form, ocCheckedOn: '2026-11-29' }).oc_checked_on).toBe('2026-11-29');
  });

  it('trims text and rounds numbers to what the columns store', () => {
    expect(write.name).toBe('Test Tower');
    expect(write.rera_id).toBe('PRM/KA/1');
    expect(write.notes).toBe('note');
    expect(write.price_cr).toBe(2.11);
    expect(write.sqft).toBe(1600);
  });

  it('sends an unknown price and area as null', () => {
    const blank = apartmentToWrite({ ...form, priceCr: null, sqft: null });
    expect(blank.price_cr).toBeNull();
    expect(blank.sqft).toBeNull();
  });
});

describe('weights', () => {
  it('round-trips a weight profile row', () => {
    expect(
      rowToWeights({
        user_id: 'u',
        w_water_civic: 40,
        w_commute: 15,
        w_social_infra: 15,
        w_green_aqi: 15,
        w_safety: 15,
        updated_at: '',
      })
    ).toEqual({ waterCivic: 40, commute: 15, socialInfra: 15, greenAqi: 15, safety: 15 });
  });

  it('always writes integers summing to 100', () => {
    const w = weightsToWrite({
      waterCivic: 33.4,
      commute: 33.4,
      socialInfra: 33.4,
      greenAqi: 0,
      safety: 99,
    });
    const sum = w.w_water_civic + w.w_commute + w.w_social_infra + w.w_green_aqi + w.w_safety;
    expect(sum).toBe(99 + 1);
    expect(Object.values(w).every(Number.isInteger)).toBe(true);
  });
});

describe('rowToMarketNote', () => {
  it('maps a market note row', () => {
    expect(
      rowToMarketNote({
        user_id: 'u',
        market_id: 'whitefield',
        verdict: 'Watchlist',
        note: 'tankers in April',
        updated_at: '2026-11-29T00:00:00+00:00',
      })
    ).toEqual({
      marketId: 'whitefield',
      ownerId: 'u',
      verdict: 'Watchlist',
      note: 'tankers in April',
      updatedAt: '2026-11-29T00:00:00+00:00',
    });
  });
});

describe('micro-market mapping', () => {
  /** Builds the GeoJSON PostGIS returns: [lng, lat] pairs, ring closed. */
  const toGeoJson = (polygon: [number, number][]) => ({
    type: 'Polygon',
    coordinates: [[...polygon, polygon[0]].map(([lat, lng]) => [lng, lat])],
  });

  it('round-trips every bundled polygon through PostGIS-style GeoJSON', () => {
    for (const m of BENGALURU_MICRO_MARKETS) {
      expect(geoJsonPolygonToRing(toGeoJson(m.polygon)), m.id).toEqual(m.polygon);
    }
  });

  it('rejects anything that is not a usable polygon', () => {
    expect(geoJsonPolygonToRing(null)).toBeNull();
    expect(geoJsonPolygonToRing({ type: 'Point', coordinates: [77, 12] })).toBeNull();
    expect(geoJsonPolygonToRing({ type: 'Polygon', coordinates: [[[77, 12], [77.1, 12]]] })).toBeNull();
  });

  const whitefield = BENGALURU_MICRO_MARKETS.find((m) => m.id === 'whitefield')!;
  const row: SelectedMicroMarketRow = {
    id: whitefield.id,
    name: whitefield.name,
    zone: whitefield.zone,
    center_lat: whitefield.center[0],
    center_lng: whitefield.center[1],
    boundary_geojson: toGeoJson(whitefield.polygon),
    median_price_per_sqft: whitefield.medianPricePerSqft,
    bwssb_cauvery_pct: whitefield.bwssbCauveryPct,
    avg_aqi: whitefield.avgAqi,
    metro_access: whitefield.metroAccess,
    flood_risk: whitefield.floodRisk,
    score_water_civic: whitefield.scores.waterCivic,
    score_commute: whitefield.scores.commute,
    score_social_infra: whitefield.scores.socialInfra,
    score_green_aqi: whitefield.scores.greenAqi,
    score_safety: whitefield.scores.safety,
    score_provenance: {},
    summary: whitefield.summary,
    civic_notes: whitefield.civicNotes,
  };

  it('maps a database row to the same shape as the bundled market', () => {
    expect(rowToMicroMarket(row)).toEqual({ ...whitefield, scoreProvenance: {} });
  });

  it('skips rows without usable geometry', () => {
    expect(rowToMicroMarket({ ...row, center_lat: null })).toBeNull();
    expect(rowToMicroMarket({ ...row, boundary_geojson: null })).toBeNull();
  });
});

describe('parseScoreProvenance', () => {
  it('maps database pillar keys to app keys', () => {
    expect(
      parseScoreProvenance({ social_infra: { source: 'openstreetmap', as_of: '2026-11-30' } })
    ).toEqual({ socialInfra: { source: 'openstreetmap', asOf: '2026-11-30' } });
  });

  it('drops unknown pillars and malformed entries', () => {
    expect(
      parseScoreProvenance({
        nightlife: { source: 'x', as_of: '2026-11-30' },
        commute: { source: 'google' },
        safety: { source: 'osm', as_of: 'yesterday' },
        green_aqi: 'openaq',
      })
    ).toEqual({});
  });

  it('treats non-objects as no provenance', () => {
    expect(parseScoreProvenance(null)).toEqual({});
    expect(parseScoreProvenance([])).toEqual({});
  });
});
