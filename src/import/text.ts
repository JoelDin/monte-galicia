import type { RefcatErrorCode } from '../domain/types';
import { parseRefcat } from '../lib/refcat';

/** Spanish Excel saves .csv as Windows-1252 and "Unicode text" as UTF-16. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/* ---------- References inside free text ---------- */

export interface FoundRef {
  start: number;
  end: number;
  text: string;
  result: { ok: true; ref14: string } | { ok: false; code: RefcatErrorCode };
}

const GAP = '[\\s.\\-–_/·]*';
/**
 * A rustic reference with any separators between its groups, or any run of 14 or 20 letters and digits, whole or
 * split in halves of seven. Nothing alphanumeric may touch it.
 */
const CANDIDATE = new RegExp(
  '(?<![0-9A-Za-zÑñ])(?:' +
    ['\\d{2}', '\\d{3}', '[A-Za-z]', '\\d{3}', `\\d{5}(?:${GAP}\\d{4}${GAP}[A-Za-z]{2})?`].join(GAP) +
    '|[0-9A-Za-zÑñ]{7}[ \\-]?[0-9A-Za-zÑñ]{7}(?:[ \\-]?\\d{4}[ \\-]?[A-Za-z]{2})?' +
    ')(?![0-9A-Za-zÑñ])',
  'g',
);
/** Long enough to be a mistyped reference; not a telephone, an identity document nor a bank account. */
const ALMOST = /(?<![0-9A-Za-zÑñ])(?=[A-Za-z]{0,2}\d)[0-9A-Za-zÑñ]{11,22}(?![0-9A-Za-zÑñ])/g;

const digits = (text: string) => text.replace(/\D/g, '').length;
const looksMistyped = (text: string) => digits(text) >= 8 && /[A-Za-z]/.test(text);

/** Map sheet that ends an urban reference: "PJ2341S", or "00PJ24A" in the scattered houses of rural parishes. */
const URBAN_SHEET = /^[A-Z]{2}\d{4}[A-Z]$|^\d{2}[A-Z]{2}\d{2}[A-Z]$/;

/** "PARCELA 1234567" also has fourteen characters: this tells references from other codes. */
function plausible(ref14: string): boolean {
  const [plot, sheet] = [ref14.slice(0, 7), ref14.slice(7)];
  if (digits(plot) >= 5 && URBAN_SHEET.test(sheet)) return true;
  return /^\d{2}/.test(plot) && /\d/.test(sheet) && digits(ref14) >= 5;
}

/** Valid references in the text, plus the words that are almost one, in order. */
export function findRefs(text: string): FoundRef[] {
  const found: FoundRef[] = [];
  const add = (match: RegExpExecArray, needsLook: boolean) => {
    const [piece] = match;
    const [start, end] = [match.index, match.index + piece.length];
    if (found.some((f) => start < f.end && end > f.start)) return;
    const r = parseRefcat(piece);
    if (r.ok ? r.ref20 === null && !plausible(r.ref14) : needsLook && !looksMistyped(piece)) return;
    // Two ordinary words of seven letters are not a reference.
    if (!r.ok && r.code === 'format' && digits(piece) < 8) return;
    const result = r.ok ? ({ ok: true, ref14: r.ref14 } as const) : ({ ok: false, code: r.code } as const);
    found.push({ start, end, text: piece.trim(), result });
  };
  for (const match of text.matchAll(CANDIDATE)) add(match, false);
  for (const match of text.matchAll(ALMOST)) add(match, true);
  return found.sort((a, b) => a.start - b.start);
}

/** The whole cell as a mistyped reference with separators, when `findRefs` recognises nothing in it. */
export function mistypedCell(text: string): FoundRef | null {
  const compact = text.replace(/[\s.\-–_/·]+/g, '');
  const [found] = compact === text ? [] : findRefs(compact);
  if (!found || found.result.ok || found.end - found.start !== compact.length) return null;
  return { ...found, text: text.trim() };
}

/** Text around a reference without the punctuation that joined them. */
export const trimAround = (text: string): string =>
  text
    .replace(/^[\s:;,|=>()[\]"'*•·–—-]+/, '')
    .replace(/[\s:;,|=>()[\]"'*•·–—-]+$/, '')
    .replace(/\s+/g, ' ');

export interface TextPlot {
  row: number;
  found: FoundRef;
  name: string | null;
  notes: string | null;
}

/** One or several references per line; the text before each one is its name, what is left after it the notes. */
export function readLines(text: string): TextPlot[] {
  return text.split(/\r\n|\r|\n/).flatMap((line, i) => {
    const refs = findRefs(line);
    return refs.map((found, k): TextPlot => {
      const before = trimAround(line.slice(k > 0 ? refs[k - 1].end : 0, found.start));
      const after = k === refs.length - 1 ? trimAround(line.slice(found.end)) : '';
      const [name, notes] = before ? [before, after] : refs.length === 1 ? [after, ''] : ['', after];
      const hasWord = /\p{L}{2}/u;
      return {
        row: i + 1,
        found,
        // Numbering such as "1." or "a)" is not a name.
        name: hasWord.test(name) ? name : null,
        notes: hasWord.test(notes) ? notes : null,
      };
    });
  });
}

/* ---------- Delimited text ---------- */

const DELIMITERS = [';', '\t', ',', '|'] as const;
export type Delimiter = (typeof DELIMITERS)[number];

export interface DelimitedRow {
  /** Line of the file where the row starts, from 1. */
  line: number;
  cells: string[];
}

/** RFC 4180 with any delimiter: quotes may hold delimiters, line breaks and doubled quotes. */
export function parseDelimited(text: string, delimiter: string): DelimitedRow[] {
  const rows: DelimitedRow[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  const endCell = () => {
    cells.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    rows.push({ line: start, cells });
    cells = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else {
        if (c === '\n') line++;
        cell += c;
      }
    } else if (c === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (c === delimiter) endCell();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
      line++;
      start = line;
    } else cell += c;
  }
  if (cell !== '' || cells.length > 0) endRow();
  return rows;
}

/** The delimiter that splits most rows into the same number of columns; null if the text is not a table. */
export function detectDelimiter(text: string): Delimiter | null {
  const sample = text.slice(0, 40_000);
  let best: { delimiter: Delimiter; score: number } | null = null;
  for (const delimiter of DELIMITERS) {
    const widths = parseDelimited(sample, delimiter)
      .filter((r) => r.cells.some((c) => c.trim()))
      .map((r) => r.cells.length);
    const counts = new Map<number, number>();
    for (const w of widths) counts.set(w, (counts.get(w) ?? 0) + 1);
    const [width, times] = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] ?? [1, 0];
    if (width < 2) continue;
    const score = times / widths.length + Math.min(width, 20) / 1000;
    if (!best || score > best.score) best = { delimiter, score };
  }
  return best && best.score >= 0.5 ? best.delimiter : null;
}

/**
 * Numbers of a text file, only when there is a single way to read them; "1.234" or "0034" stay as they are.
 * Files with semicolons come from a system with decimal commas.
 */
export function parseCell(text: string, delimiter: string): string | number {
  const t = text.trim();
  if (/^-?(?:0|[1-9]\d{0,14})$/.test(t)) return Number(t);
  if (delimiter === ',') return /^-?\d+\.\d+$/.test(t) ? Number(t) : t;
  // A dot before anything but three figures cannot separate thousands.
  if (/^-?(?:0|[1-9]\d*)\.(?:\d?[1-9]|\d{3,}[1-9])$/.test(t)) return Number(t);
  if (/^-?\d+,\d+$/.test(t)) return Number(t.replace(',', '.'));
  if (/^-?\d{1,3}(?:\.\d{3})+,\d+$/.test(t)) return Number(t.replaceAll('.', '').replace(',', '.'));
  return t;
}
