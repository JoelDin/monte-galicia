import { LidarError } from '../domain/errors';
import type { MultiPolygon, PointCloud, TerrainGrid } from '../domain/types';
import type { ProcessInput } from './process';
import type { WorkerMessage } from './worker';

export interface ImportOptions {
  /** Metres around the plot that are kept too. Default 25. */
  buffer?: number;
  /** The cloud is thinned evenly above this number. Default 3 million. */
  maxPoints?: number;
  /** Used for heights where the file has no ground points nearby. */
  terrain?: TerrainGrid | null;
  signal?: AbortSignal;
  onProgress?: (fraction: number, file: string) => void;
}

/** Reads .las, .laz or .zip files in a worker and keeps the points of the plot. Nothing leaves the browser. */
export function importLidar(
  files: File[],
  plot: MultiPolygon,
  opts: ImportOptions = {},
): Promise<PointCloud> {
  const { signal, onProgress, ...rest } = opts;
  if (signal?.aborted) return Promise.reject(new LidarError('aborted'));
  if (files.length === 0) return Promise.reject(new LidarError('not-las', 'no files'));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const close = () => {
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      close();
      reject(new LidarError('aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data.type === 'progress') {
        onProgress?.(data.fraction, data.file);
        return;
      }
      close();
      if (data.type === 'done') resolve(data.cloud);
      else reject(new LidarError(data.code, data.message));
    };
    // Without a message: the worker did not load or ran out of memory.
    worker.onerror = (e) => {
      close();
      reject(new LidarError('too-large', e.message || 'worker failed'));
    };
    const input: ProcessInput = { files, plot, ...rest };
    worker.postMessage(input);
  });
}
