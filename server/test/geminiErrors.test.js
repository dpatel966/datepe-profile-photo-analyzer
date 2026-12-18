import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhotos, mapGeminiError, shouldRetryGeminiError } from '../src/geminiAnalyzer.js';

test('maps Gemini overloads to a clear retryable error', () => {
  const mapped = mapGeminiError(Object.assign(new Error('capacity exhausted'), { status: 503 }));
  assert.equal(mapped.status, 503);
  assert.equal(mapped.code, 'GEMINI_OVERLOADED');
  assert.match(mapped.message, /temporarily busy/);
});

test('maps Gemini rate limits to a clear retryable error', () => {
  const mapped = mapGeminiError(Object.assign(new Error('too many requests'), { status: 429 }));
  assert.equal(mapped.status, 429);
  assert.equal(mapped.code, 'GEMINI_RATE_LIMIT');
});

test('maps invalid credentials without exposing provider details to the client', () => {
  const mapped = mapGeminiError(Object.assign(new Error('private provider detail'), { status: 403 }));
  assert.equal(mapped.status, 502);
  assert.equal(mapped.code, 'GEMINI_AUTH_FAILED');
  assert.doesNotMatch(mapped.message, /private provider detail/);
});

test('does not retry an exhausted daily quota but retries a temporary limit only once', () => {
  const temporary = Object.assign(new Error('rate limit'), { status: 429 });
  const daily = Object.assign(new Error('429 Rate limit exceeded for model gemini-3.8-flash (limit: 20 requests per day on Free Tier). Please retry in 12m49s.'), { status: 429 });
  assert.equal(shouldRetryGeminiError(temporary, 0), true);
  assert.equal(shouldRetryGeminiError(temporary, 1), false);
  assert.equal(shouldRetryGeminiError(daily, 0), false);

  const mapped = mapGeminiError(daily);
  assert.equal(mapped.providerDetails.dailyQuotaExhausted, true);
  assert.match(mapped.message, /daily free-tier quota/);
});

test('retries one transient server failure and does not retry a second failure', () => {
  const transient = Object.assign(new Error('temporarily unavailable'), { status: 503 });
  assert.equal(shouldRetryGeminiError(transient, 0), true);
  assert.equal(shouldRetryGeminiError(transient, 1), false);
});

test('disables Interactions SDK retries and makes at most one app retry after a transient error', async () => {
  const calls = [];
  const result = {
    photoIndex: 1,
    safety: { safeToAnalyze: true, concern: 'none' },
    faceVisibility: { score: 8, observation: 'Face is visible.' },
    lighting: { score: 8, observation: 'Face is well lit.' },
    expression: { score: 8, observation: 'Expression is clear.' },
    framing: { score: 8, observation: 'Subject is easy to see.' },
    background: { score: 8, observation: 'Background is simple.' },
    clarity: 'Image is in focus.',
    resolution: 'Resolution is sufficient.',
    reasons: ['Clear face'], strengths: ['Even light'], weaknesses: [], suggestions: ['Use a simpler background'],
  };
  const clientFactory = (clientOptions) => ({ interactions: { create: async (params, requestOptions) => {
    calls.push({ params, requestOptions, clientOptions });
    if (calls.length === 1) throw Object.assign(new Error('temporarily unavailable'), { status: 503 });
    return { output_text: JSON.stringify({ photos: [result] }) };
  } } });
  const analyzed = await analyzePhotos(
    [{ buffer: Buffer.from('synthetic'), mimetype: 'image/jpeg' }],
    [{ width: 1600, height: 1200 }],
    { GEMINI_API_KEY: 'test-only', GEMINI_MODEL: 'test-model', GEMINI_TIMEOUT_MS: '4321' },
    { clientFactory },
  );

  assert.equal(analyzed.length, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].requestOptions.retries.strategy, 'none');
  assert.deepEqual(calls[0].requestOptions.retry_codes, []);
  assert.equal(calls[0].requestOptions.timeout_ms, 4321);
  assert.equal(calls[0].params.automatic_continuation, false);
  assert.equal(calls[0].params.generation_config.thinking_level, 'low');
  assert.equal(calls[0].params.response_format.mime_type, 'application/json');
});

test('does not repeat a daily quota 429', async () => {
  let calls = 0;
  const dailyError = Object.assign(new Error('429 Rate limit exceeded: 20 requests per day on Free Tier. Please retry in 12m49s.'), { status: 429 });
  const clientFactory = () => ({ interactions: { create: async () => {
    calls += 1;
    throw dailyError;
  } } });

  await assert.rejects(analyzePhotos(
    [{ buffer: Buffer.from('synthetic'), mimetype: 'image/jpeg' }],
    [{ width: 1600, height: 1200 }],
    { GEMINI_API_KEY: 'test-only', GEMINI_MODEL: 'test-daily-quota-model' },
    { clientFactory },
  ), (error) => error.code === 'GEMINI_RATE_LIMIT' && /daily free-tier quota/.test(error.message));
  assert.equal(calls, 1);
});
