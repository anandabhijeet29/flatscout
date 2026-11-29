import { invokeFunction } from './functions';

export type GroundingCategory =
  | 'overview'
  | 'transit'
  | 'hospitals'
  | 'schools'
  | 'parks'
  | 'custom';

export interface GroundedReviewSnippet {
  text: string;
  uri?: string;
}

export interface GroundedPlaceLink {
  title: string;
  uri: string;
  placeId?: string;
  reviewSnippets: GroundedReviewSnippet[];
}

export interface GroundedMapPin {
  name: string;
  category: GroundingCategory;
  lat: number;
  lng: number;
  detail: string;
  uri?: string;
}

export interface MapsGroundingResponse {
  locationName: string;
  category: GroundingCategory;
  summary: string;
  places: GroundedPlaceLink[];
  mapPins: GroundedMapPin[];
}

const groundingCache = new Map<string, MapsGroundingResponse>();
const groundingInFlight = new Map<string, Promise<MapsGroundingResponse>>();

function buildMapsCacheKey(params: {
  locationName: string;
  lat: number;
  lng: number;
  category: GroundingCategory;
  customQuery?: string;
}): string {
  return params.category === 'custom'
    ? `custom::${params.locationName}::${params.customQuery?.toLowerCase() ?? ''}`
    : `${params.category}::${params.locationName}::${params.lat.toFixed(3)},${params.lng.toFixed(3)}`;
}

export function getCachedMapsGrounding(params: {
  locationName: string;
  lat: number;
  lng: number;
  category: GroundingCategory;
  customQuery?: string;
}): MapsGroundingResponse | null {
  return groundingCache.get(buildMapsCacheKey(params)) ?? null;
}

export async function fetchMapsGrounding(params: {
  locationName: string;
  lat: number;
  lng: number;
  category: GroundingCategory;
  customQuery?: string;
  forceRefresh?: boolean;
}): Promise<MapsGroundingResponse> {
  const cacheKey = buildMapsCacheKey(params);

  if (!params.forceRefresh && groundingCache.has(cacheKey)) {
    return groundingCache.get(cacheKey)!;
  }

  if (!params.forceRefresh && groundingInFlight.has(cacheKey)) {
    return groundingInFlight.get(cacheKey)!;
  }

  const reqPromise = (async () => {
    // Supabase Edge Function: supabase/functions/maps-grounding
    const payload = await invokeFunction<MapsGroundingResponse>('maps-grounding', {
      locationName: params.locationName,
      lat: params.lat,
      lng: params.lng,
      category: params.category,
      customQuery: params.customQuery,
      forceRefresh: Boolean(params.forceRefresh),
    });

    groundingCache.set(cacheKey, payload);
    return payload;
  })().finally(() => {
    groundingInFlight.delete(cacheKey);
  });

  groundingInFlight.set(cacheKey, reqPromise);
  return reqPromise;
}
