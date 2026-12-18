export const CATEGORY_WEIGHTS = Object.freeze({
  faceVisibility: 0.25,
  lighting: 0.2,
  expression: 0.2,
  framing: 0.15,
  background: 0.1,
  resolution: 0.1,
});

export const CATEGORY_LABELS = Object.freeze({
  faceVisibility: 'Face visibility',
  lighting: 'Lighting',
  expression: 'Expression',
  framing: 'Framing',
  background: 'Background',
  resolution: 'Resolution',
});

export function scoreResolution(width, height) {
  const shortEdge = Math.min(width, height);
  const longEdge = Math.max(width, height);
  const megapixels = (width * height) / 1_000_000;

  if (width <= 0 || height <= 0) return 0;
  if (shortEdge >= 720 && longEdge >= 1000 && megapixels >= 1.2) return 10;
  if (shortEdge >= 500 && longEdge >= 700 && megapixels >= 0.5) return 8;
  if (shortEdge >= 360 && longEdge >= 500 && megapixels >= 0.25) return 6;
  if (shortEdge >= 240 && longEdge >= 320 && megapixels >= 0.1) return 4;
  return 2;
}

function validateRating(value, key) {
  if (!Number.isFinite(value) || value < 0 || value > 10) {
    throw new TypeError(`${key} must be a number between 0 and 10`);
  }
}

/** AI supplies the five visual ratings. Resolution is derived from decoded pixels. */
export function calculateScore(aiCategories, dimensions) {
  const categories = {
    faceVisibility: aiCategories.faceVisibility,
    lighting: aiCategories.lighting,
    expression: aiCategories.expression,
    framing: aiCategories.framing,
    background: aiCategories.background,
    resolution: scoreResolution(dimensions.width, dimensions.height),
  };

  for (const key of Object.keys(CATEGORY_WEIGHTS)) validateRating(categories[key], key);

  const score = Object.entries(CATEGORY_WEIGHTS)
    .reduce((total, [key, weight]) => total + categories[key] * weight, 0);

  return {
    score: Math.round(score * 10) / 10,
    categories: Object.fromEntries(Object.entries(categories).map(([key, value]) => [key, {
      label: CATEGORY_LABELS[key],
      score: value,
      weight: CATEGORY_WEIGHTS[key],
      weightedPoints: Math.round(value * CATEGORY_WEIGHTS[key] * 100) / 100,
    }])),
  };
}

export function suitabilityVerdict(score) {
  if (score >= 8.5) return 'Excellent profile photo';
  if (score >= 7) return 'Strong profile photo';
  if (score >= 5) return 'Promising with a few tweaks';
  return 'Consider a new photo';
}
