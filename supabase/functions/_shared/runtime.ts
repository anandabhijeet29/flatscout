// Deno-only helpers for the grounding Edge Functions: CORS, auth, the Gemini
// call with model fallback, and a best-effort in-memory cache.
import { GoogleGenAI, ThinkingLevel } from 'npm:@google/genai@3.6.1';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { DEFAULT_GEMINI_MODELS, isQuotaError, isTransientError, RequestError } from './grounding.ts';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/**
 * Gemini calls cost money, so only signed-in users may make them. The
 * platform already verifies the JWT, but the anon key is a valid JWT too;
 * this checks there is a real user session behind it.
 */
export async function requireUser(req: Request): Promise<void> {
  const authHeader = req.headers.get('Authorization') ?? '';
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  );
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new RequestError(401, 'Sign in to use live Google Maps and Search intelligence.');
  }
}

export function geminiClient(): GoogleGenAI {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) {
    throw new RequestError(
      503,
      'GEMINI_API_KEY is not configured for Edge Functions (supabase/functions/.env locally, `supabase secrets set` when hosted).'
    );
  }
  return new GoogleGenAI({ apiKey });
}

function geminiModels(): string[] {
  const fromEnv = (Deno.env.get('GEMINI_MODELS') ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return fromEnv.length > 0 ? fromEnv : DEFAULT_GEMINI_MODELS;
}

/**
 * Tries each model in order (the first with low thinking). On quota errors
 * it moves straight to the next model; transient errors get one retry.
 */
export async function generateGroundedWithFallback(
  ai: GoogleGenAI,
  params: { contents: string; tools: Array<Record<string, unknown>>; toolConfig?: Record<string, unknown> }
) {
  let lastError: unknown;
  const models = geminiModels();
  for (let i = 0; i < models.length; i++) {
    const config: Record<string, unknown> = { tools: params.tools };
    if (params.toolConfig) config.toolConfig = params.toolConfig;
    if (i === 0) config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };

    for (let retry = 0; retry < 2; retry++) {
      try {
        return await ai.models.generateContent({ model: models[i], contents: params.contents, config });
      } catch (err) {
        lastError = err;
        if (isQuotaError(err)) break;
        if (isTransientError(err) && retry === 0) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        throw err;
      }
    }
  }
  throw lastError;
}

// Best effort: lives only as long as this function instance stays warm.
const CACHE_TTL_MS = 15 * 60 * 1000;
const cache = new Map<string, { expiresAt: number; payload: unknown }>();

export function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.payload as T;
}

export function setCached(key: string, payload: unknown): void {
  if (cache.size > 120) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
}
