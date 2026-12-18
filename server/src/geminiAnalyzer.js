import { GoogleGenAI } from '@google/genai';
import { acquireGeminiHttpSlot, deferGeminiRequests, withGeminiRequestLock } from './geminiRateLimiter.js';

const rating = () => ({
  type: 'object',
  properties: {
    score: { type: 'number' },
    observation: { type: 'string' },
  },
  required: ['score', 'observation'],
});

const photoSchema = {
  type: 'object',
  properties: {
    photoIndex: { type: 'integer' },
    safety: {
      type: 'object',
      properties: {
        safeToAnalyze: { type: 'boolean' },
        concern: { type: 'string' },
      },
      required: ['safeToAnalyze', 'concern'],
    },
    faceVisibility: rating(),
    lighting: rating(),
    expression: rating(),
    framing: rating(),
    background: rating(),
    clarity: { type: 'string' },
    resolution: { type: 'string' },
    reasons: { type: 'array', items: { type: 'string' } },
    strengths: { type: 'array', items: { type: 'string' } },
    weaknesses: { type: 'array', items: { type: 'string' } },
    suggestions: { type: 'array', items: { type: 'string' } },
  },
  required: ['photoIndex', 'safety', 'faceVisibility', 'lighting', 'expression', 'framing', 'background', 'clarity', 'resolution', 'reasons', 'strengths', 'weaknesses', 'suggestions'],
};

const responseSchema = {
  type: 'object',
  properties: {
    photos: { type: 'array', items: photoSchema },
  },
  required: ['photos'],
};

export class GeminiConfigurationError extends Error {
  constructor() {
    super('Gemini is not configured. Add GEMINI_API_KEY to server/.env and restart the API.');
    this.code = 'GEMINI_NOT_CONFIGURED';
    this.status = 503;
  }
}

function providerErrorBody(error) {
  let body;
  try {
    body = JSON.parse(error?.message || '');
  } catch {
    body = null;
  }
  return body;
}

function statusFromProviderError(error) {
  return Number(error?.status || providerErrorBody(error)?.error?.code || 0);
}

function hasExhaustedDailyQuota(error) {
  const body = providerErrorBody(error);
  const provider = body?.error || {};
  const details = `${provider.message || ''} ${JSON.stringify(provider.details || [])} ${JSON.stringify(provider.metadata || {})} ${body ? '' : error?.message || ''}`.toLowerCase();
  return /per[_ -]?day|perday|daily|requests.?per.?day|quota.*day|day.*quota/.test(details);
}

function providerErrorDetails(error, retryAfter = null) {
  const body = providerErrorBody(error);
  const provider = body?.error || {};
  return {
    status: statusFromProviderError(error) || provider.status || null,
    code: provider.code || provider.status || null,
    message: provider.message || error?.message || null,
    details: Array.isArray(provider.details) ? provider.details : [],
    retryAfter,
    dailyQuotaExhausted: hasExhaustedDailyQuota(error),
  };
}

export function shouldRetryGeminiError(error, attempt) {
  if (attempt >= 1) return false;
  const status = statusFromProviderError(error);
  if (status === 429 && hasExhaustedDailyQuota(error)) return false;
  return status === 408 || status === 429 || status >= 500;
}

function geminiTimeoutError(timeoutMs) {
  const timeout = new Error(`Gemini did not respond within the configured ${Math.ceil(timeoutMs / 1000)}-second timeout.`);
  timeout.status = 504;
  timeout.code = 'GEMINI_TIMEOUT';
  return timeout;
}

function isTimeoutError(error) {
  return error?.code === 'GEMINI_TIMEOUT'
    || error?.cause?.code === 'GEMINI_TIMEOUT'
    || /timeout|timed out|deadline/i.test(`${error?.name || ''} ${error?.message || ''} ${error?.cause?.name || ''} ${error?.cause?.message || ''}`);
}

export function mapGeminiError(error, retryAfter = null) {
  const status = statusFromProviderError(error);
  const dailyQuotaExhausted = status === 429 && hasExhaustedDailyQuota(error);
  const mapped = new Error(
    dailyQuotaExhausted
      ? 'This model has exhausted its daily free-tier quota. Try again after the quota resets.'
      : status === 429
        ? 'Gemini rate limit reached. Wait a moment, then try again.'
      : status >= 500
        ? 'Gemini is temporarily busy. Try again in a moment.'
        : status === 401 || status === 403
          ? 'Gemini rejected the API key or model access. Check server/.env and your Google AI project.'
          : 'Gemini could not analyze the image right now. Check the API key, model, and quota, then try again.',
  );
  mapped.status = status === 401 || status === 403 ? 502 : status === 429 ? 429 : 503;
  mapped.code = status === 429
    ? 'GEMINI_RATE_LIMIT'
    : status >= 500
      ? 'GEMINI_OVERLOADED'
      : status === 401 || status === 403
        ? 'GEMINI_AUTH_FAILED'
        : 'GEMINI_REQUEST_FAILED';
  mapped.cause = error;
  mapped.providerDetails = providerErrorDetails(error, retryAfter);
  return mapped;
}

export async function analyzePhotos(files, dimensions, env = process.env, {
  onTiming = () => {},
  signal,
  getRemainingMs = () => 30_000,
  disableRetries = false,
  clientFactory = (options) => new GoogleGenAI(options),
} = {}) {
  if (!env.GEMINI_API_KEY) throw new GeminiConfigurationError();

  const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const timeoutMs = Math.min(25_000, Math.max(1_000, Number(env.GEMINI_TIMEOUT_MS) || 25_000));
  let providerRequestCount = 0;
  let providerRetryCount = 0;
  let providerRetryAfter = null;
  let rateLimitWaitMs = 0;
  let geminiRequestMs = 0;
  const ai = clientFactory({
    apiKey: env.GEMINI_API_KEY,
    httpOptions: {
      fetch: async (input, init) => {
        const signals = [init?.signal, signal].filter(Boolean);
        const requestSignal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
        const rateLimitStartedAt = performance.now();
        try {
          rateLimitWaitMs += await acquireGeminiHttpSlot(model, requestSignal);
        } catch (error) {
          rateLimitWaitMs += performance.now() - rateLimitStartedAt;
          throw error;
        }
        providerRequestCount += 1;
        try {
          const response = await globalThis.fetch(input, { ...init, signal: requestSignal });
          if (!response.ok) {
            const retryAfterMs = response.headers.get('retry-after-ms');
            providerRetryAfter = retryAfterMs ? `${retryAfterMs}ms` : response.headers.get('retry-after');
          }
          return response;
        } catch (error) {
          if (signal?.aborted) throw signal.reason || error;
          if (requestSignal?.aborted && signal?.aborted) throw signal.reason || error;
          if (requestSignal?.aborted || isTimeoutError(error)) throw geminiTimeoutError(timeoutMs);
          throw error;
        }
      },
    },
  });
  const input = [{
    type: 'text',
    text: [
      'Review each numbered photo as a dating-profile photo.',
      'Rate only visible photo presentation: face visibility, lighting, expression, framing, and background. Each score is 0–10. Never judge attractiveness or infer identity or demographics.',
      'Set safety.safeToAnalyze=false for explicit/nude content, an apparent minor in a dating context, graphic violence/hate, or uncertainty. Never describe explicit content.',
      'Return every schema field. Keep observations and clarity/resolution to one short sentence. Give at most one concise item per list, with respectful suggestions based only on visible details.',
      'The server scores resolution from original pixel dimensions; clarity is informational only.',
      `Number images in supplied order from 1 to ${files.length}.`,
    ].join('\n'),
  }];

  files.forEach((file, index) => {
    input.push({ type: 'text', text: `Photo ${index + 1}` });
    input.push({
      type: 'image',
      data: file.buffer.toString('base64'),
      mime_type: file.mimetype,
    });
  });

  let interaction;
  let requestLockAcquired = false;
  const requestLockStartedAt = performance.now();
  try {
    interaction = await withGeminiRequestLock(model, async (requestLockWaitMs) => {
      requestLockAcquired = true;
      onTiming({ requestLockWaitMs });
      for (let attempt = 0; attempt < (disableRetries ? 1 : 2); attempt += 1) {
        const responseStartedAt = performance.now();
        const waitBeforeRequest = rateLimitWaitMs;
        try {
          const response = await ai.interactions.create({
            model,
            input,
            response_format: { type: 'text', mime_type: 'application/json', schema: responseSchema },
            generation_config: {
              thinking_level: env.GEMINI_THINKING_LEVEL || (model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low'),
              max_output_tokens: 1_024 * files.length,
            },
            automatic_continuation: false,
            store: false,
          }, {
            retries: { strategy: 'none' },
            retry_codes: [],
            timeout_ms: Math.max(1, Math.min(timeoutMs, getRemainingMs())),
            signal,
          });
          geminiRequestMs += performance.now() - responseStartedAt - (rateLimitWaitMs - waitBeforeRequest);
          return response;
        } catch (error) {
          geminiRequestMs += performance.now() - responseStartedAt - (rateLimitWaitMs - waitBeforeRequest);
          if (signal?.aborted) throw signal.reason || error;
          const status = statusFromProviderError(error);
          if (status === 429) deferGeminiRequests(model, providerRetryAfter);
          if (isTimeoutError(error)) throw geminiTimeoutError(timeoutMs);
          if (!disableRetries && shouldRetryGeminiError(error, attempt)) {
            providerRetryCount += 1;
            continue;
          }
          throw mapGeminiError(error, providerRetryAfter);
        }
      }
      throw new Error('Gemini request failed after the configured attempt limit.');
    }, { signal });
  } catch (error) {
    if (!requestLockAcquired) onTiming({ requestLockWaitMs: performance.now() - requestLockStartedAt });
    if (signal?.aborted) throw signal.reason || error;
    if (isTimeoutError(error)) throw geminiTimeoutError(timeoutMs);
    throw error?.code ? error : mapGeminiError(error, providerRetryAfter);
  } finally {
    onTiming({
      rateLimitWaitMs,
      geminiRequestMs,
      geminiApiRequests: providerRequestCount,
      geminiApiRetries: providerRetryCount,
    });
  }

  const parseStartedAt = performance.now();
  try {
    const parsed = JSON.parse(interaction.output_text);
    if (!Array.isArray(parsed.photos) || parsed.photos.length !== files.length) throw new Error('Unexpected photo count');
    const ordered = [...parsed.photos].sort((a, b) => a.photoIndex - b.photoIndex);
    if (ordered.some((photo, index) => photo.photoIndex !== index + 1)) throw new Error('Unexpected photo labels');
    return ordered;
  } catch (error) {
    const invalid = new Error('Gemini returned an incomplete analysis. Please try again.');
    invalid.status = 502;
    invalid.code = 'INVALID_GEMINI_RESPONSE';
    invalid.cause = error;
    throw invalid;
  } finally {
    onTiming({ responseParsingMs: performance.now() - parseStartedAt });
  }
}
