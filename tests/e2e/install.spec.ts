import { expect, test } from '../helpers/test';

test('installing: one click where the browser can, and the right file everywhere', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', {
      get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0',
    });
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Instalar no ordenador' }).click();
  const dialog = page.getByRole('dialog', { name: 'Instalar Monte' });
  await expect(dialog.getByRole('link', { name: 'Descargar para Windows' })).toHaveAttribute(
    'href',
    /releases\/latest\/download\/Monte-windows-setup\.exe$/,
  );
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt'), {
      prompt: () => Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
  });
  await dialog.getByRole('button', { name: 'Instalar agora' }).click();
  await expect(dialog.getByText('Instalado.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // The address of the README.
  await page.goto('./#instalar');
  await expect(dialog).toBeVisible();
});
