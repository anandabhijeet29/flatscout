import type { User } from '@supabase/supabase-js';
import { STARTER_APARTMENTS } from '../data/bengaluruData';
import {
  ApartmentFormInput,
  ApartmentStatus,
  LivabilityWeights,
  MarketVerdict,
  MicroMarket,
  MicroMarketNote,
  ReraProject,
  TrackedApartment,
} from '../types/flatscout';
import { describeDataError } from './domain';
import {
  APARTMENT_COLUMNS,
  apartmentToWrite,
  MICRO_MARKET_COLUMNS,
  PROJECT_COLUMNS,
  rowToApartment,
  rowToMarketNote,
  rowToMicroMarket,
  rowToProject,
  rowToWeights,
  weightsToWrite,
} from './mappers';
import { supabase } from './supabase';

/*
 * Data layer for the signed-in user. Row-level security on every table
 * guarantees a user only ever reads or writes their own rows, so queries
 * here never filter by user id for safety (only for upsert conflict keys).
 *
 * "Subscriptions" fetch once, then re-fetch whenever a mutation in this tab
 * invalidates them. (Live cross-tab updates via Supabase Realtime can come
 * later; they need the tables added to the realtime publication.)
 */

type Topic = 'apartments' | 'weights' | 'notes';
const listeners: Record<Topic, Set<() => void>> = {
  apartments: new Set(),
  weights: new Set(),
  notes: new Set(),
};

function invalidate(topic: Topic) {
  listeners[topic].forEach((reload) => reload());
}

function client() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }
  return supabase;
}

function fail(error: unknown, operation: string): never {
  const message = describeDataError(error, operation);
  console.error(message);
  throw new Error(message);
}

function subscribe<T>(
  topic: Topic,
  load: () => Promise<T>,
  onData: (value: T) => void,
  onError: (err: Error) => void
): () => void {
  let active = true;
  const reload = () => {
    load().then(
      (value) => active && onData(value),
      (err) => active && onError(err instanceof Error ? err : new Error(String(err)))
    );
  };
  listeners[topic].add(reload);
  reload();
  return () => {
    active = false;
    listeners[topic].delete(reload);
  };
}

// ---------------------------------------------------------------------------
// Micro-markets (public reference data, readable signed in or out)
// ---------------------------------------------------------------------------

/** Loads every micro-market, sorted by name. Rows with bad geometry are skipped. */
export async function loadMicroMarkets(): Promise<MicroMarket[]> {
  const { data, error } = await client()
    .from('micro_markets')
    .select(MICRO_MARKET_COLUMNS)
    .order('name');
  if (error) fail(error, 'load micro-markets');
  return (data ?? []).map(rowToMicroMarket).filter((m): m is MicroMarket => m !== null);
}

// ---------------------------------------------------------------------------
// RERA projects (signed-in only; RLS returns nothing to anonymous visitors)
// ---------------------------------------------------------------------------

/** Loads every imported RERA project that has coordinates, sorted by name. */
export async function loadProjects(): Promise<ReraProject[]> {
  const { data, error } = await client().from('projects').select(PROJECT_COLUMNS).order('name');
  if (error) fail(error, 'load RERA projects');
  return (data ?? []).map(rowToProject).filter((p): p is ReraProject => p !== null);
}

/**
 * Which micro-market contains this point, according to PostGIS (the same
 * ST_Covers check the database uses when saving). Null outside coverage.
 */
export async function microMarketAt(lat: number, lng: number): Promise<string | null> {
  const { data, error } = await client().rpc('micro_market_at', { p_lat: lat, p_lng: lng });
  if (error) fail(error, 'look up the micro-market');
  // Generated types say `string`, but the function returns null outside coverage.
  return (data as string | null) ?? null;
}

// ---------------------------------------------------------------------------
// Auth: passwordless email sign-in
// ---------------------------------------------------------------------------

/** Calls back with the current user now and on every sign-in/out. */
export function onAuthChange(callback: (user: User | null) => void): () => void {
  if (!supabase) {
    callback(null);
    return () => {};
  }
  // Fires INITIAL_SESSION immediately, then SIGNED_IN / SIGNED_OUT / TOKEN_REFRESHED.
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ?? null);
  });
  return () => data.subscription.unsubscribe();
}

/** Emails a one-time sign-in link that returns to this page. */
export async function sendSignInLink(email: string): Promise<void> {
  const { error } = await client().auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: window.location.origin, shouldCreateUser: true },
  });
  if (error) fail(error, 'send the sign-in link');
}

export async function signOutUser(): Promise<void> {
  const { error } = await client().auth.signOut();
  if (error) fail(error, 'sign out');
}

// ---------------------------------------------------------------------------
// Apartments
// ---------------------------------------------------------------------------

export function subscribeApartments(
  onData: (apartments: TrackedApartment[]) => void,
  onError: (err: Error) => void
) {
  return subscribe(
    'apartments',
    async () => {
      const { data, error } = await client()
        .from('apartments')
        .select(APARTMENT_COLUMNS)
        .order('updated_at', { ascending: false });
      if (error) fail(error, 'load apartments');
      return (data ?? []).map(rowToApartment);
    },
    onData,
    onError
  );
}

export async function createApartment(input: ApartmentFormInput): Promise<string> {
  const { data, error } = await client()
    .from('apartments')
    .insert(apartmentToWrite(input))
    .select('id')
    .single();
  if (error) fail(error, 'add the apartment');
  invalidate('apartments');
  return data.id;
}

/** Throws if no row changed: RLS silently skips rows you can't edit. */
function requireUpdated(rows: { id: string }[] | null, operation: string) {
  if (!rows || rows.length === 0) {
    fail(
      { message: 'it may be archived (archived flats can only be deleted) or no longer exist' },
      operation
    );
  }
}

export async function updateApartment(id: string, input: ApartmentFormInput): Promise<void> {
  const { data, error } = await client()
    .from('apartments')
    .update(apartmentToWrite(input))
    .eq('id', id)
    .select('id');
  if (error) fail(error, 'update the apartment');
  requireUpdated(data, 'update the apartment');
  invalidate('apartments');
}

export async function updateApartmentStatusAndNotes(
  id: string,
  status: ApartmentStatus,
  notes: string
): Promise<void> {
  const { data, error } = await client()
    .from('apartments')
    .update({ status, notes: notes.trim() })
    .eq('id', id)
    .select('id');
  if (error) fail(error, 'update the apartment');
  requireUpdated(data, 'update the apartment');
  invalidate('apartments');
}

export async function deleteApartment(id: string): Promise<void> {
  const { error } = await client().from('apartments').delete().eq('id', id);
  if (error) fail(error, 'delete the apartment');
  invalidate('apartments');
}

/** Adds the labelled sample flats to the signed-in user's tracker. */
export async function seedSampleApartments(): Promise<void> {
  const rows = STARTER_APARTMENTS.map((a) => apartmentToWrite(a));
  const { error } = await client().from('apartments').insert(rows);
  if (error) fail(error, 'load the sample apartments');
  invalidate('apartments');
}

// ---------------------------------------------------------------------------
// Livability weights
// ---------------------------------------------------------------------------

export function subscribeLivabilityWeights(
  onData: (weights: LivabilityWeights | null) => void,
  onError: (err: Error) => void
) {
  return subscribe(
    'weights',
    async () => {
      const { data, error } = await client().from('weight_profiles').select('*').maybeSingle();
      if (error) fail(error, 'load your weights');
      return data ? rowToWeights(data) : null;
    },
    onData,
    onError
  );
}

export async function saveLivabilityWeights(
  userId: string,
  weights: LivabilityWeights
): Promise<void> {
  const { error } = await client()
    .from('weight_profiles')
    .upsert({ user_id: userId, ...weightsToWrite(weights) }, { onConflict: 'user_id' });
  if (error) fail(error, 'save your weights');
  invalidate('weights');
}

// ---------------------------------------------------------------------------
// Market notes
// ---------------------------------------------------------------------------

export function subscribeMarketNotes(
  onData: (notesByMarket: Record<string, MicroMarketNote>) => void,
  onError: (err: Error) => void
) {
  return subscribe(
    'notes',
    async () => {
      const { data, error } = await client().from('market_notes').select('*');
      if (error) fail(error, 'load your market notes');
      return Object.fromEntries((data ?? []).map((row) => [row.market_id, rowToMarketNote(row)]));
    },
    onData,
    onError
  );
}

export async function saveMarketNote(
  userId: string,
  marketId: string,
  verdict: MarketVerdict,
  note: string
): Promise<void> {
  const { error } = await client()
    .from('market_notes')
    .upsert(
      { user_id: userId, market_id: marketId, verdict, note: note.trim() },
      { onConflict: 'user_id,market_id' }
    );
  if (error) fail(error, 'save your market note');
  invalidate('notes');
}
