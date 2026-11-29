// Pure logic shared by the maps-grounding and search-grounding Edge Functions:
// request validation, prompt building, response extraction and error
// formatting. No imports, so it runs unchanged in Deno (Edge Functions) and
// Node (vitest unit tests). Ported from the former Express server.ts.

export type GroundingCategory = 'overview' | 'transit' | 'hospitals' | 'schools' | 'parks' | 'custom';

export type SearchIntelTopic =
  | 'latest-news'
  | 'water-civic'
  | 'infra-metro'
  | 'price-pulse'
  | 'society-check'
  | 'custom';

export interface GroundedPlaceLink {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets: { text: string; uri?: string }[];
}

export interface GroundedWebSource {
  title: string;
  uri: string;
  domain: string;
}

export interface ParsedMapPin {
  name: string;
  category: GroundingCategory;
  lat: number;
  lng: number;
  detail: string;
  uri?: string;
}

const VALID_CATEGORIES = new Set<GroundingCategory>([
  'overview',
  'transit',
  'hospitals',
  'schools',
  'parks',
  'custom',
]);

const VALID_SEARCH_TOPICS = new Set<SearchIntelTopic>([
  'latest-news',
  'water-civic',
  'infra-metro',
  'price-pulse',
  'society-check',
  'custom',
]);

/** Models tried in order; the first uses low thinking. Override with GEMINI_MODELS. */
export const DEFAULT_GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

export class RequestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Request validation
// ---------------------------------------------------------------------------

export interface MapsRequest {
  locationName: string;
  lat: number;
  lng: number;
  category: GroundingCategory;
  customQuery?: string;
  forceRefresh: boolean;
}

export function parseMapsRequest(raw: unknown): MapsRequest {
  const body = (raw ?? {}) as Record<string, unknown>;
  const locationName =
    typeof body.locationName === 'string' ? body.locationName.trim().slice(0, 120) : '';
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const category =
    typeof body.category === 'string' && VALID_CATEGORIES.has(body.category as GroundingCategory)
      ? (body.category as GroundingCategory)
      : 'overview';
  const customQuery =
    typeof body.customQuery === 'string' ? body.customQuery.trim().slice(0, 280) : undefined;

  if (!locationName) throw new RequestError(400, 'locationName is required.');
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < 12.6 ||
    lat > 13.3 ||
    lng < 77.2 ||
    lng > 77.9
  ) {
    throw new RequestError(400, 'Coordinates must fall within Bengaluru metro bounds.');
  }
  if (category === 'custom' && (!customQuery || customQuery.length < 3)) {
    throw new RequestError(400, 'Please enter a question of at least 3 characters.');
  }
  return { locationName, lat, lng, category, customQuery, forceRefresh: Boolean(body.forceRefresh) };
}

export interface SearchRequest {
  subject: string;
  subjectType: 'market' | 'apartment';
  microMarketName?: string;
  topic: SearchIntelTopic;
  customQuery?: string;
  forceRefresh: boolean;
}

export function parseSearchRequest(raw: unknown): SearchRequest {
  const body = (raw ?? {}) as Record<string, unknown>;
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 120) : '';
  const subjectType = body.subjectType === 'apartment' ? 'apartment' : 'market';
  const microMarketName =
    typeof body.microMarketName === 'string' ? body.microMarketName.trim().slice(0, 80) : undefined;
  const topic =
    typeof body.topic === 'string' && VALID_SEARCH_TOPICS.has(body.topic as SearchIntelTopic)
      ? (body.topic as SearchIntelTopic)
      : 'latest-news';
  const customQuery =
    typeof body.customQuery === 'string' ? body.customQuery.trim().slice(0, 280) : undefined;

  if (!subject) throw new RequestError(400, 'subject is required.');
  if (topic === 'custom' && (!customQuery || customQuery.length < 3)) {
    throw new RequestError(400, 'Please enter a search question of at least 3 characters.');
  }
  return {
    subject,
    subjectType,
    microMarketName,
    topic,
    customQuery,
    forceRefresh: Boolean(body.forceRefresh),
  };
}

export function mapsCacheKey(r: MapsRequest): string {
  return `maps::${r.category}::${r.locationName.toLowerCase()}::${r.lat.toFixed(3)},${r.lng.toFixed(3)}::${(r.customQuery ?? '').toLowerCase()}`;
}

export function searchCacheKey(r: SearchRequest): string {
  return `search::${r.topic}::${r.subjectType}::${r.subject.toLowerCase()}::${(r.microMarketName ?? '').toLowerCase()}::${(r.customQuery ?? '').toLowerCase()}`;
}

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

export function buildGroundingPrompt(
  locationName: string,
  category: GroundingCategory,
  customQuery?: string
): string {
  const pinInstruction =
    'For each specific place you mention, include its approximate coordinates in brackets like [12.9784, 77.6408] and keep each bullet concise (1 sentence max with approximate distance or drive time).';

  if (category === 'custom' && customQuery) {
    return `You are a Bengaluru urban livability analyst helping a homebuyer evaluating ${locationName}, Bengaluru. Answer this question using real Google Maps places near ${locationName}: "${customQuery}". ${pinInstruction}`;
  }

  switch (category) {
    case 'transit':
      return `List the 5 closest real Namma Metro stations, major bus/rail hubs, and arterial transit choke points around ${locationName}, Bengaluru using Google Maps data. Include realistic commute notes. ${pinInstruction}`;
    case 'hospitals':
      return `List the 5 most reliable multi-specialty hospitals and 24/7 emergency medical centers near ${locationName}, Bengaluru using Google Maps data. ${pinInstruction}`;
    case 'schools':
      return `List 5 well-regarded schools (CBSE, ICSE, or IB) and family learning hubs near ${locationName}, Bengaluru using Google Maps data. ${pinInstruction}`;
    case 'parks':
      return `List 5 real parks, lakes, tree-lined walking trails, or green open spaces near ${locationName}, Bengaluru using Google Maps data. ${pinInstruction}`;
    case 'overview':
    default:
      return `Give a concise livability snapshot of real nearby landmarks around ${locationName}, Bengaluru using Google Maps data: include 1–2 nearest Namma Metro/transit hubs, 1–2 top hospitals, 1–2 green parks or lakes, and 1–2 everyday grocery/social anchors. ${pinInstruction}`;
  }
}

export function buildSearchPrompt(r: SearchRequest): string {
  const areaLabel =
    r.subjectType === 'apartment' && r.microMarketName
      ? `${r.subject} (${r.microMarketName}, Bengaluru)`
      : `${r.subject}, Bengaluru`;

  const formatRule =
    'Respond in concise Markdown bullets (4–5 short bullets max, 1–2 sentences each). Highlight concrete recent facts, dates, or figures where reported.';

  if (r.topic === 'custom' && r.customQuery) {
    return `You are a Bengaluru real estate and civic livability researcher. Answer this buyer question for ${areaLabel} using up-to-date Google Search results: "${r.customQuery}". ${formatRule}`;
  }

  switch (r.topic) {
    case 'latest-news':
      return `Fetch the latest local news and infrastructure updates for ${areaLabel} using Google Search: cover recent Namma Metro / road / flyover milestones, BWSSB Cauvery water or BBMP civic works, lake/drainage projects, and notable residential real estate updates. Mention dates or timeframes where available. ${formatRule}`;
    case 'society-check':
      return `Run a concise homebuyer due-diligence briefing on ${areaLabel} using recent Google Search results: cover resident/RWA feedback, water supply or STP maintenance reports, RERA/OC/Khata standing, and resale demand. ${formatRule}`;
    case 'water-civic':
      return `Summarize the latest civic and water reliability situation for ${areaLabel} using Google Search: cover BWSSB Cauvery Phase V / pipeline status, summer water tanker dependence, recent monsoon waterlogging or drainage works, and local AQI/civic upgrades. ${formatRule}`;
    case 'infra-metro':
      return `Summarize the latest transit and infrastructure developments affecting ${areaLabel} using Google Search: Namma Metro line construction or station timelines, ORR/flyover/road widening updates, and peak commute bottlenecks. ${formatRule}`;
    case 'price-pulse':
    default:
      return `Summarize current ready-to-move residential pricing and resale trends for ${areaLabel} using Google Search: typical per-sq-ft resale range, recent Karnataka guidance value or stamp duty impacts, and rental yield demand. ${formatRule}`;
  }
}

// ---------------------------------------------------------------------------
// Response extraction
// ---------------------------------------------------------------------------

export function extractGroundedWebSources(response: unknown): {
  sources: GroundedWebSource[];
  searchQueries: string[];
} {
  const res = response as {
    candidates?: Array<{
      groundingMetadata?: {
        webSearchQueries?: string[];
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      };
    }>;
  };
  const meta = res?.candidates?.[0]?.groundingMetadata;
  const chunks = meta?.groundingChunks ?? [];
  const searchQueries = meta?.webSearchQueries ?? [];
  const seen = new Set<string>();
  const sources: GroundedWebSource[] = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    let domain = '';
    try {
      domain = new URL(uri).hostname.replace(/^www\./, '');
    } catch {
      domain = '';
    }
    sources.push({ title: (chunk.web?.title || domain || 'Web Source').trim(), uri, domain });
  }
  return { sources: sources.slice(0, 8), searchQueries };
}

export function extractGroundedPlaces(response: unknown): GroundedPlaceLink[] {
  const res = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          maps?: {
            uri?: string;
            title?: string;
            placeId?: string;
            placeAnswerSources?: {
              reviewSnippets?: Array<{ content?: string; text?: string; reviewUri?: string; uri?: string }>;
            };
          };
        }>;
      };
    }>;
  };
  const chunks = res?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const places: GroundedPlaceLink[] = [];

  for (const chunk of chunks) {
    const maps = chunk?.maps;
    if (!maps?.uri || seen.has(maps.uri)) continue;
    seen.add(maps.uri);
    const reviewSnippets = (maps.placeAnswerSources?.reviewSnippets ?? [])
      .map((s) => ({ text: (s.content || s.text || '').trim(), uri: s.reviewUri || s.uri }))
      .filter((s) => s.text.length > 0);
    places.push({
      // Maps grounding titles often arrive as "Name - Google Maps".
      title: (maps.title || '').replace(/\s+[-–]\s+Google Maps\s*$/i, '').trim() || 'View on Google Maps',
      uri: maps.uri,
      placeId: maps.placeId,
      reviewSnippets,
    });
  }
  return places;
}

/** Pulls "[lat, lng]" coordinates the prompt asks for out of each bullet. */
export function extractMapPins(
  text: string,
  category: GroundingCategory,
  places: GroundedPlaceLink[]
): ParsedMapPin[] {
  const pins: ParsedMapPin[] = [];
  const coordRegex = /\[\s*(12\.\d+|13\.\d+)\s*,\s*(77\.\d+)\s*\]/;

  for (const rawLine of text.split('\n')) {
    const match = rawLine.match(coordRegex);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (lat < 12.7 || lat > 13.25 || lng < 77.35 || lng > 77.85) continue;

    const cleanedLine = rawLine
      .replace(/^[\s*\-\d.)]+/, '')
      .replace(coordRegex, '')
      .replace(/\*\*/g, '')
      .trim();
    if (!cleanedLine) continue;

    const splitIdx = cleanedLine.search(/[:–—-]\s/);
    const name = (splitIdx > 1 ? cleanedLine.slice(0, splitIdx) : cleanedLine).trim().slice(0, 80);
    const detail = (splitIdx > 1 ? cleanedLine.slice(splitIdx + 1) : '')
      .replace(/^[\s:–—-]+/, '')
      .trim()
      .slice(0, 180);
    if (name.length < 2) continue;

    const lowerName = name.toLowerCase();
    const matchedPlace = places.find(
      (p) => p.title.toLowerCase().includes(lowerName) || lowerName.includes(p.title.toLowerCase())
    );
    const duplicate = pins.some(
      (p) => Math.abs(p.lat - lat) < 0.0005 && Math.abs(p.lng - lng) < 0.0005
    );
    if (!duplicate) pins.push({ name, category, lat, lng, detail, uri: matchedPlace?.uri });
  }
  return pins.slice(0, 8);
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return status === 429 || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('"code":429');
}

export function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return status === 503 || status === 500 || msg.includes('UNAVAILABLE');
}

/** True when a call was cut off by our own time limit (AbortSignal.timeout). */
export function isTimeoutError(err: unknown): boolean {
  const name = (err as { name?: string })?.name;
  return name === 'TimeoutError' || name === 'AbortError';
}

/** Maps a Gemini SDK error to an HTTP status and a message safe to show users. */
export function formatGeminiError(err: unknown, contextLabel: string): { status: number; message: string } {
  if (err instanceof RequestError) return { status: err.status, message: err.message };
  if (isTimeoutError(err)) {
    return { status: 504, message: `Gemini took too long to answer for ${contextLabel}. Try again in a minute.` };
  }
  if (isTransientError(err)) {
    return { status: 503, message: `Gemini is overloaded right now, so ${contextLabel} is unavailable. Try again in a minute.` };
  }

  const rawMessage = err instanceof Error ? err.message : `Unable to fetch ${contextLabel} right now.`;
  const quota = `Gemini API quota limit reached for ${contextLabel}. Try again later, or use a billing-enabled GEMINI_API_KEY.`;
  let message = rawMessage;
  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: { message?: string; status?: string; code?: number };
    };
    if (parsed?.error?.status === 'RESOURCE_EXHAUSTED' || parsed?.error?.code === 429) {
      message = quota;
    } else if (
      parsed?.error?.status === 'PERMISSION_DENIED' ||
      parsed?.error?.code === 403 ||
      parsed?.error?.status === 'API_KEY_INVALID'
    ) {
      message = 'Gemini API key permission error. Check the GEMINI_API_KEY secret.';
    } else if (parsed?.error?.message) {
      message = parsed.error.message;
    }
  } catch {
    if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) message = quota;
  }

  const status =
    rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')
      ? 403
      : rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')
      ? 429
      : 500;
  return { status, message };
}
