import { createStore, get, set } from 'idb-keyval';
import { ServiceError } from '../domain/errors';
import type { SourceId } from '../domain/types';

export interface FetchOptions {
  source: SourceId;
  /** Per-attempt timeout. */
  timeoutMs?: number;
  /** Extra attempts after a network error, timeout, 429 or 5xx. */
  retries?: number;
  /** How long a cached response is considered fresh. 0 disables the cache. */
  ttlMs?: number;
  signal?: AbortSignal;
  /**
   * Throws if the body is an error in disguise (these services answer HTTP 200 with an exception inside).
   * It runs before caching, so an error is never stored as a valid response.
   */
  validate?: (body: ArrayBuffer) => void;
}

export interface Fetched<T> {
  data: T;
  /** ISO timestamp of the real download, also when it comes from cache. */
  fetchedAt: string;
  /** Served from an expired cache entry because the service failed. */
  stale: boolean;
}

interface CacheEntry {
  at: number;
  body: ArrayBuffer;
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

/** Simultaneous requests allowed per host: these are shared public services. */
const MAX_PER_HOST = 4;

const active = new Map<string, number>();
const waiting = new Map<string, (() => void)[]>();
const inFlight = new Map<string, Promise<Fetched<ArrayBuffer>>>();

let store: ReturnType<typeof createStore> | null = null;
function cacheStore() {
  if (typeof indexedDB === 'undefined') return null;
  if (!store) {
    store = createStore('monte-http', 'responses');
    void dropOld(store);
  }
  return store;
}

/** Older copies are not worth their space, not even when the service is down. */
const KEEP_MS = 120 * DAY;

/** One by one, so that the answers are never all in memory. */
async function dropOld(from: ReturnType<typeof createStore>): Promise<void> {
  try {
    await from('readwrite', (responses) => {
      const request = responses.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if (Date.now() - (cursor.value as CacheEntry).at > KEEP_MS) cursor.delete();
        cursor.continue();
      };
    });
  } catch {
    // Blocked storage.
  }
}

async function readCache(url: string): Promise<CacheEntry | undefined> {
  const s = cacheStore();
  if (!s) return undefined;
  try {
    return await get<CacheEntry>(url, s);
  } catch {
    return undefined; // Private browsing or blocked storage: work without cache.
  }
}

async function writeCache(url: string, entry: CacheEntry): Promise<void> {
  const s = cacheStore();
  if (!s) return;
  try {
    await set(url, entry, s);
  } catch {
    // Quota exceeded: the app still works online.
  }
}

async function acquire(host: string): Promise<void> {
  const n = active.get(host) ?? 0;
  if (n < MAX_PER_HOST) {
    active.set(host, n + 1);
    return;
  }
  await new Promise<void>((resolve) => {
    const queue = waiting.get(host) ?? [];
    queue.push(resolve);
    waiting.set(host, queue);
  });
}

function release(host: string): void {
  const next = waiting.get(host)?.shift();
  if (next) next();
  else active.set(host, Math.max(0, (active.get(host) ?? 1) - 1));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function attempt(url: string, source: SourceId, timeoutMs: number): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (response.ok) return await response.arrayBuffer();
  } catch (e) {
    const timedOut = e instanceof DOMException && e.name === 'TimeoutError';
    throw new ServiceError(timedOut ? 'timeout' : 'network', source, String(e));
  }
  if (response.status === 429) throw new ServiceError('rate-limit', source);
  throw new ServiceError('http', source, `${source}: HTTP ${response.status}`);
}

type DownloadOptions = Required<Omit<FetchOptions, 'signal' | 'validate'>> & Pick<FetchOptions, 'validate'>;

async function download(url: string, o: DownloadOptions): Promise<Fetched<ArrayBuffer>> {
  const cached = o.ttlMs > 0 ? await readCache(url) : undefined;
  if (cached && Date.now() - cached.at < o.ttlMs) {
    return { data: cached.body, fetchedAt: new Date(cached.at).toISOString(), stale: false };
  }
  const host = new URL(url).host;
  let last: unknown;
  for (let i = 0; i <= o.retries; i++) {
    if (i > 0) await sleep(600 * 2 ** (i - 1));
    await acquire(host);
    try {
      const body = await attempt(url, o.source, o.timeoutMs);
      o.validate?.(body);
      const at = Date.now();
      if (o.ttlMs > 0) await writeCache(url, { at, body });
      return { data: body, fetchedAt: new Date(at).toISOString(), stale: false };
    } catch (e) {
      last = e;
      // The service itself said so (`validate`): neither retry nor show an old copy of something that no longer exists.
      // An HTTP 404 is not that: it is a service that moved.
      if (e instanceof ServiceError && e.code === 'not-found') throw e;
    } finally {
      release(host);
    }
  }
  if (cached) return { data: cached.body, fetchedAt: new Date(cached.at).toISOString(), stale: true };
  throw last;
}

/** GET with per-host concurrency limit, timeout, retries, persistent cache and stale fallback. */
export async function fetchBuffer(url: string, options: FetchOptions): Promise<Fetched<ArrayBuffer>> {
  const { signal, source, timeoutMs = 20_000, retries = 1, ttlMs = 7 * DAY, validate } = options;
  if (signal?.aborted) throw new ServiceError('aborted', source);
  let shared = inFlight.get(url);
  if (!shared) {
    shared = download(url, { source, timeoutMs, retries, ttlMs, validate }).finally(() =>
      inFlight.delete(url),
    );
    inFlight.set(url, shared);
  }
  if (!signal) return shared;
  // The shared download goes on (it fills the cache); only this caller stops waiting.
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new ServiceError('aborted', source));
    signal.addEventListener('abort', onAbort, { once: true });
    shared.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

export async function fetchText(url: string, options: FetchOptions): Promise<Fetched<string>> {
  const r = await fetchBuffer(url, options);
  const head = new TextDecoder('latin1').decode(r.data.slice(0, 120));
  const encoding = /encoding=["']([\w-]+)["']/i.exec(head)?.[1] ?? 'utf-8';
  return { ...r, data: new TextDecoder(encoding).decode(r.data) };
}

export async function fetchJson<T>(url: string, options: FetchOptions): Promise<Fetched<T>> {
  const validate = (body: ArrayBuffer) => {
    options.validate?.(body);
    try {
      JSON.parse(new TextDecoder().decode(body));
    } catch {
      throw new ServiceError('bad-response', options.source);
    }
  };
  const r = await fetchText(url, { ...options, validate });
  try {
    return { ...r, data: JSON.parse(r.data) as T };
  } catch {
    throw new ServiceError('bad-response', options.source);
  }
}
