import z from 'zod';

import {
  highlightsStatusSchema,
  inputSchema,
  outputSchema,
  secretSchema,
  sourceURLSchema
} from './schemas';

const SEARCH_URL = 'https://api.context.dev/v1/web/search';
const TIMEOUT_MS = 30_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const HTTP_ERRORS: Record<number, string> = {
  400: 'Invalid request. Check the search query and result count.',
  401: 'Authentication failed. Check your Context.dev API Key.',
  402: 'Insufficient credits. Check your Context.dev account.',
  403: 'Access denied. Check your Context.dev account permissions.',
  408: 'The service timed out. Please try again later.',
  413: 'The request is too large. Shorten the search query.',
  429: 'Rate limit exceeded. Please wait before trying again.'
};

const responseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      url: sourceURLSchema,
      description: z.string(),
      highlights: z.object({
        code: z.string(),
        highlights: z.array(z.string()).nullable()
      })
    })
  ),
  partial: z.boolean().default(false)
});

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

async function readJSON(response: Response): Promise<unknown> {
  if (!response.body) {
    throw new SyntaxError();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => {});
        throw new RangeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

export async function search(input: unknown, secrets: unknown): Promise<z.output<typeof outputSchema>> {
  // The native runtime dispatches handlers directly, without parsing the declared schemas.
  const params = inputSchema.safeParse(input);
  if (!params.success) {
    throw new Error(
      'Invalid Context.dev search input. Supply a query up to 500 characters and a result count from 1 to 100.'
    );
  }
  const key = secretSchema.safeParse(secrets ?? {});
  if (!key.success) {
    throw new Error('A non-empty Context.dev API Key is required.');
  }

  let response: Response;
  try {
    response = await fetch(SEARCH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key.data.apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        query: params.data.query,
        numResults: params.data.resultCount,
        highlightsOptions: { enabled: true }
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error'
    });
  } catch (error) {
    if (isTimeout(error)) {
      throw new Error('Context.dev Search request timed out after 30 seconds. Please try again later.');
    }
    throw new Error('Unable to connect to Context.dev Search. Please try again later.');
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`Context.dev Search (HTTP ${response.status}): ${
      HTTP_ERRORS[response.status] ?? 'The service could not complete the request. Please try again later.'
    }`);
  }
  let data: unknown;
  try {
    data = await readJSON(response);
  } catch (error) {
    if (isTimeout(error)) {
      throw new Error('Context.dev Search request timed out after 30 seconds. Please try again later.');
    }
    if (error instanceof RangeError) {
      throw new Error('Context.dev Search response is too large. Please request fewer results.');
    }
    throw new Error('Context.dev Search returned invalid JSON. Please try again later.');
  }
  const parsed = responseSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error('Context.dev Search returned an unexpected response format. Please try again later.');
  }
  return {
    results: parsed.data.results.map((result) => {
      const status = highlightsStatusSchema.safeParse(result.highlights.code);
      return {
        title: result.title,
        url: result.url,
        description: result.description,
        highlightsStatus: status.success ? status.data : 'UNKNOWN',
        highlights: result.highlights.code === 'SUCCESS'
          ? (result.highlights.highlights ?? []).map((passage) => passage.trim()).filter(Boolean)
          : []
      };
    }),
    partial: parsed.data.partial
  };
}
