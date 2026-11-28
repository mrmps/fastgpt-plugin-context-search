import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import plugin from './index';

const fetchMock = vi.fn<typeof fetch>();
const apiKey = "test-'key-\\backslash";
const hit = {
  title: 'PostgreSQL CREATE INDEX',
  url: 'https://www.postgresql.org/docs/current/sql-createindex.html',
  description: 'Search description',
  highlights: { code: 'SUCCESS', highlights: ['  Relevant passage  ', '', 'Second passage'] }
};

function run(input: unknown = { query: 'PostgreSQL CREATE INDEX' }, secrets: unknown = { apiKey }) {
  return plugin.getToolHandler().handler(input, {
    secrets,
    systemVar: {},
    invoke: {} as never,
    streamResponse: vi.fn()
  });
}

function safeFailure(error: unknown) {
  expect(error).toBeInstanceOf(Error);
  const err = error as Error;
  for (const value of [apiKey, JSON.stringify(apiKey).slice(1, -1)]) {
    expect(err.message).not.toContain(value);
    expect(err.stack).not.toContain(value);
  }
  expect(err.cause).toBeUndefined();
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Context.dev Search native SDK tool', () => {
  it('registers a distinct optional tool and bilingual secret API key', () => {
    expect(plugin.getUserToolManifest().pluginId).toBe('contextSearch');
    expect(plugin.getUserToolManifest().name.en).toBe('Context.dev Search');
    expect(plugin.getSecretSchema().toJSONSchema().properties?.apiKey).toMatchObject({
      isSecret: true, 'x-i18n': { title: { en: 'Context.dev API Key', 'zh-CN': 'Context.dev API 密钥' } }
    });
    const schema = plugin.getToolHandler().inputSchema.toJSONSchema();
    expect(Object.keys(schema.properties ?? {})).toEqual(['query', 'resultCount']);
    expect(schema.properties?.resultCount).toMatchObject({ minimum: 1, maximum: 100 });
  });

  it('uses the fixed origin, native secret and query-relevant Highlights by default', async () => {
    fetchMock.mockResolvedValue(Response.json({ results: [hit] }));
    const query = 'PostgreSQL site:postgresql.org "CREATE INDEX"';
    await expect(run({ query }, { apiKey: `  ${apiKey}  ` })).resolves.toEqual({
      results: [{ title: hit.title, url: hit.url, description: hit.description,
        highlights: ['Relevant passage', 'Second passage'], highlightsStatus: 'SUCCESS' }],
      partial: false
    });
    expect(fetchMock).toHaveBeenCalledWith('https://api.context.dev/v1/web/search', expect.objectContaining({
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      signal: expect.any(AbortSignal), redirect: 'error'
    }));
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({
      query, numResults: 10, highlightsOptions: { enabled: true }
    });
  });

  it.each([1, 100])('maps resultCount=%s to the official result limit', async (resultCount) => {
    fetchMock.mockResolvedValue(Response.json({ results: [] }));
    await expect(run({ query: 'Docs', resultCount })).resolves.toEqual({ results: [], partial: false });
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string).numResults).toBe(resultCount);
  });

  it.each([
    {}, { query: '' }, { query: '  ' }, { query: 'x'.repeat(501) }, { query: 123 }, { query: { key: apiKey } },
    { query: 'docs', resultCount: 0 }, { query: 'docs', resultCount: 101 },
    { query: 'docs', resultCount: 1.5 }, { query: 'docs', resultCount: '3' },
    { query: 'docs', resultCount: null }
  ])('rejects malformed input before any request: %j', async (input) => {
    await expect(run(input)).rejects.toThrow('Invalid Context.dev search input');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([undefined, {}, { apiKey: '' }, { apiKey: '   ' }, { apiKey: { private: apiKey } }])(
    'rejects missing or malformed secrets safely: %j', async (secrets) => {
      try { await run({ query: 'docs' }, secrets ?? {}); throw new Error('Unexpected success'); }
      catch (error) { safeFailure(error); expect((error as Error).message).toContain('Context.dev API Key'); }
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each(['TIMEOUT', 'CONTENT_TOO_LARGE', 'WEBSITE_ACCESS_ERROR', 'WEBSITE_BLOCKED', 'WEBSITE_NOT_FOUND', 'ERROR', 'NOT_REQUESTED'])
  ('keeps descriptions distinct when Highlights status is %s', async (code) => {
    fetchMock.mockResolvedValue(Response.json({ results: [hit, { ...hit, highlights: { code, highlights: null, message: apiKey } }] }));
    const output = await run();
    expect(output.results).toHaveLength(2);
    expect(output.results[1]).toMatchObject({ description: hit.description, highlights: [], highlightsStatus: code });
    expect(JSON.stringify(output)).not.toContain(apiKey);
  });

  it('normalizes an unknown failure code without echoing provider diagnostics', async () => {
    fetchMock.mockResolvedValue(Response.json({ results: [{ ...hit, highlights: { code: apiKey, highlights: null } }] }));
    await expect(run()).resolves.toMatchObject({ results: [{ highlightsStatus: 'UNKNOWN', highlights: [], description: hit.description }] });
  });

  it.each([[], null])('keeps empty successful Highlights distinct from the description: %j', async (highlights) => {
    fetchMock.mockResolvedValue(Response.json({ results: [{ ...hit, highlights: { code: 'SUCCESS', highlights } }] }));
    await expect(run()).resolves.toMatchObject({ results: [{ highlights: [], description: hit.description }] });
  });

  it.each([{ results: [] }, { results: [hit] }])('preserves explicit partial metadata: %j', async ({ results }) => {
    fetchMock.mockResolvedValue(Response.json({ results, partial: true }));
    await expect(run()).resolves.toMatchObject({ partial: true });
  });

  it.each([
    {}, { results: null }, { results: {} }, { results: [null] }, { results: [], partial: 'true' },
    { results: [{ ...hit, title: {} }] }, { results: [{ ...hit, url: 'not a URL' }] },
    { results: [{ ...hit, url: 'file:///etc/passwd' }] },
    { results: [{ ...hit, url: 'https://user:password@example.com' }] },
    { results: [{ ...hit, highlights: { code: 'SUCCESS', highlights: [123] } }] }
  ])('rejects malformed provider data safely: %j', async (data) => {
    fetchMock.mockResolvedValue(Response.json(data));
    await expect(run()).rejects.toThrow('Context.dev Search returned an unexpected response format');
  });

  it.each([400, 401, 402, 403, 408, 413, 429, 500, 503])('keeps HTTP %s while dropping its body and causes', async (status) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: apiKey }), { status }));
    try { await run(); throw new Error('Unexpected success'); }
    catch (error) { safeFailure(error); expect((error as Error).message).toContain(`HTTP ${status}`); }
  });

  it('rejects oversized response bodies without retaining provider content', async () => {
    fetchMock.mockResolvedValue(new Response('x'.repeat(2 * 1024 * 1024 + 1)));
    await expect(run()).rejects.toThrow('Context.dev Search response is too large');
  });

  it('drops malformed JSON diagnostics', async () => {
    fetchMock.mockResolvedValue(new Response(`not JSON ${apiKey}`));
    try { await run(); throw new Error('Unexpected success'); }
    catch (error) { safeFailure(error); expect((error as Error).message).toContain('invalid JSON'); }
  });

  it('drops arbitrary transport messages and causal credentials', async () => {
    fetchMock.mockRejectedValue(new Error(JSON.stringify({ Authorization: apiKey }), { cause: new Error(apiKey) }));
    try { await run(); throw new Error('Unexpected success'); }
    catch (error) { safeFailure(error); expect((error as Error).message).toContain('Unable to connect'); }
  });

  it.each(['TimeoutError', 'AbortError'])('normalizes a %s before headers', async (name) => {
    fetchMock.mockRejectedValue(new DOMException(apiKey, name));
    await expect(run()).rejects.toThrow('Context.dev Search request timed out');
  });

  it('keeps the deadline across response-body reading', async () => {
    fetchMock.mockResolvedValue(new Response(new ReadableStream({
      start(controller) { controller.error(new DOMException(apiKey, 'TimeoutError')); }
    })));
    await expect(run()).rejects.toThrow('Context.dev Search request timed out');
  });
});
