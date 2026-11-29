import React, { useEffect, useState } from 'react';
import { ExternalLink, Globe, RefreshCw, Search } from 'lucide-react';
import {
  fetchSearchGrounding,
  getCachedSearchGrounding,
  SearchGroundingResponse,
  SearchIntelTopic,
} from '../lib/searchGrounding';

interface SearchIntelSectionProps {
  subject: string;
  subjectType: 'market' | 'apartment';
  microMarketName?: string;
}

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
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

function SearchMarkdown({ text }: { text: string }) {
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

export function SearchIntelSection({
  subject,
  subjectType,
  microMarketName,
}: SearchIntelSectionProps) {
  const topics: { id: Exclude<SearchIntelTopic, 'custom'>; label: string }[] =
    subjectType === 'apartment'
      ? [
          { id: 'society-check', label: 'RWA & RERA' },
          { id: 'latest-news', label: 'Area News' },
          { id: 'water-civic', label: 'Water & Civic' },
          { id: 'infra-metro', label: 'Metro & Infra' },
        ]
      : [
          { id: 'latest-news', label: 'Latest News' },
          { id: 'infra-metro', label: 'Metro & Infra' },
          { id: 'water-civic', label: 'Water & Civic' },
          { id: 'price-pulse', label: 'Price Pulse' },
        ];

  const defaultTopic = topics[0].id;

  const [topic, setTopic] = useState<SearchIntelTopic>(defaultTopic);
  const [customQuery, setCustomQuery] = useState('');
  const [data, setData] = useState<SearchGroundingResponse | null>(() =>
    getCachedSearchGrounding({ subject, subjectType, topic: defaultTopic })
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (
    nextTopic: SearchIntelTopic,
    queryText?: string,
    forceRefresh = false
  ) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchSearchGrounding({
        subject,
        subjectType,
        microMarketName,
        topic: nextTopic,
        customQuery: queryText,
        forceRefresh,
      });
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch Google Search intelligence right now.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Hydrate from cache when subject changes; fetch on demand to conserve API quota
  useEffect(() => {
    const initialTopic: SearchIntelTopic =
      subjectType === 'apartment' ? 'society-check' : 'latest-news';
    setTopic(initialTopic);
    setCustomQuery('');
    setError(null);
    setLoading(false);
    setData(
      getCachedSearchGrounding({
        subject,
        subjectType,
        topic: initialTopic,
      })
    );
  }, [subject, subjectType, microMarketName]);

  const handleTopicClick = (nextTopic: Exclude<SearchIntelTopic, 'custom'>) => {
    setTopic(nextTopic);
    void runSearch(nextTopic);
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = customQuery.trim();
    if (q.length < 3) return;
    setTopic('custom');
    void runSearch('custom', q);
  };

  const formattedUpdated = data?.fetchedAt
    ? new Date(data.fetchedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-slate-500">
          Latest Bengaluru news, Metro &amp; civic updates for {subject}
          {formattedUpdated ? (
            <span className="font-mono tabular-nums text-slate-500">
              {' '}· Updated {formattedUpdated}
            </span>
          ) : null}
        </p>
        <button
          type="button"
          disabled={loading}
          onClick={() =>
            void runSearch(
              topic,
              topic === 'custom' ? customQuery.trim() : undefined,
              true
            )
          }
          title="Fetch latest Google Search briefing"
          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Topic Segmented Filter */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
        {topics.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => handleTopicClick(t.id)}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              topic === t.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Custom Web Search Input */}
      <form onSubmit={handleCustomSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={customQuery}
            maxLength={280}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder={
              subjectType === 'apartment'
                ? 'Check RERA, water bills, maintenance...'
                : 'Search Cauvery Phase V, flooding, Metro...'
            }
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
          <div className="h-3 w-4/5 bg-slate-100 rounded" />
          <div className="h-3 w-full bg-slate-100 rounded" />
          <div className="h-3 w-2/3 bg-slate-100 rounded" />
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="p-3 space-y-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md">
          <p className="leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={() =>
              void runSearch(
                topic,
                topic === 'custom' ? customQuery.trim() : undefined,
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
            Pull live Google Search news &amp; infrastructure updates for {subject}.
          </span>
          <button
            type="button"
            onClick={() => void runSearch(topic)}
            className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Fetch Brief
          </button>
        </div>
      )}

      {/* Grounded Web Results + Verified Citations */}
      {!loading && !error && data && (
        <div className="space-y-3">
          <SearchMarkdown text={data.summary} />

          {data.sources.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-700">
                Web Sources ({data.sources.length})
              </div>
              <ul className="divide-y divide-slate-100">
                {data.sources.map((src, idx) => (
                  <li key={`${src.uri}-${idx}`} className="py-1.5 first:pt-0">
                    <a
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-start gap-1.5 text-xs font-medium text-teal-800 hover:text-teal-950 hover:underline leading-snug"
                    >
                      <Globe className="w-3 h-3 mt-0.5 shrink-0 text-slate-400" />
                      <span className="flex-1">{src.title}</span>
                      <ExternalLink className="w-3 h-3 mt-0.5 text-slate-400 shrink-0" />
                    </a>
                    {src.domain && (
                      <div className="pl-4.5 text-[10px] font-mono text-slate-500">
                        {src.domain}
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
