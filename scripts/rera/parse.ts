// Parsers for Karnataka RERA's public pages. Pure functions (no I/O), tested
// against small synthetic pages in parse.test.ts — no RERA content is
// committed.
//
// Only project-level fields are extracted. Detail pages also contain
// promoters' and landowners' personal data; it is never read out.

export interface ListRow {
  reraId: string;
  promoter: string;
  name: string;
  /** Id the portal uses to fetch the detail page (POST projectDetails). */
  portalId: number | null;
  projectType: string;
  district: string;
  taluk: string;
  proposedCompletion: string | null;
  completionAppliedOn: string | null;
}

export interface ProjectDetails {
  address: string;
  pinCode: string | null;
  lat: number | null;
  lng: number | null;
  approvingAuthority: string;
  totalUnits: number | null;
  ocReceived: boolean | null;
  ocDate: string | null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };

function decode(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTITIES[e]);
}

function clean(text: string): string {
  return decode(text.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** "31/12/2030" or "25-11-2025" → "2030-12-31"; anything else → null. */
export function parseIndianDate(value: string | null | undefined): string | null {
  const m = value?.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!m) return null;
  const [, d, mo, y] = m;
  const iso = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** Rows of the "Projects applied for completion" table. */
export function parseCompletedList(html: string): ListRow[] {
  const rows: ListRow[] = [];
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
    if (cells.length < 10) continue;
    const reraId = clean(cells[1]);
    if (!/^[A-Z0-9/]{10,80}$/.test(reraId)) continue;
    const idMatch = cells[4].match(/\bid="(\d+)"/);
    rows.push({
      reraId,
      promoter: clean(cells[2]),
      name: clean(cells[3]),
      portalId: idMatch ? Number(idMatch[1]) : null,
      projectType: clean(cells[5]),
      district: clean(cells[6]),
      taluk: clean(cells[7]),
      proposedCompletion: parseIndianDate(clean(cells[8])),
      completionAppliedOn: parseIndianDate(clean(cells[9])),
    });
  }
  return rows;
}

/** Visible text of a page as trimmed, non-empty lines. */
function textLines(html: string): string[] {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>/gi, '\n')
    .replace(/<[^>]+>/g, '\n');
  return decode(text)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** The value after a label line ("Label", ":", "value"), searching from `from`. */
function valueAfter(lines: string[], label: string, from = 0): { value: string | null; index: number } {
  const i = lines.indexOf(label, from);
  if (i === -1) return { value: null, index: -1 };
  let j = i + 1;
  while (j < lines.length && lines[j] === ':') j++;
  const value = lines[j] ?? null;
  // An empty field is followed directly by the next label.
  if (value === null || LABELS.has(value) || value.endsWith('?')) return { value: null, index: i };
  return { value, index: i };
}

const LABELS = new Set([
  'Project Address',
  'Taluk',
  'Pin Code',
  'Latitude',
  'Longitude',
  'Approving Authority',
  'Approved Plan Number',
  'Plan Approval Date',
  'Total Number of Inventories/Flats/Villas',
  'Occupancy certificate received?',
  'Occupancy certificate received date',
  'Occupancy Certificate',
]);

/** Bengaluru region; values outside it (or obviously swapped) are rejected. */
const REGION = { minLat: 12.5, maxLat: 13.6, minLng: 77.1, maxLng: 78.1 };

function inRegion(lat: number, lng: number): boolean {
  return lat >= REGION.minLat && lat <= REGION.maxLat && lng >= REGION.minLng && lng <= REGION.maxLng;
}

export function normaliseCoordinates(
  latText: string | null,
  lngText: string | null
): { lat: number; lng: number } | null {
  let lat = Number.parseFloat(latText ?? '');
  let lng = Number.parseFloat(lngText ?? '');
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (!inRegion(lat, lng) && inRegion(lng, lat)) [lat, lng] = [lng, lat];
  if (!inRegion(lat, lng)) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

/** Project-level facts from a project detail page. */
export function parseProjectDetails(html: string): ProjectDetails {
  const lines = textLines(html);
  // The project's own section starts at its address; promoter sections above
  // use similar labels (e.g. "PIN Code") for personal addresses.
  const address = valueAfter(lines, 'Project Address');
  const from = Math.max(address.index, 0);
  const coords = normaliseCoordinates(
    valueAfter(lines, 'Latitude', from).value,
    valueAfter(lines, 'Longitude', from).value
  );
  const pin = valueAfter(lines, 'Pin Code', from).value;
  const units = valueAfter(lines, 'Total Number of Inventories/Flats/Villas', from).value;
  const ocText = valueAfter(lines, 'Occupancy certificate received?').value?.toUpperCase() ?? null;
  return {
    address: (address.value ?? '').slice(0, 500),
    pinCode: pin && /^\d{6}$/.test(pin) ? pin : null,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    approvingAuthority: valueAfter(lines, 'Approving Authority', from).value ?? '',
    totalUnits: units && /^\d{1,6}$/.test(units) ? Number(units) : null,
    ocReceived: ocText === 'YES' ? true : ocText === 'NO' ? false : null,
    ocDate: parseIndianDate(valueAfter(lines, 'Occupancy certificate received date').value),
  };
}

/** Residential pool we import: group housing and mixed use in our districts. */
export function isCandidate(row: ListRow): boolean {
  const residential = row.projectType === 'Residential/Group Housing' || row.projectType === 'Mixed Development';
  const district = row.district.replace(/\s+/g, ' ');
  const inArea =
    district === 'Bengaluru Urban' || (district === 'Bengaluru Rural' && row.taluk === 'Devanahalli');
  return residential && inArea && row.portalId !== null;
}
