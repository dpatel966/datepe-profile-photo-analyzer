import test from 'node:test';
import assert from 'node:assert/strict';
import { rankPhotos } from '../src/ranking.js';

test('ranks three photos by server score and preserves input order for ties', () => {
  const ranked = rankPhotos([
    { photoIndex: 1, score: 7.4 },
    { photoIndex: 2, score: 8.2 },
    { photoIndex: 3, score: 8.2 },
  ]);
  assert.deepEqual(ranked, [
    { photoIndex: 2, score: 8.2, rank: 1 },
    { photoIndex: 3, score: 8.2, rank: 2 },
    { photoIndex: 1, score: 7.4, rank: 3 },
  ]);
});
