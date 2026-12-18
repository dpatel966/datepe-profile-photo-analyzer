import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

const baseUrl = process.argv[2] || 'http://127.0.0.1:3001';
const sampleDirectory = new URL('../demo-preparation/sample-photos/', import.meta.url);
const sampleNames = ['01-outdoor-portrait.png', '02-cafe-portrait.png', '03-park-portrait.png'];

function parseServerTiming(header) {
  return Object.fromEntries((header || '').split(',').map((part) => {
    const [name, ...attributes] = part.trim().split(';');
    const duration = attributes.find((attribute) => attribute.startsWith('dur='));
    const description = attributes.find((attribute) => attribute.startsWith('desc='));
    if (duration) return [name, Number(duration.slice(4))];
    if (description) return [name, description.slice(6, -1)];
    return [name, null];
  }));
}

async function run(label, count) {
  const form = new FormData();
  for (const name of sampleNames.slice(0, count)) {
    const bytes = await readFile(new URL(name, sampleDirectory));
    form.append('photos', new Blob([bytes], { type: 'image/png' }), name);
  }

  const startedAt = performance.now();
  const response = await fetch(`${baseUrl}/api/analyze`, {
    method: 'POST',
    body: form,
    headers: { 'X-DatePe-Performance-Test': '1' },
    signal: AbortSignal.timeout(35_000),
  });
  const elapsedMs = performance.now() - startedAt;
  const payload = await response.json().catch(() => null);
  const summary = {
    label,
    status: response.status,
    model: payload?.model || null,
    photoCount: count,
    geminiApiRequests: Number(response.headers.get('x-gemini-requests') || 0),
    geminiApiRetries: Number(response.headers.get('x-gemini-retries') || 0),
    analysisImageBytes: Number(response.headers.get('x-analysis-image-bytes') || 0),
    wallClockMs: Math.round(elapsedMs),
    stages: parseServerTiming(response.headers.get('server-timing')),
  };

  if (!response.ok) {
    summary.errorCode = payload?.error?.code || 'UNKNOWN';
    summary.errorMessage = payload?.error?.message || 'Analysis failed';
  } else {
    const fields = ['faceVisibility', 'lighting', 'expression', 'framing', 'background', 'resolution'];
    const validPhotos = payload?.photos?.length === count && payload.photos.every((photo) => (
      Number.isInteger(photo.width) && Number.isInteger(photo.height)
      && typeof photo.clarityObservation === 'string'
      && fields.every((field) => Number.isFinite(photo.categories?.[field]?.score)
        && typeof photo.categories[field].observation === 'string')
      && Array.isArray(photo.reasons) && Array.isArray(photo.strengths)
      && Array.isArray(photo.weaknesses) && Array.isArray(photo.suggestions)
    ));
    summary.analysisQuality = validPhotos && payload?.ranking?.length === count ? 'PASS' : 'FAIL';
    if (!validPhotos || payload?.ranking?.length !== count) throw new Error(`${label}: real analysis response failed the output-quality checks.`);
  }

  console.log(JSON.stringify(summary));
  if (!response.ok) process.exitCode = 1;
  return response.ok;
}

const singlePhotoSucceeded = await run(process.env.BENCHMARK_LABEL || 'run', 1);
if (singlePhotoSucceeded) await run(process.env.BENCHMARK_LABEL || 'run', 3);
