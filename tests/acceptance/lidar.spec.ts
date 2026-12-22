import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { App } from '../helpers/app';

/**
 * A real tile downloaded by hand from the CNIG (its download centre has a reCAPTCHA) and a plot inside it:
 *   MONTE_LAZ=/path/tile.laz MONTE_LAZ_REF=27025A00400386 npx playwright test -c tests/acceptance/playwright.config.ts lidar
 */
const { MONTE_LAZ, MONTE_LAZ_REF } = process.env;
const OUT = process.env.MONTE_EVIDENCE ?? join(tmpdir(), 'monte-acceptance');
mkdirSync(OUT, { recursive: true });

test('a real LiDAR tile through the interface', async ({ page }) => {
  test.skip(!MONTE_LAZ || !MONTE_LAZ_REF, 'needs MONTE_LAZ and MONTE_LAZ_REF');
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  const app = new App(page);
  await app.open({ refs: [MONTE_LAZ_REF!], view: '3d', debug: true });
  await expect(page.locator('.title-ref')).toContainText(MONTE_LAZ_REF!);
  await page.getByRole('button', { name: 'Axustes da vista 3D' }).click();
  await page.getByRole('button', { name: 'Importar LiDAR' }).click();
  const start = Date.now();
  await page.getByLabel('Escolle ou solta o ficheiro').setInputFiles(MONTE_LAZ!);
  await expect(page.getByText('Nube de puntos cargada.')).toBeVisible({ timeout: 90_000 });
  console.log(`Loaded in ${((Date.now() - start) / 1000).toFixed(1)} s`);
  console.log(await page.getByText(/^LiDAR cargado/).textContent());
  await expect(page.getByText('Cargando a ortofoto…')).toBeHidden();
  for (const mode of ['Clase', 'Altura', 'Real']) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    await page.screenshot({ path: join(OUT, `lidar-${mode.toLowerCase()}.png`) });
  }
  const vegetation = await app.section('Vexetación');
  await expect(app.value('Altura máxima', vegetation)).toBeVisible();
  console.log(await vegetation.innerText());
  await page.screenshot({ path: join(OUT, 'lidar-vegetation.png') });
  expect(errors).toEqual([]);
});
