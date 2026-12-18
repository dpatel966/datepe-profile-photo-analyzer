import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectImage, ImageValidationError, preprocessImage } from '../src/imageValidation.js';
import sharp from 'sharp';

test('rejects MIME types outside the image allowlist', async () => {
  await assert.rejects(inspectImage({ mimetype: 'text/plain', buffer: Buffer.from('not an image') }), ImageValidationError);
});

test('rejects content whose signature does not match a declared image MIME type', async () => {
  await assert.rejects(inspectImage({ mimetype: 'image/png', buffer: Buffer.from('not actually a png') }), /contents do not match/);
});

test('accepts a valid image and returns original measured dimensions', async () => {
  const buffer = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#6b8f78' } }).png().toBuffer();
  assert.deepEqual(await inspectImage({ mimetype: 'image/png', buffer }), { width: 320, height: 240, format: 'png' });
});

test('preprocesses a large image to a compact JPEG without enlarging it', async () => {
  const buffer = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#6b8f78' } }).png().toBuffer();
  const processed = await preprocessImage({ mimetype: 'image/png', buffer });
  const metadata = await sharp(processed.buffer).metadata();
  assert.equal(processed.mimetype, 'image/jpeg');
  assert.ok(metadata.width <= 1024 && metadata.height <= 1024);
  assert.deepEqual(await inspectImage({ mimetype: 'image/png', buffer }), { width: 1800, height: 1200, format: 'png' });
});

test('does not enlarge small images during preprocessing', async () => {
  const buffer = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#6b8f78' } }).png().toBuffer();
  const processed = await preprocessImage({ mimetype: 'image/png', buffer });
  const metadata = await sharp(processed.buffer).metadata();
  assert.equal(metadata.width, 320);
  assert.equal(metadata.height, 240);
});
