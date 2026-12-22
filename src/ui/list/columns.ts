import type { MessageKey } from '../../i18n';
import type { Formatters } from '../../i18n/format';
import type { Cell, ListRow } from './useListRows';

export interface Column {
  id: string;
  label: MessageKey;
  numeric?: boolean;
  /** Null always goes to the end, whatever the direction. */
  sortValue: (row: ListRow) => string | number | null;
  render: (row: ListRow, f: Formatters) => Cell<string>;
}

export interface Sort {
  column: string;
  descending: boolean;
}

const valueOf = <T>(cell: Cell<T>): T | null => (cell.state === 'ok' ? cell.value : null);

const shown = <T>(cell: Cell<T>, format: (value: NoInfer<T>) => string): Cell<string> =>
  cell.state === 'ok' ? { state: 'ok', value: format(cell.value) } : cell;

const same = (text: string) => text;
const missing: Cell<string> = { state: 'missing' };
const known = (value: number | null, format: (value: number) => string): Cell<string> =>
  value === null ? missing : { state: 'ok', value: format(value) };

/** Name and reference are drawn apart: they have controls. */
export const COLUMNS: Column[] = [
  {
    id: 'municipality',
    label: 'search.municipality',
    sortValue: (r) => valueOf(r.municipality),
    render: (r) => shown(r.municipality, same),
  },
  {
    id: 'polygonParcel',
    label: 'list.polygonParcel',
    // Numeric order of polygon and parcel, not alphabetical.
    sortValue: (r) => (r.polygonParcel ? r.ref14.slice(5) : null),
    render: (r) => (r.polygonParcel ? { state: 'ok', value: r.polygonParcel } : missing),
  },
  {
    id: 'place',
    label: 'cadastre.placeName',
    sortValue: (r) => valueOf(r.place),
    render: (r) => shown(r.place, same),
  },
  {
    id: 'official',
    label: 'list.registered',
    numeric: true,
    sortValue: (r) => r.official,
    render: (r, f) => known(r.official, (v) => f.num(v)),
  },
  {
    id: 'area',
    label: 'list.calculated',
    numeric: true,
    sortValue: (r) => r.area,
    render: (r, f) => known(r.area, (v) => f.num(v)),
  },
  {
    id: 'hectares',
    label: 'list.hectares',
    numeric: true,
    sortValue: (r) => r.area,
    render: (r, f) => known(r.area, (v) => f.num(v / 10_000, 2)),
  },
  {
    id: 'ferrados',
    label: 'measures.ferrados',
    numeric: true,
    sortValue: (r) => valueOf(r.ferrados),
    render: (r, f) => shown(r.ferrados, (v) => f.num(v, v < 1 ? 2 : 1)),
  },
  {
    id: 'elevation',
    label: 'list.elevation',
    numeric: true,
    sortValue: (r) => valueOf(r.elevation),
    render: (r, f) => shown(r.elevation, (v) => f.unit(v, 0, 'm')),
  },
  {
    id: 'slope',
    label: 'list.slope',
    numeric: true,
    sortValue: (r) => valueOf(r.slope),
    render: (r, f) => shown(r.slope, (v) => f.percent(v / 100)),
  },
  {
    id: 'use',
    label: 'list.use',
    sortValue: (r) => valueOf(r.use),
    render: (r) => shown(r.use, same),
  },
  {
    id: 'access',
    label: 'list.access',
    numeric: true,
    sortValue: (r) => valueOf(r.access),
    render: (r, f) => shown(r.access, (v) => (v < 1 ? f.unit(0, 0, 'm') : f.distance(v))),
  },
];

const OWN: Pick<Column, 'id' | 'label' | 'sortValue'>[] = [
  { id: 'name', label: 'list.name', sortValue: (r) => r.name },
  { id: 'ref', label: 'cadastre.reference', sortValue: (r) => r.ref14 },
];

export const SORTABLE = [...OWN, ...COLUMNS.map(({ id, label, sortValue }) => ({ id, label, sortValue }))];

export function sortRows(rows: ListRow[], sort: Sort | null): ListRow[] {
  const column = SORTABLE.find((c) => c.id === sort?.column);
  if (!sort || !column) return rows;
  const direction = sort.descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = column.sortValue(a);
    const y = column.sortValue(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const order =
      typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x).localeCompare(String(y), 'gl', { numeric: true });
    return order * direction;
  });
}

export interface Totals {
  count: number;
  official: number | null;
  area: number;
  /** Null if the ferrado of some municipality is unknown. */
  ferrados: number | null;
}

const sum = (values: (number | null)[]): number | null =>
  values.reduce<number | null>((total, v) => (total === null || v === null ? null : total + v), 0);

export function totalsOf(rows: ListRow[]): Totals {
  const loaded = rows.filter((r) => r.loaded);
  return {
    count: loaded.length,
    official: sum(loaded.map((r) => r.official)),
    area: loaded.reduce((total, r) => total + (r.area ?? 0), 0),
    ferrados: sum(loaded.map((r) => valueOf(r.ferrados))),
  };
}
