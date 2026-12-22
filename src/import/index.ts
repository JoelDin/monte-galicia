import type { RefcatErrorCode } from '../domain/types';
import { MARKER, MARKER_SHEET } from '../export/workbook';
import { type Resolution, resolveLocations } from './resolve';
import { readTable, rejection, scanTable, type TableResult, type TableRow } from './table';
import { decodeText, detectDelimiter, findRefs, parseCell, parseDelimited, readLines } from './text';

export interface ImportedPlot {
  ref14: string;
  userName: string | null;
  notes: string | null;
  /** The user's own columns by header, kept to be exported again. */
  extra: Record<string, string | number>;
  /** Row or line in the file, counted from 1. */
  row: number;
  warning: ImportWarning | null;
}

/**
 * The reference of the file was wrong and the user should check the plot:
 * - repaired: a mistake of one character, confirmed by the polygon and parcel of the row.
 * - control: only its control letters are wrong; polygon and parcel agree.
 * - resolved: replaced by the one the Catastro gives for the municipality, polygon and parcel of the row.
 * - mismatch: the reference is valid and is used as it is, but the row gives another polygon or parcel (`original`).
 */
export interface ImportWarning {
  code: 'repaired' | 'control' | 'resolved' | 'mismatch';
  /** As written in the file. */
  original: string;
}

export type RejectionCode = RefcatErrorCode | 'not-found' | 'ambiguous' | 'service';

export interface Rejection {
  row: number;
  text: string;
  /** 'empty': a row with data but neither a reference nor polygon and parcel. */
  code: RejectionCode;
  /** Plots (14 characters) the wrong reference may refer to; nothing in the file tells which one. */
  candidates?: string[];
  /** Place names of the candidates, when they are known. */
  places?: Record<string, string>;
  /** What else the row said, for when the user chooses one of the candidates. */
  data?: Pick<ImportedPlot, 'userName' | 'notes' | 'extra'>;
}

export interface ImportResult {
  /** De-duplicated by ref14, in the order of the file. */
  plots: ImportedPlot[];
  rejected: Rejection[];
  kind: 'monte-xlsx' | 'xlsx' | 'csv' | 'txt';
}

/**
 * - unsupported-format: .xls, .ods, PDF... The user can save it as .xlsx.
 * - unreadable: an .xlsx that is damaged.
 */
export type ImportErrorCode =
  'empty' | 'no-references' | 'too-large' | 'unsupported-format' | 'unreadable' | 'aborted';

export class ImportError extends Error {
  constructor(
    readonly code: ImportErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'ImportError';
  }
}

export interface ImportOptions {
  signal?: AbortSignal;
  /** Only while asking the Catastro for plots given by polygon and parcel. */
  onProgress?: (done: number, total: number) => void;
}

/** A list of plots is a few kilobytes; our own workbook with 60 large plots does not reach 5 MB. */
const MAX_BYTES = 30_000_000;

interface Workbook {
  sheets: { name: string; rows: TableRow[] }[];
  /** Name of the main sheet, if the workbook is ours. */
  main: string | null;
}

async function readWorkbook(bytes: Uint8Array<ArrayBuffer>): Promise<Workbook> {
  const { default: readExcelFile } = await import('read-excel-file/browser');
  let sheets;
  try {
    sheets = await readExcelFile(bytes.buffer, { worker: false });
  } catch (e) {
    throw new ImportError('unreadable', String(e));
  }
  const marker = sheets.find((s) => s.sheet === MARKER_SHEET && s.data[0]?.[0] === MARKER);
  return {
    sheets: sheets
      .filter((s) => s !== marker)
      .map((s) => ({ name: s.sheet, rows: s.data.map((cells, i) => ({ row: i + 1, cells })) })),
    main: marker ? String(marker.data[0][1]) : null,
  };
}

/** Titles of our workbook in one row that identify it when it has lost its marker. */
const OWN_TITLES = 15;

function tableFromWorkbook({ sheets, main }: Workbook): { table: TableResult; own: boolean } {
  const scans = sheets.map((sheet) => ({ ...sheet, scan: scanTable(sheet.rows) }));
  const named = main !== null && scans.find((s) => s.name === main && s.scan.column);
  const own = main !== null || scans.some((s) => s.scan.ownTitles >= OWN_TITLES);
  // The detail sheets of our workbook also list references, even of plots the user has deleted from the main one.
  const weight = ({ scan }: (typeof scans)[number]) =>
    own ? scan.ownTitles : scan.refs + scan.almost / 1000 + (scan.location ? 1e-4 : 0);
  const best = named || scans.reduce((a, b) => (weight(b) > weight(a) ? b : a));
  return { table: readTable(best.rows, best.scan, own), own };
}

function tableFromText(text: string, delimiter: string): TableRow[] {
  return parseDelimited(text, delimiter).map(({ line, cells }) => ({
    row: line,
    cells: cells.map((c) => parseCell(c, delimiter)),
  }));
}

function resultFromLines(text: string): TableResult {
  const result: TableResult = { plots: [], pending: [], rejected: [] };
  for (const { row, found, name, notes } of readLines(text)) {
    if (found.result.ok) {
      result.plots.push({ ref14: found.result.ref14, userName: name, notes, extra: {}, row, warning: null });
    } else result.rejected.push(rejection(row, found.text, found.result.code));
  }
  return result;
}

function readText(text: string, isTable: boolean): TableResult {
  const delimiter = detectDelimiter(text);
  if (isTable || (delimiter && delimiter !== ',')) {
    const rows = tableFromText(text, delimiter ?? '\0');
    // "REF1;REF2;REF3" is a list written in lines, not a table with a column of references.
    const crowded = rows.some((r) => findRefs(r.cells.join(' \n ')).filter((f) => f.result.ok).length > 1);
    const scan = scanTable(rows);
    if (!crowded && (scan.column || scan.location))
      return readTable(rows, scan, scan.ownTitles >= OWN_TITLES);
  }
  return resultFromLines(text);
}

const startsWith = (bytes: Uint8Array, text: string, at = 0) =>
  [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));

/** What the file really is; people rename files and Excel gets extensions wrong. */
function detectKind(bytes: Uint8Array): 'xlsx' | 'text' {
  if (startsWith(bytes, 'PK')) {
    // OpenDocument files declare their type in the first entry of the archive.
    if (startsWith(bytes, 'mimetype', 30)) throw new ImportError('unsupported-format', 'OpenDocument');
    return 'xlsx';
  }
  const head = bytes.subarray(0, 4096);
  const utf16 = (head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff);
  // Old .xls, pictures and the like have null bytes; some programs save web pages or XML as ".xls".
  if ((!utf16 && head.includes(0)) || startsWith(bytes, '%PDF') || startsWith(bytes, '{\\rtf')) {
    throw new ImportError('unsupported-format');
  }
  if (/^\s*<(?:\?xml|!doctype|html|table)/i.test(decodeText(head)))
    throw new ImportError('unsupported-format');
  return 'text';
}

/** Keeps the first appearance of each plot, completed with what only the repeated ones have. */
function withoutRepeats(plots: ImportedPlot[]): ImportedPlot[] {
  const byRef = new Map<string, ImportedPlot>();
  for (const plot of plots) {
    const known = byRef.get(plot.ref14);
    if (!known) byRef.set(plot.ref14, plot);
    else {
      byRef.set(plot.ref14, {
        ...known,
        userName: known.userName ?? plot.userName,
        notes: known.notes ?? plot.notes,
        extra: { ...plot.extra, ...known.extra },
      });
    }
  }
  return [...byRef.values()];
}

/**
 * Reads a list of plots from a file of the user, which never leaves the device. Rows that cannot be used come back in
 * `rejected`. Throws ImportError when there is nothing to use in the whole file.
 */
export async function importList(file: File, opts: ImportOptions = {}): Promise<ImportResult> {
  const throwIfAborted = () => {
    if (opts.signal?.aborted) throw new ImportError('aborted');
  };
  throwIfAborted();
  if (file.size > MAX_BYTES) throw new ImportError('too-large');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0) throw new ImportError('empty');

  let kind: ImportResult['kind'];
  let table: TableResult;
  if (detectKind(bytes) === 'xlsx') {
    const workbook = await readWorkbook(bytes);
    if (workbook.sheets.every((s) => s.rows.length === 0)) throw new ImportError('empty');
    const read = tableFromWorkbook(workbook);
    table = read.table;
    kind = read.own ? 'monte-xlsx' : 'xlsx';
  } else {
    const text = decodeText(bytes);
    if (text.trim() === '') throw new ImportError('empty');
    kind = /\.(?:csv|tsv|tab)$/i.test(file.name) ? 'csv' : 'txt';
    table = readText(text, kind === 'csv');
  }
  throwIfAborted();

  const { plots, pending, rejected } = table;
  if (pending.length > 0) {
    let resolved: Resolution[];
    try {
      resolved = await resolveLocations(
        pending.map((p) => p.location),
        opts,
      );
    } catch (e) {
      throwIfAborted();
      throw e;
    }
    pending.forEach(({ location, wrong, ...plot }, i) => {
      const answer = resolved[i];
      if ('ref14' in answer) {
        const warning = wrong ? { code: 'resolved' as const, original: wrong.text } : null;
        plots.push({ ref14: answer.ref14, ...plot, warning });
        return;
      }
      const { userName, notes, extra } = plot;
      const several = answer.candidates && {
        candidates: answer.candidates,
        places: answer.places,
        data: { userName, notes, extra },
      };
      if (wrong)
        rejected.push({ ...wrong, ...(answer.code === 'service' ? { code: 'service' } : {}), ...several });
      else {
        const text = `${location.municipality} ${location.polygon}/${location.parcel}`;
        rejected.push({ row: plot.row, text, code: answer.code, ...several });
      }
    });
    throwIfAborted();
  }
  if (plots.length === 0 && rejected.length === 0) throw new ImportError('no-references');
  // Stable: several plots of the same row keep their order.
  plots.sort((a, b) => a.row - b.row);
  rejected.sort((a, b) => a.row - b.row);
  return { plots: withoutRepeats(plots), rejected, kind };
}
