const MIN_REQUEST_INTERVAL_MS = 12_100;

const requestQueues = new Map();
const lastRequestStartedAt = new Map();
const modelCooldownUntil = new Map();

function abortReason(signal) {
  return signal?.reason || Object.assign(new Error('Analysis request was aborted.'), { name: 'AbortError' });
}

function waitFor(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortReason(signal));

  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => {
      cleanup();
      reject(abortReason(signal));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => { cleanup(); resolve(value); },
      (error) => { cleanup(); reject(error); },
    );
  });
}

function wait(milliseconds, signal) {
  if (milliseconds <= 0) {
    if (signal?.aborted) return Promise.reject(abortReason(signal));
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortReason(signal));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function retryDelayMs(retryAfter) {
  if (typeof retryAfter !== 'string' || !retryAfter.trim()) return 60_000;
  if (retryAfter.endsWith('ms')) return Math.max(0, Number.parseFloat(retryAfter));
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(retryAfter);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 60_000;
}

/** Serialize provider requests per model and report time spent behind an active call. */
export async function withGeminiRequestLock(model, makeRequest, { signal } = {}) {
  const queuedAt = Date.now();
  const previous = requestQueues.get(model) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => { release = resolve; });
  requestQueues.set(model, current);
  let acquired = false;

  const releaseSlot = () => {
    release();
    if (requestQueues.get(model) === current) requestQueues.delete(model);
  };

  try {
    await waitFor(previous, signal);
    acquired = true;
    if (signal?.aborted) throw abortReason(signal);
    return await makeRequest(Date.now() - queuedAt);
  } finally {
    if (acquired) releaseSlot();
    else previous.then(releaseSlot, releaseSlot);
  }
}

/** Apply a conservative free-tier RPM interval to each real provider HTTP attempt. */
export async function acquireGeminiHttpSlot(model, signal) {
  const nextAllowedAt = Math.max(
    (lastRequestStartedAt.get(model) || 0) + MIN_REQUEST_INTERVAL_MS,
    modelCooldownUntil.get(model) || 0,
  );
  const waitMs = Math.max(0, nextAllowedAt - Date.now());
  await wait(waitMs, signal);
  if (signal?.aborted) throw abortReason(signal);
  lastRequestStartedAt.set(model, Date.now());
  return waitMs;
}

/** Honor Retry-After on a later user-initiated request after a rate-limit response. */
export function deferGeminiRequests(model, retryAfter) {
  const safeDelay = Math.max(MIN_REQUEST_INTERVAL_MS, retryDelayMs(retryAfter));
  modelCooldownUntil.set(model, Math.max(modelCooldownUntil.get(model) || 0, Date.now() + safeDelay));
}
