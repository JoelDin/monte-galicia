import { HOLED, SMALL } from '../helpers/app';
import type { MonteWindow } from '../helpers/app';
import { EXPECTED } from '../helpers/expected';
import { expect, test } from '../helpers/test';

const ON_SMALL: [number, number] = [619685, 4841595];
const saved = () => JSON.parse(localStorage.getItem('monte.list') ?? '[]') as string[];
const view = () => {
  const v = (window as unknown as MonteWindow).__monte.map!.getView();
  return [...v.getCenter()!, v.getResolution()].map((n) => n.toFixed(3));
};

test('a double click opens the card of a plot, adds it and takes it out', async ({ app, page }) => {
  await app.open({ refs: [], debug: true });
  await app.lookAt([ON_SMALL[0] - 150, ON_SMALL[1]], 0.5);
  await app.clickMap(ON_SMALL, 60);
  const card = page.getByRole('dialog', { name: 'Parcela tocada no mapa' });
  await expect(card.getByRole('heading')).toHaveText(EXPECTED[SMALL].place);
  await expect(card).toContainText('Polígono 4, parcela 386 · Xove');
  await expect(app.value('Superficie rexistrada', card)).toContainText('301');
  expect(await page.evaluate(saved)).toEqual([]);

  await expect(card.getByRole('button', { name: 'Engadir á miña lista' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card.getByText('Está na túa lista')).toBeVisible();
  await expect(card).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(saved)).toEqual([SMALL]);

  await card.getByRole('button', { name: 'Quitar da miña lista' }).click();
  await expect(card.getByRole('button', { name: 'Engadir á miña lista' })).toBeVisible();
  expect(await page.evaluate(saved)).toEqual([]);
  await page.getByRole('button', { name: 'Desfacer' }).click();
  expect(await page.evaluate(saved)).toEqual([SMALL]);
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});

test('a slow double click adds to the list that was there, and the map stays', async ({ app, net, page }) => {
  // The heights of two plots so far apart would be a large recording, and are not what is tested here.
  net.down(/Mdt2_PNOA09_10|wcs-inspire/);
  await app.open({ debug: true });
  await app.search(HOLED);
  await expect(app.title).toBeVisible();
  await app.mapSettled();
  await app.lookAt([ON_SMALL[0], ON_SMALL[1] + 60], 0.5);
  await expect(page.getByText('fai dobre clic nunha parcela')).toBeVisible();
  await app.clickMap(ON_SMALL, 300);
  const card = page.getByRole('dialog', { name: 'Parcela tocada no mapa' });
  const add = card.getByRole('button', { name: 'Engadir á miña lista' });
  await expect(add).toBeVisible();
  await page.waitForTimeout(600);
  const before = await page.evaluate(view);
  await add.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 parcelas');
  expect(await page.evaluate(saved)).toEqual([HOLED, SMALL]);
  await page.waitForTimeout(600);
  expect(await page.evaluate(view)).toEqual(before);

  await card.getByRole('button', { name: 'Ver todos os datos' }).click();
  await expect(card).toBeHidden();
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
  await expect(page.getByText('fai dobre clic nunha parcela')).toBeHidden();
});

test('from too far away a double click goes closer', async ({ app, page }) => {
  await app.open({ debug: true });
  await app.lookAt(ON_SMALL, 26);
  await app.clickMap([ON_SMALL[0] + 5000, ON_SMALL[1]], 60);
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as MonteWindow).__monte.map!.getView().getResolution()),
    )
    .toBeLessThan(6);
  await expect(page.getByRole('dialog')).toBeHidden();
});
