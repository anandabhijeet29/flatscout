import { describe, expect, it } from 'vitest';
import { rowToProject, type SelectedProjectRow } from './mappers';
import { filterProjects, formatIsoDate, projectToPrefill, RERA_COMPLETED_LIST_URL, titleCase } from './rera';

const row: SelectedProjectRow = {
  rera_id: 'PRM/KA/RERA/1251/446/PR/130723/006064',
  name: 'ROHAN EKANTA PHASE 3',
  promoter: 'M/S ROHAN BUILDERS (INDIA) PVT LTD',
  project_type: 'Residential/Group Housing',
  taluk: 'Bengaluru East',
  address: 'Varthur Hobli, Bengaluru East',
  pin_code: '560087',
  lat: 12.94,
  lng: 77.745,
  micro_market_id: 'varthur',
  approving_authority: 'BBMP',
  total_units: 271,
  proposed_completion: '2026-12-31',
  completion_applied_on: '2026-05-01',
  oc_received: true,
  oc_date: '2026-06-18',
  as_of: '2026-11-30',
};

describe('rowToProject', () => {
  it('maps a row and skips rows without coordinates', () => {
    expect(rowToProject(row)).toMatchObject({ reraId: row.rera_id, microMarketId: 'varthur', totalUnits: 271 });
    expect(rowToProject({ ...row, lat: null, lng: null })).toBeNull();
  });
});

describe('titleCase', () => {
  it('softens all-caps RERA names but leaves mixed case alone', () => {
    expect(titleCase('ROHAN EKANTA PHASE 3')).toBe('Rohan Ekanta Phase 3');
    expect(titleCase('Prestige Lakeside Habitat')).toBe('Prestige Lakeside Habitat');
  });
});

describe('projectToPrefill', () => {
  it('pre-fills the Track form from a project', () => {
    expect(projectToPrefill(rowToProject(row)!)).toEqual({
      name: 'Rohan Ekanta Phase 3',
      builder: 'Rohan Builders (India) Pvt Ltd',
      lat: 12.94,
      lng: 77.745,
      reraId: row.rera_id,
      ocReceived: true,
      ocDate: '2026-06-18',
    });
  });
});

describe('formatIsoDate', () => {
  it('formats dates and shows a dash when missing', () => {
    expect(formatIsoDate('2026-06-18')).toBe('18 Jun 2026');
    expect(formatIsoDate(null)).toBe('—');
  });

  it('links to the official list', () => {
    expect(RERA_COMPLETED_LIST_URL).toMatch(/^https:\/\/rera\.karnataka\.gov\.in\//);
  });
});

describe('filterProjects', () => {
  const base = rowToProject(row)!;
  const projects = [
    { ...base, reraId: 'A', name: 'ZETA HOMES', totalUnits: 50, ocReceived: true, completionAppliedOn: '2025-01-01' },
    { ...base, reraId: 'B', name: 'ALPHA TOWERS', totalUnits: 400, ocReceived: null, completionAppliedOn: '2026-03-01' },
    { ...base, reraId: 'C', name: 'MID PARK', totalUnits: null, ocReceived: false, microMarketId: 'gunjur', completionAppliedOn: null },
  ];
  const all = { search: '', marketId: 'all', oc: 'all', sort: 'units' } as const;
  const ids = (q: Parameters<typeof filterProjects>[1]) => filterProjects(projects, q).map((p) => p.reraId);

  it('sorts by flats (unknown last), completion date or name', () => {
    expect(ids(all)).toEqual(['B', 'A', 'C']);
    expect(ids({ ...all, sort: 'applied' })).toEqual(['B', 'A', 'C']);
    expect(ids({ ...all, sort: 'name' })).toEqual(['B', 'C', 'A']);
  });

  it('filters by area, OC and search', () => {
    expect(ids({ ...all, marketId: 'gunjur' })).toEqual(['C']);
    expect(ids({ ...all, oc: 'received' })).toEqual(['A']);
    expect(ids({ ...all, oc: 'not-listed' })).toEqual(['B', 'C']);
    expect(ids({ ...all, search: 'alpha' })).toEqual(['B']);
    expect(ids({ ...all, search: 'rohan' })).toEqual(['B', 'A', 'C']);
  });
});
