import { SMALL } from '../helpers/app';
import { EXPECTED } from '../helpers/expected';
import { expect, test } from '../helpers/test';

test.use({ serviceWorkers: 'allow' });

test('the installed app opens without any connection', async ({ app, context, net, page }) => {
  await app.open({ refs: [SMALL] });
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve));
  });
  await context.setOffline(true);
  net.down(/./);
  await page.reload();
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
  await expect(app.value('Superficie calculada')).toHaveText(/^301\sm²/);
});
