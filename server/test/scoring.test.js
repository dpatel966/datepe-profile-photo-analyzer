import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateScore, CATEGORY_WEIGHTS, scoreResolution, suitabilityVerdict } from '../src/scoring.js';

test('category weights sum to 100 percent', () => {
  assert.equal(Object.values(CATEGORY_WEIGHTS).reduce((sum, value) => sum + value, 0), 1);
});

test('calculates the weighted score out of ten and reports category weights', () => {
  const result = calculateScore({ faceVisibility: 10, lighting: 8, expression: 6, framing: 4, background: 2 }, { width: 1200, height: 1600 });
  assert.equal(result.score, 7.1);
  assert.equal(result.categories.faceVisibility.weight, 0.25);
  assert.equal(result.categories.resolution.score, 10);
  assert.equal(result.categories.resolution.weightedPoints, 1);
});

test('matches the documented sample fixture output', () => {
  const result = calculateScore({ faceVisibility: 9, lighting: 7, expression: 8, framing: 6, background: 7 }, { width: 1200, height: 1600 });
  assert.equal(result.score, 7.9);
  assert.deepEqual(result.categories.resolution, { label: 'Resolution', score: 10, weight: 0.1, weightedPoints: 1 });
});

test('reproduces the weighted total used by the live sample report', () => {
  const result = calculateScore({ faceVisibility: 10, lighting: 9, expression: 9.5, framing: 9, background: 8.5 }, { width: 1086, height: 1448 });
  assert.equal(result.score, 9.4);
  assert.deepEqual(
    Object.fromEntries(Object.entries(result.categories).map(([key, item]) => [key, item.weight])),
    { faceVisibility: 0.25, lighting: 0.2, expression: 0.2, framing: 0.15, background: 0.1, resolution: 0.1 },
  );
  assert.deepEqual(
    Object.fromEntries(Object.entries(result.categories).map(([key, item]) => [key, item.weightedPoints])),
    { faceVisibility: 2.5, lighting: 1.8, expression: 1.9, framing: 1.35, background: 0.85, resolution: 1 },
  );
  assert.equal(suitabilityVerdict(result.score), 'Excellent profile photo');
});

test('resolution score is computed from measured pixels, not an AI rating', () => {
  const result = calculateScore({ faceVisibility: 10, lighting: 10, expression: 10, framing: 10, background: 10, resolution: 0 }, { width: 320, height: 240 });
  assert.equal(result.categories.resolution.score, 2);
  assert.equal(scoreResolution(1600, 1200), 10);
});

test('rejects ratings outside the agreed 0–10 range', () => {
  assert.throws(() => calculateScore({ faceVisibility: 11, lighting: 5, expression: 5, framing: 5, background: 5 }, { width: 800, height: 600 }), /between 0 and 10/);
});

test('verdict thresholds are deterministic', () => {
  assert.equal(suitabilityVerdict(8.5), 'Excellent profile photo');
  assert.equal(suitabilityVerdict(8.4), 'Strong profile photo');
  assert.equal(suitabilityVerdict(7), 'Strong profile photo');
  assert.equal(suitabilityVerdict(6.9), 'Promising with a few tweaks');
  assert.equal(suitabilityVerdict(5), 'Promising with a few tweaks');
  assert.equal(suitabilityVerdict(4.9), 'Consider a new photo');
});
