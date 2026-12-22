import { type Page } from '@playwright/test';
import { SMALL } from '../helpers/app';
import { EXPECTED } from '../helpers/expected';
import { expect, test } from '../helpers/test';

test('three languages, remembered on the device', async ({ app, page }) => {
  await app.open();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('lang', 'gl');
  await expect(app.searchButton).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible();
  await expect(html).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Español' }).click();
  await expect(page.getByLabel('Referencia catastral')).toBeVisible();
  await expect(page).toHaveURL(/\bl=es\b/);
  await page.goto('./');
  await expect(html).toHaveAttribute('lang', 'es');
  // The language of a link wins.
  await app.open({ lang: 'en', refs: [SMALL] });
  await expect(page.getByRole('region', { name: 'Measurements' })).toBeVisible();
  // English numbers.
  await expect(page.getByRole('region', { name: 'Measurements' })).toContainText('0.42');
});

test('the address follows what is on screen and the back button works', async ({ app, page }) => {
  await app.open();
  await app.search(SMALL);
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
  await page.getByRole('button', { name: /^3D/ }).click();
  await expect(page).toHaveURL(/v=3d/);
  await expect(page.getByLabel('Relevo da parcela en 3D')).toBeVisible();
  await page.getByRole('button', { name: 'A miña lista de montes' }).click();
  await expect(page).toHaveURL(/v=list/);
  await expect(page.getByRole('heading', { name: 'A miña lista' })).toBeVisible();

  await page.goBack();
  await expect(page.getByLabel('Relevo da parcela en 3D')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: /^2D/ })).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(app.refInput).toBeVisible();
  await page.goForward();
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
});

test('layers, zoom and measuring on the map', async ({ app, page }) => {
  await app.open({ refs: [SMALL], debug: true });
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
  await page.getByRole('button', { name: 'Capas' }).click();
  const layers = page.getByRole('dialog', { name: 'Capas' });
  await expect(layers.getByRole('radio', { name: 'Ortofoto' })).toBeChecked();
  for (const [name, credit] of [
    ['Mapa topográfico', 'MTN CC-BY 4.0 ign.es'],
    ['Sombreado do relevo', '© Xunta de Galicia'],
    ['OpenStreetMap', '© OpenStreetMap contributors'],
  ]) {
    await layers.getByRole('radio', { name }).check();
    await expect(page.locator('.attribution')).toContainText(credit);
  }
  await layers.getByRole('checkbox', { name: 'Recintos SIGPAC' }).check();
  await expect(layers.getByText('na parcela: 1')).toBeVisible();
  await layers.getByRole('checkbox', { name: 'Edificios' }).check();
  await expect(layers.getByText('non hai na parcela')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(layers).toBeHidden();

  await app.lookAt([619690, 4841590], 0.2);
  await page.getByRole('button', { name: 'Medir distancia' }).click();
  await app.clickMap([619680, 4841590]);
  await app.clickMap([619700, 4841590]);
  await expect(page.getByRole('status').getByText('Toca os puntos que queres medir')).toBeVisible();
  // One tap on the last point finishes; the second of a double tap does not start again.
  await app.clickMap([619700, 4841590]);
  await app.clickMap([619700, 4841590]);
  await expect.poll(() => app.drawnLength()).toBeCloseTo(20, 0);
  await page.keyboard.press('Escape');
  await expect(page.getByText('Toca os puntos que queres medir')).toBeHidden();
});

test.describe('on the ground', () => {
  const { lat, lon } = EXPECTED[SMALL].centre;

  test('inside, outside and with a poor signal', async ({ app, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: lat, longitude: lon, accuracy: 2 });
    await app.open({ refs: [SMALL] });
    const ground = await app.section('Sobre o terreo');
    await ground.getByRole('button', { name: 'Activar o GPS' }).click();
    const verdict = ground.locator('.ground-verdict');
    await expect(verdict).toHaveText('Estás dentro da parcela');
    // Half the width of the plot, worked out apart.
    await expect(app.value('Linde máis próximo', ground)).toContainText(/^5,\d\sm/);
    await expect(app.value('Precisión do GPS', ground)).toHaveText(/^±\s2,0\sm$/);

    // 0.001 degrees of latitude are 111 m; the northern corner is 16 m from the centre.
    await context.setGeolocation({ latitude: lat + 0.001, longitude: lon, accuracy: 4 });
    await expect(verdict).toHaveText('Estás fóra da parcela');
    await expect(app.value('Linde máis próximo', ground)).toContainText(/^9\d\sm.*sur/);

    await context.setGeolocation({ latitude: lat, longitude: lon, accuracy: 40 });
    await expect(verdict).toContainText('Non se pode saber de que lado do linde estás');
    await expect(ground.getByText('Isto non é un deslinde nin ten valor legal.')).toBeVisible();
    await ground.getByRole('button', { name: 'Parar o GPS' }).click();
    await expect(verdict).toBeHidden();
  });

  test('without permission', async ({ app }) => {
    await app.open({ refs: [SMALL] });
    const ground = await app.section('Sobre o terreo');
    await ground.getByRole('button', { name: 'Activar o GPS' }).click();
    await expect(ground.getByRole('alert')).toContainText(
      'O navegador non ten permiso para ver a túa posición.',
    );
    await expect(ground.getByRole('button', { name: 'Activar o GPS' })).toBeEnabled();
  });
});

/** Controls that a screen reader would announce without a name. */
const nameless = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, textarea, [role=img], canvas[tabindex]',
      ),
    ]
      .filter((element) => {
        if (!element.checkVisibility()) return false;
        const labels = 'labels' in element ? [...((element as HTMLInputElement).labels ?? [])] : [];
        const text = [
          element.getAttribute('aria-label'),
          element.textContent,
          element.querySelector('img')?.alt,
          ...labels.map((label) => label.textContent),
        ];
        return !text.some((t) => t?.trim());
      })
      .map((element) => element.outerHTML.slice(0, 120)),
  );

test('every control has a name in the main screens', async ({ app, page }) => {
  await app.open();
  await expect(app.refInput).toBeVisible();
  expect(await nameless(page)).toEqual([]);
  await app.open({ refs: [SMALL] });
  await app.section('Coordenadas');
  await page.getByRole('button', { name: 'Capas' }).click();
  expect(await nameless(page)).toEqual([]);
  await app.open({ refs: [SMALL], view: '3d' });
  await expect(page.getByRole('button', { name: 'Volver á vista inicial' })).toBeVisible();
  expect(await nameless(page)).toEqual([]);
  await app.open({ refs: [SMALL], view: 'list' });
  await expect(page.getByRole('row', { name: new RegExp(SMALL) })).toBeVisible();
  await page.getByRole('button', { name: 'Crear imaxe' }).click();
  await expect(page.getByRole('dialog', { name: 'Crear imaxe' })).toBeVisible();
  expect(await nameless(page)).toEqual([]);
});

test('the keyboard follows the order of the page and the focus is always seen', async ({ app, page }) => {
  await app.open();
  await expect(app.refInput).toBeVisible();
  const names: string[] = [];
  for (let i = 0; i < 18; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      const holder = element.closest('.ref-field') ?? element;
      const visible = [element, holder].some((e) => {
        const style = getComputedStyle(e);
        return (
          (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none'
        );
      });
      return {
        name:
          element.getAttribute('aria-label') ??
          (element as HTMLInputElement).labels?.[0]?.textContent ??
          element.textContent?.trim() ??
          '',
        visible,
      };
    });
    expect(focused.visible, `focus on "${focused.name}"`).toBe(true);
    names.push(focused.name);
  }
  const at = (name: RegExp) => names.findIndex((n) => name.test(n));
  expect(at(/^Referencia catastral$/)).toBeGreaterThan(-1);
  expect(at(/^Buscar$/)).toBeGreaterThan(at(/^Referencia catastral$/));
  expect(at(/^Cargar lista/)).toBeGreaterThan(at(/^Buscar$/));
});

test('a dialog keeps the focus and gives it back', async ({ app, page }) => {
  await app.open({ refs: [SMALL], view: 'list' });
  const open = page.getByRole('button', { name: 'Crear imaxe' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Crear imaxe' });
  await expect(dialog.getByRole('img', { name: 'Vista previa da imaxe' })).toBeVisible();
  for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
  // Inside, or on the controls of the browser itself; never on the page behind.
  const inside = await page.evaluate(
    () => document.activeElement === document.body || !!document.activeElement?.closest('dialog'),
  );
  expect(inside).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});
