import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { BENGALURU_MICRO_MARKETS } from '../data/bengaluruData';
import { MicroMarket } from '../types/flatscout';
import { loadMicroMarkets } from './data';
import { isSupabaseConfigured } from './supabase';

/*
 * Micro-markets are loaded from Supabase (public read access) and shared
 * through context. The bundled array in src/data/bengaluruData.ts is only a
 * fallback: it renders until the database responds, and it is all a deploy
 * without Supabase configured (e.g. a Vercel preview) ever shows. The local
 * seed was generated from that same array, so the two match today; once the
 * data pipeline writes sourced values, the database is the one to trust.
 */
const MarketsContext = createContext<MicroMarket[]>(BENGALURU_MICRO_MARKETS);

export function MicroMarketsProvider({ children }: { children: ReactNode }) {
  const [markets, setMarkets] = useState<MicroMarket[]>(BENGALURU_MICRO_MARKETS);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    loadMicroMarkets()
      .then((loaded) => {
        // An empty table would leave the map blank; keep the fallback instead.
        if (!cancelled && loaded.length > 0) setMarkets(loaded);
      })
      .catch(() => {
        // Already logged by the data layer; the bundled markets stay on screen.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <MarketsContext.Provider value={markets}>{children}</MarketsContext.Provider>;
}

export function useMicroMarkets(): MicroMarket[] {
  return useContext(MarketsContext);
}
