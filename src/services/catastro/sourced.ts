import { ServiceError } from '../../domain/errors';
import type { SourceId, Sourced } from '../../domain/types';

interface Answer<T> {
  /** null means that the service answered and has no data. */
  value: T | null;
  date?: string | null;
  fetchedAt?: string;
  stale?: boolean;
}

/** Turns a service failure into status 'error', so one outage never hides the rest. Aborts still reject. */
export async function sourced<T>(source: SourceId, run: () => Promise<Answer<T>>): Promise<Sourced<T>> {
  try {
    const { value, date = null, fetchedAt, stale } = await run();
    return {
      value,
      source,
      date,
      status: value === null ? 'missing' : 'ok',
      ...(fetchedAt ? { fetchedAt } : {}),
      ...(stale ? { stale } : {}),
    };
  } catch (e) {
    if (e instanceof ServiceError && e.code === 'aborted') throw e;
    if (e instanceof ServiceError && e.code === 'not-found') {
      return { value: null, source, date: null, status: 'missing' };
    }
    const error = e instanceof ServiceError ? e.code : 'bad-response';
    return { value: null, source, date: null, status: 'error', error };
  }
}
