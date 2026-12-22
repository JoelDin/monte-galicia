import type { Cell, CellObject, Feature, FileContent, Sheet } from 'write-excel-file/browser';

/**
 * Thin layer over write-excel-file: the house style plus two things the library does not do, real hyperlinks
 * and formulas with their result stored (previews, phones and the protected view of Excel do not calculate).
 */

export type CellTone = 'missing' | 'error';

export interface SheetCell {
  /** Text is always written as text, so a name such as "=1+1" is never run as a formula. Null: empty. */
  value: string | number | Date | null;
  /** Number or date format. */
  format?: string;
  /** Quiet style for texts that stand in for a value. */
  tone?: CellTone;
  href?: string;
}

export interface SheetColumn {
  header: string;
  /** In characters. */
  width: number;
  /** Consecutive columns with the same group share a band above the headers. */
  group?: string;
  /** Adds the sum of the column to the total row. */
  sum?: boolean;
}

export interface SheetSpec {
  name: string;
  /** Lines before the table; the first one is the heading. */
  intro?: string[];
  columns: SheetColumn[];
  rows: SheetCell[][];
  /** Columns that stay in view when scrolling sideways. */
  frozenColumns: number;
  /** Key and title of each column, stored in a hidden sheet so that the importer recognises the workbook. */
  marker?: [key: string, title: string][];
  /** The first two cells of the total row are this label and the number of rows, with this format. */
  total?: { label: string; countFormat: string; incomplete: (column: string, rows: number) => string };
}

/** Hidden sheet that describes the main one: first row, this mark and the name of the sheet; then its columns. */
export const MARKER_SHEET = '_monte';
export const MARKER = 'monte-list-1';

const INK = '#17362B';
const INK_SOFT = '#2F4C41';
const GRANITE = '#E9ECEA';
const GRANITE_DARK = '#55625C';
const RUST = '#9A2A1E';
const LINK = '#1B5E8C';
const WHITE = '#FFFFFF';

/** Limit of Excel; a longer text makes it report a damaged file. */
const MAX_TEXT = 32_767;

const TONES: Record<CellTone, Partial<CellObject>> = {
  missing: { textColor: GRANITE_DARK, fontStyle: 'italic' },
  error: { textColor: RUST, fontStyle: 'italic' },
};

interface SheetExtras {
  /** Sheet name in quotes, columns and rows repeated on every printed page. */
  printTitles: string;
  links: { cell: string; url: string }[];
  /** Result of each formula of the sheet. */
  results: Map<string, number>;
}

const NO_EXTRAS: Pick<SheetExtras, 'links' | 'results'> = { links: [], results: new Map() };

/** 0 -> A, 26 -> AA. */
export function columnName(index: number): string {
  let name = '';
  for (let i = index + 1; i > 0; i = Math.floor((i - 1) / 26)) {
    name = String.fromCharCode(65 + ((i - 1) % 26)) + name;
  }
  return name;
}

function textCell(value: string): CellObject {
  const text = value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT - 1)}…` : value;
  // With the text format, editing the cell by hand does not turn it into a formula either.
  return { value: text, type: String, ...(/^[=+\-@\t]/.test(text) ? { format: '@' } : {}) };
}

/** Excel dates have no time zone: the local time is stored as it reads on the clock. */
function wallClock(d: Date): Date {
  return new Date(
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()),
  );
}

function toCell({ value, format, tone, href }: SheetCell): Cell {
  if (value === null) return null;
  const style = tone ? TONES[tone] : {};
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RangeError('A cell cannot hold a number that is not finite');
    return { value, type: Number, ...(format ? { format } : {}), ...style } as CellObject;
  }
  if (value instanceof Date) {
    return { value: wallClock(value), type: Date, format: format ?? 'dd/mm/yyyy', align: 'left' };
  }
  const link: Partial<CellObject> = href ? { textColor: LINK, textDecoration: { underline: true } } : {};
  return { ...textCell(value), ...style, ...link } as CellObject;
}

const HEADER: Partial<CellObject> = {
  backgroundColor: INK,
  textColor: WHITE,
  fontWeight: 'bold',
  wrap: true,
  alignVertical: 'center',
  height: 48,
  rightBorderColor: GRANITE_DARK,
  rightBorderStyle: 'thin',
};

function bandRow(columns: SheetColumn[]): Cell[] {
  return columns.map(({ group = '' }, i) => {
    if (i > 0 && columns[i - 1].group === group) return null;
    let span = 1;
    while (columns[i + span]?.group === group) span++;
    return {
      ...HEADER,
      ...textCell(group),
      backgroundColor: INK_SOFT,
      height: 20,
      wrap: false,
      ...(span > 1 ? { columnSpan: span } : {}),
    } as CellObject;
  });
}

function build(spec: SheetSpec): { sheet: Sheet<FileContent>; extras: SheetExtras } {
  const { columns, rows, intro = [], total } = spec;
  const data: Cell[][] = intro.map((line, i) => [
    {
      ...textCell(line),
      ...(i === 0 ? { fontWeight: 'bold', textColor: INK, fontSize: 14 } : {}),
    } as CellObject,
  ]);
  if (intro.length > 0) data.push([]);
  const grouped = columns.some((c) => c.group);
  if (grouped) data.push(bandRow(columns));
  data.push(columns.map((c) => ({ ...HEADER, ...textCell(c.header) }) as CellObject));
  const headerRow = data.length;
  const [first, last] = [headerRow + 1, headerRow + rows.length];

  const links: SheetExtras['links'] = [];
  for (const row of rows) {
    data.push(row.map(toCell));
    row.forEach(({ href }, i) => {
      if (href) links.push({ cell: `${columnName(i)}${data.length}`, url: href });
    });
  }

  const results = new Map<string, number>();
  if (total && rows.length > 0) {
    const style: Partial<CellObject> = {
      backgroundColor: GRANITE,
      fontWeight: 'bold',
      topBorderColor: INK,
      topBorderStyle: 'medium',
    };
    const formula = (text: string, result: number, format: string) => {
      results.set(text, result);
      return { ...style, value: text, type: 'Formula', format, align: 'right' } as CellObject;
    };
    const notes: string[] = [];
    data.push(
      columns.map((column, i): Cell => {
        const range = `${columnName(i)}${first}:${columnName(i)}${last}`;
        if (i === 0) return { ...style, ...textCell(total.label) } as CellObject;
        if (i === 1) return { ...formula(`COUNTA(${range})`, rows.length, total.countFormat), align: 'left' };
        if (!column.sum) return { ...style, value: undefined };
        const numbers = rows.map((r) => r[i].value).filter((v) => typeof v === 'number');
        if (numbers.length < rows.length) {
          notes.push(total.incomplete(column.header, rows.length - numbers.length));
        }
        const format = rows.find((r) => typeof r[i].value === 'number')?.[i].format ?? '0';
        return formula(
          `SUM(${range})`,
          numbers.reduce((a, b) => a + b, 0),
          format,
        );
      }),
    );
    for (const note of notes) data.push([{ ...textCell(note), ...TONES.missing } as CellObject]);
  }

  const name = `'${spec.name.replaceAll("'", "''")}'`;
  const headerTop = grouped ? headerRow - 1 : headerRow;
  const lastColumn = columnName(spec.frozenColumns - 1);
  return {
    sheet: {
      sheet: spec.name,
      data,
      columns: columns.map(({ width }) => ({ width })),
      orientation: 'landscape',
      stickyColumnsCount: spec.frozenColumns,
      // A heading with several lines would take the whole screen of a phone.
      ...(intro.length === 0 ? { stickyRowsCount: headerRow } : {}),
      ...(rows.length > 0
        ? { autoFilter: { from: { row: headerRow, column: 1 }, to: { row: last, column: columns.length } } }
        : {}),
    },
    extras: {
      printTitles: `${name}!$A:$${lastColumn},${name}!$${headerTop}:$${headerRow}`,
      links,
      results,
    },
  };
}

type Utility = typeof import('write-excel-file/utility');

/** The library writes any extra part of the file through "features", which edit its XML. */
function extrasFeature(extras: SheetExtras[], xml: Utility): Feature<FileContent | string> {
  const relation = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink';
  const linkId = (i: number) => `rId-link-${i + 1}`;
  return {
    files: {
      transform: {
        'xl/worksheets/sheet{id}.xml': {
          transform: (content, _options, { sheetIndex }) => {
            const { links, results } = extras[sheetIndex] ?? NO_EXTRAS;
            const calculated = content.replace(/<f>([^<]*)<\/f>/g, (whole, formula: string) => {
              const result = results.get(formula);
              return result === undefined ? whole : `${whole}<v>${result}</v>`;
            });
            if (links.length === 0) return calculated;
            const items = links.map(({ cell }, i) =>
              xml.getSelfClosingTagMarkup('hyperlink', { ref: cell, 'r:id': linkId(i) }),
            );
            return xml.insertElementMarkupAccordingToOrderOfSiblings(
              calculated,
              'xl/worksheets/sheet{id}.xml',
              'worksheet',
              `<hyperlinks>${items.join('')}</hyperlinks>`,
            );
          },
        },
        'xl/worksheets/_rels/sheet{id}.xml.rels': {
          insert: (_options, { sheetIndex }) =>
            (extras[sheetIndex] ?? NO_EXTRAS).links
              .map(({ url }, i) =>
                xml.getSelfClosingTagMarkup('Relationship', {
                  Id: linkId(i),
                  Type: relation,
                  Target: url,
                  TargetMode: 'External',
                }),
              )
              .join(''),
        },
        'xl/workbook.xml': {
          transformElementAttributes: (tag, attributes) =>
            tag === 'sheet' && attributes.name === MARKER_SHEET
              ? { ...attributes, state: 'veryHidden' }
              : attributes,
          transform: (content) => {
            const names = extras.map(
              ({ printTitles }, i) =>
                `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${xml.sanitizeTextContent(printTitles)}</definedName>`,
            );
            const existing = xml.findElement(content, 'definedNames');
            return existing
              ? xml.appendMarkupInsideElement(content, existing, names.join(''))
              : xml.insertElementMarkupAccordingToOrderOfSiblings(
                  content,
                  'xl/workbook.xml',
                  'workbook',
                  `<definedNames>${names.join('')}</definedNames>`,
                );
          },
        },
      },
    },
  };
}

export async function writeWorkbook(specs: SheetSpec[], title: string, created: Date): Promise<Blob> {
  const [{ default: writeExcelFile }, { meta }, xml] = await Promise.all([
    import('write-excel-file/browser'),
    import('write-excel-file/features'),
    import('write-excel-file/utility'),
  ]);
  const built = specs.map(build);
  const hidden = specs.flatMap(({ name, marker }): Sheet<FileContent>[] =>
    marker ? [{ sheet: MARKER_SHEET, data: [[MARKER, name], ...marker] }] : [],
  );
  return writeExcelFile([...built.map((b) => b.sheet), ...hidden], {
    fontFamily: 'Calibri',
    fontSize: 11,
    // Workers from blob: URLs would need an extra permission in the content security policy.
    worker: false,
    features: [
      extrasFeature(
        built.map((b) => b.extras),
        xml,
      ),
      meta({ title, created, modified: created }),
    ],
  }).toBlob();
}
