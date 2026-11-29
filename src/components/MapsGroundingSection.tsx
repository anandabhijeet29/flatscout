import React, { useEffect, useState } from 'react';
import { ExternalLink, MapPin, RefreshCw, Search } from 'lucide-react';
import {
  fetchMapsGrounding,
  getCachedMapsGrounding,
  GroundedMapPin,
  GroundingCategory,
  MapsGroundingResponse,
} from '../lib/mapsGrounding';

interface MapsGroundingSectionProps {
  locationName: string;
  lat: number;
  lng: number;
  onPinsLoaded: (pins: GroundedMapPin[], sourceLabel: string) => void;
}

const CATEGORIES: { id: Exclude<GroundingCategory, 'custom'>; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'transit', label: 'Transit' },
  { id: 'hospitals', label: 'Hospitals' },
  { id: 'parks', label: 'Parks' },
  { id: 'schools', label: 'Schools' },
];

const COORD_BRACKET_RE = /\s*\[\s*(?:12|13)\.\d+\s*,\s*77\.\d+\s*\]/g;

function renderInlineBold(text: string): React.ReactNode[] {
  const cleaned = text.replace(COORD_BRACKET_RE, '');
  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function GroundedMarkdown({ text }: { text: string }) {
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) return null;

  return (
    <div className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
          return (
            <div key={idx} className="pt-1 font-semibold text-slate-900">
              {renderInlineBold(trimmed.replace(/^#{2,3}\s+/, ''))}
            </div>
          );
        }
        if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="text-slate-400 select-none" aria-hidden="true">
                –
              </span>
              <span className="flex-1">{renderInlineBold(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(trimmed)}</p>;
      })}
    </div>
  );
}

export function MapsGroundingSection({
  locationName,
  lat,
  lng,
  onPinsLoaded,
}: MapsGroundingSectionProps) {
  const [category, setCategory] = useState<GroundingCategory>('overview');
  const [customQuery, setCustomQuery] = useState('');
  const [data, setData] = useState<MapsGroundingResponse | null>(() =>
    getCachedMapsGrounding({ locationName, lat, lng, category: 'overview' })
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runFetch = async (
    nextCategory: GroundingCategory,
    queryText?: string,
    forceRefresh = false
  ) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchMapsGrounding({
        locationName,
        lat,
        lng,
        category: nextCategory,
        customQuery: queryText,
        forceRefresh,
      });
      setData(result);
      onPinsLoaded(result.mapPins, `${locationName} · ${nextCategory}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load Google Maps data for this location.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Hydrate from cache when location changes; fetch on demand to conserve API quota
  useEffect(() => {
    setCategory('overview');
    setCustomQuery('');
    setError(null);
    setLoading(false);
    const cached = getCachedMapsGrounding({
      locationName,
      lat,
      lng,
      category: 'overview',
    });
    setData(cached);
    if (cached) {
      onPinsLoaded(cached.mapPins, `${locationName} · overview`);
    }
  }, [locationName, lat, lng, onPinsLoaded]);

  const handleCategoryClick = (nextCat: Exclude<GroundingCategory, 'custom'>) => {
    setCategory(nextCat);
    void runFetch(nextCat);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = customQuery.trim();
    if (q.length < 3) return;
    setCategory('custom');
    void runFetch('custom', q);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-slate-500">
          Verified nearby landmarks plotted on map around {locationName}
        </p>
        <button
          type="button"
          disabled={loading}
          onClick={() =>
            void runFetch(
              category,
              category === 'custom' ? customQuery.trim() : undefined,
              true
            )
          }
          title="Refresh Google Maps data"
          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Category Segmented Bar */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => handleCategoryClick(c.id)}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              category === c.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Custom Grounded Query */}
      <form onSubmit={handleCustomSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={customQuery}
            maxLength={280}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder="Ask Maps (e.g. nearest metro, clinics, lakes)..."
            className="w-full h-8 pl-8 pr-2.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
        </div>
        <button
          type="submit"
          disabled={loading || customQuery.trim().length < 3}
          className="h-8 px-3 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          Search
        </button>
      </form>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-2 py-2">
          <div className="h-3 w-3/4 bg-slate-100 rounded" />
          <div className="h-3 w-full bg-slate-100 rounded" />
          <div className="h-3 w-5/6 bg-slate-100 rounded" />
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="p-3 space-y-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md">
          <p className="leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={() =>
              void runFetch(
                category,
                category === 'custom' ? customQuery.trim() : undefined,
                true
              )
            }
            className="text-[11px] font-semibold text-amber-950 underline hover:no-underline"
          >
            Try again
          </button>
        </div>
      )}

      {/* Ready-to-fetch On-Demand State */}
      {!loading && !error && !data && (
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between gap-3">
          <span className="text-xs text-slate-600">
            Plot nearby transit, hospitals, parks &amp; schools around {locationName}.
          </span>
          <button
            type="button"
            onClick={() => void runFetch(category)}
            className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Load Places
          </button>
        </div>
      )}

      {/* Grounded Response + Mandatory Google Maps Source Links */}
      {!loading && !error && data && (
        <div className="space-y-3">
          {data.mapPins.length > 0 && (
            <div className="text-[11px] font-medium text-teal-800">
              {data.mapPins.length} verified nearby{' '}
              {data.mapPins.length === 1 ? 'landmark' : 'landmarks'} plotted on map
            </div>
          )}

          <GroundedMarkdown text={data.summary} />

          {data.places.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="text-[11px] font-semibold text-slate-700">
                Google Maps Sources ({data.places.length})
              </div>
              <ul className="divide-y divide-slate-100">
                {data.places.map((place, idx) => (
                  <li key={`${place.uri}-${idx}`} className="py-2 first:pt-0">
                    <a
                      href={place.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800 hover:text-teal-950 hover:underline"
                    >
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span>{place.title}</span>
                      <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                    </a>
                    {place.reviewSnippets.length > 0 && (
                      <div className="mt-1 pl-4 space-y-1">
                        {place.reviewSnippets.slice(0, 2).map((rev, rIdx) => (
                          <div
                            key={rIdx}
                            className="text-[11px] text-slate-500 leading-snug"
                          >
                            &ldquo;{rev.text}&rdquo;
                            {rev.uri && (
                              <>
                                {' '}
                                <a
                                  href={rev.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-teal-700 hover:underline"
                                >
                                  Review
                                </a>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
