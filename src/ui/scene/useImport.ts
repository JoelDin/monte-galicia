import { useEffect, useRef, useState } from 'react';
import { terrainBBox } from '../../app/requests';
import { failureCode, type FailureCode } from '../../app/resources';
import { useStore, type Scope } from '../../app/store';
import type { BBox, TerrainGrid } from '../../domain/types';
import { importLidar } from '../../lidar';
import { readTerrainFile } from '../../services/terrain';

export type ImportState =
  | { status: 'idle' }
  | { status: 'working'; fraction: number; file: string }
  | { status: 'done'; cloud: boolean; terrain: boolean }
  | { status: 'error'; code: FailureCode };

const isTerrain = (file: File) => /\.tiff?$/i.test(file.name);

/** The file that covers the plot best, when several sheets are dropped together. */
async function bestTerrain(files: File[], bbox: BBox): Promise<TerrainGrid> {
  let best: { grid: TerrainGrid; cells: number } | null = null;
  let failure: unknown = null;
  for (const file of files) {
    try {
      const grid = await readTerrainFile(file, bbox);
      const cells = grid.data.reduce((n, z) => n + (Number.isNaN(z) ? 0 : 1), 0) * grid.cell ** 2;
      if (!best || cells > best.cells) best = { grid, cells };
    } catch (error) {
      failure = error;
    }
  }
  if (!best) throw failure;
  return best.grid;
}

/** Reads user files in the browser. Nothing leaves the device. */
export function useImport(scope: Scope, terrain: TerrainGrid | null) {
  const [state, setState] = useState<ImportState>({ status: 'idle' });
  const controller = useRef<AbortController>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const start = async (files: File[]) => {
    if (files.length === 0) return;
    controller.current?.abort();
    const { signal } = (controller.current = new AbortController());
    setState({ status: 'working', fraction: 0, file: files[0].name });
    try {
      const rasters = files.filter(isTerrain);
      const points = files.filter((f) => !isTerrain(f));
      let grid = terrain;
      if (rasters.length > 0) {
        grid = await bestTerrain(rasters, terrainBBox(scope.geometry));
        if (signal.aborted) return;
        useStore.setState({ terrainFile: { scope: scope.key, data: grid } });
      }
      if (points.length > 0) {
        const cloud = await importLidar(points, scope.geometry, {
          terrain: grid,
          signal,
          onProgress: (fraction, file) => {
            if (!signal.aborted) setState({ status: 'working', fraction, file });
          },
        });
        if (signal.aborted) return;
        useStore.setState({ cloud: { scope: scope.key, data: cloud } });
      }
      setState({ status: 'done', cloud: points.length > 0, terrain: rasters.length > 0 });
    } catch (error) {
      if (!signal.aborted) setState({ status: 'error', code: failureCode(error) });
    }
  };

  const cancel = () => {
    controller.current?.abort();
    setState({ status: 'idle' });
  };
  return { state, start, cancel };
}
