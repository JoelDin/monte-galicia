import { useCallback, useSyncExternalStore } from 'react';
import { LidarError, ServiceError } from '../domain/errors';
import type { LidarErrorCode, ServiceErrorCode } from '../domain/types';

export type FailureCode = ServiceErrorCode | LidarErrorCode;

export type Resource<T> =
  | { status: 'idle' | 'loading'; value?: undefined }
  | { status: 'ok'; value: T }
  | { status: 'error'; code: FailureCode; value?: undefined };

/** A keyed asynchronous value. Requests with the same key share one load. */
export interface ResourceRequest<T> {
  key: string;
  load: (signal: AbortSignal) => Promise<T>;
}

export function failureCode(error: unknown): FailureCode {
  if (error instanceof ServiceError || error instanceof LidarError) return error.code;
  return 'bad-response';
}

const IDLE: Resource<never> = { status: 'idle' };
const LOADING: Resource<never> = { status: 'loading' };

class Entry<T> {
  private snapshot: Resource<T> = IDLE;
  private readonly listeners = new Set<() => void>();
  private controller: AbortController | null = null;

  constructor(private readonly loader: (signal: AbortSignal) => Promise<T>) {}

  get inUse(): boolean {
    return this.listeners.size > 0;
  }

  readonly get = (): Resource<T> => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    if (this.snapshot.status === 'idle') this.start();
    return () => {
      this.listeners.delete(listener);
      // Deferred so that a component swapping places with another one does not restart the load.
      setTimeout(() => {
        if (this.listeners.size === 0 && this.snapshot.status === 'loading') {
          this.controller?.abort();
          this.snapshot = IDLE;
        }
      }, 0);
    };
  };

  readonly retry = (): void => {
    this.controller?.abort();
    this.start();
  };

  private start(): void {
    const controller = new AbortController();
    this.controller = controller;
    this.set(LOADING);
    this.loader(controller.signal).then(
      (value) => {
        if (this.controller === controller && !controller.signal.aborted) this.set({ status: 'ok', value });
      },
      (error: unknown) => {
        if (this.controller === controller && !controller.signal.aborted)
          this.set({ status: 'error', code: failureCode(error) });
      },
    );
  }

  private set(next: Resource<T>): void {
    this.snapshot = next;
    for (const listener of [...this.listeners]) listener();
  }
}

const entries = new Map<string, Entry<unknown>>();

/** Terrain models and orthophotos weigh several megabytes: only the last ones stay in memory. */
const HEAVY = /^(?:terrain|heights|ortho):/;
const HEAVY_KEPT = 4;

function dropOldHeavy(): void {
  const idle = [...entries].filter(([key, entry]) => HEAVY.test(key) && !entry.inUse);
  for (const [key] of idle.slice(0, Math.max(0, idle.length - HEAVY_KEPT))) entries.delete(key);
}

export function resourceEntry<T>(request: ResourceRequest<T>): Entry<T> {
  let entry = entries.get(request.key) as Entry<T> | undefined;
  if (!entry) {
    if (HEAVY.test(request.key)) dropOldHeavy();
    entry = new Entry(request.load);
    entries.set(request.key, entry as Entry<unknown>);
  }
  return entry;
}

/** Drops cached values whose key starts with the prefix (memory only; the HTTP cache is separate). */
export function forgetResources(prefix: string): void {
  for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key);
}

const noSubscription = () => () => {};
const idleSnapshot = () => IDLE;
const noRetry = () => {};

export function useResource<T>(request: ResourceRequest<T> | null): Resource<T> & { retry: () => void } {
  const entry = request ? resourceEntry(request) : null;
  const snapshot = useSyncExternalStore<Resource<T>>(
    entry?.subscribe ?? noSubscription,
    entry?.get ?? idleSnapshot,
  );
  return { ...snapshot, retry: entry?.retry ?? noRetry };
}

/** Same as useResource for a variable number of requests (combined view of several plots). */
export function useResourceList<T>(requests: ResourceRequest<T>[]): Resource<T>[] {
  const list = requests.map(resourceEntry);
  const key = requests.map((r) => r.key).join('|');
  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = key ? key.split('|').map((k) => entries.get(k)?.subscribe(listener)) : [];
      return () => stops.forEach((stop) => stop?.());
    },
    [key],
  );
  useSyncExternalStore(subscribe, () => list.map((e) => e.get().status).join());
  return list.map((e) => e.get());
}
