import { useStore } from '../app/store';
import type { RefcatErrorCode } from '../domain/types';
import { parseRefcat, repairRefcat, splitRusticRef } from '../lib/refcat';
import {
  type ColumnRole,
  headerKey,
  isNotes,
  isTotal,
  LOCATION_HEADERS,
  type LocationField,
  nameRank,
  ownTitles,
} from './headers';
import type { ImportedPlot, Rejection } from './index';
import { type FoundRef, findRefs, mistypedCell } from './text';

export type CellValue = string | number | boolean | Date | null;

export interface TableRow {
  /** Row of the file, from 1. */
  row: number;
  cells: CellValue[];
}

export type Location = Record<Exclude<LocationField, 'province'>, string> & { province: string | null };

/** A plot of the file whose reference still has to be asked to the Catastro. */
export interface PendingPlot extends Omit<ImportedPlot, 'ref14' | 'warning'> {
  location: Location;
  /** What to answer if the Catastro does not solve it, when the row has a reference that is wrong. */
  wrong: Rejection | null;
}

export interface TableResult {
  plots: ImportedPlot[];
  pending: PendingPlot[];
  rejected: Rejection[];
}

interface RefColumn {
  index: number;
  /** The reference is split into this column and the next one, seven characters in each. */
  split: boolean;
}

export interface TableScan {
  column: RefColumn | null;
  /** Different valid references in that column. */
  refs: number;
  /** Cells that are almost a reference. */
  almost: number;
  /** Titles of our own workbook found in a single row. */
  ownTitles: number;
  location: { header: number; columns: Partial<Record<LocationField, number>> } | null;
}

const two = (n: number) => String(n).padStart(2, '0');

/** Day first, with the time only if there is one. Files store dates without time zone, read as UTC. */
function formatDate(d: Date): string {
  const day = `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  const time = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  return time === '00:00' ? day : `${day} ${time}`;
}

const cellText = (value: CellValue | undefined): string => {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return formatDate(value);
  if (typeof value === 'boolean') return value ? '1' : '0';
  return String(value).trim();
};

const YES_NO = { gl: ['Si', 'Non'], es: ['Sí', 'No'], en: ['Yes', 'No'] } as const;

const extraValue = (value: CellValue): string | number => {
  if (typeof value === 'boolean') return YES_NO[useStore.getState().lang][value ? 0 : 1];
  return typeof value === 'number' ? value : cellText(value);
};

/** A, B... Z, AA, as the spreadsheet names a column without title. */
export function columnLetter(index: number): string {
  let name = '';
  for (let i = index + 1; i > 0; i = Math.floor((i - 1) / 26))
    name = String.fromCharCode(65 + ((i - 1) % 26)) + name;
  return name;
}

/** Excel drops the zeros of the second half: "0400386" becomes 400386. */
const half = (value: CellValue | undefined): string =>
  typeof value === 'number' ? String(value).padStart(7, '0') : cellText(value).replace(/\s+/g, '');

function joinHalves(cells: CellValue[], index: number): FoundRef | null {
  const [a, b] = [half(cells[index]), half(cells[index + 1])];
  if (a.length !== 7 || b.length < 7 || b.length > 13) return null;
  const text = a + b;
  const [found] = findRefs(text);
  return found?.result.ok && parseRefcat(text).ok ? found : null;
}

const refsIn = (row: TableRow, column: RefColumn): FoundRef[] => {
  if (!column.split) {
    const text = cellText(row.cells[column.index]);
    const found = findRefs(text);
    const wrong = found.length === 0 ? mistypedCell(text) : null;
    return wrong ? [wrong] : found;
  }
  const joined = joinHalves(row.cells, column.index);
  return joined ? [joined] : [];
};

const widthOf = (rows: TableRow[]) => rows.reduce((w, r) => Math.max(w, r.cells.length), 0);

/** "PARCELA" may be the name and "Nº PARCELA" the number: with several candidates, the one with suitable values. */
function mostFilled(rows: TableRow[], columns: number[], field: LocationField): number {
  const numeric = field === 'polygon' || field === 'parcel';
  const suits = (text: string) => (numeric ? /^\d+$/ : /\p{L}/u).test(text);
  const count = (i: number) => rows.filter((r) => suits(cellText(r.cells[i]))).length;
  return columns.reduce((best, i) => (count(i) > count(best) ? i : best));
}

function findLocation(rows: TableRow[]): TableScan['location'] {
  for (let header = 0; header < Math.min(rows.length, 50); header++) {
    const titles = rows[header].cells.map((c) => (typeof c === 'string' ? headerKey(c) : ''));
    const columns: Partial<Record<LocationField, number>> = {};
    for (const [field, names] of Object.entries(LOCATION_HEADERS) as [LocationField, readonly string[]][]) {
      const matches = titles.flatMap((t, i) => (names.includes(t) ? [i] : []));
      if (matches.length > 0) columns[field] = mostFilled(rows.slice(header + 1), matches, field);
    }
    const { municipality, polygon, parcel } = columns;
    if (municipality !== undefined && polygon !== undefined && parcel !== undefined)
      return { header, columns };
  }
  return null;
}

/** Finds by content where the references are. */
export function scanTable(rows: TableRow[]): TableScan {
  const width = widthOf(rows);
  let best = { column: null as RefColumn | null, refs: 0, almost: 0, score: 0 };
  const consider = (column: RefColumn) => {
    const refs = new Set<string>();
    let almost = 0;
    for (const row of rows) {
      for (const { result } of refsIn(row, column)) {
        if (result.ok) refs.add(result.ref14);
        else almost++;
      }
    }
    const score = refs.size + almost / 1000;
    if (score > best.score) best = { column, refs: refs.size, almost, score };
  };
  for (let index = 0; index < width; index++) consider({ index, split: false });
  if (best.refs === 0) for (let index = 0; index + 1 < width; index++) consider({ index, split: true });

  const { roles } = ownTitles();
  let known = 0;
  for (const { cells } of rows.slice(0, 20)) {
    known = Math.max(known, cells.filter((c) => typeof c === 'string' && roles.has(headerKey(c))).length);
  }
  const { column, refs, almost } = best;
  return { column, refs, almost, ownTitles: known, location: findLocation(rows) };
}

const isEmpty = (row: TableRow) => row.cells.every((c) => cellText(c) === '');

/** Row of titles: the nearest one with text over the first plot. */
function findHeader(rows: TableRow[], first: number): number {
  for (let i = first - 1; i >= 0; i--) {
    const texts = rows[i].cells.filter((c) => typeof c === 'string' && /\p{L}/u.test(c)).length;
    if (texts > 0) {
      // A lonely title over a list without headers, unless the list has a single column.
      return texts > 1 || widthOf(rows.slice(first)) <= 1 ? i : -1;
    }
  }
  return -1;
}

type Role = ColumnRole | 'extra';

/** Role of each column of our own workbook. */
function rolesOfOwn(rows: TableRow[], header: number): Role[] {
  const { roles, groups } = ownTitles();
  let group = '';
  let notes = false;
  return Array.from({ length: widthOf(rows) }, (_, i) => {
    // The title of a group is only over its first column.
    group = headerKey(cellText(rows[header - 1]?.cells[i])) || group;
    const role = roles.get(headerKey(cellText(rows[header].cells[i]))) ?? 'extra';
    if (!groups.has(group)) return role;
    if (role !== 'notes' || notes) return 'extra';
    notes = true;
    return role;
  });
}

/** Row of titles of our own workbook. */
function ownHeader(rows: TableRow[]): number {
  const { roles } = ownTitles();
  const count = ({ cells }: TableRow) => cells.filter((c) => roles.has(headerKey(cellText(c)))).length;
  return rows.slice(0, 20).reduce((best, row, i) => (count(row) > count(rows[best]) ? i : best), 0);
}

/** 1, 2, 3... without a title is the number of the row, not something the user wrote about the plot. */
function isNumbering(rows: TableRow[], index: number): boolean {
  const values = rows.map((r) => r.cells[index]).filter((v) => cellText(v) !== '');
  return values.every((v, i) => Number.isInteger(v) && (i === 0 || Number(v) > Number(values[i - 1])));
}

interface Columns {
  name: number;
  notes: number;
  extra: Map<number, string>;
}

/** `data`: from the first plot to the last one. `used`: columns that hold the reference. */
function assignColumns(
  rows: TableRow[],
  header: number,
  data: TableRow[],
  used: Set<number>,
  own: boolean,
): Columns {
  const all = Array.from({ length: widthOf(rows) }, (_, i) => i).filter((i) => !used.has(i));
  const filled = all.filter((i) => data.some((r) => cellText(r.cells[i]) !== ''));
  const extra = new Map<number, string>();

  if (header < 0) {
    const texts = filled.filter((i) =>
      data.some((r) => typeof r.cells[i] === 'string' && /\p{L}{2}/u.test(r.cells[i])),
    );
    const [name = -1, notes = -1] = texts;
    for (const i of filled) {
      if (i !== name && i !== notes && !isNumbering(data, i)) extra.set(i, columnLetter(i));
    }
    return { name, notes, extra };
  }

  const title = (i: number) => cellText(rows[header].cells[i]).replace(/\s+/g, ' ');
  const roles = own ? rolesOfOwn(rows, header) : null;
  let name: number;
  let notes: number;
  if (roles) {
    name = roles.indexOf('name');
    notes = roles.indexOf('notes');
  } else {
    const ranked = filled.filter((i) => nameRank(title(i)) > 0);
    ranked.sort((a, b) => nameRank(title(b)) - nameRank(title(a)));
    name = ranked[0] ?? -1;
    notes = all.find((i) => isNotes(title(i))) ?? -1;
  }

  const taken = new Set<string>();
  for (const i of all) {
    if (i === name || i === notes || (roles && roles[i] !== 'extra')) continue;
    if (!title(i) && (!filled.includes(i) || isNumbering(data, i))) continue;
    const base = title(i) || columnLetter(i);
    let unique = base;
    for (let n = 2; taken.has(unique); n++) unique = `${base} (${n})`;
    taken.add(unique);
    extra.set(i, unique);
  }
  return { name, notes, extra };
}

export function rejection(row: number, text: string, code: RefcatErrorCode): Rejection {
  const candidates = repairRefcat(text);
  return { row, text, code, ...(candidates.length > 0 ? { candidates } : {}) };
}

const sameTown = (l: Location) => headerKey(l.municipality);

/** Whether a reference is the plot that the other cells of its row say. */
function agrees(ref14: string, place: Location, towns: Map<string, Set<string>>): boolean {
  const parts = splitRusticRef(ref14);
  if (!parts) return false;
  if (Number(parts.polygon) !== Number(place.polygon)) return false;
  if (Number(parts.parcel) !== Number(place.parcel)) return false;
  const codes = towns.get(sameTown(place));
  return !codes || codes.has(parts.province + parts.municipality);
}

/** Reads the plots of a sheet. `own`: it is the main sheet of our own workbook. */
export function readTable(rows: TableRow[], scan: TableScan, own = false): TableResult {
  const result: TableResult = { plots: [], pending: [], rejected: [] };
  const { location } = scan;
  let { column } = scan;
  let header = -1;
  if (own) {
    header = ownHeader(rows);
    const index = rolesOfOwn(rows, header).indexOf('ref');
    if (index >= 0) column = { index, split: false };
  }
  const found = rows.map((row, i) => (column && i > header ? refsIn(row, column) : []));
  const usesLocation = scan.refs + scan.almost === 0;
  if (usesLocation && !location) return result;

  let first = found.findIndex((refs) => refs.length > 0);
  if (!own) {
    header = usesLocation ? location!.header : findHeader(rows, first);
    // Rows between the titles and the first reference may be given by polygon and parcel.
    if (location && location.header < first) header = location.header;
  }
  if (header >= 0) first = header + 1;

  const locationOf = ({ cells }: TableRow): Location | null => {
    if (!location || location.header !== header) return null;
    const at = (field: LocationField) => cellText(cells[location.columns[field] ?? -1]);
    const [municipality, polygon, parcel] = [at('municipality'), at('polygon'), at('parcel')];
    const valid = municipality && /^\d{1,3}$/.test(polygon) && /^\d{1,5}$/.test(parcel);
    return valid ? { municipality, polygon, parcel, province: at('province') || null } : null;
  };
  const places = rows.map((row, i) => (i >= first ? locationOf(row) : null));
  const last = rows.findLastIndex((_, i) => found[i].length > 0 || places[i] !== null);

  const used = new Set<number>();
  if (column && !usesLocation) {
    used.add(column.index);
    if (column.split) used.add(column.index + 1);
  }
  const columns = assignColumns(rows, header, rows.slice(first, last + 1), used, own);

  // The good references of the list tell the code of each municipality.
  const towns = new Map<string, Set<string>>();
  places.forEach((place, i) => {
    for (const { result: ref } of found[i]) {
      if (!place || !ref.ok || !agrees(ref.ref14, place, new Map())) continue;
      const key = sameTown(place);
      towns.set(key, (towns.get(key) ?? new Set()).add(ref.ref14.slice(0, 5)));
    }
  });

  for (let i = first; i < rows.length; i++) {
    const row = rows[i];
    if (isEmpty(row)) continue;
    const place = places[i];
    const data = {
      userName: columns.name >= 0 ? cellText(row.cells[columns.name]) || null : null,
      notes: columns.notes >= 0 ? cellText(row.cells[columns.notes]) || null : null,
      extra: Object.fromEntries(
        [...columns.extra]
          .filter(([index]) => cellText(row.cells[index]) !== '')
          .map(([index, title]) => [title, extraValue(row.cells[index])]),
      ),
      row: row.row,
    };
    let refs = found[i];
    if (refs.length === 0) {
      if (place) {
        result.pending.push({ ...data, location: place, wrong: null });
        continue;
      }
      // A reference written in the wrong column is better than a lost plot.
      if (!own) refs = row.cells.flatMap((c) => (typeof c === 'string' ? findRefs(c) : []));
    }
    for (const { text: original, result: ref } of refs) {
      if (ref.ok) {
        // The reference is used, but the user must know that the row says something else.
        const comparable =
          place && refs.length === 1 && Number(place.polygon) > 0 && Number(place.parcel) > 0;
        const differs = comparable && splitRusticRef(ref.ref14) && !agrees(ref.ref14, place, new Map());
        const warning = differs
          ? { code: 'mismatch' as const, original: `${Number(place.polygon)}/${Number(place.parcel)}` }
          : null;
        result.plots.push({ ref14: ref.ref14, ...data, warning });
        continue;
      }
      const wrong = rejection(row.row, original, ref.code);
      if (!place || refs.length > 1) {
        const { userName, notes, extra } = data;
        result.rejected.push(wrong.candidates ? { ...wrong, data: { userName, notes, extra } } : wrong);
        continue;
      }
      const written = original
        .replace(/[^0-9A-Za-zÑñ]/g, '')
        .toUpperCase()
        .slice(0, 14);
      const repaired = (wrong.candidates ?? []).filter((c) => agrees(c, place, towns));
      if (ref.code === 'control' && agrees(written, place, towns)) {
        result.plots.push({ ref14: written, ...data, warning: { code: 'control', original } });
      } else if (repaired.length === 1) {
        result.plots.push({ ref14: repaired[0], ...data, warning: { code: 'repaired', original } });
      } else result.pending.push({ ...data, location: place, wrong });
    }
    if (refs.length > 0 || header < 0) continue;
    // After the last plot there may be totals and remarks: there a row needs a name to be taken for a plot.
    if (i > last && !data.userName) continue;
    // A row with data but nothing to identify the plot by. Section titles and remarks have a single cell.
    const texts = row.cells.map(cellText).filter(Boolean);
    if (texts.length > 1 && !texts.some(isTotal)) {
      result.rejected.push({ row: row.row, text: data.userName ?? texts[0], code: 'empty' });
    }
  }
  return result;
}
