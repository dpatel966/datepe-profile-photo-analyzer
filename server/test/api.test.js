import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import sharp from 'sharp';

let server;
let baseUrl;
const originalApiKey = process.env.GEMINI_API_KEY;

before(async () => {
  process.env.GEMINI_API_KEY = '';
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalApiKey;
});

test('health endpoint reports an unconfigured key without exposing credentials', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', geminiConfigured: false, model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' });
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('valid photo upload returns a configuration error instead of fabricated analysis when no key exists', async () => {
  const image = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#a0b4a4' } }).png().toBuffer();
  const form = new FormData();
  form.append('photos', new Blob([image], { type: 'image/png' }), 'sample.png');
  const response = await fetch(`${baseUrl}/api/analyze`, { method: 'POST', body: form });
  const payload = await response.json();
  assert.equal(response.status, 503);
  assert.equal(payload.error.code, 'GEMINI_NOT_CONFIGURED');
  assert.match(payload.error.message, /GEMINI_API_KEY/);
});

test('upload endpoint rejects unsupported MIME types with a client error', async () => {
  const form = new FormData();
  form.append('photos', new Blob(['plain text'], { type: 'text/plain' }), 'note.txt');
  const response = await fetch(`${baseUrl}/api/analyze`, { method: 'POST', body: form });
  const payload = await response.json();
  assert.equal(response.status, 415);
  assert.equal(payload.error.code, 'UNSUPPORTED_MEDIA_TYPE');
});

test('upload endpoint rejects image MIME declarations that do not match file contents', async () => {
  const form = new FormData();
  form.append('photos', new Blob(['not an image'], { type: 'image/png' }), 'fake.png');
  const response = await fetch(`${baseUrl}/api/analyze`, { method: 'POST', body: form });
  const payload = await response.json();
  assert.equal(response.status, 400);
  assert.equal(payload.error.code, 'INVALID_IMAGE');
});

test('upload endpoint rejects images over the configured file size limit', async () => {
  const limitBytes = Number(process.env.MAX_FILE_SIZE_MB || 8) * 1024 * 1024;
  const form = new FormData();
  form.append('photos', new Blob([new Uint8Array(limitBytes + 1)], { type: 'image/png' }), 'oversized.png');
  const response = await fetch(`${baseUrl}/api/analyze`, { method: 'POST', body: form });
  const payload = await response.json();
  assert.equal(response.status, 413);
  assert.equal(payload.error.code, 'FILE_TOO_LARGE');
});
