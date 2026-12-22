import QRCode from 'qrcode';
import { BUILT, HOLED, MULTIPART, SMALL } from '../helpers/app';
import { EXPECTED } from '../helpers/expected';
import { expect, test } from '../helpers/test';

const small = EXPECTED[SMALL];
const multipart = EXPECTED[MULTIPART];

/** "43.717681,-7.514275" from a link to Google Maps. */
const coordinates = (href: string | null, parameter: string) =>
  new URL(href!).searchParams.get(parameter)!.split(',').map(Number);

test('every figure has its source and its date', async ({ app, page }) => {
  await app.open({ refs: [SMALL] });
  const today = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });

  const cadastre = await app.section('Catastro');
  await expect(app.value('Paraxe', cadastre)).toHaveText(small.place);
  await expect(app.value('Concello', cadastre)).toHaveText('Xove (Lugo)');
  await expect(app.value('Clase', cadastre)).toHaveText('Rústico');
  await expect(cadastre.getByRole('table', { name: 'Subparcelas de cultivo' })).toContainText(
    'Prados o Praderas',
  );
  await expect(cadastre.getByText(`Datos do Catastro, consultado o ${today}`)).toBeVisible();

  const measures = await app.section('Medidas');
  await expect(app.value('Superficie rexistrada', measures)).toHaveText(/^301\sm²/);
  await expect(app.value('Superficie calculada', measures)).toHaveText(/^301\sm²/);
  await expect(app.value('Ferrados', measures)).toHaveText(/^0,42/);
  await expect(app.value('Perímetro', measures)).toHaveText(/^80\sm$/);
  await expect(measures.getByText('Cartografía do Catastro, 20 de setembro de 2007')).toBeVisible();

  const access = await app.section('Como chegar');
  await expect(app.value('A pé ata a parcela', access)).toContainText(/^3,5\sm/);
  await expect(app.value('Firme', access)).toHaveText('Asfaltado');
  await expect(access.getByText('non demostra que haxa dereito de paso')).toBeVisible();

  const terrain = await app.section('Terreo');
  // Within a decimetre of the mean of the cells of the official model inside the plot.
  const mean = await app.value('Altitude media', terrain).textContent();
  expect(
    Math.abs(Number(mean!.replace(',', '.').replace(/[^\d.]/g, '')) - small.elevation.mean),
  ).toBeLessThan(0.15);
  await expect(terrain.getByText('Modelo do terreo da Xunta, 2009–2010')).toBeVisible();

  const vegetation = await app.section('Vexetación');
  await expect(vegetation.getByText('Estimación')).toBeVisible();
  await expect(vegetation.getByText('Alturas LiDAR da Xunta, 2009–2010')).toBeVisible();

  const around = await app.section('Contorno');
  await expect(around.getByText('Pasteiro')).toBeVisible();
  await expect(around.getByText('A parcela queda fóra da Rede Natura.')).toBeVisible();
  await expect(around.getByText('Rego dos Esparaños')).toBeVisible();

  // The source opens in place, with the owner, the licence and the official page.
  const source = measures.locator('details', { hasText: 'Cartografía do Catastro' });
  await source.locator('summary').click();
  await expect(source).toContainText('Dirección General del Catastro');
  await expect(source.getByRole('link', { name: 'Páxina oficial' })).toHaveAttribute('href', /catastro/);
  // No section is left without a source: only the GPS and the export have nothing to cite.
  for (const section of [cadastre, measures, access, terrain, vegetation, around])
    expect(await section.locator('details.provenance').count()).toBeGreaterThan(0);
  await expect(page.locator('.missing')).toHaveCount(0);
});

test('a plot in several parts', async ({ app }) => {
  await app.open({ refs: [MULTIPART] });
  const measures = await app.section('Medidas');
  await expect(app.value('Superficie rexistrada', measures)).toHaveText(/^19\.802\sm²1,98\sha$/);
  await expect(app.value('Superficie calculada', measures)).toHaveText(/^19\.800\sm²1,98\sha$/);
  await expect(app.value('Partes separadas', measures)).toHaveText('4');
  const place = await app.section('Coordenadas');
  await expect(place.getByRole('heading', { name: `Vértices (${multipart.vertices})` })).toBeVisible();
  await expect(place.getByText('O centro xeométrico desta parcela cae fóra dela')).toBeVisible();
});

test('a plot with a hole', async ({ app }) => {
  await app.open({ refs: [HOLED] });
  const measures = await app.section('Medidas');
  await expect(app.value('Superficie calculada', measures)).toHaveText(/^2\.526\sm²/);
  await expect(app.value('Ocos interiores', measures)).toHaveText(/^1/);
});

test('buildings, crops and registered units', async ({ app }) => {
  await app.open({ refs: [BUILT] });
  const cadastre = await app.section('Catastro');
  const crops = cadastre.getByRole('table', { name: 'Subparcelas de cultivo' });
  await expect(crops.getByRole('row')).toHaveCount(5);
  await expect(crops.getByRole('row', { name: /Improductivo/ })).toContainText('151.630');
  const units = cadastre.getByRole('table', { name: 'Inmobles rexistrados' });
  await expect(units.getByRole('row', { name: /27025A041000060001KU/ })).toContainText('1977');
  await expect(cadastre.getByRole('table', { name: 'Edificios' })).toContainText('Industrial');
});

test('the links to Google Maps carry latitude and longitude, in that order', async ({ app, page }) => {
  await app.open({ refs: [SMALL] });
  const access = await app.section('Como chegar');
  const route = access.getByRole('link', { name: 'Ir con Google Maps' });
  await expect(route).toBeVisible();
  const [lat, lon] = coordinates(await route.getAttribute('href'), 'destination');
  expect(lat).toBeCloseTo(small.access.lat, 5);
  expect(lon).toBeCloseTo(small.access.lon, 5);
  const plot = access.getByRole('link', { name: 'Ver a parcela en Google Maps' });
  const [plotLat, plotLon] = coordinates(await plot.getAttribute('href'), 'query');
  expect(plotLat).toBeCloseTo(small.centre.lat, 5);
  expect(plotLon).toBeCloseTo(small.centre.lon, 5);

  // The code leads to the same place as the button.
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)}%2C${lon.toFixed(6)}&travelmode=driving`;
  await expect(route).toHaveAttribute('href', url);
  const drawn = await page.getByRole('img', { name: /Código QR/ }).getAttribute('src');
  const modules = (svg: string) => /<path stroke="#000000" d="([^"]+)"/.exec(svg)?.[1];
  const expected = await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
  expect(modules(expected)).toBeTruthy();
  expect(modules(decodeURIComponent(drawn!))).toBe(modules(expected));
});

test('coordinates in the three formats, ready to copy', async ({ app, context, page }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  await app.open({ refs: [SMALL] });
  await page.getByRole('button', { name: 'Copiar a referencia catastral' }).click();
  await expect.poll(copied).toBe(SMALL);

  const section = await app.section('Coordenadas');
  const centre = section.getByRole('row', { name: /Punto central/ });
  const copy = centre.getByRole('button', { name: 'Copiar as coordenadas: Punto central' });
  await copy.click();
  await expect.poll(copied).toBe(`${small.centre.lat}, ${small.centre.lon}`);
  await expect(copy.getByRole('status')).toHaveText('Copiado');

  await section.getByRole('button', { name: 'Graos' }).click();
  await expect(centre).toContainText('43° 43′ 03.65″ N, 7° 30′ 51.39″ W');
  await section.getByRole('button', { name: 'UTM 29N' }).click();
  await copy.click();
  await expect.poll(copied).toBe('619680.64, 4841589.54');

  await section.getByRole('button', { name: 'Copiar todos os vértices' }).click();
  await expect.poll(async () => (await copied()).split('\n')).toHaveLength(small.vertices);
});
