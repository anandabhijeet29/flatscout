import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

/**
 * Browser Supabase client. Only the public anon key belongs here: every table
 * is protected by row-level security (see supabase/migrations). The
 * service_role key must never reach the browser.
 *
 * When the env vars are missing (e.g. a preview deploy without them) the
 * client is null and the app runs in signed-out preview mode instead of
 * crashing.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient<Database> | null =
  url && anonKey
    ? createClient<Database>(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          // Picks up the session from the emailed sign-in link's redirect.
          detectSessionInUrl: true,
        },
      })
    : null;

export const isSupabaseConfigured = supabase !== null;
