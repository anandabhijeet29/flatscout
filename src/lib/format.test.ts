import { describe, expect, it } from 'vitest';
import { formatPricePerSqft } from '../data/bengaluruData';
import { formatConfig, formatPriceCr } from './format';

describe('shortlist price and area display', () => {
  it('shows a known price, and a dash while unknown', () => {
    expect(formatPriceCr(2.1)).toBe('₹2.10 Cr');
    expect(formatPriceCr(null)).toBe('—');
  });

  it('leaves the area out while unknown', () => {
    expect(formatConfig('3 BHK', 1600)).toBe('3 BHK · 1,600 sq ft');
    expect(formatConfig('3 BHK', null)).toBe('3 BHK');
  });

  it('has no price per sq ft unless both are known', () => {
    expect(formatPricePerSqft(2, 1600)).toBe(12500);
    expect(formatPricePerSqft(null, 1600)).toBeNull();
    expect(formatPricePerSqft(2, null)).toBeNull();
  });
});
