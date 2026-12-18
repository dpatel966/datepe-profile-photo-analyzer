import { Router } from 'express';
import multer from 'multer';
import { analyzePhotos } from './geminiAnalyzer.js';
import { ImageValidationError, inspectImage, preprocessImage } from './imageValidation.js';
import { rankPhotos } from './ranking.js';
import { calculateScore, suitabilityVerdict } from './scoring.js';

const maxFileSize = Number(process.env.MAX_FILE_SIZE_MB || 8) * 1024 * 1024;
const maxTotalSize = Number(process.env.MAX_TOTAL_SIZE_MB || 12) * 1024 * 1024;
const ANALYSIS_TIMEOUT_MS = 30_000;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxFileSize, files: 3, fields: 0 },
  fileFilter(_request, file, callback) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      const error = new Error('Use a JPEG, PNG, or WebP image.');
      error.code = 'UNSUPPORTED_MEDIA_TYPE';
      error.status = 415;
      return callback(error);
    }
    callback(null, true);
  },
});

export function createAnalysisRouter({ analyze = analyzePhotos } = {}) {
  const router = Router();

  router.post('/analyze', (request, response, next) => {
    const requestStartedAt = performance.now();
    const abortController = new AbortController();
    const timings = {
      uploadMs: 0,
      validationMs: 0,
      preprocessingMs: 0,
      requestLockWaitMs: 0,
      rateLimitWaitMs: 0,
      geminiRequestMs: 0,
      responseParsingMs: 0,
      geminiApiRequests: 0,
      geminiApiRetries: 0,
      scoringMs: 0,
    };
    let photoCount = 0;
    let originalImageBytes = 0;
    let analysisImageBytes = 0;
    let timingFinished = false;

    const finishTiming = (outcome) => {
      if (timingFinished) return;
      timingFinished = true;
      timings.totalAnalysisMs = performance.now() - requestStartedAt;
      const timingFields = [
        ['upload', timings.uploadMs],
        ['validation', timings.validationMs],
        ['preprocessing', timings.preprocessingMs],
        ['request_lock_wait', timings.requestLockWaitMs],
        ['rate_limit_wait', timings.rateLimitWaitMs],
        ['gemini_request', timings.geminiRequestMs],
        ['response_parsing', timings.responseParsingMs],
        ['scoring', timings.scoringMs],
        ['total_analysis', timings.totalAnalysisMs],
      ];
      const header = timingFields.map(([name, milliseconds]) => `${name};dur=${milliseconds.toFixed(1)}`).join(', ');
      response.set('Server-Timing', `${header}, gemini_api_requests;desc="${timings.geminiApiRequests}"`);
      response.set('X-Gemini-Requests', String(timings.geminiApiRequests));
      response.set('X-Gemini-Retries', String(timings.geminiApiRetries));
      response.set('X-Analysis-Image-Bytes', String(analysisImageBytes));
      console.info(`[analysis-timing] ${JSON.stringify({
        outcome,
        photoCount,
        originalImageBytes,
        analysisImageBytes,
        geminiApiRequests: timings.geminiApiRequests,
        geminiApiRetries: timings.geminiApiRetries,
        ...Object.fromEntries(Object.entries(timings).map(([key, value]) => [key, Number(value.toFixed(1))])),
      })}`);
    };

    const timeoutError = Object.assign(
      new Error(`Photo analysis exceeded the configured ${Math.ceil(ANALYSIS_TIMEOUT_MS / 1000)}-second limit. Gemini did not return in time; please try again later.`),
      { status: 504, code: 'ANALYSIS_TIMEOUT' },
    );
    const deadlineTimer = setTimeout(() => {
      abortController.abort(timeoutError);
      if (response.headersSent || response.writableEnded || response.destroyed) return;
      finishTiming(timeoutError.code);
      response.status(timeoutError.status).json({ error: { code: timeoutError.code, message: timeoutError.message } });
    }, ANALYSIS_TIMEOUT_MS);
    deadlineTimer.unref?.();
    const clearDeadline = () => clearTimeout(deadlineTimer);
    response.on('finish', clearDeadline);
    response.on('close', () => {
      clearDeadline();
      if (!response.writableEnded) {
        abortController.abort(Object.assign(new Error('Client disconnected.'), { code: 'CLIENT_DISCONNECTED' }));
      }
    });
    request.on('aborted', () => {
      abortController.abort(Object.assign(new Error('Client disconnected.'), { code: 'CLIENT_DISCONNECTED' }));
    });

    upload.array('photos', 3)(request, response, async (uploadError) => {
      timings.uploadMs = performance.now() - requestStartedAt;
      if (response.writableEnded || response.destroyed) return;
      if (uploadError) {
        finishTiming(uploadError.code || 'upload_error');
        return next(uploadError);
      }
      try {
        if (abortController.signal.aborted) throw abortController.signal.reason || timeoutError;
        const files = request.files || [];
        photoCount = files.length;
        originalImageBytes = files.reduce((total, file) => total + file.size, 0);
        if (files.length < 1 || files.length > 3) {
          finishTiming('photo_count_error');
          return response.status(400).json({ error: { code: 'PHOTO_COUNT', message: 'Upload between one and three photos.' } });
        }
        if (files.reduce((total, file) => total + file.size, 0) > maxTotalSize) {
          const error = new Error(`The combined size of all photos must be ${process.env.MAX_TOTAL_SIZE_MB || 12} MB or smaller.`);
          error.status = 413;
          error.code = 'TOTAL_SIZE_LIMIT';
          throw error;
        }
        let stageStartedAt = performance.now();
        const dimensions = await Promise.all(files.map(inspectImage));
        timings.validationMs = performance.now() - stageStartedAt;
        if (abortController.signal.aborted) throw abortController.signal.reason || timeoutError;
        stageStartedAt = performance.now();
        const analysisFiles = await Promise.all(files.map(preprocessImage));
        analysisImageBytes = analysisFiles.reduce((total, file) => total + file.buffer.length, 0);
        timings.preprocessingMs = performance.now() - stageStartedAt;
        if (abortController.signal.aborted) throw abortController.signal.reason || timeoutError;
        const modelResults = await analyze(analysisFiles, dimensions, process.env, {
          onTiming: (stageTimings) => Object.assign(timings, stageTimings),
          signal: abortController.signal,
          getRemainingMs: () => Math.max(0, ANALYSIS_TIMEOUT_MS - (performance.now() - requestStartedAt)),
          disableRetries: request.get('X-DatePe-Performance-Test') === '1',
        });
        if (abortController.signal.aborted) throw abortController.signal.reason || timeoutError;
        stageStartedAt = performance.now();
        const photos = modelResults.map((result, index) => {
          if (result.safety?.safeToAnalyze !== true) {
            const error = new Error('One or more photos could not be reviewed because of a safety concern. Try a non-explicit photo that clearly does not show a minor.');
            error.status = 422;
            error.code = 'SAFETY_REVIEW';
            throw error;
          }
          const scorecard = calculateScore({
            faceVisibility: result.faceVisibility.score,
            lighting: result.lighting.score,
            expression: result.expression.score,
            framing: result.framing.score,
            background: result.background.score,
          }, dimensions[index]);
          return {
            photoIndex: index + 1,
            width: dimensions[index].width,
            height: dimensions[index].height,
            score: scorecard.score,
            verdict: suitabilityVerdict(scorecard.score),
            categories: Object.fromEntries(Object.entries(scorecard.categories).map(([key, item]) => [key, {
              ...item,
              observation: key === 'resolution'
                ? `${result.resolution} Measured ${dimensions[index].width} × ${dimensions[index].height}px.`
                : result[key].observation,
            }])),
            clarityObservation: result.clarity,
            reasons: result.reasons,
            strengths: result.strengths,
            weaknesses: result.weaknesses,
            suggestions: result.suggestions,
          };
        });

        const ranked = rankPhotos(photos);
        timings.scoringMs = performance.now() - stageStartedAt;
        response.set('Cache-Control', 'no-store');
        finishTiming('success');
        return response.json({ generatedAt: new Date().toISOString(), model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite', photos, ranking: ranked });
      } catch (error) {
        if (response.writableEnded || response.destroyed) return;
        finishTiming(error.code || 'analysis_error');
        return next(error);
      }
    });
  });

  return router;
}

export const analysisRouter = createAnalysisRouter();

export function errorHandler(error, _request, response, _next) {
  if (error instanceof ImageValidationError) {
    return response.status(error.status).json({ error: { code: error.code, message: error.message } });
  }
  if (error.code === 'LIMIT_FILE_SIZE') {
    return response.status(413).json({ error: { code: 'FILE_TOO_LARGE', message: `Each image must be ${process.env.MAX_FILE_SIZE_MB || 8} MB or smaller.` } });
  }
  if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
    return response.status(400).json({ error: { code: 'PHOTO_COUNT', message: 'Upload no more than three photos.' } });
  }
  if (error.code === 'TOTAL_SIZE_LIMIT') {
    return response.status(413).json({ error: { code: error.code, message: error.message } });
  }
  if (error.code === 'UNSUPPORTED_MEDIA_TYPE') {
    return response.status(error.status || 415).json({ error: { code: error.code, message: error.message } });
  }
  const status = error.status || 500;
  const code = error.code || 'INTERNAL_ERROR';
  if (status >= 500 || code === 'GEMINI_RATE_LIMIT') {
    console.error(`[${code}]`, JSON.stringify({
      message: error.message,
      provider: error.providerDetails,
    }));
  }
  return response.status(status).json({ error: {
    code,
    message: status === 500 ? 'Something went wrong while analyzing your photos. Please try again.' : error.message,
  } });
}
