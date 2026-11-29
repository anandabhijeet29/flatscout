import { invokeFunction } from './functions';

export type SearchIntelTopic =
  | 'latest-news'
  | 'water-civic'
  | 'infra-metro'
  | 'price-pulse'
  | 'society-check'
  | 'custom';

export interface GroundedWebSource {
  title: string;
  uri: string;
  domain: string;
}

export interface SearchGroundingResponse {
  subject: string;
  topic: SearchIntelTopic;
  summary: string;
  sources: GroundedWebSource[];
  searchQueries: string[];
  fetchedAt?: string;
}

const searchCache = new Map<string, SearchGroundingResponse>();
const searchInFlight = new Map<string, Promise<SearchGroundingResponse>>();

function buildSearchCacheKey(params: {
  subject: string;
  subjectType: 'market' | 'apartment';
  topic: SearchIntelTopic;
  customQuery?: string;
}): string {
  return params.topic === 'custom'
    ? `custom::${params.subject}::${params.customQuery?.toLowerCase() ?? ''}`
    : `${params.topic}::${params.subjectType}::${params.subject}`;
}

export function getCachedSearchGrounding(params: {
  subject: string;
  subjectType: 'market' | 'apartment';
  topic: SearchIntelTopic;
  customQuery?: string;
}): SearchGroundingResponse | null {
  return searchCache.get(buildSearchCacheKey(params)) ?? null;
}

export async function fetchSearchGrounding(params: {
  subject: string;
  subjectType: 'market' | 'apartment';
  microMarketName?: string;
  topic: SearchIntelTopic;
  customQuery?: string;
  forceRefresh?: boolean;
}): Promise<SearchGroundingResponse> {
  const cacheKey = buildSearchCacheKey(params);

  if (!params.forceRefresh && searchCache.has(cacheKey)) {
    return searchCache.get(cacheKey)!;
  }

  if (!params.forceRefresh && searchInFlight.has(cacheKey)) {
    return searchInFlight.get(cacheKey)!;
  }

  const reqPromise = (async () => {
    // Supabase Edge Function: supabase/functions/search-grounding
    const payload = await invokeFunction<SearchGroundingResponse>('search-grounding', {
      subject: params.subject,
      subjectType: params.subjectType,
      microMarketName: params.microMarketName,
      topic: params.topic,
      customQuery: params.customQuery,
      forceRefresh: Boolean(params.forceRefresh),
    });

    searchCache.set(cacheKey, payload);
    return payload;
  })().finally(() => {
    searchInFlight.delete(cacheKey);
  });

  searchInFlight.set(cacheKey, reqPromise);
  return reqPromise;
}
