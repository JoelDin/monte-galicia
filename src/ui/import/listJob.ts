import { create } from 'zustand';
import { ALL, useStore } from '../../app/store';
import type { ImportErrorCode, ImportResult } from '../../import';
import { useScene } from '../scene/sceneStore';

export type ListJob =
  | { status: 'idle' }
  | { status: 'reading'; file: string; done: number; total: number }
  | { status: 'review'; file: string; result: ImportResult }
  | { status: 'failed'; message: ImportErrorCode | 'lidar-needs-plot' };

export const useListJob = create<{ job: ListJob }>()(() => ({ job: { status: 'idle' } }));

const setJob = (job: ListJob) => useListJob.setState({ job });

let controller: AbortController | null = null;

export function closeListJob(): void {
  controller?.abort();
  setJob({ status: 'idle' });
}

export async function readListFile(file: File): Promise<void> {
  controller?.abort();
  const { signal } = (controller = new AbortController());
  setJob({ status: 'reading', file: file.name, done: 0, total: 0 });
  const { importList, ImportError } = await import('../../import');
  try {
    const result = await importList(file, {
      signal,
      onProgress: (done, total) =>
        signal.aborted || setJob({ status: 'reading', file: file.name, done, total }),
    });
    if (!signal.aborted) setJob({ status: 'review', file: file.name, result });
  } catch (error) {
    if (signal.aborted) return;
    setJob({ status: 'failed', message: error instanceof ImportError ? error.code : 'unreadable' });
  }
}

const LIDAR = /\.(laz|las|zip|tiff?)$/i;

/** Files dropped anywhere: LiDAR and terrain go to the 3D view of the plot, the rest is read as a list. */
export function receiveFiles(files: File[]): void {
  const lidar = files.filter((f) => LIDAR.test(f.name));
  const list = files.find((f) => !LIDAR.test(f.name));
  if (list) return void readListFile(list);
  if (lidar.length === 0) return;
  const { plots, active } = useStore.getState();
  const single = plots.length === 1 || active !== ALL;
  if (!single || !plots.some((p) => p.status === 'ok')) {
    setJob({ status: 'failed', message: 'lidar-needs-plot' });
    return;
  }
  useScene.setState({ dropped: lidar, settingsOpen: true, importing: true });
  useStore.setState({ view: '3d', tool: null });
}
