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
  /**
   * The coordinate fields exactly as filed ("Latitude: 12* 57' 15.40\"", …),
   * kept so parser improvements can be re-applied without re-downloading.
   * Site coordinates only; not personal data.
   */
  rawCoordinates: Record<string, string>;
  /** PARSER_VERSION that produced this entry (absent = 1). */
  parserVersion?: number;
}

/**
 * Bumped when a field the cache can't re-derive starts being read (v2: unit
 * counts from older filings; v3: from the tower and quarterly-report
 * totals), so the importer knows which entries to refetch.
 */
export const PARSER_VERSION = 3;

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

/** Older filings give the plot's corners instead of one point. */
const CORNERS = ['North', 'East', 'West', 'South'] as const;

const LABELS = new Set([
  'Project Address',
  'Taluk',
  'Pin Code',
  'Latitude',
  'Longitude',
  ...CORNERS.flatMap((c) => [`${c} Latitude`, `${c} Longitude`]),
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

/**
 * One coordinate as promoters type it: decimal degrees ("12.9221"),
 * degrees-minutes-seconds with any symbols ("12°53'26.7\"N", "12* 57' 15.40\"",
 * "13 1 46", "13 degree 13 minute 48.96 second"), seconds split by a space
 * ("12 55 58 55" = 12°55'58.55"), or two values joined by "&" (the first is
 * used). Anything else → NaN.
 */
export function parseCoordinate(text: string | null | undefined): number {
  const first = (text ?? '').split('&')[0].replace(/degrees?|deg|minutes?|mins?|seconds?|secs?/gi, ' ');
  const parts = first.match(/\d+(?:\.\d+)?/g);
  if (!parts || /[a-z]{4,}/i.test(first)) return NaN;
  const n = parts.map(Number);
  let degrees: number;
  if (n.length === 1) degrees = n[0];
  else if (n.length === 2) degrees = n[0] + n[1] / 60;
  else if (n.length === 3) degrees = n[0] + n[1] / 60 + n[2] / 3600;
  else if (n.length === 4 && /^\d+$/.test(parts[2]) && /^\d+$/.test(parts[3])) {
    degrees = n[0] + n[1] / 60 + Number(`${parts[2]}.${parts[3]}`) / 3600;
  } else return NaN;
  if (n.length > 1 && (n[1] >= 60 || (n[2] ?? 0) >= 60 || !Number.isInteger(n[0]))) return NaN;
  return degrees;
}

export function normaliseCoordinates(
  latText: string | null,
  lngText: string | null
): { lat: number; lng: number } | null {
  let lat = parseCoordinate(latText);
  let lng = parseCoordinate(lngText);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (!inRegion(lat, lng) && inRegion(lng, lat)) [lat, lng] = [lng, lat];
  if (!inRegion(lat, lng)) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * Last resort for filings that put values in the wrong boxes ("12.97,77.70"
 * in one field, or the latitude in both of a corner's fields and the
 * longitude in the next corner's): read every value in every field, sort
 * them into latitudes and longitudes by range (the two never overlap
 * around Bengaluru), and take the median of each.
 */
function pooledLocation(raw: Record<string, string>): { lat: number; lng: number } | null {
  const lats: number[] = [];
  const lngs: number[] = [];
  for (const text of Object.values(raw)) {
    // Split "lat,lng" and "12°48'16"N 77°42'38"E" into separate values.
    for (const piece of text.split(/[,;&]|(?<=[NSEW])\s*(?=\d)/)) {
      const v = parseCoordinate(piece);
      if (v >= REGION.minLat && v <= REGION.maxLat) lats.push(v);
      else if (v >= REGION.minLng && v <= REGION.maxLng) lngs.push(v);
    }
  }
  if (lats.length === 0 || lngs.length === 0) return null;
  return { lat: round6(median(lats)), lng: round6(median(lngs)) };
}

/**
 * The project's location from its filed coordinates: the single point if
 * given, otherwise the median of the valid plot corners (so one mistyped
 * corner can't drag it away), otherwise the pooled values of every field.
 */
export function locateProject(raw: Record<string, string>): { lat: number; lng: number } | null {
  const single = normaliseCoordinates(raw['Latitude'] ?? null, raw['Longitude'] ?? null);
  if (single) return single;
  const corners = CORNERS.map((c) =>
    normaliseCoordinates(raw[`${c} Latitude`] ?? null, raw[`${c} Longitude`] ?? null)
  ).filter((p): p is { lat: number; lng: number } => p !== null);
  if (corners.length === 0) return pooledLocation(raw);
  return { lat: round6(median(corners.map((p) => p.lat))), lng: round6(median(corners.map((p) => p.lng))) };
}

/**
 * Older filings have no total-units field; they list each inventory type
 * ("Type of Inventory" / "No of Inventory") under Development Details. Sum
 * the first block only; a later block repeats it for the registered plan.
 */
function inventoryTotal(lines: string[], from: number): number | null {
  const start = lines.indexOf('Type of Inventory', from);
  if (start === -1) return null;
  let total = 0;
  let found = false;
  for (let i = start; i < Math.min(lines.length, start + 400); i++) {
    if (lines[i] === 'External Development' || lines[i].startsWith('Total units, Sold and Unsold')) break;
    if (lines[i] !== 'No of Inventory') continue;
    let j = i + 1;
    while (j < lines.length && lines[j] === ':') j++;
    if (/^\d{1,5}$/.test(lines[j] ?? '')) {
      total += Number(lines[j]);
      found = true;
    }
  }
  return found && total > 0 ? total : null;
}

function positiveCount(value: string | null): number | null {
  return value && /^\d{1,6}$/.test(value) && Number(value) > 0 ? Number(value) : null;
}

/** Project-level facts from a project detail page. */
export function parseProjectDetails(html: string): ProjectDetails {
  const lines = textLines(html);
  // The project's own section starts at its address; promoter sections above
  // use similar labels (e.g. "PIN Code") for personal addresses.
  const address = valueAfter(lines, 'Project Address');
  const from = Math.max(address.index, 0);
  const rawCoordinates: Record<string, string> = {};
  for (const label of ['Latitude', 'Longitude', ...CORNERS.flatMap((c) => [`${c} Latitude`, `${c} Longitude`])]) {
    const value = valueAfter(lines, label, from).value;
    if (value) rawCoordinates[label] = value.slice(0, 120);
  }
  const coords = locateProject(rawCoordinates);
  const pin = valueAfter(lines, 'Pin Code', from).value;
  const units = valueAfter(lines, 'Total Number of Inventories/Flats/Villas', from).value;
  const ocText = valueAfter(lines, 'Occupancy certificate received?').value?.toUpperCase() ?? null;
  return {
    address: (address.value ?? '').slice(0, 500),
    pinCode: pin && /^\d{6}$/.test(pin) ? pin : null,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    approvingAuthority: valueAfter(lines, 'Approving Authority', from).value ?? '',
    totalUnits:
      positiveCount(units) ??
      inventoryTotal(lines, from) ??
      // Tower details (0 when the promoter skipped that section).
      positiveCount(valueAfter(lines, 'Total No of Units', from).value) ??
      // Quarterly progress report.
      positiveCount(valueAfter(lines, 'Total number of Flats/Apartments of the Project', from).value),
    ocReceived: ocText === 'YES' ? true : ocText === 'NO' ? false : null,
    ocDate: parseIndianDate(valueAfter(lines, 'Occupancy certificate received date').value),
    rawCoordinates,
    parserVersion: PARSER_VERSION,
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
