import { describe, expect, it } from 'vitest';
import { ApartmentFormInput } from '../types/flatscout';
import { UNMAPPED_MARKET_ID } from './domain';
import {
  apartmentToWrite,
  rowToApartment,
  rowToMarketNote,
  rowToWeights,
  SelectedApartmentRow,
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
