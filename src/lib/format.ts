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
