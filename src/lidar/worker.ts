import wasmUrl from 'laz-perf/lib/worker/laz-perf.wasm?url';
import { LidarError } from '../domain/errors';
import type { LidarErrorCode, PointCloud } from '../domain/types';
import { processLidar, type ProcessInput } from './process';

export type WorkerMessage =
  | { type: 'progress'; fraction: number; file: string }
  | { type: 'done'; cloud: PointCloud }
  | { type: 'error'; code: LidarErrorCode; message: string };

// Only the part of the worker scope used here: the project compiles with the DOM library too.
const scope = self as unknown as {
  postMessage(message: WorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<ProcessInput>) => void) | null;
};

async function loadLaz() {
  const { default: create } = await import('laz-perf/lib/worker/laz-perf.js');
  return create({ locateFile: () => wasmUrl });
}

scope.onmessage = async ({ data }) => {
  let last = 0;
  try {
    const cloud = await processLidar(data, {
      loadLaz,
      onProgress: (fraction, file) => {
        const now = performance.now();
        if (now - last < 100 && fraction < 1) return;
        last = now;
        scope.postMessage({ type: 'progress', fraction, file });
      },
    });
    const buffers = [cloud.positions, cloud.heights, cloud.classes, cloud.colors].flatMap((a) =>
      a ? [a.buffer as ArrayBuffer] : [],
    );
    scope.postMessage({ type: 'done', cloud }, buffers);
  } catch (e) {
    const code = e instanceof LidarError ? e.code : e instanceof RangeError ? 'too-large' : 'corrupt';
    scope.postMessage({ type: 'error', code, message: String(e) });
  }
};
