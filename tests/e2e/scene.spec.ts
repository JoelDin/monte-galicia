import type { Page } from '@playwright/test';
import { buildLas, type TestPoint } from '../fixtures/lidar/las';
import { SMALL, type MonteWindow } from '../helpers/app';
import { EXPECTED } from '../helpers/expected';
import { pixelStats } from '../helpers/pixels';
import { expect, test } from '../helpers/test';

const [EAST, NORTH] = EXPECTED[SMALL].centre.utm;

/** Heights of the official 2 m model at cell centres and between them, read with rasterio from the recording. */
const GROUND: [east: number, north: number, metres: number][] = [
  [619681, 4841589, 8.96],
  [619621, 4841651, 3.99],
  [619741, 4841501, 11.87],
  [619580.3, 4841700.7, 6.19],
  [619790.5, 4841460.2, 13.61],
];

const las = (points: TestPoint[]) => ({
  name: 'folla.las',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(
    buildLas(points, { format: 3, keys: [[3072, 0, 1, 25829]], offset: [600_000, 4_800_000] }),
  ),
});

/** A flat ground at 9 m every half metre, with trees of 12 m on the western half. */
function wood(east: number, north: number): TestPoint[] {
  const points: TestPoint[] = [];
  for (let dx = -20; dx < 20; dx += 0.5) {
    for (let dy = -20; dy < 20; dy += 0.5) {
      const at = { x: east + dx, y: north + dy };
      points.push({ ...at, z: 9, class: 2, rgb: [120 << 8, 90 << 8, 60 << 8] });
      if (dx < 0) points.push({ ...at, z: 21, class: 5, rgb: [30 << 8, 140 << 8, 40 << 8] });
    }
  }
  return points;
}

const openSettings = (page: Page) => page.getByRole('button', { name: 'Axustes da vista 3D' }).click();

test('the relief is drawn at its real scale and in its place', async ({ app, page }) => {
  await app.open({ refs: [SMALL], view: '3d', debug: true });
  await openSettings(page);
  await expect(page.getByText('Alturas × 1,0')).toBeVisible();
  await expect(page.getByText('Modelo do terreo da Xunta, 2 m, 2009–2010')).toBeVisible();
  await expect(page.getByText('Cargando a ortofoto…')).toBeHidden();
  await page.waitForFunction(
    (ref) => ((window as unknown as MonteWindow).__monte.scene?.boundaryVertices(ref).length ?? 0) > 0,
    SMALL,
  );

  const heights = await page.evaluate(
    (points) => points.map(([x, y]) => (window as unknown as MonteWindow).__monte.scene!.elevationAt([x, y])),
    GROUND,
  );
  GROUND.forEach(([, , z], i) => expect(heights[i]).toBeCloseTo(z, 1));

  // Every corner of the official drawing is on the drawn boundary, which lies on the ground.
  const line = await page.evaluate((ref) => {
    const { scene } = (window as unknown as MonteWindow).__monte;
    const [ox, oy, oz] = scene!.origin;
    const v = [...scene!.boundaryVertices(ref)];
    return Array.from({ length: v.length / 3 }, (_, i) => {
      const at: [number, number] = [ox + v[3 * i], oy - v[3 * i + 2]];
      return { at, above: oz + v[3 * i + 1] - scene!.elevationAt(at) };
    });
  }, SMALL);
  for (const [x, y] of EXPECTED[SMALL].corners)
    expect(Math.min(...line.map(({ at }) => Math.hypot(at[0] - x, at[1] - y)))).toBeLessThan(0.02);
  for (const { above } of line) expect(Math.abs(above)).toBeLessThan(0.5);

  const picture = await pixelStats(page, await page.getByLabel('Relevo da parcela en 3D').screenshot());
  expect(picture.colours).toBeGreaterThan(60);
  expect(picture.dominant).toBeLessThan(0.6);

  await page.getByRole('slider', { name: 'Esaxeración' }).fill('3');
  await expect(page.getByText('Alturas × 3,0')).toBeVisible();
  for (const mode of ['A pé', 'Voo', 'Orbitar']) {
    const button = page.getByRole('button', { name: mode, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
});

test('a LiDAR file brings the trees and their figures', async ({ app, net, page }) => {
  await app.open({ refs: [SMALL], view: '3d' });
  await openSettings(page);
  await expect(page.getByText('Sen LiDAR cargado')).toBeVisible();
  await page.getByRole('button', { name: 'Importar LiDAR' }).click();
  await expect(page.getByText('Follas que cobren a parcela')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Páxina de descarga' }).first()).toBeVisible();
  const before = net.requests.length;
  const file = las(wood(EAST, NORTH));
  await page.getByLabel('Escolle ou solta o ficheiro').setInputFiles(file);
  await expect(page.getByText('Nube de puntos cargada.')).toBeVisible();
  // 80 x 80 ground points and half as many trees, all closer than 25 m to the plot.
  await expect(page.getByText('LiDAR cargado: 9.600 puntos')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Solo/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Vexetación alta/ })).toBeChecked();

  const canvas = page.getByLabel('Relevo da parcela en 3D');
  const images: Buffer[] = [];
  for (const mode of ['Clase', 'Altura', 'Real']) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    images.push(await canvas.screenshot());
  }
  expect(images[0].equals(images[1])).toBe(false);
  expect(images[1].equals(images[2])).toBe(false);

  const vegetation = await app.section('Vexetación');
  // 11 of the 19 cells of 2 m with points inside the plot have a tree, worked out apart.
  await expect(app.value('Cuberta de vexetación', vegetation)).toHaveText(/^58\s%/);
  await expect(app.value('Altura máxima', vegetation)).toHaveText(/^12,0\sm/);
  await expect(vegetation.getByText('O teu ficheiro')).toBeVisible();
  // The file never leaves the computer.
  expect(net.requests.slice(before).filter((url) => /folla/.test(url))).toEqual([]);

  await page.getByRole('button', { name: 'Quitar a nube de puntos' }).click();
  await expect(page.getByText('Sen LiDAR cargado')).toBeVisible();
});

test('files that are not of use are explained', async ({ app, page }) => {
  await app.open({ refs: [SMALL], view: '3d' });
  await openSettings(page);
  await page.getByRole('button', { name: 'Importar LiDAR' }).click();
  const input = page.getByLabel('Escolle ou solta o ficheiro');
  const answer = page.locator('.lidar-answer').getByRole('alert');
  await input.setInputFiles({ name: 'notas.las', mimeType: 'text/plain', buffer: Buffer.from('Merca pan') });
  await expect(answer).toHaveText('O ficheiro non é LAS nin LAZ.');
  await input.setInputFiles(las(wood(EAST + 5000, NORTH)));
  await expect(answer).toContainText('O ficheiro non cobre esta parcela.');
  const cut = las(wood(EAST, NORTH));
  await input.setInputFiles({ ...cut, buffer: cut.buffer.subarray(0, 5000) });
  await expect(answer).toContainText('O ficheiro está incompleto ou danado.');
});

test('without the relief service the view says so and can be tried again', async ({ app, net, page }) => {
  net.down(/Mdt2_PNOA09_10|wcs-inspire/);
  await app.open({ refs: [SMALL], view: '3d' });
  await openSettings(page);
  const alert = page.locator('.scene-messages').getByRole('alert');
  await expect(alert).toContainText('non se puido conectar');
  net.up();
  await alert.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByText('Modelo do terreo da Xunta, 2 m, 2009–2010')).toBeVisible();
});
