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

export interface EnqueueResult {
  queue: QueuedMutation[];
  persisted: boolean;
}

/**
 * Collapses repeated writes to the same dedup key so reconnecting after
 * editing offline replays only the latest snapshot per page/design.
 */
export function enqueueMutation(
  mutation: Omit<QueuedMutation, 'updatedAt'> & { updatedAt?: number },
  storage?: StorageLike
): EnqueueResult {
  const current = readQueue(storage);
  const prev = current.find((m) => m.key === mutation.key);
  const rawUpdatedAt = mutation.updatedAt ?? Date.now();
  const entry: QueuedMutation = {
    key: mutation.key,
    method: mutation.method,
    url: mutation.url,
    body: mutation.body,
    updatedAt: prev && rawUpdatedAt <= prev.updatedAt ? prev.updatedAt + 1 : rawUpdatedAt,
  };
  const filtered = current.filter((m) => m.key !== entry.key);
  const next = [...filtered, entry];
  const s = getStorage(storage);
  if (!s) {
    return { queue: current, persisted: false };
  }
  try {
    s.setItem(QUEUE_KEY, JSON.stringify(next));
    return { queue: next, persisted: true };
  } catch {
    return { queue: current, persisted: false };
  }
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

export function dequeueIfNotNewer(
  key: string,
  sentUpdatedAt: number,
  storage?: StorageLike
): QueuedMutation[] {
  const current = readQueue(storage);
  const next = current.filter((m) => !(m.key === key && m.updatedAt <= sentUpdatedAt));
  if (next.length !== current.length) {
    saveQueue(next, storage);
  }
  return next;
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

export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

export function isRetryableError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (typeof status !== 'number') return true;
  return isRetryableStatus(status);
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
  let okResponse: Response | undefined;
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
      okResponse = res;
      break;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (!isRetryableError(err)) {
        throw err;
      }
      if (attempt < retries) {
        await sleep(baseDelayMs * Math.pow(2, attempt));
        continue;
      }
    }
  }
  if (!okResponse) {
    throw lastErr ?? new Error('Network request failed');
  }
  if (okResponse.status === 204) {
    return undefined as T;
  }
  const text = await okResponse.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}

export interface FlushResult {
  flushed: number;
  remaining: QueuedMutation[];
  dropped: QueuedMutation[];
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
  if (queue.length === 0) return { flushed: 0, remaining: [], dropped: [] };

  const onlineFn = opts.isOnline ?? defaultIsOnline;
  if (!onlineFn()) {
    return { flushed: 0, remaining: queue, dropped: [], failedError: 'Offline' };
  }

  const removed: QueuedMutation[] = [];
  const dropped: QueuedMutation[] = [];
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
      removed.push(item);
    } catch (err) {
      failedError = err instanceof Error ? err.message : 'Sync failed';
      if (!isRetryableError(err)) {
        dropped.push(item);
        removed.push(item);
        continue;
      }
      break;
    }
  }

  const removedSet = new Set(removed.map((m) => `${m.key}\0${m.updatedAt}`));
  const live = readQueue(opts.storage);
  const remaining = live.filter((m) => !removedSet.has(`${m.key}\0${m.updatedAt}`));
  saveQueue(remaining, opts.storage);
  return { flushed, remaining, dropped, failedError };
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
  if (blob === file) {
    return { blob, dataUrl, filename: file.name };
  }
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'upload';
  const ext =
    blob.type === 'image/webp'
      ? 'webp'
      : blob.type === 'image/png'
      ? 'png'
      : blob.type === 'image/jpeg'
      ? 'jpg'
      : blob.type === 'image/gif'
      ? 'gif'
      : blob.type === 'image/svg+xml'
      ? 'svg'
      : '';
  const filename = ext ? `${baseName}.${ext}` : file.name;
  return { blob, dataUrl, filename };
}
