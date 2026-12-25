/**
 * Zero-dependency offline cache, retry-with-backoff fetch, deduplicated sync queue,
 * and client-side image compression for SuperAds Studio.
 * Works cleanly in browsers (localStorage) and is pure enough for Node unit tests.
 */

export interface QueuedMutation {
  key: string; // Dedup key, e.g. "page:PUT:123" or "design:PUT:abc"
  method: 'PUT' | 'POST' | 'DELETE';
  url: string;
  body?: unknown;
  updatedAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const PREFIX = 'superads:v1:';
const QUEUE_KEY = `${PREFIX}outbox`;

function getStorage(custom?: StorageLike): StorageLike | null {
  if (custom) return custom;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function readCache<T>(key: string, fallback: T, storage?: StorageLike): T {
  const s = getStorage(storage);
  if (!s) return fallback;
  try {
    const raw = s.getItem(PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeCache<T>(key: string, value: T, storage?: StorageLike): boolean {
  const s = getStorage(storage);
  if (!s) return false;
  try {
    s.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    // Quota exceeded — keep app running without throwing
    return false;
  }
}

export function removeCache(key: string, storage?: StorageLike): void {
  const s = getStorage(storage);
  if (!s) return;
  try {
    s.removeItem(PREFIX + key);
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * Collapses repeated writes to the same dedup key so reconnecting after
 * editing offline replays only the latest snapshot per page/design.
 */
export function enqueueMutation(
  mutation: Omit<QueuedMutation, 'updatedAt'> & { updatedAt?: number },
  storage?: StorageLike
): QueuedMutation[] {
  const current = readQueue(storage);
  const entry: QueuedMutation = {
    key: mutation.key,
    method: mutation.method,
    url: mutation.url,
    body: mutation.body,
    updatedAt: mutation.updatedAt ?? Date.now(),
  };
  const filtered = current.filter((m) => m.key !== entry.key);
  const next = [...filtered, entry];
  const s = getStorage(storage);
  if (s) {
    try {
      s.setItem(QUEUE_KEY, JSON.stringify(next));
    } catch {
      // Storage full; return in-memory representation
    }
  }
  return next;
}

export function readQueue(storage?: StorageLike): QueuedMutation[] {
  const s = getStorage(storage);
  if (!s) return [];
  try {
    const raw = s.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedMutation[]) : [];
  } catch {
    return [];
  }
}

export function saveQueue(items: QueuedMutation[], storage?: StorageLike): void {
  const s = getStorage(storage);
  if (!s) return;
  try {
    if (items.length === 0) s.removeItem(QUEUE_KEY);
    else s.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}

export interface RetryFetchOptions {
  method?: string;
  body?: unknown;
  retries?: number;
  timeoutMs?: number;
  baseDelayMs?: number;
  fetchImpl?: typeof fetch;
  isOnline?: () => boolean;
}

export class OfflineError extends Error {
  constructor(message = 'Device is offline') {
    super(message);
    this.name = 'OfflineError';
  }
}

function defaultIsOnline(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') return true;
  return navigator.onLine;
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWithRetry<T>(
  url: string,
  options: RetryFetchOptions = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    retries = 2,
    timeoutMs = 10000,
    baseDelayMs = 500,
    fetchImpl = fetch,
    isOnline = defaultIsOnline,
  } = options;

  if (!isOnline()) {
    throw new OfflineError();
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (!isOnline()) {
      throw new OfflineError();
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        if (isRetryableStatus(res.status) && attempt < retries) {
          await sleep(baseDelayMs * Math.pow(2, attempt));
          continue;
        }
        const errData = await res.json().catch(() => ({}));
        const err = new Error(
          (errData as { error?: string }).error || `Request failed with status ${res.status}`
        ) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      return (await res.json()) as T;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const status = (err as { status?: number })?.status;
      if (status && !isRetryableStatus(status)) {
        throw err;
      }
      if (attempt < retries) {
        await sleep(baseDelayMs * Math.pow(2, attempt));
        continue;
      }
    }
  }
  throw lastErr ?? new Error('Network request failed');
}

export interface FlushResult {
  flushed: number;
  remaining: QueuedMutation[];
  failedError?: string;
}

export async function flushQueue(
  opts: {
    storage?: StorageLike;
    fetchImpl?: typeof fetch;
    isOnline?: () => boolean;
    timeoutMs?: number;
  } = {}
): Promise<FlushResult> {
  const queue = readQueue(opts.storage);
  if (queue.length === 0) return { flushed: 0, remaining: [] };

  const onlineFn = opts.isOnline ?? defaultIsOnline;
  if (!onlineFn()) {
    return { flushed: 0, remaining: queue, failedError: 'Offline' };
  }

  const remaining: QueuedMutation[] = [];
  let flushed = 0;
  let failedError: string | undefined;

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      await fetchWithRetry(item.url, {
        method: item.method,
        body: item.body,
        retries: 1,
        timeoutMs: opts.timeoutMs ?? 8000,
        fetchImpl: opts.fetchImpl,
        isOnline: onlineFn,
      });
      flushed++;
    } catch (err) {
      failedError = err instanceof Error ? err.message : 'Sync failed';
      // Keep this item and all later items in order so nothing is dropped
      remaining.push(...queue.slice(i));
      break;
    }
  }

  saveQueue(remaining, opts.storage);
  return { flushed, remaining, failedError };
}

/**
 * Compresses large user images client-side before uploading on slow 2G/3G networks,
 * and returns a compressed data URL fallback so offline canvas editing still works.
 */
export async function compressImageForNetwork(
  file: File,
  maxDim = 1280,
  quality = 0.82
): Promise<{ blob: Blob; dataUrl: string; filename: string }> {
  if (typeof document === 'undefined' || file.type === 'image/svg+xml') {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
    return { blob: file, dataUrl, filename: file.name };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      URL.revokeObjectURL(url);
      resolve(el);
    };
    el.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    el.src = url;
  });

  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.drawImage(img, 0, 0, w, h);

  const mime = 'image/webp';
  const dataUrl = canvas.toDataURL(mime, quality);
  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => resolve(b || file), mime, quality);
  });
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
  return { blob, dataUrl, filename: `${baseName}.webp` };
}
