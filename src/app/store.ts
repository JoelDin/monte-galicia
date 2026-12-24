import { create } from 'zustand';
import type {
  MultiPolygon,
  Parcel,
  PlotMetrics,
  PointCloud,
  RefcatResult,
  TerrainGrid,
  XY,
} from '../domain/types';
import type { Lang } from '../i18n/lang';
import type { FailureCode } from './resources';

export type PlotEntry =
  | { ref14: string; status: 'loading' }
  | { ref14: string; status: 'error'; code: FailureCode }
  | { ref14: string; status: 'ok'; parcel: Parcel; metrics: PlotMetrics };

export type LoadedPlot = Extract<PlotEntry, { status: 'ok' }>;

export type ViewMode = '2d' | '3d' | 'list';
export type BaseId = 'ortho' | 'topo' | 'relief' | 'osm';
export const OVERLAY_IDS = [
  'cadastre',
  'neighbours',
  'buildings',
  'sigpac',
  'mvmc',
  'natura',
  'protected',
  'fire',
  'water',
  'contours',
] as const;
export type OverlayId = (typeof OVERLAY_IDS)[number];
export type MapTool = 'pick' | 'distance' | 'area' | 'profile';

/** Key of the combined view of all plots. */
export const ALL = 'all';

export type GpsErrorCode = 'denied' | 'unavailable' | 'timeout' | 'unsupported' | 'insecure';
export interface GpsState {
  status: 'off' | 'waiting' | 'on' | 'error';
  error: GpsErrorCode | null;
  position: XY | null;
  /** Radius of 95 % confidence reported by the device, metres. */
  accuracy: number | null;
  /** Degrees clockwise from north. */
  heading: number | null;
  awake: boolean;
}
export const GPS_OFF: GpsState = {
  status: 'off',
  error: null,
  position: null,
  accuracy: null,
  heading: null,
  awake: false,
};

/** Data the user imported from disk, valid only for the plots it was clipped to. */
export interface Imported<T> {
  scope: string;
  data: T;
}

export type RejectedRef = Extract<RefcatResult, { ok: false }>;

export interface AppState {
  lang: Lang;
  plots: PlotEntry[];
  /** References of the last search that are not valid, kept next to the ones that did load. */
  rejected: RejectedRef[];
  /** The plots came from a link and are not the saved list, which stays as it was. */
  linked: boolean;
  /** Not from a link but from the Back button of the browser: the user has changed the list since. */
  returned: boolean;
  /** Last plot removed and its place, while it can be undone. */
  removed: { ref14: string; at: number } | null;
  /** The last change came from the map itself, which must not move under the user's hand. */
  keepView: boolean;
  /** Plots ticked in the list view. None means all of them. */
  chosen: string[];
  /** ref14 of the plot on the panel, or ALL. */
  active: string;
  view: ViewMode;
  /** null: chosen by the app (topographic at the start, orthophoto with a plot). */
  base: BaseId | null;
  overlays: Record<OverlayId, boolean>;
  cadastreOpacity: number;
  tool: MapTool | null;
  profileLine: XY[] | null;
  profileCursor: XY | null;
  accessPaved: boolean;
  gps: GpsState;
  cloud: Imported<PointCloud> | null;
  terrainFile: Imported<TerrainGrid> | null;
}

const NO_OVERLAYS = Object.fromEntries(OVERLAY_IDS.map((id) => [id, false])) as Record<OverlayId, boolean>;

export const INITIAL_STATE: AppState = {
  lang: 'gl',
  plots: [],
  rejected: [],
  linked: false,
  returned: false,
  removed: null,
  keepView: false,
  chosen: [],
  active: ALL,
  view: '2d',
  base: null,
  overlays: { ...NO_OVERLAYS, cadastre: true },
  cadastreOpacity: 0.65,
  tool: null,
  profileLine: null,
  profileCursor: null,
  accessPaved: false,
  gps: GPS_OFF,
  cloud: null,
  terrainFile: null,
};

export const useStore = create<AppState>()(() => INITIAL_STATE);

/**
 * Plots that the export and the image are about: the ticked ones, or all. It includes those that failed or
 * are still loading, so that the result can say what is missing.
 */
export const chosenRefs = ({ plots, chosen }: Pick<AppState, 'plots' | 'chosen'>): string[] =>
  chosen.length > 0 ? chosen : plots.map((p) => p.ref14);

export const isLoaded = (plot: PlotEntry): plot is LoadedPlot => plot.status === 'ok';

/** What the panel and the 3D scene are about: one plot, or all of them together. */
export interface Scope {
  key: string;
  plots: LoadedPlot[];
  geometry: MultiPolygon;
}

export function scopeOf(plots: PlotEntry[], active: string): Scope | null {
  const loaded = plots.filter(isLoaded);
  const selected = active === ALL ? loaded : loaded.filter((p) => p.ref14 === active);
  if (selected.length === 0) return null;
  return {
    key: selected.map((p) => p.ref14).join('+'),
    plots: selected,
    geometry: selected.flatMap((p) => p.parcel.geometry),
  };
}
