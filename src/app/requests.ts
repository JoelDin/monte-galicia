import type { BBox, MultiPolygon, SourceId, TerrainMetrics } from '../domain/types';
import { findAccess } from '../access';
import { bboxOf, expandBBox } from '../lib/geometry';
import { findLidarTiles } from '../lidar';
import { fetchAttributes, fetchBuildings, fetchParcel } from '../services/catastro';
import {
  fetchFires,
  fetchGeology,
  fetchMvmc,
  fetchNatura,
  fetchProtected,
  fetchSigpac,
  fetchWater,
} from '../services/context';
import { loadHeightClasses, loadTerrain, terrainMetrics } from '../services/terrain';
import type { ResourceRequest } from './resources';

function request<T>(key: string, load: (signal: AbortSignal) => Promise<T>): ResourceRequest<T> {
  return { key, load };
}

/** Cells of the model of the 3D scene. */
const SCENE_CELLS = 1_200_000;

/** Terrain is loaded once with the margin the 3D scene needs and shared with the data panel. */
export function terrainBBox(plot: MultiPolygon): BBox {
  const [x0, y0, x1, y1] = bboxOf(plot);
  const margin = Math.min(700, Math.max(140, Math.max(x1 - x0, y1 - y0) * 0.35));
  return expandBBox([x0, y0, x1, y1], margin);
}

export const parcelRequest = (ref14: string) =>
  request(`parcel:${ref14}`, (signal) => fetchParcel(ref14, signal));

export const attributesRequest = (ref14: string) =>
  request(`attributes:${ref14}`, (signal) => fetchAttributes(ref14, signal));

export const buildingsRequest = (ref14: string, plot: MultiPolygon) =>
  request(`buildings:${ref14}`, (signal) => fetchBuildings(plot, signal, ref14));

export const terrainRequest = (key: string, plot: MultiPolygon) =>
  request(`terrain:${key}`, (signal) => loadTerrain(terrainBBox(plot), signal, { maxCells: SCENE_CELLS }));

export interface TerrainFigures {
  /** Null when the model has no data on the plot. */
  metrics: TerrainMetrics | null;
  source: SourceId;
  date: string | null;
  stale: boolean;
}

/**
 * Altitudes and slopes. The model of the 3D scene has a wide margin, so for large plots its cells are coarser and
 * flatten the slopes. In that case the plot alone is asked for, with the cells of the original model.
 */
async function loadFigures(plot: MultiPolygon, signal: AbortSignal): Promise<TerrainFigures> {
  let bbox = terrainBBox(plot);
  let maxCells = SCENE_CELLS;
  if (((bbox[2] - bbox[0]) / 2 + 2) * ((bbox[3] - bbox[1]) / 2 + 2) > SCENE_CELLS) {
    bbox = expandBBox(bboxOf(plot), 10);
    maxCells = 4_000_000;
  }
  const grid = await loadTerrain(bbox, signal, { maxCells });
  return {
    metrics: terrainMetrics(grid, plot),
    source: grid.source,
    date: grid.date,
    stale: grid.stale ?? false,
  };
}

export const terrainFiguresRequest = (key: string, plot: MultiPolygon) =>
  request(`figures:${key}`, (signal) => loadFigures(plot, signal));

export const heightClassesRequest = (key: string, plot: MultiPolygon) =>
  request(`heights:${key}`, (signal) => loadHeightClasses(expandBBox(bboxOf(plot), 10), signal));

export const tilesRequest = (key: string, plot: MultiPolygon) =>
  request(`tiles:${key}`, (signal) => findLidarTiles(plot, signal));

export const accessRequest = (key: string, plot: MultiPolygon) =>
  request(`access:${key}`, (signal) => findAccess(plot, signal));

export const CONTEXT_KINDS = ['sigpac', 'mvmc', 'natura', 'protected', 'fire', 'geology', 'water'] as const;
export type ContextKind = (typeof CONTEXT_KINDS)[number];

export function contextRequest(kind: ContextKind, ref14: string, plot: MultiPolygon) {
  return request(`context:${kind}:${ref14}`, (signal) => {
    switch (kind) {
      case 'sigpac':
        return fetchSigpac(ref14, plot, signal);
      case 'mvmc':
        return fetchMvmc(plot, signal);
      case 'natura':
        return fetchNatura(plot, signal);
      case 'protected':
        return fetchProtected(plot, signal);
      case 'fire':
        return fetchFires(plot, signal);
      case 'geology':
        return fetchGeology(plot, signal);
      case 'water':
        return fetchWater(plot, signal);
    }
  });
}

/** At most this many terrain models in memory at once while the list fills in. */
const SUMMARY_SLOTS = 3;
let running = 0;
const queue: (() => void)[] = [];

async function withSlot<T>(task: () => Promise<T>): Promise<T> {
  if (running >= SUMMARY_SLOTS) await new Promise<void>((resolve) => queue.push(resolve));
  else running++;
  try {
    return await task();
  } finally {
    const next = queue.shift();
    if (next) next();
    else running--;
  }
}

/** Only the figures: the model itself is dropped, so a long list does not fill the memory. */
export const terrainSummaryRequest = (ref14: string, plot: MultiPolygon) =>
  request(`summary:${ref14}`, (signal) => withSlot(async () => (await loadFigures(plot, signal)).metrics));
