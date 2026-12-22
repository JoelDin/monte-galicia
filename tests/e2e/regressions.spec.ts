import type { MonteWindow } from '../helpers/app';
import { LARGE, HOLED, SMALL } from '../helpers/app';
import { expect, test } from '../helpers/test';

const saved = () => JSON.parse(localStorage.getItem('monte.list') ?? '[]') as string[];

test('plots many kilometres apart have no common relief, but each one has its own', async ({ app, page }) => {
  await app.open({ refs: [SMALL, LARGE], view: '3d', debug: true });
  await expect(page.getByText('As parcelas están moi afastadas').first()).toBeVisible();
  await expect(page.locator('canvas.scene-canvas')).toHaveCount(0);
  const drawn = (ref: string) =>
    page.waitForFunction(
      (ref14) => ((window as unknown as MonteWindow).__monte.scene?.boundaryVertices(ref14).length ?? 0) > 0,
      ref,
    );
  await page.getByRole('button', { name: new RegExp(`^${SMALL}`) }).click();
  await drawn(SMALL);
  // Back to all of them and again to one: the engine follows its canvas.
  await page.getByRole('button', { name: /^As 2 xuntas/ }).click();
  await expect(page.locator('canvas.scene-canvas')).toHaveCount(0);
  await page.getByRole('button', { name: new RegExp(`^${SMALL}`) }).click();
  await drawn(SMALL);
});

test('a removed plot can come back, but not on its own', async ({ app, net, page }) => {
  net.down(/Mdt2_PNOA09_10|wcs-inspire/);
  await app.open({ refs: [HOLED, SMALL], view: 'list' });
  await expect(page.getByRole('row')).toHaveCount(4);
  const remove = page
    .getByRole('row')
    .filter({ hasText: HOLED })
    .getByRole('button', { name: /^Quitar/ });
  await remove.click();
  expect(await page.evaluate(saved)).toEqual([SMALL]);
  await page.getByRole('button', { name: 'Desfacer' }).click();
  expect(await page.evaluate(saved)).toEqual([HOLED, SMALL]);

  await remove.click();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Parcelas de antes');
  expect(await page.evaluate(saved)).toEqual([SMALL]);
});

test('the keyboard reaches every section of the panel', async ({ app, page }) => {
  await app.open({ refs: [SMALL] });
  await page.getByRole('link', { name: 'Exportar', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Exportar', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.closest('section')?.id)).toBe('section-export');
});

test.describe('on a phone on its side', () => {
  test.use({ viewport: { width: 740, height: 360 } });
  test('the instructions for measuring can be read', async ({ app, page }) => {
    await app.open({ refs: [SMALL] });
    await page.getByRole('button', { name: 'Medir distancia' }).click();
    const box = await page.locator('.tool-banner').boundingBox();
    expect(box!.width).toBeGreaterThan(200);
    expect(box!.x).toBeGreaterThanOrEqual(0);
  });
});

test('a municipality typed by hand is never swapped for another', async ({ app, page }) => {
  await app.open();
  await page.getByRole('tab', { name: 'Polígono e parcela' }).click();
  const town = page.getByRole('combobox', { name: 'Concello' });
  await expect(town).toHaveValue('Xove');
  await town.click();
  await town.fill('viveiro');
  await page.getByRole('textbox', { name: 'Polígono' }).click();
  await expect(town).toHaveValue('Viveiro');

  // Without anything to choose, Enter does not bring the previous one back either.
  await town.click();
  await town.fill('Baiona');
  await town.press('Enter');
  await expect(town).toHaveValue('Baiona');
  await expect(page.getByText('Escolle o concello da lista.')).toBeVisible();

  await town.click();
  await town.fill('Vivero');
  await page.getByRole('textbox', { name: 'Polígono' }).fill('3');
  await page.getByRole('textbox', { name: 'Parcela' }).fill('5');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(town).toHaveValue('Vivero');
  await expect(page.getByText('Escolle o concello da lista.')).toBeVisible();
});

for (const [width, height] of [
  [390, 844],
  [375, 667],
  [360, 560],
])
  test.describe(`layers on a phone of ${width} by ${height}`, () => {
    test.use({ viewport: { width, height } });
    test('the last one is above the sheet', async ({ app, page }) => {
      await app.open({ refs: [SMALL] });
      await page.getByRole('button', { name: 'Capas', exact: true }).click();
      const last = page.locator('.layers-panel .check-row').last();
      await last.scrollIntoViewIfNeeded();
      // Fails if something else receives the click.
      await last.click({ timeout: 5000 });
      await expect(last.getByRole('checkbox')).toBeChecked();
      expect((await page.locator('.layers-panel').boundingBox())!.height).toBeGreaterThan(130);
    });
  });

test.describe('a search by polygon and parcel', () => {
  test.beforeEach(async ({ app, page }) => {
    await app.open();
    await page.getByRole('tab', { name: 'Polígono e parcela' }).click();
    await expect(page.getByRole('combobox', { name: 'Concello' })).toHaveValue('Xove');
    await page.getByRole('textbox', { name: 'Polígono' }).fill('4');
    await page.getByRole('textbox', { name: 'Parcela' }).fill('386');
  });

  test('needs a municipality in sight', async ({ app, page }) => {
    const town = page.getByRole('combobox', { name: 'Concello' });
    await town.click();
    await page.keyboard.press('Backspace');
    await app.searchButton.click();
    await expect(town).toHaveValue('');
    await expect(page.getByText('Escolle o concello da lista.')).toBeVisible();
    expect(await page.evaluate(saved)).toEqual([]);

    // Typing takes the place of the name that was there.
    await town.click();
    await page.keyboard.type('Xove');
    await page.keyboard.press('Enter');
    await town.click();
    await page.keyboard.type('vivei');
    await expect(town).toHaveValue('vivei');
    // Looking at the list without choosing changes nothing.
    await page.keyboard.press('Escape');
    await expect(town).toHaveValue('Xove');
    await town.click();
    await page.keyboard.press('Enter');
    await expect(town).toHaveValue('Xove');
  });

  test('ignores a late answer when the fields have changed', async ({ app, page }) => {
    await page.route(/Consulta_DNPPP/i, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fallback();
    });
    const asked = page.waitForRequest(/Consulta_DNPPP/i);
    await app.searchButton.click();
    await asked;
    await page.getByRole('textbox', { name: 'Parcela' }).fill('387');
    await page.waitForTimeout(2500);
    expect(await page.evaluate(saved)).toEqual([]);
    await expect(app.searchButton).toBeEnabled();
  });
});

test('a name being typed survives a reload', async ({ app, page }) => {
  await app.open({ refs: [SMALL] });
  await page.getByRole('button', { name: 'A miña lista', exact: true }).click();
  const field = page.getByRole('textbox', { name: `Nome propio de ${SMALL}` });
  await field.click();
  await page.keyboard.type('Monte do avó');
  await page.reload();
  await expect(field).toHaveValue('Monte do avó');
});
