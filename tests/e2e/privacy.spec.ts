import { readFile } from 'node:fs/promises';
import { SMALL } from '../helpers/app';
import { expect, test } from '../helpers/test';

const SECRET = 'Persoa Inventada';
const NOTE = 'chave debaixo da pedra';
const LEAKS = [SECRET, 'Inventada', NOTE, 'pedra', 'TITULAR', '1500'];

test('the columns of the user stay on the device', async ({ app, net, page }) => {
  await app.open();
  const table = `Referencia;Nome;Notas;TITULAR;PREZO\n${SMALL};Leira;${NOTE};${SECRET};1500\n`;
  await page
    .locator('input[type=file][aria-label="Cargar lista"]')
    .first()
    .setInputFiles({ name: 'privado.csv', mimeType: 'text/csv', buffer: Buffer.from(table) });
  await page.getByRole('button', { name: 'Cargar o monte' }).click();
  await page.getByRole('button', { name: SMALL, exact: true }).click();
  const own = await app.section('Os meus datos');
  await expect(app.value('TITULAR', own)).toHaveText(SECRET);

  const free = (text: string, where: string) => {
    for (const leak of LEAKS) expect(text.includes(leak), `"${leak}" in ${where}`).toBe(false);
  };
  const section = await app.section('Exportar');
  for (const format of ['GPX', 'KML', 'GeoJSON']) {
    const waiting = page.waitForEvent('download');
    await section.getByRole('button', { name: new RegExp(format) }).click();
    free(await readFile(await (await waiting).path(), 'utf8'), format);
  }

  await page.getByRole('button', { name: 'A miña lista de montes' }).click();
  await page.getByRole('button', { name: 'Crear imaxe' }).click();
  const dialog = page.getByRole('dialog', { name: 'Crear imaxe' });
  await expect(dialog.getByRole('img', { name: 'Vista previa da imaxe' })).toBeVisible();
  const waiting = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Descargar' }).click();
  const image = await waiting;
  free(image.suggestedFilename(), 'the name of the image');
  free(await readFile(await image.path(), 'latin1'), 'the image');

  free(decodeURIComponent(page.url()), 'the address');
  for (const url of net.requests) free(decodeURIComponent(url).replace(/BBOX=[^&]*/i, ''), 'a request');
});
