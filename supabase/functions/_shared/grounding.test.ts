import { describe, expect, it } from 'vitest';
import {
  buildGroundingPrompt,
  buildSearchPrompt,
  extractGroundedPlaces,
  extractGroundedWebSources,
  extractMapPins,
  formatGeminiError,
  isTimeoutError,
  isTransientError,
  mapsCacheKey,
  parseMapsRequest,
  parseSearchRequest,
  RequestError,
} from './grounding';

describe('parseMapsRequest', () => {
  const valid = { locationName: ' Whitefield ', lat: 12.98, lng: 77.73, category: 'transit' };

  it('accepts and normalises a valid request', () => {
    expect(parseMapsRequest(valid)).toEqual({
      locationName: 'Whitefield',
      lat: 12.98,
      lng: 77.73,
      category: 'transit',
      customQuery: undefined,
      forceRefresh: false,
    });
  });

  it('defaults an unknown category to overview', () => {
    expect(parseMapsRequest({ ...valid, category: 'casinos' }).category).toBe('overview');
  });

  it.each([
    [{ ...valid, locationName: '' }, 'locationName is required.'],
    [{ ...valid, lat: 19.07 }, 'Coordinates must fall within Bengaluru metro bounds.'],
    [{ ...valid, lng: 'abc' }, 'Coordinates must fall within Bengaluru metro bounds.'],
    [{ ...valid, category: 'custom', customQuery: 'hi' }, 'Please enter a question of at least 3 characters.'],
  ])('rejects %j with 400', (body, message) => {
    let thrown: unknown;
    try {
      parseMapsRequest(body);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(RequestError);
    expect(thrown).toMatchObject({ status: 400, message });
  });

  it('treats a missing body as invalid rather than crashing', () => {
    expect(() => parseMapsRequest(null)).toThrow('locationName is required.');
  });

  it('caps long inputs', () => {
    const r = parseMapsRequest({ ...valid, locationName: 'x'.repeat(500) });
    expect(r.locationName).toHaveLength(120);
  });

  it('builds a cache key that ignores case and rounds coordinates', () => {
    const a = mapsCacheKey(parseMapsRequest({ ...valid, lat: 12.98012 }));
    const b = mapsCacheKey(parseMapsRequest({ ...valid, locationName: 'WHITEFIELD', lat: 12.98049 }));
    expect(a).toBe(b);
  });
});

describe('parseSearchRequest', () => {
  it('defaults subjectType and topic', () => {
    expect(parseSearchRequest({ subject: 'HSR Layout' })).toMatchObject({
      subject: 'HSR Layout',
      subjectType: 'market',
      topic: 'latest-news',
    });
  });

  it('requires a subject and a real custom question', () => {
    expect(() => parseSearchRequest({})).toThrow('subject is required.');
    expect(() => parseSearchRequest({ subject: 'HSR', topic: 'custom', customQuery: 'x' })).toThrow(
      'at least 3 characters'
    );
  });
});

describe('prompts', () => {
  it('asks for bracketed coordinates so pins can be extracted', () => {
    expect(buildGroundingPrompt('Whitefield', 'parks')).toContain('[12.9784, 77.6408]');
  });

  it('includes the custom question verbatim', () => {
    expect(buildGroundingPrompt('Whitefield', 'custom', 'quiet cafes?')).toContain('"quiet cafes?"');
  });

  it('labels an apartment with its micro-market', () => {
    const prompt = buildSearchPrompt(
      parseSearchRequest({
        subject: 'Test Tower',
        subjectType: 'apartment',
        microMarketName: 'Whitefield',
        topic: 'society-check',
      })
    );
    expect(prompt).toContain('Test Tower (Whitefield, Bengaluru)');
    expect(prompt).toContain('RERA/OC/Khata');
  });
});

describe('extractMapPins', () => {
  const places = [{ title: 'Cubbon Park', uri: 'https://maps.google.com/?cid=1', reviewSnippets: [] }];

  it('parses name, detail and coordinates from bullets', () => {
    const text = [
      '- **Cubbon Park** – 300-acre green lung, 10 min drive [12.9763, 77.5929]',
      '- Lalbagh: botanical garden [12.9507, 77.5848]',
      'No coordinates on this line',
    ].join('\n');
    expect(extractMapPins(text, 'parks', places)).toEqual([
      {
        name: 'Cubbon Park',
        category: 'parks',
        lat: 12.9763,
        lng: 77.5929,
        detail: '300-acre green lung, 10 min drive',
        uri: 'https://maps.google.com/?cid=1',
      },
      {
        name: 'Lalbagh',
        category: 'parks',
        lat: 12.9507,
        lng: 77.5848,
        detail: 'botanical garden',
        uri: undefined,
      },
    ]);
  });

  it('drops coordinates outside Bengaluru and near-duplicates', () => {
    const text = [
      '- Far away [13.9000, 77.5000]',
      '- Park A [12.9763, 77.5929]',
      '- Park A again [12.9764, 77.5930]',
    ].join('\n');
    expect(extractMapPins(text, 'parks', []).map((p) => p.name)).toEqual(['Park A']);
  });
});

describe('grounding metadata extraction', () => {
  it('dedupes web sources and derives domains', () => {
    const response = {
      candidates: [
        {
          groundingMetadata: {
            webSearchQueries: ['hsr layout water'],
            groundingChunks: [
              { web: { uri: 'https://www.thehindu.com/a', title: 'BWSSB update' } },
              { web: { uri: 'https://www.thehindu.com/a', title: 'dup' } },
              { web: { uri: 'https://example.org/b' } },
            ],
          },
        },
      ],
    };
    expect(extractGroundedWebSources(response)).toEqual({
      searchQueries: ['hsr layout water'],
      sources: [
        { title: 'BWSSB update', uri: 'https://www.thehindu.com/a', domain: 'thehindu.com' },
        { title: 'example.org', uri: 'https://example.org/b', domain: 'example.org' },
      ],
    });
  });

  it('extracts map places with review snippets', () => {
    const response = {
      candidates: [
        {
          groundingMetadata: {
            groundingChunks: [
              {
                maps: {
                  uri: 'https://maps.google.com/?cid=9',
                  title: 'Manipal Hospital',
                  placeAnswerSources: { reviewSnippets: [{ content: 'Good ER' }, { text: '' }] },
                },
              },
            ],
          },
        },
      ],
    };
    expect(extractGroundedPlaces(response)).toEqual([
      {
        title: 'Manipal Hospital',
        uri: 'https://maps.google.com/?cid=9',
        placeId: undefined,
        reviewSnippets: [{ text: 'Good ER', uri: undefined }],
      },
    ]);
  });

  it('strips the " - Google Maps" suffix from place titles', () => {
    const chunk = (title: string, cid: number) => ({ maps: { uri: `https://maps.google.com/?cid=${cid}`, title } });
    const response = {
      candidates: [
        {
          groundingMetadata: {
            groundingChunks: [chunk('Svastha Hospital - Google Maps', 1), chunk(' - Google Maps', 2), chunk('Google Maps Cafe', 3)],
          },
        },
      ],
    };
    expect(extractGroundedPlaces(response).map((p) => p.title)).toEqual([
      'Svastha Hospital',
      'View on Google Maps',
      'Google Maps Cafe',
    ]);
  });

  it('copes with an empty or malformed response', () => {
    expect(extractGroundedPlaces(undefined)).toEqual([]);
    expect(extractGroundedWebSources({})).toEqual({ sources: [], searchQueries: [] });
  });
});

describe('formatGeminiError', () => {
  it('passes request errors through with their status', () => {
    expect(formatGeminiError(new RequestError(401, 'Sign in'), 'x')).toEqual({
      status: 401,
      message: 'Sign in',
    });
  });

  it('maps quota and permission errors', () => {
    const quota = new Error(JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }));
    expect(formatGeminiError(quota, 'live Search grounding').status).toBe(429);
    const denied = new Error(JSON.stringify({ error: { code: 403, status: 'PERMISSION_DENIED' } }));
    expect(formatGeminiError(denied, 'x')).toMatchObject({ status: 403 });
  });

  it('falls back to 500 with the raw message', () => {
    expect(formatGeminiError(new Error('boom'), 'x')).toEqual({ status: 500, message: 'boom' });
  });

  it('turns our own time limit into a 504 with a retry hint', () => {
    const timeout = new DOMException('signal timed out', 'TimeoutError');
    expect(isTimeoutError(timeout)).toBe(true);
    expect(isTimeoutError(new Error('boom'))).toBe(false);
    expect(formatGeminiError(timeout, 'live Search grounding')).toEqual({
      status: 504,
      message: 'Gemini took too long to answer for live Search grounding. Try again in a minute.',
    });
  });

  it('turns model overload (503 UNAVAILABLE) into a 503 instead of leaking the raw error', () => {
    const overloaded = Object.assign(
      new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'),
      { status: 503 }
    );
    expect(isTransientError(overloaded)).toBe(true);
    expect(formatGeminiError(overloaded, 'live Maps grounding')).toEqual({
      status: 503,
      message: 'Gemini is overloaded right now, so live Maps grounding is unavailable. Try again in a minute.',
    });
  });
});
