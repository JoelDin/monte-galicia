import { HOLED, SMALL } from '../helpers/app';
import { EXPECTED } from '../helpers/expected';
import { expect, test } from '../helpers/test';

const NO_CONNECTION = 'non se puido conectar. Comproba a cobertura.';

test('one service down: it says which one, the rest goes on and it can be tried again', async ({
  app,
  net,
}) => {
  net.down(/OVCWcfCallejero|sigpac/);
  await app.open({ refs: [SMALL] });
  const cadastre = await app.section('Catastro');
  const failure = cadastre.getByRole('alert');
  await expect(failure).toContainText(`Datos do Catastro: ${NO_CONNECTION}`);
  // What does not depend on it is there: the drawing, its measures and the way.
  await expect(app.title).toHaveText('Polígono 4, parcela 386');
  await expect(app.value('Superficie calculada')).toHaveText(/^301\sm²/);
  await expect(app.page.getByRole('link', { name: 'Ir con Google Maps' }).first()).toBeVisible();
  const around = await app.section('Contorno');
  await expect(around.getByRole('alert')).toContainText(`SIGPAC: ${NO_CONNECTION}`);
  await expect(around.getByText('Rego dos Esparaños')).toBeVisible();

  net.up();
  await failure.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(app.value('Paraxe', cadastre)).toHaveText(EXPECTED[SMALL].place);
  await expect(failure).toHaveCount(0);
});

test('no roads: the plot can still be found on Google Maps', async ({ app, net }) => {
  net.down(/api-features\.idee\.es|overpass/);
  await app.open({ refs: [SMALL] });
  const access = await app.section('Como chegar');
  await expect(access.getByRole('alert')).toContainText(NO_CONNECTION, { timeout: 15_000 });
  await expect(access.getByRole('link', { name: 'Ir con Google Maps' })).toHaveCount(0);
  await expect(access.getByRole('link', { name: 'Ver a parcela en Google Maps' })).toBeVisible();
});

test('everything down: a clear message, and it works when the connection is back', async ({ app, net }) => {
  net.down(/./);
  await app.open();
  await app.search(SMALL);
  const alert = app.page.getByRole('list', { name: 'Parcelas no mapa' }).getByRole('listitem');
  await expect(alert).toContainText(NO_CONNECTION);
  net.up();
  await alert.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
});

test('missing data is never made up', async ({ app, net }) => {
  // The position of the phone has no heading while it is still, and the source of the area is down.
  net.down(/OVCWcfCallejero/);
  await app.open({ refs: [HOLED] });
  await app.page.context().grantPermissions(['geolocation']);
  await app.page.context().setGeolocation({ latitude: 43.72598, longitude: -7.529093, accuracy: 3 });
  const ground = await app.section('Sobre o terreo');
  await ground.getByRole('button', { name: 'Activar o GPS' }).click();
  await expect(app.value('Rumbo', ground)).toHaveText('Non dispoñible');
  await app.page.getByRole('button', { name: 'A miña lista', exact: true }).click();
  await expect(app.page.getByRole('row', { name: new RegExp(HOLED) })).toContainText('Fallou');
});

test('data already seen works without a connection and says from when it is', async ({ app, net, page }) => {
  await app.open({ refs: [SMALL] });
  await expect(app.value('Paraxe')).toHaveText(EXPECTED[SMALL].place);
  await app.section('Medidas');
  await expect(app.page.getByRole('link', { name: 'Ir con Google Maps' }).first()).toBeVisible();

  // Ten days later the copy has expired.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('monte-http');
      request.onsuccess = () => resolve(request.result);
    });
    await new Promise<void>((resolve) => {
      const transaction = db.transaction('responses', 'readwrite');
      transaction.oncomplete = () => resolve();
      transaction.objectStore('responses').openCursor().onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cursor) return;
        cursor.update({ ...cursor.value, at: cursor.value.at - 10 * 24 * 3600 * 1000 });
        cursor.continue();
      };
    });
    db.close();
  });
  net.down(/./);
  await page.reload();
  await expect(app.title).toHaveText(EXPECTED[SMALL].place);
  await expect(app.value('Paraxe')).toHaveText(EXPECTED[SMALL].place);
  await expect(page.getByText(/copia gardada o \d\d\/\d\d\/\d{4}/).first()).toBeVisible();
});
