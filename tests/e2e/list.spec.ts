import readExcelFile from 'read-excel-file/node';
import writeExcelFile from 'write-excel-file/node';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { HOLED, SMALL } from '../helpers/app';
import { EXPECTED, FERRADO } from '../helpers/expected';
import { expect, test } from '../helpers/test';

const small = EXPECTED[SMALL];
const holed = EXPECTED[HOLED];

const chooser = (page: Page) => page.locator('input[type=file][aria-label="Cargar lista"]').first();
const row = (page: Page, ref: string) => page.getByRole('row').filter({ hasText: ref });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Cargar unha lista' });

/** The list of somebody, with one figure too many in the second reference and two rows of no use. */
async function spreadsheet(): Promise<Buffer> {
  const rows = [
    ['REFERENCIA', 'NOME', 'CONCELLO', 'POLÍGONO', 'PARCELA', 'NOTAS', 'TITULAR', 'PREZO'],
    [`${SMALL}0000JO`, 'Leira do Muiño', 'Xove', 4, 386, 'Marco novo ao norte', 'Persoa Inventada', 1500],
    ['27025A 001 001555 0000 JA', 'Cortiñas', 'Xove', 1, 155, null, 'Persoa Inventada', 2750.5],
    ['27025A0040038', 'Curta', null, 4, null, null, null, null],
    [null, 'Sen referencia', 'Xove', null, null, null, null, null],
  ];
  const sheet = rows.map((cells) => cells.map((value) => (value === null ? null : { value })));
  return await writeExcelFile(sheet, { sheet: 'Montes' }).toBuffer();
}

test('names, notes and plots are still there the next day', async ({ app, context, net, page }) => {
  // The relief of both plots together is too big to record, and it is not what this is about.
  net.down(/Mdt2_PNOA09_10|wcs-inspire/);
  await app.open();
  await app.search(`${SMALL}\n${HOLED}`);
  await expect(app.title).toHaveText('2 parcelas');
  await page.getByRole('button', { name: 'A miña lista', exact: true }).click();
  const name = page.getByRole('textbox', { name: `Nome propio de ${SMALL}` });
  await name.fill('Leira do Muiño');
  await name.press('Enter');
  await row(page, SMALL).getByRole('button', { name: 'Notas de Leira do Muiño' }).click();
  await page.getByRole('textbox', { name: `Notas de ${SMALL}` }).fill('Marco novo ao norte');

  // Another visit, without anything in the address.
  const later = await context.newPage();
  await page.close();
  await later.goto('./');
  await expect(later.getByRole('button', { name: /^Leira do Muiño/ })).toBeVisible();
  await later.getByRole('button', { name: 'A miña lista', exact: true }).click();
  await expect(later.getByRole('row')).toHaveCount(4);
  await expect(later.getByRole('textbox', { name: `Nome propio de ${SMALL}` })).toHaveValue('Leira do Muiño');
  await row(later, SMALL).getByRole('button', { name: 'Notas de Leira do Muiño' }).click();
  await expect(later.getByRole('textbox', { name: `Notas de ${SMALL}` })).toHaveValue('Marco novo ao norte');

  // 300.99 + 2525.88 m²
  await expect(later.getByRole('row', { name: /^Total/ })).toContainText('2.827');
  await later.getByRole('button', { name: `Quitar ${HOLED} da lista` }).click();
  await expect(later.getByRole('row', { name: /^Total/ })).toContainText('301');
  await later.getByRole('button', { name: 'Baleirar a lista' }).click();
  await later.getByRole('alertdialog').getByRole('button', { name: 'Baleirar a lista' }).click();
  await expect(later.getByRole('textbox', { name: 'Referencia catastral' })).toBeVisible();
});

test('a link of somebody else does not touch the saved list', async ({ app, page }) => {
  await app.open({ refs: [SMALL] });
  await expect(app.title).toHaveText(small.place);
  await app.open({ refs: [HOLED] });
  await expect(page.getByText('Estás vendo as parcelas dunha ligazón.')).toBeVisible();
  await page.getByRole('button', { name: 'Ver a miña lista' }).click();
  await expect(app.title).toHaveText(small.place);
});

test('an Excel with mistakes: what is repaired is said and nothing is lost', async ({ app, page }) => {
  await app.open();
  await chooser(page).setInputFiles({
    name: 'montes.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await spreadsheet(),
  });
  const review = dialog(page);
  await expect(review).toContainText('2 montes atopados en montes.xlsx');
  await expect(review).toContainText('2 con nome');
  await expect(review).toContainText('Columnas túas que se conservan: ');
  await expect(review).toContainText('TITULAR, PREZO');
  await expect(review.getByText('Referencias corrixidas: 1')).toBeVisible();
  await expect(review).toContainText(`agora ${HOLED}: un carácter estaba mal`);
  await expect(review.getByText('Filas con problemas: 2')).toBeVisible();
  await expect(review).toContainText('27025A0040038 ten 13 caracteres');
  await expect(review).toContainText('non ten referencia nin polígono e parcela');
  await review.getByRole('button', { name: 'Cargar 2 montes' }).click();

  await expect(page.getByRole('heading', { name: 'A miña lista' })).toBeVisible();
  await expect(row(page, SMALL)).toContainText('Prados');
  await expect(page.getByRole('textbox', { name: `Nome propio de ${HOLED}` })).toHaveValue('Cortiñas');
  await row(page, SMALL).getByRole('button', { name: SMALL }).click();
  const own = await app.section('Os meus datos');
  await expect(app.value('TITULAR', own)).toHaveText('Persoa Inventada');
  await expect(app.value('PREZO', own)).toHaveText('1500');
});

test('a text with references and names', async ({ app, page }) => {
  await app.open();
  const text = `Leira do Muiño: ${SMALL}\n\n${SMALL}\n`;
  await chooser(page).setInputFiles({ name: 'refs.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await expect(dialog(page)).toContainText('Un monte atopado en refs.txt');
  await dialog(page).getByRole('button', { name: 'Cargar o monte' }).click();
  await expect(page.getByRole('textbox', { name: `Nome propio de ${SMALL}` })).toHaveValue('Leira do Muiño');
});

test('a table with polygon and parcel instead of references, in place of the list', async ({ app, page }) => {
  await app.open({ refs: [SMALL], view: 'list' });
  await expect(row(page, SMALL)).toBeVisible();
  const table = 'Concello;Polígono;Parcela;Anos\nXove;1;155;12\nXove;999;999;1\n';
  await chooser(page).setInputFiles({ name: 'montes.csv', mimeType: 'text/csv', buffer: Buffer.from(table) });
  await expect(dialog(page)).toContainText('Un monte atopado en montes.csv');
  await expect(dialog(page)).toContainText('Xove 999/999 non existe no Catastro.');
  await dialog(page)
    .getByRole('radio', { name: /Substituír a lista/ })
    .check();
  await dialog(page).getByRole('button', { name: 'Cargar o monte' }).click();
  await expect(row(page, HOLED)).toBeVisible();
  await expect(row(page, SMALL)).toHaveCount(0);
});

test('a file that is not a list', async ({ app, page }) => {
  await app.open();
  await chooser(page).setInputFiles({
    name: 'compra.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Merca pan\nChamar 982 555 123'),
  });
  await expect(dialog(page).getByRole('alert')).toHaveText(
    'Non hai ningunha referencia catastral neste ficheiro.',
  );
  await dialog(page).getByRole('button', { name: 'Pechar' }).click();
  await expect(dialog(page)).toBeHidden();
});

test('the exported Excel has the right figures and can be loaded again', async ({ app, page }) => {
  await app.open();
  await chooser(page).setInputFiles({
    name: 'montes.xlsx',
    mimeType: 'application/octet-stream',
    buffer: await spreadsheet(),
  });
  await dialog(page).getByRole('button', { name: 'Cargar 2 montes' }).click();
  await expect(row(page, HOLED)).toContainText('2.526');
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar a Excel' }).click();
  const download = await saving;
  expect(download.suggestedFilename()).toMatch(/^montes-\d{4}-\d\d-\d\d\.xlsx$/);
  await expect(page.getByText(/Gardouse montes-.* con 2 parcelas\./)).toBeVisible();
  await expect(page.getByText('O ficheiro leva tamén as túas columnas')).toContainText('TITULAR, PREZO');

  const file = await readFile(await download.path());
  const sheets = await readExcelFile(file);
  expect(sheets.map((s) => s.sheet)).toEqual(
    expect.arrayContaining(['Montes', 'Cultivos', 'SIGPAC', 'Edificios', 'Vértices', 'Fontes e avisos']),
  );
  const { data } = sheets.find((s) => s.sheet === 'Montes')!;
  const top = data.findIndex((cells) => cells.includes('Superficie calculada (m²)'));
  const titles = data[top];
  const cell = (ref: string, title: string) =>
    data.find((cells, i) => i > top && cells.includes(ref))![titles.indexOf(title)];
  const near = (value: unknown, expected: number, tolerance: number) => {
    expect(typeof value).toBe('number');
    expect(Math.abs((value as number) - expected)).toBeLessThanOrEqual(tolerance);
  };
  for (const [ref, plot] of [
    [SMALL, small],
    [HOLED, holed],
  ] as const) {
    near(cell(ref, 'Superficie rexistrada (m²)'), plot.registered, 0);
    near(cell(ref, 'Superficie calculada (m²)'), plot.area, 0.01);
    near(cell(ref, 'Hectáreas'), plot.area / 10_000, 1e-4);
    near(cell(ref, 'Ferrados'), plot.area / FERRADO, 0.01);
    near(cell(ref, 'Perímetro (m)'), plot.perimeter, 0.01);
    near(cell(ref, 'Altitude media (m)'), plot.elevation.mean, 0.15);
    near(cell(ref, 'Latitude do centro'), plot.centre.lat, 2e-6);
    near(cell(ref, 'Lonxitude do centro'), plot.centre.lon, 2e-6);
    near(cell(ref, 'Leste do centro (m)'), plot.centre.utm[0], 0.01);
    near(cell(ref, 'Norte do centro (m)'), plot.centre.utm[1], 0.01);
    near(cell(ref, 'Latitude do acceso'), plot.access.lat, 2e-6);
    near(cell(ref, 'Lonxitude do acceso'), plot.access.lon, 2e-6);
    near(cell(ref, 'A pé ata a parcela (m)'), plot.access.distance, 0.01);
  }
  expect(cell(SMALL, 'Nome')).toBe('Leira do Muiño');
  expect(cell(SMALL, 'Notas')).toBe('Marco novo ao norte');
  expect(cell(HOLED, 'TITULAR')).toBe('Persoa Inventada');
  expect(cell(HOLED, 'PREZO')).toBe(2750.5);
  const total = data.find((cells) => cells.includes('TOTAL'))!;
  near(total[titles.indexOf('Superficie calculada (m²)')], small.area + holed.area, 0.02);
  near(total[titles.indexOf('Superficie rexistrada (m²)')], small.registered + holed.registered, 0);
  // One row per corner of the drawings, below the titles.
  const vertices = sheets.find((s) => s.sheet === 'Vértices')!.data;
  expect(vertices.filter((cells) => cells.includes(SMALL))).toHaveLength(small.vertices);
  expect(vertices.filter((cells) => cells.includes(HOLED))).toHaveLength(holed.vertices);

  // On a device that has nothing saved.
  await page.evaluate(() => localStorage.clear());
  await app.open();
  await chooser(page).setInputFiles({
    name: 'copia.xlsx',
    mimeType: 'application/octet-stream',
    buffer: file,
  });
  await expect(dialog(page)).toContainText('2 montes atopados en copia.xlsx');
  await expect(dialog(page)).toContainText('TITULAR, PREZO');
  await expect(dialog(page).getByText('Filas con problemas')).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Cargar 2 montes' }).click();
  await expect(page.getByRole('textbox', { name: `Nome propio de ${HOLED}` })).toHaveValue('Cortiñas');
});

test('only the ticked plots are exported, and a failure is said', async ({ app, net, page }) => {
  await app.open({ refs: [SMALL, HOLED], view: 'list' });
  await expect(row(page, HOLED)).toContainText('2.526');
  await page.getByRole('checkbox', { name: `Marcar ${HOLED}` }).check();
  await expect(page.getByRole('row', { name: /^Total dos 1 marcados/ })).toContainText('2.526');
  net.down(/igme/);
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar 1 a Excel' }).click();
  const sheets = await readExcelFile(await readFile(await (await saving).path()));
  const cells = sheets.find((s) => s.sheet === 'Montes')!.data.flat();
  expect(cells).toContain(HOLED);
  expect(cells).not.toContain(SMALL);
  await expect(page.locator('.excel-result')).toContainText(`van en branco:${HOLED} Mapa xeolóxico do IGME`);
});
