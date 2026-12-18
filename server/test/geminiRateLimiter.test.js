import test from 'node:test';
import assert from 'node:assert/strict';
import { withGeminiRequestLock } from '../src/geminiRateLimiter.js';

test('serializes simultaneous analysis work for the same model', async () => {
  let active = 0;
  let maximumActive = 0;
  const completed = [];

  await Promise.all([1, 2, 3].map((id) => withGeminiRequestLock('test-model-lock', async () => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    completed.push(id);
    active -= 1;
  })));

  assert.equal(maximumActive, 1);
  assert.deepEqual(completed, [1, 2, 3]);
});
