import { useMemo } from 'react';
import { nameOf, useList } from '../../app/list';
import { accessRequest, attributesRequest, terrainSummaryRequest } from '../../app/requests';
import { useResourceList, type Resource } from '../../app/resources';
import { isLoaded, type LoadedPlot, type PlotEntry } from '../../app/store';
import { splitRusticRef } from '../../lib/refcat';
import { ferradoFor, municipalityName } from '../../services/ferrado';
import { titleCase } from '../panel/titleCase';

/** Value of a service in a table cell. */
export type Cell<T> =
  { state: 'loading' } | { state: 'failed' } | { state: 'missing' } | { state: 'ok'; value: T };

export interface ListRow {
  ref14: string;
  plot: PlotEntry;
  loaded: LoadedPlot | null;
  name: string | null;
  polygonParcel: string | null;
  official: number | null;
  area: number | null;
  municipality: Cell<string>;
  place: Cell<string>;
  use: Cell<string>;
  ferrados: Cell<number>;
  elevation: Cell<number>;
  /** Percent. */
  slope: Cell<number>;
  /** Metres on foot. */
  access: Cell<number>;
}

function cell<S, T>(resource: Resource<S> | undefined, pick: (value: S) => T | null | undefined): Cell<T> {
  if (!resource || resource.status === 'idle' || resource.status === 'loading') return { state: 'loading' };
  if (resource.status === 'error') return { state: resource.code === 'not-found' ? 'missing' : 'failed' };
  // `Sourced` services resolve even when they fail.
  const value = resource.value as S;
  if (typeof value === 'object' && value !== null && 'status' in value && value.status === 'error')
    return { state: 'failed' };
  const picked = pick(value);
  return picked === null || picked === undefined ? { state: 'missing' } : { state: 'ok', value: picked };
}

const polygonParcel = (ref14: string): string | null => {
  const rustic = splitRusticRef(ref14);
  return rustic ? `${Number(rustic.polygon)} / ${Number(rustic.parcel)}` : null;
};

/** Columns that need several requests and some calculation per plot. */
const HEAVY = ['elevation', 'slope', 'access'];

/**
 * Terrain and access are only asked for the rows that have been on screen (`seen`), or for all of them when
 * the list is sorted by one of those columns: a list can have hundreds of plots.
 */
export function useListRows(plots: PlotEntry[], seen: ReadonlySet<string>, sortedBy?: string): ListRow[] {
  const loaded = useMemo(() => plots.filter(isLoaded), [plots]);
  const notes = useList((s) => s.notes);
  const attributes = useResourceList(loaded.map((p) => attributesRequest(p.ref14)));
  const all = sortedBy !== undefined && HEAVY.includes(sortedBy);
  const near = all ? loaded : loaded.filter((p) => seen.has(p.ref14));
  const terrain = useResourceList(near.map((p) => terrainSummaryRequest(p.ref14, p.parcel.geometry)));
  const access = useResourceList(near.map((p) => accessRequest(p.ref14, p.parcel.geometry)));
  const heavyIndex = new Map(near.map((p, i) => [p.ref14, i]));
  const index = new Map(loaded.map((p, i) => [p.ref14, i]));

  return plots.map((plot): ListRow => {
    const i = index.get(plot.ref14) ?? -1;
    const h = heavyIndex.get(plot.ref14) ?? -1;
    const data = attributes[i];
    const own = i >= 0 ? loaded[i] : null;
    return {
      ref14: plot.ref14,
      plot,
      loaded: own,
      name: nameOf(notes, plot.ref14),
      polygonParcel: polygonParcel(plot.ref14),
      official: own?.parcel.officialArea ?? null,
      area: own?.metrics.area ?? null,
      municipality: cell(data, (a) => a.value?.municipality && municipalityName(a.value.municipality)),
      place: cell(data, (a) => a.value?.placeName && titleCase(a.value.placeName)),
      use: cell(data, (a) => {
        const crops = [...(a.value?.crops ?? [])].sort((x, y) => (y.area ?? 0) - (x.area ?? 0));
        const names = [...new Set(crops.map((c) => titleCase(c.crop)).filter(Boolean))];
        // The two largest say what the plot is; the panel has them all.
        const rest = names.length > 2 ? ` +${names.length - 2}` : '';
        return names.length > 0 ? names.slice(0, 2).join(', ') + rest : a.value?.use;
      }),
      ferrados: cell(data, (a) => {
        const ferrado = ferradoFor(a.value?.municipality ?? null);
        return ferrado && own ? own.metrics.area / ferrado.squareMetres : null;
      }),
      elevation: cell(terrain[h], (m) => m?.mean),
      slope: cell(terrain[h], (m) => m?.slopeMean),
      access: cell(access[h], (a) => a.value?.nearest?.walkDistance),
    };
  });
}
