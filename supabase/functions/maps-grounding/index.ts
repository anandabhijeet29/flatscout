// POST /functions/v1/maps-grounding
// Gemini + Google Maps grounding for places near a location. Signed-in only.
import {
  buildGroundingPrompt,
  extractGroundedPlaces,
  extractMapPins,
  formatGeminiError,
  mapsCacheKey,
  parseMapsRequest,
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
    const r = parseMapsRequest(await req.json().catch(() => ({})));
    const key = mapsCacheKey(r);
    if (!r.forceRefresh) {
      const cached = getCached(key);
      if (cached) return json(cached);
    }

    const response = await generateGroundedWithFallback(geminiClient(), {
      contents: buildGroundingPrompt(r.locationName, r.category, r.customQuery),
      tools: [{ googleMaps: {} }],
      toolConfig: { retrievalConfig: { latLng: { latitude: r.lat, longitude: r.lng } } },
    });

    const summary = (response.text ?? '').trim();
    const places = extractGroundedPlaces(response);
    const payload = {
      locationName: r.locationName,
      category: r.category,
      summary,
      places,
      mapPins: extractMapPins(summary, r.category, places),
    };
    setCached(key, payload);
    return json(payload);
  } catch (err) {
    const { status, message } = formatGeminiError(err, 'live Maps grounding');
    // Server-side only: Google's raw error names the model and quota metric.
    if (status >= 500) console.error('maps-grounding error:', err);
    else if (status === 429 || status === 403) console.warn(`maps-grounding ${status}:`, String(err));
    return json({ error: message }, status);
  }
});
