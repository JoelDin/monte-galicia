import type { TerrainGrid } from '../domain/types';
import { bboxOf } from '../lib/geometry';
import { terrainRequest } from './requests';
import { useResource, type Resource } from './resources';
import { useStore, type Scope } from './store';

/** Beyond this the plots are in different places and a common terrain model makes no sense. */
const MAX_SPAN = 8_000;

export function isTooSpread(scope: Scope): boolean {
  const [x0, y0, x1, y1] = bboxOf(scope.geometry);
  return Math.max(x1 - x0, y1 - y0) > MAX_SPAN;
}

/** Terrain of the scope: the file imported by the user if there is one, otherwise the web service. */
export function useTerrain(scope: Scope): Resource<TerrainGrid> & { retry: () => void; imported: boolean } {
  const file = useStore((s) => (s.terrainFile?.scope === scope.key ? s.terrainFile.data : null));
  const remote = useResource(file || isTooSpread(scope) ? null : terrainRequest(scope.key, scope.geometry));
  if (file) return { status: 'ok', value: file, retry: remote.retry, imported: true };
  return { ...remote, imported: false };
}
