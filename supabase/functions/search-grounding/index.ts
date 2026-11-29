// POST /functions/v1/search-grounding
// Gemini + Google Search grounding for area or society briefings. Signed-in only.
import {
  buildSearchPrompt,
  extractGroundedWebSources,
  formatGeminiError,
  parseSearchRequest,
  searchCacheKey,
} from '../_shared/grounding.ts';
import {
  corsHeaders,
  generateGroundedWithFallback,
  geminiClient,
  getCached,
  json,
  requireUser,
  setCached,
} from '../_shared/runtime.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);

  try {
    await requireUser(req);
    const r = parseSearchRequest(await req.json().catch(() => ({})));
    const key = searchCacheKey(r);
    if (!r.forceRefresh) {
      const cached = getCached(key);
      if (cached) return json(cached);
    }

    // Google Search grounding is kept separate from Google Maps grounding.
    const response = await generateGroundedWithFallback(geminiClient(), {
      contents: buildSearchPrompt(r),
      tools: [{ googleSearch: {} }],
    });

    const { sources, searchQueries } = extractGroundedWebSources(response);
    const payload = {
      subject: r.subject,
      topic: r.topic,
      summary: (response.text ?? '').trim(),
      sources,
      searchQueries,
      fetchedAt: new Date().toISOString(),
    };
    setCached(key, payload);
    return json(payload);
  } catch (err) {
    const { status, message } = formatGeminiError(err, 'live Search grounding');
    // Server-side only: Google's raw error names the model and quota metric.
    if (status >= 500) console.error('search-grounding error:', err);
    else if (status === 429 || status === 403) console.warn(`search-grounding ${status}:`, String(err));
    return json({ error: message }, status);
  }
});
