import { HOLED, SMALL } from '../helpers/app';
import { EXPECTED } from '../helpers/expected';
import { expect, test } from '../helpers/test';

const NOT_FOUND = '27025A99900999';

test.describe('by reference', () => {
  const forms = {
    '14 characters': SMALL,
    '20 characters': `${SMALL}0000JO`,
    'lowercase with spaces': ' 27025a 004 00386 0000 jo ',
  };
  for (const [name, text] of Object.entries(forms)) {
    test(name, async ({ app, page }) => {
      await app.open();
      await app.search(text);
      await expect(app.title).toHaveText(EXPECTED[SMALL].place);
      await expect(page.getByText('Polígono 4, parcela 386 · Xove (Lugo)')).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`\\brc=${SMALL}&v=2d$`));
    });
  }

  test('the Enter key searches and an example opens with one click', async ({ app, page }) => {
    await app.open();
    await app.refInput.fill(HOLED);
    await app.refInput.press('Enter');
    await expect(page.locator('.title-ref')).toContainText(HOLED);
    await page.getByRole('button', { name: 'Monte, volver ao inicio' }).click();
    await page.getByRole('button', { name: /Leira pequena/ }).click();
    // The saved list opens with it: the two plots and the row of both together.
    await expect(page.locator('.title-ref')).toContainText(SMALL);
    await expect(page.getByRole('list', { name: 'Parcelas no mapa' }).getByRole('listitem')).toHaveCount(3);
  });

  test('several at once, with a wrong one that does not stop the rest', async ({ app, net, page }) => {
    // The relief of both plots together is too big to record, and it is not what this is about.
    net.down(/Mdt2_PNOA09_10|wcs-inspire/);
    await app.open();
    await app.search(`${SMALL}, ${HOLED}; 27025A0040038`);
    await expect(app.title).toHaveText('2 parcelas');
    const list = page.getByRole('list', { name: 'Parcelas no mapa' });
    await expect(list.getByRole('alert')).toHaveText(
      '27025A0040038 ten 13 caracteres e deberían ser 14 ou 20.',
    );
    // 300.99 + 2525.88 m²
    await expect(list.getByRole('button', { name: /As 2 xuntas/ })).toContainText('0,2827 ha');
    await list.getByRole('button', { name: new RegExp(`^${SMALL}`) }).click();
    await expect(app.title).toHaveText(EXPECTED[SMALL].place);
    await list.getByRole('button', { name: `Quitar o aviso de 27025A0040038` }).click();
    await expect(list.getByRole('alert')).toHaveCount(0);
  });

  const mistakes = {
    '': 'Escribe unha referencia catastral.',
    '27025A004003': 'ten 12 caracteres e deberían ser 14 ou 20.',
    '27025A00400386*': 'leva signos que non poden aparecer nunha referencia',
    [`${SMALL}0000JX`]: 'non cadra coas dúas letras de control do final.',
    ABCDEFGHIJKLMN: 'non ten a forma dunha referencia catastral.',
  };
  for (const [text, message] of Object.entries(mistakes)) {
    test(`explains what is wrong with "${text}"`, async ({ app, net, page }) => {
      await app.open();
      await app.search(text);
      await expect(page.locator('.field-errors')).toContainText(message);
      await expect(app.refInput).toHaveAttribute('aria-invalid', 'true');
      expect(net.requests.filter((url) => url.includes('wfsCP'))).toEqual([]);
    });
  }

  test('a well-written one that does not exist', async ({ app, page }) => {
    await app.open();
    await app.search(NOT_FOUND);
    await expect(page.getByRole('alert')).toContainText(
      'O Catastro non ten ningunha parcela con esta referencia.',
    );
    await page.getByRole('button', { name: `Quitar a parcela ${NOT_FOUND}` }).click();
    await expect(app.refInput).toBeVisible();
  });
});

test.describe('by polygon and parcel', () => {
  test.beforeEach(async ({ app, page }) => {
    await app.open();
    await page.getByRole('tab', { name: 'Polígono e parcela' }).click();
    await expect(page.getByRole('combobox', { name: 'Concello' })).toHaveValue('Xove');
  });

  test('finds the plot', async ({ app, page }) => {
    await page.getByRole('textbox', { name: 'Polígono' }).fill('4');
    await page.getByRole('textbox', { name: 'Parcela' }).fill('386');
    await app.searchButton.click();
    await expect(page.locator('.title-ref')).toContainText(SMALL);
  });

  test('says what is missing and what does not exist', async ({ app, page }) => {
    await app.searchButton.click();
    await expect(page.getByText('Escribe o polígono e a parcela.')).toBeVisible();
    await page.getByRole('textbox', { name: 'Polígono' }).fill('999');
    await page.getByRole('textbox', { name: 'Parcela' }).fill('999');
    await app.searchButton.click();
    await expect(
      page.getByText('O Catastro non ten ningunha parcela con ese polígono e ese número neste concello.'),
    ).toBeVisible();
  });

  test('the municipality is chosen with the keyboard', async ({ page }) => {
    const box = page.getByRole('combobox', { name: 'Concello' });
    await box.fill('vive');
    await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Viveiro']);
    await box.press('Enter');
    await expect(box).toHaveValue('Viveiro');
    await expect(page.getByRole('listbox')).toBeHidden();
  });
});

test('by touching the map', async ({ app, net, page }) => {
  await app.open({ debug: true });
  await page.getByRole('tab', { name: 'Tocar no mapa' }).click();
  await expect(page.getByText('Toca no mapa a parcela que buscas')).toBeVisible();
  const point: [number, number] = [619685, 4841595];
  await app.lookAt(point, 0.5);
  await app.clickMap(point);
  const dialog = page.getByRole('dialog', { name: 'Parcela tocada no mapa' });
  await expect(dialog).toContainText(SMALL);

  // The question to the Catastro is about the point that was touched, east first and in the zone of Galicia.
  const asked = new URL(net.requests.find((url) => url.includes('RCCOOR'))!).searchParams;
  expect(asked.get('SRS')).toBe('EPSG:25829');
  expect(Math.abs(Number(asked.get('CoorX')) - point[0])).toBeLessThan(1);
  expect(Math.abs(Number(asked.get('CoorY')) - point[1])).toBeLessThan(1);

  await dialog.getByRole('button', { name: 'Engadir á miña lista' }).click();
  await dialog.getByRole('button', { name: 'Ver todos os datos' }).click();
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
});
