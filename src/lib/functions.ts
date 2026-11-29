import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';

/**
 * Calls a Supabase Edge Function as the signed-in user. supabase-js attaches
 * the session's access token, which the function checks before spending
 * Gemini quota. Errors carry the function's own `{ error }` message.
 */
export async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) {
    throw new Error("Live intelligence needs Supabase, which isn't configured here.");
  }
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    throw new Error('Sign in to use live Google Maps and Search intelligence.');
  }

  const { data, error } = await supabase.functions.invoke<T>(name, { body });
  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) {
      const payload = (await error.context.json().catch(() => null)) as { error?: string } | null;
      if (payload?.error) message = payload.error;
    }
    throw new Error(message);
  }
  return data as T;
}
