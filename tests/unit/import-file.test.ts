import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlotReport } from '../../src/export/collect';
import { buildWorkbook } from '../../src/export/xlsx';
import { formatters } from '../../src/i18n/format';
import { translate } from '../../src/i18n';
import { LANGS, type Lang } from '../../src/i18n/lang';
import { ImportError, importList } from '../../src/import';
import { xlsxLabels } from '../../src/ui/export/xlsxLabels';

const DIR = 'tests/fixtures/import';
const fromBytes = (bytes: Uint8Array | string, name: string) =>
  new File([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)], name);
const fixture = (name: string, as = name) => fromBytes(readFileSync(`${DIR}/${name}`), as);
const read = (text: string, name = 'list.txt') => importList(fromBytes(text, name));
const codeOf = async (file: File) => {
  const error: unknown = await importList(file).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ImportError);
  return (error as ImportError).code;
};

afterEach(() => vi.unstubAllGlobals());

/** Real answers of the Catastro. */
function stubCatastro(): void {
  vi.stubGlobal('fetch', async (url: string) => {
    const q = new URL(url).searchParams;
    const lists =
      q.get('Provincia') === 'LUGO'
        ? `${DIR}/municipalities-27`
        : 'tests/fixtures/catastro/municipalities-36';
    const file = q.has('Poligono') ? `${DIR}/dnp-${q.get('Poligono')}-${q.get('Parcela')}` : lists;
    return new Response(readFileSync(`${file}.json`));
  });
}

/** The same list of a user, as saved by two other programs. */
const LIST = {
  plots: [
    {
      ref14: '27025A05600002',
      userName: 'Monte da Fonte',
      notes: 'Pinos novos',
      extra: {
        Nº: 1,
        'Superficie rexistrada (m²)': 1,
        'Prezo (€)': 12000.5,
        'Data de compra': '03/05/1998',
        Superficie: 10,
      },
      row: 4,
      warning: null,
    },
    {
      ref14: '27025A04100006',
      userName: 'Leira de abaixo',
      notes: null,
      extra: { Nº: 2, 'Superficie rexistrada (m²)': 2, 'Data de compra': 'non sei', Superficie: 20 },
      row: 5,
      warning: null,
    },
    {
      ref14: '27025A00400386',
      userName: null,
      notes: null,
      extra: { Nº: 5, 'Superficie rexistrada (m²)': 5, 'Data de compra': '01/12/2020 09:30', Superficie: 7 },
      row: 8,
      warning: null,
    },
  ],
  rejected: [
    { row: 6, text: '27025A0410000', code: 'length' },
    { row: 7, text: 'Sen referencia', code: 'empty' },
  ],
};

describe('spreadsheets of other programs', () => {
  it.each(['openpyxl-list.xlsx', 'libreoffice-list.xlsx'])('%s', async (name) => {
    expect(await importList(fixture(name))).toEqual({ ...LIST, kind: 'xlsx' });
  });

  it('a Windows-1252 .csv with semicolons', async () => {
    const result = await importList(fixture('libreoffice-list-windows1252.csv'));
    expect(result.kind).toBe('csv');
    expect(result.rejected).toEqual(LIST.rejected);
    expect(result.plots.map((p) => [p.ref14, p.userName, p.notes, p.row])).toEqual(
      LIST.plots.map((p) => [p.ref14, p.userName, p.notes, p.row]),
    );
    expect(Object.keys(result.plots[0].extra)).toHaveLength(5);
    // Node 22 decodes the euro sign of this encoding wrong, browsers do not.
    expect(Object.keys(result.plots[0].extra)[2]).toMatch(/^Prezo \(/);
  });

  it('a reference split in two cells, even as numbers without their zeros', async () => {
    const { plots, rejected } = await importList(fixture('openpyxl-split.xlsx'));
    expect(plots.map((p) => [p.ref14, p.userName, p.extra])).toEqual([
      ['27025A05600002', 'Uno', { Año: 1990 }],
      ['27025A00400386', 'Dos', { Año: 1991 }],
      ['27025A07500172', 'Tres', { Año: 1992 }],
    ]);
    expect(rejected).toEqual([]);
  });

  it('polygon and parcel through the Catastro', async () => {
    stubCatastro();
    const progress: number[][] = [];
    const { plots, rejected } = await importList(fixture('openpyxl-polygon.xlsx'), {
      onProgress: (...p) => progress.push(p),
    });
    expect(plots.map((p) => [p.ref14, p.userName, p.extra, p.row])).toEqual([
      [
        '27025A05600002',
        'Laxamoura',
        { Concello: 'Xove', Polígono: 56, Parcela: 2, 'Anos dos eucaliptos': 12 },
        2,
      ],
      [
        '27025A04100006',
        'Abelleira',
        { Concello: 'XOVE', Polígono: '041', Parcela: '00006', 'Anos dos eucaliptos': 8 },
        3,
      ],
    ]);
    expect(rejected).toEqual([
      { row: 4, text: 'Xove 999/999', code: 'not-found' },
      { row: 5, text: 'Concello Falso 1/1', code: 'not-found' },
      { row: 6, text: 'Sen datos', code: 'empty' },
    ]);
    expect(progress[0]).toEqual([0, 4]);
    expect(progress.at(-1)).toEqual([4, 4]);
  });

  it('polygon and parcel without connection', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    const { plots, rejected } = await read(
      'Provincia;Municipio;Polígono;Parcela\nPontevedra;Lalín;1;2\n',
      'a.csv',
    );
    expect(plots).toEqual([]);
    expect(rejected).toEqual([{ row: 2, text: 'Lalín 1/2', code: 'service' }]);
  }, 20_000);
});

describe('a list with typing mistakes', () => {
  const read = async () => importList(fixture('libreoffice-owner.xlsx'));

  it('accepts what the row confirms and explains it', async () => {
    stubCatastro();
    const { plots } = await read();
    expect(plots.map((p) => [p.row, p.ref14, p.userName, p.warning])).toEqual([
      [2, '27025A05600002', 'Laxamoura', null],
      [3, '27025A07500172', 'San Andrés', { code: 'repaired', original: '27025A0750012720000JI' }],
      [4, '27025A02900001', 'Exteriores', { code: 'control', original: '27025A029000010000JX' }],
      [5, '27025A04100006', 'Abelleira', { code: 'resolved', original: '27025A04100006000JY' }],
      [7, '9872023VH5797S', 'Casa', null],
      [9, '27025A00400386', 'Muíño', { code: 'repaired', original: '270251A004003860000JO' }],
      [10, '27025A00100155', 'Cortiñas', { code: 'repaired', original: '27025A 001 001555 0000 JA' }],
    ]);
  });

  it('rejects the rest with the possible plots, and ignores the row of totals', async () => {
    stubCatastro();
    const { rejected } = await read();
    expect(rejected.map((r) => ({ ...r, data: undefined }))).toEqual([
      {
        row: 6,
        text: '27025A0750013720000JI',
        code: 'length',
        candidates: ['27025A07500172', '27025A07500137'],
      },
      { row: 8, text: '98720233VH5797S0001WX', code: 'length', candidates: ['9872023VH5797S'] },
    ]);
  });

  it('keeps every other column as it was, without the row numbers', async () => {
    stubCatastro();
    const { plots } = await read();
    expect(plots[0].extra).toEqual({
      PROVICIA: 'LUGO',
      MUNICIPIO: 'XOVE',
      POLÍGONO: 56,
      PARCELA: 2,
      TITULAR: 'Titular de exemplo',
      'SUPERFICIE M2': 1000,
      FERRADOS: 1.38,
      VALOR: 50,
      'AÑO VALOR': 2020,
    });
  });

  it('says when a wrong reference could not be asked', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('indexedDB', undefined);
    const { rejected } = await importList(
      fromBytes('ref;municipio;poligono;parcela\n27025A04100006000JY;Sarria;3;7\n', 'a.csv'),
    );
    expect(rejected).toEqual([{ row: 2, text: '27025A04100006000JY', code: 'service' }]);
  }, 20_000);
});

describe('ambiguous columns', () => {
  it('uses the numeric column when another one called PARCELA holds the name', async () => {
    // One figure too many: only polygon 41 and parcel 6 confirm the correction.
    const list = await read(
      'REFERENCIA;MUNICIPIO;POLÍGONO;PARCELA;Nº PARCELA\n27025A0410000060000JY;XOVE;41;A Granda;6\n27025A05600002;XOVE;56;O Alto;2',
      'list.csv',
    );
    expect(list.plots.map((p) => [p.ref14, p.warning?.code ?? null])).toEqual([
      ['27025A04100006', 'repaired'],
      ['27025A05600002', null],
    ]);
  });

  it('tells when a valid reference is not the plot of its row', async () => {
    const list = await read(
      'REFERENCIA;MUNICIPIO;POLIGONO;PARCELA\n27025A00300007;XOVE;3;5\n27025A05600002;XOVE;56;2\n9872023VH5797S;XOVE;1;1\n27025A04100006;XOVE;0;0',
      'list.csv',
    );
    expect(list.plots.map((p) => [p.ref14, p.warning])).toEqual([
      ['27025A00300007', { code: 'mismatch', original: '3/5' }],
      ['27025A05600002', null],
      ['9872023VH5797S', null],
      ['27025A04100006', null],
    ]);
  });

  it('keeps the data of a rejected row for the candidate the user chooses', async () => {
    const list = await read(
      'REFERENCIA;NOMBRE;TITULAR\n27025A0410000060000JY;O Souto;Comunidade\n27025A05600002;O Alto;Comunidade',
      'list.csv',
    );
    const [wrong] = list.rejected;
    expect(wrong?.candidates).toContain('27025A04100006');
    expect(wrong?.data).toMatchObject({ userName: 'O Souto', extra: { TITULAR: 'Comunidade' } });
  });
});

describe('files that cannot be used', () => {
  it.each([
    ['libreoffice-list.xls', 'unsupported-format'],
    ['libreoffice-list.ods', 'unsupported-format'],
    ['openpyxl-empty.xlsx', 'empty'],
    ['openpyxl-other.xlsx', 'no-references'],
  ])('%s: %s', async (name, code) => {
    expect(await codeOf(fixture(name))).toBe(code);
  });

  it('is not misled by the extension', async () => {
    expect(await codeOf(fixture('libreoffice-list.xls', 'list.xlsx'))).toBe('unsupported-format');
    expect(await codeOf(fixture('libreoffice-list.ods', 'list.csv'))).toBe('unsupported-format');
    expect((await importList(fixture('openpyxl-list.xlsx', 'list.xls'))).plots).toHaveLength(3);
  });

  it('empty, damaged, too large, cancelled or without references', async () => {
    expect(await codeOf(fromBytes('', 'a.txt'))).toBe('empty');
    expect(await codeOf(fromBytes(' \r\n\t\n', 'a.txt'))).toBe('empty');
    expect(await codeOf(fromBytes('<html><table>', 'a.xls'))).toBe('unsupported-format');
    expect(await codeOf(fromBytes('%PDF-1.7', 'a.pdf'))).toBe('unsupported-format');
    const cut = readFileSync(`${DIR}/openpyxl-list.xlsx`).subarray(0, 3000);
    expect(await codeOf(fromBytes(cut, 'a.xlsx'))).toBe('unreadable');
    expect(await codeOf(fromBytes('Merca pan\nChamar 982 555 123', 'a.txt'))).toBe('no-references');
    const large = fromBytes('a', 'a.txt');
    Object.defineProperty(large, 'size', { value: 1e9 });
    expect(await codeOf(large)).toBe('too-large');
    const aborted = importList(fromBytes('a', 'a.txt'), { signal: AbortSignal.abort() });
    await expect(aborted).rejects.toMatchObject({ code: 'aborted' });
  });
});

describe('text files', () => {
  it('accepts references of rural hamlets, which start with a letter', async () => {
    const list = await read('A Casa A00103100PJ24A\nA00104400PJ24A\nPARCELA 1234567');
    expect(list.plots.map((p) => p.ref14)).toEqual(['A00103100PJ24A', 'A00104400PJ24A']);
    expect(list.rejected).toEqual([]);
  });

  it('takes the text around as name and notes', async () => {
    const { plots, rejected, kind } = await read(
      '\ufeffMonte da Fonte 27025A05600002\r\n\r\n' +
        '2) Leira do río: 27025A041000060000JY - mercada en 1998\r\n' +
        '27025A00400386\r\n' +
        '27025 A 001 00155 (o do muíño)\r\n' +
        '3. 27025A07500172\r\n',
    );
    expect(kind).toBe('txt');
    expect(rejected).toEqual([]);
    expect(plots.map((p) => [p.row, p.ref14, p.userName, p.notes])).toEqual([
      [1, '27025A05600002', 'Monte da Fonte', null],
      [3, '27025A04100006', '2) Leira do río', 'mercada en 1998'],
      [4, '27025A00400386', null, null],
      [5, '27025A00100155', 'o do muíño', null],
      [6, '27025A07500172', null, null],
    ]);
  });

  it('several references per line, repeated or mistyped', async () => {
    const { plots, rejected } = await read(
      '27025A05600002, 27025A07500172; 27025a05600002\n27025A05600002X 27025A041000060000ZZ\n' +
        'Teléfono 982555123, NIF 12345678Z, IBAN ES9121000418450200051332\n' +
        'Ver o PARCELA PARCELA e 27025A0560000\n',
    );
    expect(plots.map((p) => p.ref14)).toEqual(['27025A05600002', '27025A07500172']);
    expect(rejected).toEqual([
      { row: 2, text: '27025A05600002X', code: 'length' },
      { row: 2, text: '27025A041000060000ZZ', code: 'control' },
      { row: 4, text: '27025A0560000', code: 'length' },
    ]);
  });

  it('tables with tabs, commas and quotes', async () => {
    const tabs = await read('nome\treferencia\tano\nA Fonte\t27025A05600002\t1990\n');
    expect(tabs.plots[0]).toMatchObject({ userName: 'A Fonte', extra: { ano: 1990 } });
    const csv = await read(
      'name,ref,notes,price\n"Big, ""old"" wood",27025A05600002,"two\nlines",3.5\nB,27025A07500172,,007\n',
      'a.csv',
    );
    expect(csv.plots).toEqual([
      {
        ref14: '27025A05600002',
        userName: 'Big, "old" wood',
        notes: 'two\nlines',
        extra: { price: 3.5 },
        row: 2,
        warning: null,
      },
      { ref14: '27025A07500172', userName: 'B', notes: null, extra: { price: '007' }, row: 4, warning: null },
    ]);
  });

  it('a .csv without titles', async () => {
    const { plots } = await read(
      '27025A05600002;Laxamoura;12,5\n27025A07500172;San Andrés;1.234,5\n',
      'a.csv',
    );
    expect(plots.map((p) => [p.userName, p.extra])).toEqual([
      ['Laxamoura', { C: 12.5 }],
      ['San Andrés', { C: 1234.5 }],
    ]);
  });
});

describe('workbooks of Monte', () => {
  const [a, b, c] = JSON.parse(readFileSync('tests/fixtures/export/reports.json', 'utf8')) as PlotReport[];
  const reports: PlotReport[] = [
    {
      ...a,
      userName: '=1+1',
      notes: 'Liña 1\nliña <2> & "3"',
      extra: {
        'Prezo pagado': 1234.5,
        Ferrados: 9,
        'Referencia catastral': 'vella',
        Notas: 'outra',
        '=ollo': '-5',
        '2024': '03/05/1998',
      },
    },
    b,
    { ...c, userName: '27025A05600002 vello', extra: { 'Prezo pagado': 0, Sitio: 'A: B' } },
  ];
  const workbook = async (lang: Lang) => {
    const labels = xlsxLabels((key, params) => translate(lang, key, params), formatters(lang));
    return buildWorkbook(reports, labels, {
      generatedAt: new Date(2026, 11, 22, 10, 30),
      failed: [{ ref14: '27025A99900999', reason: 'x' }],
    });
  };

  it.each(LANGS)('come back the same in %s', async (lang) => {
    const file = new File([await workbook(lang)], 'montes.xlsx');
    const result = await importList(file);
    expect(result.kind).toBe('monte-xlsx');
    expect(result.rejected).toEqual([]);
    expect(
      result.plots.map(({ ref14, userName, notes, extra }) => ({ ref14, userName, notes, extra })),
    ).toEqual(reports.map(({ ref14, userName, notes, extra }) => ({ ref14, userName, notes, extra })));
  });

  it('is recognised by its titles after losing the hidden sheet', async () => {
    const { plots, kind } = await importList(fixture('libreoffice-monte-no-marker.xlsx'));
    expect(kind).toBe('monte-xlsx');
    expect(plots.map((p) => [p.ref14, p.userName, p.notes, p.extra])).toEqual([
      ['27025A02900001', 'Os Exteriores', 'Rozar en marzo', { 'Prezo pagado': 1234.5, Ferrados: 27 }],
      ['27025A00400386', null, null, {}],
    ]);
  });
});
