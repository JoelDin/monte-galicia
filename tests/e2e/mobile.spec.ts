import type { Page } from '@playwright/test';
import { HOLED, SMALL } from '../helpers/app';
import { EXPECTED } from '../helpers/expected';
import { expect, test } from '../helpers/test';

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('the panel is a sheet that goes up and down', async ({ app, page }) => {
  await app.open();
  await app.search(SMALL);
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
  const sheet = page.locator('.bottom-sheet, .sheet').first();
  const handle = page.getByRole('button', { name: /^(Subir|Baixar) o panel$/ });
  const top = async () => (await sheet.boundingBox())!.y;
  await expect(handle).toBeVisible();
  const start = await top();

  // With the finger: the map is under it.
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, 80, { steps: 5 });
  await page.mouse.up();
  await expect.poll(top).toBeLessThan(120);
  await handle.click();
  await expect.poll(top).toBeGreaterThan(400);
  expect(start).toBeGreaterThan(300);

  // The main action is always at hand.
  await expect(page.getByRole('link', { name: 'Ir con Google Maps' }).last()).toBeInViewport();
  expect(await overflow(page)).toBe(0);
});

test('3D, list and languages fit in the phone', async ({ app, page }) => {
  await app.open({ refs: [SMALL], view: '3d' });
  await expect(page.getByLabel('Relevo da parcela en 3D')).toBeVisible();
  await expect(page.getByText('Alturas × 1,0')).toBeVisible();
  expect(await overflow(page)).toBe(0);
  await page.getByRole('button', { name: 'A miña lista de montes' }).tap();
  await expect(page.getByRole('heading', { name: 'A miña lista' })).toBeVisible();
  await expect(page.getByText(SMALL).first()).toBeVisible();
  expect(await overflow(page)).toBe(0);
  await page.getByRole('combobox', { name: 'Idioma' }).selectOption('es');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  expect(await overflow(page)).toBe(0);
});

test('on the ground with the phone', async ({ app, context, page }) => {
  await context.grantPermissions(['geolocation']);
  const { lat, lon } = EXPECTED[SMALL].centre;
  await context.setGeolocation({ latitude: lat, longitude: lon, accuracy: 3 });
  await app.open({ refs: [SMALL] });
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
  const ground = await app.section('Sobre o terreo');
  await ground.getByRole('button', { name: 'Activar o GPS' }).tap();
  await expect(page.locator('.ground-verdict').first()).toHaveText('Estás dentro da parcela');
});

test('a double tap opens the card at the foot of the screen', async ({ app, page }) => {
  await app.open({ refs: [HOLED], debug: true });
  await expect(app.title).toBeVisible();
  await app.mapSettled();
  await app.lookAt([619685, 4841500], 0.8);
  await app.clickMap([619685, 4841595], 90);
  const card = page.getByRole('dialog', { name: 'Parcela tocada no mapa' });
  await card.getByRole('button', { name: /^Engadir/ }).tap();
  await expect(card.getByText(/Está na túa lista|Xa está no mapa/)).toBeVisible();
  await expect(card).toBeInViewport({ ratio: 1 });
  expect(await overflow(page)).toBe(0);
});
