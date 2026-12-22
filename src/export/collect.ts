import { heightClassesRequest, terrainFiguresRequest } from '../app/requests';
import { isTooSpread } from '../app/useTerrain';
import { findAccess } from '../access';
import { ServiceError } from '../domain/errors';
import type {
  AccessResult,
  Building,
  ContextItem,
  FerradoValue,
  Parcel,
  ParcelAttributes,
  PlotMetrics,
  PointCloud,
  SourceId,
  Sourced,
  TerrainGrid,
  TerrainMetrics,
  VegetationStats,
} from '../domain/types';
import { plotMetrics } from '../lib/geometry';
import { vegetationFromCloud } from '../lidar';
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
import { ferradoFor } from '../services/ferrado';
import { terrainMetrics, vegetationFromClasses } from '../services/terrain';

type Context = Sourced<ContextItem[]>;

/** Everything known about one plot. */
export interface PlotReport {
  ref14: string;
  userName: string | null;
  notes: string | null;
  /** The user's own columns, brought by an imported file, by header. */
  extra: Record<string, string | number>;
  parcel: Parcel;
  metrics: PlotMetrics;
  /** Null when the municipality is unknown or has no single reliable value. */
  ferrado: FerradoValue | null;
  attributes: Sourced<ParcelAttributes>;
  buildings: Sourced<Building[]>;
  terrain: Sourced<TerrainMetrics>;
  vegetation: Sourced<VegetationStats>;
  sigpac: Context;
  mvmc: Context;
  natura: Context;
  protectedAreas: Context;
  fires: Context;
  geology: Context;
  water: Context;
  access: Sourced<AccessResult>;
}

export interface ReportItem {
  ref14: string;
  userName?: string | null;
  notes?: string | null;
  extra?: Record<string, string | number>;
  /** Files the user imported for this plot. The panel prefers them to the web services, and so does the report. */
  terrainFile?: TerrainGrid | null;
  cloud?: PointCloud | null;
}

export interface FailedReport {
  ref14: string;
  error: unknown;
}

/** Plots collected at the same time: every plot makes some twenty requests to shared public services. */
const PARALLEL = 2;
const HEIGHTS_DATE = '2009/2010';

const isAbort = (e: unknown): boolean => e instanceof ServiceError && e.code === 'aborted';

/** Like the `Sourced` services: a failure becomes status 'error' and only an abort goes through. */
async function settle<T>(source: SourceId, run: () => Promise<Sourced<T>>): Promise<Sourced<T>> {
  try {
    return await run();
  } catch (e) {
    if (isAbort(e)) throw e;
    // 'not-found' is an answer: the source does not cover the plot, or the plot exceeds its limits.
    const status = e instanceof ServiceError && e.code === 'not-found' ? 'missing' : 'error';
    return { value: null, source, date: null, status };
  }
}

export async function collectReport(
  ref14: string,
  opts: Omit<ReportItem, 'ref14'> & { signal?: AbortSignal } = {},
): Promise<PlotReport> {
  const { signal = new AbortController().signal, terrainFile, cloud } = opts;
  const parcel = await fetchParcel(ref14, signal);
  const plot = parcel.geometry;
  const spread = isTooSpread({ key: ref14, plots: [], geometry: plot });

  const terrain = () =>
    settle<TerrainMetrics>('xunta-mdt2', async () => {
      if (!terrainFile && spread) return { value: null, source: 'xunta-mdt2', date: null, status: 'missing' };
      const { metrics, source, date, stale } = terrainFile
        ? { ...terrainFile, metrics: terrainMetrics(terrainFile, plot) }
        : await terrainFiguresRequest(ref14, plot).load(signal);
      return {
        value: metrics,
        source,
        date,
        status: metrics ? 'ok' : 'missing',
        ...(stale ? { stale: true } : {}),
      };
    });

  const vegetation = () =>
    settle<VegetationStats>('xunta-alturas', async () => {
      const source = cloud ? 'lidar-local' : 'xunta-alturas';
      const date = cloud ? cloud.date : HEIGHTS_DATE;
      if (!cloud && spread) return { value: null, source, date, status: 'missing', estimate: true };
      const value = cloud
        ? vegetationFromCloud(cloud, plot)
        : vegetationFromClasses(await heightClassesRequest(ref14, plot).load(signal), plot);
      const status = value ? 'ok' : 'missing';
      return { value, source, date, status, estimate: true };
    });

  const [
    attributes,
    buildings,
    ground,
    trees,
    sigpac,
    mvmc,
    natura,
    protectedAreas,
    fires,
    geology,
    water,
    access,
  ] = await Promise.all([
    settle('catastro-datos', () => fetchAttributes(ref14, signal)),
    settle('catastro-edificios', () => fetchBuildings(plot, signal, ref14)),
    terrain(),
    vegetation(),
    settle('sigpac', () => fetchSigpac(ref14, plot, signal)),
    settle('xunta-mvmc', () => fetchMvmc(plot, signal)),
    settle('eea-natura', () => fetchNatura(plot, signal)),
    settle('eea-cdda', () => fetchProtected(plot, signal)),
    settle('effis', () => fetchFires(plot, signal)),
    settle('igme-geode', () => fetchGeology(plot, signal)),
    settle('ign-hidrografia', () => fetchWater(plot, signal)),
    settle('ign-transportes', () => findAccess(plot, signal)),
  ]);

  return {
    ref14,
    userName: opts.userName?.trim() || null,
    notes: opts.notes?.trim() || null,
    extra: opts.extra ?? {},
    parcel,
    metrics: plotMetrics(plot),
    ferrado: ferradoFor(attributes.value?.municipality ?? null),
    attributes,
    buildings,
    terrain: ground,
    vegetation: trees,
    sigpac,
    mvmc,
    natura,
    protectedAreas,
    fires,
    geology,
    water,
    access,
  };
}

/**
 * Reports in the order of `items`. A plot that does not exist, or whose outline cannot be downloaded, goes
 * to `failed` and the rest go on. Rejects only when aborted.
 */
export async function collectReports(
  items: ReportItem[],
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number, ref14: string) => void } = {},
): Promise<{ reports: PlotReport[]; failed: FailedReport[] }> {
  const { signal, onProgress } = opts;
  const results = new Array<PlotReport | FailedReport>(items.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < items.length) {
      if (signal?.aborted) throw new ServiceError('aborted', 'catastro-wfs');
      const index = next++;
      const item = items[index];
      try {
        results[index] = await collectReport(item.ref14, { ...item, signal });
      } catch (error) {
        if (signal?.aborted || isAbort(error)) throw error;
        results[index] = { ref14: item.ref14, error };
      }
      onProgress?.(++done, items.length, item.ref14);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, worker));
  return {
    reports: results.filter((r): r is PlotReport => !('error' in r)),
    failed: results.filter((r): r is FailedReport => 'error' in r),
  };
}
