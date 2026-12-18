import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import sharp from 'sharp';
import { createAnalysisRouter, errorHandler } from '../src/analysisRoute.js';

let server;
let baseUrl;
let providerCalls;
let capturedPreprocessing;

before(async () => {
  providerCalls = 0;
  capturedPreprocessing = null;
  const app = express();
  app.use('/api', createAnalysisRouter({
    analyze: async (files, dimensions) => {
      providerCalls += 1;
      const metadata = await sharp(files[0].buffer).metadata();
      capturedPreprocessing = { mimeType: files[0].mimetype, width: metadata.width, height: metadata.height, dimensions: dimensions[0] };
      if (dimensions[0].width > 1024) return [{
        photoIndex: 1,
        safety: { safeToAnalyze: true, concern: 'none' },
        faceVisibility: { score: 8, observation: 'Face is clearly visible.' },
        lighting: { score: 8, observation: 'Face is well lit.' },
        expression: { score: 8, observation: 'Expression reads clearly.' },
        framing: { score: 8, observation: 'Subject is easy to see.' },
        background: { score: 8, observation: 'Background is uncomplicated.' },
        clarity: 'Image is in focus.',
        resolution: 'Image has sufficient detail.',
        reasons: [], strengths: [], weaknesses: [], suggestions: [],
      }];
      return [{ photoIndex: 1, safety: { safeToAnalyze: false, concern: 'uncertain' } }];
    },
  }));
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
  providerCalls = 0;
  capturedPreprocessing = null;
});

test('uses a resized JPEG for analysis while scoring the original dimensions', async () => {
  const image = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#91aa9a' } }).png().toBuffer();
  const form = new FormData();
  form.append('photos', new Blob([image], { type: 'image/png' }), 'large-safe-fixture.png');

  const response = await fetch(`${baseUrl}/api/analyze`, { method: 'POST', body: form });
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(capturedPreprocessing.mimeType, 'image/jpeg');
  assert.ok(capturedPreprocessing.width <= 1024 && capturedPreprocessing.height <= 1024);
  assert.deepEqual(capturedPreprocessing.dimensions, { width: 1600, height: 1200, format: 'png' });
  assert.equal(payload.photos[0].width, 1600);
  assert.equal(payload.photos[0].height, 1200);
  assert.equal(payload.photos[0].categories.resolution.score, 10);
  assert.match(response.headers.get('server-timing'), /preprocessing;dur=/);
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('moderation rejection blocks scoring and results when provider flags a safe fixture as uncertain', async () => {
  // This is a harmless synthetic color image. The provider decision is mocked; no sensitive image is used.
  const image = await sharp({ create: { width: 48, height: 48, channels: 3, background: '#91aa9a' } }).png().toBuffer();
  const form = new FormData();
  form.append('photos', new Blob([image], { type: 'image/png' }), 'safe-color-fixture.png');

  const response = await fetch(`${baseUrl}/api/analyze`, { method: 'POST', body: form });
  const payload = await response.json();

  assert.equal(providerCalls, 1);
  assert.equal(response.status, 422);
  assert.equal(payload.error.code, 'SAFETY_REVIEW');
  assert.match(payload.error.message, /safety concern/);
  assert.equal(payload.photos, undefined);
  assert.equal(payload.ranking, undefined);
});
