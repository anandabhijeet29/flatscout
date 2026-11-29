import { OcStatus } from '../types/flatscout';

/** Earliest possession year accepted for a tracked apartment. */
export const MIN_POSSESSION_YEAR = 1995;

/**
 * Latest possession year accepted. Ready-to-move flats are handed over in the
 * past; one year of headroom allows near-complete projects. Derived from the
 * clock so it never goes stale (the apartments_validate trigger uses `now() + 1 year`).
 */
export function maxPossessionYear(now: Date = new Date()): number {
  return now.getFullYear() + 1;
}

/** Micro-market id stored for a point outside every covered polygon. */
export const UNMAPPED_MARKET_ID = 'unmapped';

export const OC_STATUS_OPTIONS: { value: OcStatus; label: string }[] = [
  { value: 'unknown', label: 'Not checked yet' },
  { value: 'received', label: 'OC received (evidence linked)' },
  { value: 'not_found', label: 'OC not found when checked' },
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isHttpsUrl(value: string): boolean {
  if (!value.startsWith('https://')) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Mirrors the OC CHECK constraints on public.apartments. Returns an error message, or
 * null when the combination is valid.
 */
export function validateOc(
  ocStatus: OcStatus,
  ocEvidenceUrl: string,
  ocCheckedOn: string
): string | null {
  if (ocEvidenceUrl !== '' && !isHttpsUrl(ocEvidenceUrl)) {
    return 'OC evidence must be an https:// link (OC document or RERA page).';
  }
  if (ocEvidenceUrl.length > 500) {
    return 'OC evidence link must be 500 characters or fewer.';
  }
  if (ocCheckedOn !== '' && !ISO_DATE.test(ocCheckedOn)) {
    return 'OC checked-on date must be a valid date.';
  }
  if (ocStatus === 'received' && (ocEvidenceUrl === '' || ocCheckedOn === '')) {
    return 'Marking OC as received needs an evidence link and the date you checked.';
  }
  if (ocStatus === 'not_found' && ocCheckedOn === '') {
    return 'Marking OC as not found needs the date you checked.';
  }
  return null;
}

/** Display label for an OC status. Never says "verified" without evidence. */
export function ocLabel(
  ocStatus: OcStatus,
  ocCheckedOn: string
): { label: string; tone: 'ok' | 'warn' | 'neutral' } {
  if (ocStatus === 'received') {
    return { label: `OC received · checked ${ocCheckedOn}`, tone: 'ok' };
  }
  if (ocStatus === 'not_found') {
    return { label: `OC not found · checked ${ocCheckedOn}`, tone: 'warn' };
  }
  return { label: 'OC not checked', tone: 'neutral' };
}

/** Postgres error codes the app explains in plain language. */
const PG_ERROR_REASONS: Record<string, string> = {
  '42501': 'permission denied',
  '23514': 'rejected by a data rule',
  '23503': 'refers to something that does not exist or is not yours',
  '23505': 'already exists',
};

/**
 * Turns a Supabase/Postgres error into a readable message for the UI. It uses
 * only the error's message and code (never account details), so it is safe to
 * show on screen and in the console.
 */
export function describeDataError(error: unknown, operation: string): string {
  const raw =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const reason = PG_ERROR_REASONS[code];
  return `Could not ${operation}: ${reason ? `${reason} (${raw})` : raw}`;
}
