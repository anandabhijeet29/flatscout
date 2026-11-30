// Display helpers for civic figures that may not be sourced yet. A missing
// value shows as an em dash, never as an invented number.

export const NOT_SOURCED = '—';

export function formatInr(value: number | null): string {
  return value === null ? NOT_SOURCED : `₹${value.toLocaleString('en-IN')}`;
}

export function formatPct(value: number | null): string {
  return value === null ? NOT_SOURCED : `${value}%`;
}

export function formatOrDash(value: number | string | null): string {
  return value === null ? NOT_SOURCED : String(value);
}

// A shortlisted flat's price and area may not be known yet.

export function formatPriceCr(priceCr: number | null): string {
  return priceCr === null ? NOT_SOURCED : `₹${priceCr.toFixed(2)} Cr`;
}

/** "3 BHK · 1,600 sq ft", or just "3 BHK" while the area is unknown. */
export function formatConfig(bhk: string, sqft: number | null): string {
  return sqft === null ? bhk : `${bhk} · ${sqft.toLocaleString('en-IN')} sq ft`;
}
