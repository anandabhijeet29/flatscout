import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

type GroundingCategory =
  | 'overview'
  | 'transit'
  | 'hospitals'
  | 'schools'
  | 'parks'
  | 'custom';

type SearchIntelTopic =
  | 'latest-news'
  | 'water-civic'
  | 'infra-metro'
  | 'price-pulse'
  | 'society-check'
  | 'custom';

interface GroundedPlaceLink {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets: { text: string; uri?: string }[];
}

interface GroundedWebSource {
  title: string;
  uri: string;
  domain: string;
}

interface ParsedMapPin {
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

const GROUNDING_CACHE_TTL_MS = 15 * 60 * 1000;
const serverGroundingCache = new Map<
  string,
  { expiresAt: number; payload: unknown }
>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function getCachedGrounding<T>(key: string): T | null {
  const entry = serverGroundingCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    serverGroundingCache.delete(key);
    return null;
  }
  return entry.payload as T;
}

function setCachedGrounding(key: string, payload: unknown): void {
  if (serverGroundingCache.size > 120) {
    const oldestKey = serverGroundingCache.keys().next().value;
    if (oldestKey) serverGroundingCache.delete(oldestKey);
  }
  serverGroundingCache.set(key, {
    expiresAt: Date.now() + GROUNDING_CACHE_TTL_MS,
    payload,
  });
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return status === 429 || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('"code":429');
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number })?.status;
  return status === 503 || status === 500 || msg.includes('UNAVAILABLE');
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateGroundedWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: string;
    tools: Array<Record<string, unknown>>;
    toolConfig?: Record<string, unknown>;
  }
) {
  const attempts: Array<{ model: string; useLowThinking: boolean }> = [
    { model: 'gemini-4-hydrogen', useLowThinking: true },
    { model: 'gemini-3.1-flash-lite', useLowThinking: false },
  ];

  let lastError: unknown;

  for (let i = 0; i < attempts.length; i++) {
    const { model, useLowThinking } = attempts[i];
    const config: Record<string, unknown> = {
      tools: params.tools,
    };
    if (params.toolConfig) {
      config.toolConfig = params.toolConfig;
    }
    if (useLowThinking) {
      config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }

    for (let retry = 0; retry < 2; retry++) {
      try {
        return await ai.models.generateContent({
          model,
          contents: params.contents,
          config,
        });
      } catch (err: unknown) {
        lastError = err;
        if (isQuotaError(err)) {
          // Move promptly to fallback model on 429 quota exhaustion
          break;
        }
        if (isTransientError(err) && retry === 0) {
          await sleep(600);
          continue;
        }
        throw err;
      }
    }
  }

  throw lastError;
}

function formatGeminiError(err: unknown, contextLabel: string): {
  status: number;
  message: string;
} {
  const rawMessage =
    err instanceof Error
      ? err.message
      : `Unable to fetch ${contextLabel} right now.`;

  let friendlyMessage = rawMessage;
  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: { message?: string; status?: string; code?: number };
    };
    if (
      parsed?.error?.status === 'RESOURCE_EXHAUSTED' ||
      parsed?.error?.code === 429
    ) {
      friendlyMessage = `Gemini API quota limit reached for ${contextLabel}. Upgrading to a billing-enabled API key in Settings > Secrets increases your quota.`;
    } else if (
      parsed?.error?.status === 'PERMISSION_DENIED' ||
      parsed?.error?.code === 403 ||
      parsed?.error?.status === 'API_KEY_INVALID'
    ) {
      friendlyMessage =
        'Gemini API key permission error. Please check your API key in Settings > Secrets.';
    } else if (parsed?.error?.message) {
      friendlyMessage = parsed.error.message;
    }
  } catch {
    if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
      friendlyMessage = `Gemini API quota limit reached for ${contextLabel}. Upgrading to a billing-enabled API key in Settings > Secrets increases your quota.`;
    }
  }

  const status =
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
      ? 403
      : rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')
      ? 429
      : 500;

  return { status, message: friendlyMessage };
}

function buildSearchPrompt(
  subject: string,
  subjectType: 'market' | 'apartment',
  topic: SearchIntelTopic,
  microMarketName?: string,
  customQuery?: string
): string {
  const areaLabel =
    subjectType === 'apartment' && microMarketName
      ? `${subject} (${microMarketName}, Bengaluru)`
      : `${subject}, Bengaluru`;

  const formatRule =
    'Respond in concise Markdown bullets (4–5 short bullets max, 1–2 sentences each). Highlight concrete recent facts, dates, or figures where reported.';

  if (topic === 'custom' && customQuery) {
    return `You are a Bengaluru real estate and civic livability researcher. Answer this buyer question for ${areaLabel} using up-to-date Google Search results: "${customQuery}". ${formatRule}`;
  }

  switch (topic) {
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

function extractGroundedWebSources(response: unknown): {
  sources: GroundedWebSource[];
  searchQueries: string[];
} {
  const res = response as {
    candidates?: Array<{
      groundingMetadata?: {
        webSearchQueries?: string[];
        groundingChunks?: Array<{
          web?: {
            uri?: string;
            title?: string;
          };
        }>;
      };
    }>;
  };

  const meta = res.candidates?.[0]?.groundingMetadata;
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
    sources.push({
      title: (chunk.web?.title || domain || 'Web Source').trim(),
      uri,
      domain,
    });
  }

  return { sources: sources.slice(0, 8), searchQueries };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildGroundingPrompt(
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

function extractGroundedPlaces(response: unknown): GroundedPlaceLink[] {
  const res = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          maps?: {
            uri?: string;
            title?: string;
            placeId?: string;
            placeAnswerSources?: {
              reviewSnippets?: Array<{
                content?: string;
                text?: string;
                reviewUri?: string;
                uri?: string;
              }>;
            };
          };
        }>;
      };
    }>;
  };

  const chunks = res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const places: GroundedPlaceLink[] = [];

  for (const chunk of chunks) {
    const maps = chunk?.maps;
    if (!maps?.uri) continue;
    const key = maps.uri;
    if (seen.has(key)) continue;
    seen.add(key);

    const snippetsRaw = maps.placeAnswerSources?.reviewSnippets ?? [];
    const reviewSnippets = snippetsRaw
      .map((s) => ({
        text: (s.content || s.text || '').trim(),
        uri: s.reviewUri || s.uri,
      }))
      .filter((s) => s.text.length > 0);

    places.push({
      title: (maps.title || 'View on Google Maps').trim(),
      uri: maps.uri,
      placeId: maps.placeId,
      reviewSnippets,
    });
  }

  return places;
}

function extractMapPins(
  text: string,
  category: GroundingCategory,
  places: GroundedPlaceLink[]
): ParsedMapPin[] {
  const pins: ParsedMapPin[] = [];
  const coordRegex = /\[\s*(12\.\d+|13\.\d+)\s*,\s*(77\.\d+)\s*\]/;
  const lines = text.split('\n');

  for (const rawLine of lines) {
    const match = rawLine.match(coordRegex);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < 12.7 ||
      lat > 13.25 ||
      lng < 77.35 ||
      lng > 77.85
    ) {
      continue;
    }

    const cleanedLine = rawLine
      .replace(/^[\s*\-\d.)]+/, '')
      .replace(coordRegex, '')
      .replace(/\*\*/g, '')
      .trim();

    if (!cleanedLine) continue;

    const splitIdx = cleanedLine.search(/[:–—-]\s/);
    const name = (splitIdx > 1 ? cleanedLine.slice(0, splitIdx) : cleanedLine)
      .trim()
      .slice(0, 80);
    const detail = (splitIdx > 1 ? cleanedLine.slice(splitIdx + 1) : '')
      .replace(/^[\s:–—-]+/, '')
      .trim()
      .slice(0, 180);

    if (name.length < 2) continue;

    const lowerName = name.toLowerCase();
    const matchedPlace = places.find(
      (p) =>
        p.title.toLowerCase().includes(lowerName) ||
        lowerName.includes(p.title.toLowerCase())
    );

    if (
      !pins.some(
        (existing) =>
          Math.abs(existing.lat - lat) < 0.0005 &&
          Math.abs(existing.lng - lng) < 0.0005
      )
    ) {
      pins.push({
        name,
        category,
        lat,
        lng,
        detail,
        uri: matchedPlace?.uri,
      });
    }
  }

  return pins.slice(0, 8);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Google Maps Grounding API via Gemini 4 Hydrogen
  app.post('/api/maps/grounding', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        locationName?: unknown;
        lat?: unknown;
        lng?: unknown;
        category?: unknown;
        customQuery?: unknown;
      };

      const locationName =
        typeof body.locationName === 'string'
          ? body.locationName.trim().slice(0, 120)
          : '';
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      const category =
        typeof body.category === 'string' &&
        VALID_CATEGORIES.has(body.category as GroundingCategory)
          ? (body.category as GroundingCategory)
          : 'overview';
      const customQuery =
        typeof body.customQuery === 'string'
          ? body.customQuery.trim().slice(0, 280)
          : undefined;

      if (!locationName) {
        return res.status(400).json({ error: 'locationName is required.' });
      }
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < 12.6 ||
        lat > 13.3 ||
        lng < 77.2 ||
        lng > 77.9
      ) {
        return res
          .status(400)
          .json({ error: 'Coordinates must fall within Bengaluru metro bounds.' });
      }
      if (category === 'custom' && (!customQuery || customQuery.length < 3)) {
        return res
          .status(400)
          .json({ error: 'Please enter a question of at least 3 characters.' });
      }

      const forceRefresh = Boolean((body as { forceRefresh?: unknown }).forceRefresh);
      const cacheKey = `maps::${category}::${locationName.toLowerCase()}::${lat.toFixed(3)},${lng.toFixed(3)}::${(customQuery ?? '').toLowerCase()}`;

      if (!forceRefresh) {
        const cached = getCachedGrounding(cacheKey);
        if (cached) return res.json(cached);
      }

      const ai = getGeminiClient();
      const prompt = buildGroundingPrompt(locationName, category, customQuery);

      let pending = inFlightRequests.get(cacheKey);
      if (!pending || forceRefresh) {
        pending = (async () => {
          const response = await generateGroundedWithFallback(ai, {
            contents: prompt,
            tools: [{ googleMaps: {} }],
            toolConfig: {
              retrievalConfig: {
                latLng: {
                  latitude: lat,
                  longitude: lng,
                },
              },
            },
          });

          const summary = (response.text ?? '').trim();
          const places = extractGroundedPlaces(response);
          const mapPins = extractMapPins(summary, category, places);

          const payload = {
            locationName,
            category,
            summary,
            places,
            mapPins,
          };
          setCachedGrounding(cacheKey, payload);
          return payload;
        })().finally(() => {
          inFlightRequests.delete(cacheKey);
        });
        inFlightRequests.set(cacheKey, pending);
      }

      const payload = await pending;
      return res.json(payload);
    } catch (err: unknown) {
      const { status, message } = formatGeminiError(err, 'live Maps grounding');
      if (status === 429 || status === 403) {
        console.warn(`[FlatScout] Maps grounding (${status}): ${message}`);
      } else {
        console.error('Maps grounding route error:', err);
      }
      return res.status(status).json({ error: message });
    }
  });

  // Google Search Grounding API (kept strictly separate from googleMaps)
  app.post('/api/search/grounding', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        subject?: unknown;
        subjectType?: unknown;
        microMarketName?: unknown;
        topic?: unknown;
        customQuery?: unknown;
        forceRefresh?: unknown;
      };

      const subject =
        typeof body.subject === 'string' ? body.subject.trim().slice(0, 120) : '';
      const subjectType: 'market' | 'apartment' =
        body.subjectType === 'apartment' ? 'apartment' : 'market';
      const microMarketName =
        typeof body.microMarketName === 'string'
          ? body.microMarketName.trim().slice(0, 80)
          : undefined;
      const topic =
        typeof body.topic === 'string' &&
        VALID_SEARCH_TOPICS.has(body.topic as SearchIntelTopic)
          ? (body.topic as SearchIntelTopic)
          : 'latest-news';
      const customQuery =
        typeof body.customQuery === 'string'
          ? body.customQuery.trim().slice(0, 280)
          : undefined;
      const forceRefresh = Boolean(body.forceRefresh);

      if (!subject) {
        return res.status(400).json({ error: 'subject is required.' });
      }
      if (topic === 'custom' && (!customQuery || customQuery.length < 3)) {
        return res
          .status(400)
          .json({ error: 'Please enter a search question of at least 3 characters.' });
      }

      const cacheKey = `search::${topic}::${subjectType}::${subject.toLowerCase()}::${(microMarketName ?? '').toLowerCase()}::${(customQuery ?? '').toLowerCase()}`;

      if (!forceRefresh) {
        const cached = getCachedGrounding(cacheKey);
        if (cached) return res.json(cached);
      }

      const ai = getGeminiClient();
      const prompt = buildSearchPrompt(
        subject,
        subjectType,
        topic,
        microMarketName,
        customQuery
      );

      let pending = inFlightRequests.get(cacheKey);
      if (!pending || forceRefresh) {
        pending = (async () => {
          const response = await generateGroundedWithFallback(ai, {
            contents: prompt,
            tools: [{ googleSearch: {} }],
          });

          const summary = (response.text ?? '').trim();
          const { sources, searchQueries } = extractGroundedWebSources(response);

          const payload = {
            subject,
            topic,
            summary,
            sources,
            searchQueries,
            fetchedAt: new Date().toISOString(),
          };
          setCachedGrounding(cacheKey, payload);
          return payload;
        })().finally(() => {
          inFlightRequests.delete(cacheKey);
        });
        inFlightRequests.set(cacheKey, pending);
      }

      const payload = await pending;
      return res.json(payload);
    } catch (err: unknown) {
      const { status, message } = formatGeminiError(err, 'live Search grounding');
      if (status === 429 || status === 403) {
        console.warn(`[FlatScout] Search grounding (${status}): ${message}`);
      } else {
        console.error('Search grounding route error:', err);
      }
      return res.status(status).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FlatScout server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
