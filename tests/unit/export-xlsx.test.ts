import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import readExcelFile from 'read-excel-file/browser';
import { describe, expect, it } from 'vitest';
import type { PlotReport } from '../../src/export/collect';
import { buildWorkbook } from '../../src/export/xlsx';
import { translate } from '../../src/i18n';
import { formatters } from '../../src/i18n/format';
import { LANGS, type Lang } from '../../src/i18n/lang';
import { xlsxLabels } from '../../src/ui/export/xlsxLabels';

const samples = JSON.parse(readFileSync('tests/fixtures/export/reports.json', 'utf8')) as PlotReport[];
const labels = (lang: Lang) => xlsxLabels((key, params) => translate(lang, key, params), formatters(lang));

async function open(reports: PlotReport[], lang: Lang = 'gl') {
  const blob = await buildWorkbook(reports, labels(lang), {
    generatedAt: new Date(2026, 11, 22, 10, 30),
    failed: [{ ref14: '27025A99900999', reason: 'non existe' }],
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const files = unzipSync(bytes);
  const xml = (name: string) => strFromU8(files[name]);
  const sheets = await readExcelFile(bytes.buffer, { worker: false });
  const [, titles, ...rows] = sheets[0].data;
  const cell = (ref14: string, title: string) =>
    rows.find((r) => r[1] === ref14)?.[titles.indexOf(title)] ?? null;
  return { xml, sheets, rows, titles, cell };
}

describe('buildWorkbook', () => {
  it('adds the areas with formulas that already carry their result', async () => {
    const { xml, rows, titles } = await open(samples);
    const sheet = xml('xl/worksheets/sheet1.xml');
    const total = rows.find((r) => r[0] === 'TOTAL')!;
    const c = labels('gl').columns;
    for (const [title, sum] of [
      [c.ref, samples.length],
      [c.areaOfficial, samples.reduce((s, r) => s + r.parcel.officialArea!, 0)],
      [c.areaCalculated, samples.reduce((s, r) => s + r.metrics.area, 0)],
      [c.hectares, samples.reduce((s, r) => s + r.metrics.area / 1e4, 0)],
      [c.ferrados, samples.reduce((s, r) => s + r.metrics.area / 725, 0)],
    ] as const) {
      expect(Number(total[titles.indexOf(title)])).toBeCloseTo(sum, 6);
    }
    expect(sheet.match(/<f>SUM\([A-Z]+3:[A-Z]+5\)<\/f><v>/g)).toHaveLength(6);
    expect(sheet).toContain('<f>COUNTA(B3:B5)</f>');
  });

  it('never turns the text of the user into a formula', async () => {
    const tricky = ['=1+1', '+34', '-5', '@SUM(A1)', '=HYPERLINK("http://x")'];
    const reports = tricky.map((userName, i) => ({
      ...samples[i % 3],
      userName,
      notes: `<b>&"${userName}`,
      extra: { [userName]: userName },
    }));
    const { xml, rows } = await open(reports);
    expect(rows.slice(0, 5).map((r) => r[0])).toEqual(tricky);
    expect(rows[0].at(tricky.length * -1 - 1)).toBe('<b>&"=1+1');
    const formulas = xml('xl/worksheets/sheet1.xml').match(/<f>[^<]*/g)!;
    expect(formulas.every((f) => /^<f>(?:SUM|COUNTA)\([A-Z]+3:[A-Z]+7\)$/.test(f))).toBe(true);
  });

  it('tells a failure from a missing value, and never writes a zero for them', async () => {
    const l = labels('gl');
    const failed = { value: null, date: null, status: 'error' as const };
    const report: PlotReport = {
      ...samples[0],
      ferrado: null,
      attributes: { ...failed, source: 'catastro-datos' },
      buildings: { ...failed, source: 'catastro-edificios' },
      terrain: { ...failed, source: 'xunta-mdt2', status: 'missing' },
      water: { ...failed, source: 'ign-hidrografia' },
      access: { ...failed, source: 'ign-transportes' },
    };
    const { cell, rows } = await open([report, samples[1]]);
    const { ref14 } = report;
    const c = l.columns;
    for (const title of [c.municipality, c.buildingCount, c.builtArea, c.water, c.accessLat, c.ferrados]) {
      expect(cell(ref14, title), title).toBe(l.status.error);
    }
    expect(cell(ref14, c.slopeMean)).toBe(l.status.missing);
    // The total says how many plots it leaves out.
    const notes = rows.slice(3).map((r) => String(r[0] ?? r[1]));
    expect(notes).toContain(l.total.incomplete(c.ferrados, 1));
  });

  it('links to the route and to the Catastro, with frozen titles and filters', async () => {
    const { xml } = await open(samples);
    const rels = xml('xl/worksheets/_rels/sheet1.xml.rels');
    expect(rels).toMatch(/https:\/\/www\.google\.com\/maps\/dir\/\?api=1&amp;destination=43\.\d+%2C-7\.\d+/);
    expect(rels).toMatch(/sedecatastro\.gob\.es[^"]*rc1=27025A0&amp;rc2=2900001/);
    const sheet = xml('xl/worksheets/sheet1.xml');
    expect(sheet).toContain('state="frozen"');
    expect(sheet).toMatch(/<autoFilter ref="A2:[A-Z]+5"/);
  });

  it.each(LANGS)('has valid names of sheets and a value in every title in %s', async (lang) => {
    const { sheets, titles, xml } = await open(samples, lang);
    expect(sheets).toHaveLength(7);
    for (const { sheet } of sheets) {
      expect(sheet.length).toBeLessThanOrEqual(31);
      expect(sheet).not.toMatch(/[\\/?*[\]:]/);
    }
    expect(titles.every((t) => typeof t === 'string' && t !== '')).toBe(true);
    expect(new Set(titles).size).toBe(titles.length);
    expect(xml('xl/workbook.xml')).toMatch(/name="_monte"[^>]*state="veryHidden"/);
    expect(JSON.stringify(sheets[5].data)).toContain('27025A99900999');
  });

  it('puts the columns of the user under their own title', async () => {
    const { sheets, titles, cell } = await open([{ ...samples[0], extra: { FERRADOS: 3, Prezo: '10 €' } }]);
    const [groups] = sheets[0].data;
    const own = groups.indexOf(labels('gl').groups.own);
    expect(titles.slice(own)).toEqual([labels('gl').columns.notes, 'FERRADOS', 'Prezo']);
    expect(cell(samples[0].ref14, 'FERRADOS')).toBe(3);
  });
});
