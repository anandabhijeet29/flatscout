import { describe, expect, it } from 'vitest';
import {
  describeDataError,
  isHttpsUrl,
  maxPossessionYear,
  ocLabel,
  validateOc,
} from './domain';

describe('validateOc', () => {
  it('accepts unknown with no evidence', () => {
    expect(validateOc('unknown', '', '')).toBeNull();
  });

  it('requires an evidence link and a date for received', () => {
    expect(validateOc('received', '', '')).not.toBeNull();
    expect(validateOc('received', 'https://rera.karnataka.gov.in/x', '')).not.toBeNull();
    expect(validateOc('received', '', '2026-11-29')).not.toBeNull();
    expect(validateOc('received', 'https://rera.karnataka.gov.in/x', '2026-11-29')).toBeNull();
  });

  it('requires a date for not_found, link optional', () => {
    expect(validateOc('not_found', '', '')).not.toBeNull();
    expect(validateOc('not_found', '', '2026-11-29')).toBeNull();
  });

  it('rejects non-https evidence links', () => {
    expect(validateOc('received', 'http://example.com/oc.pdf', '2026-11-29')).not.toBeNull();
    expect(validateOc('received', 'javascript:alert(1)', '2026-11-29')).not.toBeNull();
  });

  it('rejects malformed dates', () => {
    expect(validateOc('not_found', '', '29/11/2026')).not.toBeNull();
  });
});

describe('isHttpsUrl', () => {
  it('only accepts parseable https URLs', () => {
    expect(isHttpsUrl('https://example.com/a')).toBe(true);
    expect(isHttpsUrl('https://')).toBe(false);
    expect(isHttpsUrl('ftp://example.com')).toBe(false);
  });
});

describe('ocLabel', () => {
  it('never says verified or received without the received status', () => {
    expect(ocLabel('unknown', '').label).toBe('OC not checked');
    expect(ocLabel('not_found', '2026-11-29').label).toContain('not found');
    expect(ocLabel('received', '2026-11-29').label).toContain('2026-11-29');
  });
});

describe('maxPossessionYear', () => {
  it('tracks the clock instead of a hard-coded year', () => {
    expect(maxPossessionYear(new Date('2026-11-29'))).toBe(2027);
    expect(maxPossessionYear(new Date('2031-01-01'))).toBe(2032);
  });
});

describe('describeDataError', () => {
  it('explains known Postgres codes and carries no account details', () => {
    const err = { code: '42501', message: 'new row violates row-level security policy' };
    const msg = describeDataError(err, 'save apartment');
    expect(msg).toBe(
      'Could not save apartment: permission denied (new row violates row-level security policy)'
    );
    expect(msg).not.toMatch(/@|email/);
  });

  it('falls back to the raw message for other errors', () => {
    expect(describeDataError(new Error('network down'), 'load apartments')).toBe(
      'Could not load apartments: network down'
    );
  });
});
