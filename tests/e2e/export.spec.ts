import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { HOLED, SMALL } from '../helpers/app';
import { EXPECTED } from '../helpers/expected';
import { pixelStats } from '../helpers/pixels';
import { expect, test } from '../helpers/test';

const { centre, corners, access } = EXPECTED[SMALL];

async function saved(page: Page, click: () => Promise<void>): Promise<{ name: string; bytes: Buffer }> {
  const waiting = page.waitForEvent('download');
  await click();
  const download = await waiting;
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

/** Within about a metre of the plot, east and north not swapped. */
const near = (lat: number, lon: number) => {
  expect(Math.abs(lat - centre.lat)).toBeLessThan(0.0003);
  expect(Math.abs(lon - centre.lon)).toBeLessThan(0.0003);
};

test('GPX, KML and GeoJSON have the corners where they are', async ({ app, page }) => {
  await app.open({ refs: [SMALL] });
  await expect(page.getByRole('link', { name: 'Ir con Google Maps' }).first()).toBeVisible();
  const section = await app.section('Exportar');
  const download = async (format: string) => {
    const file = await saved(page, () => section.getByRole('button', { name: new RegExp(format) }).click());
    expect(file.name).toBe(`${SMALL}.${format.toLowerCase()}`);
    return file.bytes.toString('utf8');
  };

  const gpx = await download('GPX');
  const track = [...gpx.matchAll(/<trkpt lat="([\d.-]+)" lon="([\d.-]+)"/g)].map((m) => [+m[1], +m[2]]);
  expect(track).toHaveLength(corners.length + 1);
  track.forEach(([lat, lon]) => near(lat, lon));
  const points = [...gpx.matchAll(/<wpt lat="([\d.-]+)" lon="([\d.-]+)"/g)].map((m) => [+m[1], +m[2]]);
  expect(points.some(([lat]) => Math.abs(lat - access.lat) < 2e-6)).toBe(true);

  const kml = await download('KML');
  const ring = /<coordinates>\s*((?:[\d.,-]+\s*){4,})<\/coordinates>/.exec(kml)![1].trim().split(/\s+/);
  expect(ring).toHaveLength(corners.length + 1);
  ring.map((c) => c.split(',').map(Number)).forEach(([lon, lat]) => near(lat, lon));

  const collection = JSON.parse(await download('GeoJSON')) as {
    features: { geometry: { type: string; coordinates: unknown } }[];
  };
  const plot = collection.features.find((f) => /Polygon/.test(f.geometry.type))!;
  const flat = (plot.geometry.coordinates as unknown[]).flat(Infinity) as number[];
  expect(flat).toHaveLength(2 * (corners.length + 1));
  for (let i = 0; i < flat.length; i += 2) near(flat[i + 1], flat[i]);
});

test('an image of all the plots, in several sizes and formats', async ({ app, page }) => {
  await app.open({ refs: [SMALL, HOLED], view: 'list' });
  await expect(page.getByRole('row').filter({ hasText: HOLED })).toContainText('2.526');
  await page.getByRole('button', { name: 'Crear imaxe' }).click();
  const dialog = page.getByRole('dialog', { name: 'Crear imaxe' });
  const preview = dialog.getByRole('img', { name: 'Vista previa da imaxe' });
  await expect(preview).toBeVisible();
  const download = () => saved(page, () => dialog.getByRole('button', { name: 'Descargar' }).click());

  const square = await download();
  expect(square.name).toMatch(/\.png$/);
  const stats = await pixelStats(page, square.bytes);
  expect([stats.width, stats.height]).toEqual([2160, 2160]);
  expect(stats.colours).toBeGreaterThan(100);
  expect(stats.dominant).toBeLessThan(0.8);

  await dialog.getByRole('combobox', { name: 'Tamaño' }).selectOption('Horizontal, 1920 × 1080');
  await dialog.getByRole('group', { name: 'Formato' }).getByText('JPEG').click();
  const wide = await download();
  expect(wide.name).toMatch(/\.jpe?g$/);
  const wideStats = await pixelStats(page, wide.bytes, 'image/jpeg');
  expect([wideStats.width, wideStats.height]).toEqual([1920, 1080]);
  expect(wideStats.colours).toBeGreaterThan(100);
});
