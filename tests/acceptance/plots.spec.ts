import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { App, type MonteWindow } from '../helpers/app';
import { distanceToRoad, inside, officialHeights, officialPlot } from './official';

type XY = [number, number];

const OUT = process.env.MONTE_EVIDENCE ?? join(tmpdir(), 'monte-acceptance');
mkdirSync(OUT, { recursive: true });

const PLOTS = {
  '27025A05600002': '189 ha',
  '27025A07500172': 'the centroid falls outside',
  '27025A02900001': 'four parts',
  '27025A00400386': '301 m²',
  '27025A00100155': 'a hole',
  '27025A04100006': 'buildings and several crops',
};

const number = (text: string | null) =>
  Number(
    /[\d.]+(?:,\d+)?/
      .exec(text ?? '')![0]
      .replace(/\./g, '')
      .replace(',', '.'),
  );

const target = (href: string | null, parameter: string): XY => {
  const [lat, lon] = new URL(href!).searchParams.get(parameter)!.split(',').map(Number);
  return [lat, lon];
};

async function showCadastre(page: Page) {
  await page.getByRole('button', { name: 'Capas' }).click();
  const layers = page.getByRole('dialog', { name: 'Capas' });
  await layers.getByRole('checkbox', { name: 'Mapa do Catastro' }).check();
  await layers.getByRole('button', { name: 'Pechar' }).click();
}

/** Error lines of the console and failed calls, which are part of the evidence. */
function watch(page: Page) {
  const seen: string[] = [];
  page.on('console', (m) => m.type() === 'error' && seen.push(`${m.text()} ${m.location().url}`));
  page.on('pageerror', (e) => seen.push(e.message));
  return seen;
}

/**
 * Pixels between the yellow line that the app draws and the nearest line of the official map, asked apart for the same
 * piece of ground and the same size.
 */
async function alignment(page: Page, screenshot: Buffer, extent: number[], width: number, height: number) {
  const url =
    'https://ovc.catastro.meh.es/cartografia/INSPIRE/spadgcwms.aspx?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap' +
    '&LAYERS=CP.CadastralParcel&STYLES=&FORMAT=image/png&TRANSPARENT=TRUE&CRS=EPSG:25829' +
    `&BBOX=${extent.join(',')}&WIDTH=${width}&HEIGHT=${height}`;
  const official = Buffer.from(await (await fetch(url)).arrayBuffer());
  const measured = await page.evaluate(
    async ([app, wms, w, h]) => {
      const pixels = async (base64: string) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
        const context = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
        context.drawImage(image, 0, 0, w, h);
        return context.getImageData(0, 0, w, h).data;
      };
      const [ours, theirs] = [await pixels(app), await pixels(wms)];
      const lines: [number, number][] = [];
      const yellow: [number, number][] = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = 4 * (y * w + x);
          if (theirs[i + 3] > 128 && theirs[i] + theirs[i + 1] + theirs[i + 2] < 380) lines.push([x, y]);
          // The panel and the buttons are around: only the middle of the map.
          const middle = x > 0.1 * w && x < 0.9 * w && y > 0.15 * h && y < 0.85 * h;
          if (middle && ours[i] > 240 && ours[i + 1] > 190 && ours[i + 1] < 225 && ours[i + 2] < 40)
            yellow.push([x, y]);
        }
      }
      const step = Math.max(1, Math.floor(yellow.length / 1500));
      const distances = yellow
        .filter((_, i) => i % step === 0)
        .map(([x, y]) => Math.sqrt(Math.min(...lines.map(([a, b]) => (a - x) ** 2 + (b - y) ** 2))))
        .sort((a, b) => a - b);
      const at = (q: number) => distances[Math.floor(q * (distances.length - 1))] ?? null;
      return { yellow: yellow.length, lines: lines.length, median: at(0.5), p90: at(0.9), p95: at(0.95) };
    },
    [screenshot.toString('base64'), official.toString('base64'), width, height] as const,
  );
  return { ...measured, official };
}

for (const [ref, what] of Object.entries(PLOTS)) {
  test(`${ref}, ${what}`, async ({ page }) => {
    const errors = watch(page);
    const app = new App(page);
    const save = (name: string, data: Buffer) => writeFileSync(join(OUT, `${ref}-${name}.png`), data);
    const [official] = await Promise.all([officialPlot(ref), app.open({ refs: [ref], debug: true })]);
    await expect(page.locator('.title-ref')).toContainText(ref);

    const measures = await app.section('Medidas');
    const registered = number(await app.value('Superficie rexistrada', measures).textContent());
    const calculated = number(await app.value('Superficie calculada', measures).textContent());
    const access = await app.section('Como chegar');
    const route = access.getByRole('link', { name: 'Ir con Google Maps' });
    await expect(route).toBeVisible();
    const road = target(await route.getAttribute('href'), 'destination');
    const plot = target(
      await access.getByRole('link', { name: 'Ver a parcela en Google Maps' }).getAttribute('href'),
      'query',
    );
    const walk = await app.value('A pé ata a parcela', access).textContent();
    const terrain = await app.section('Terreo');
    await expect(app.value('Altitude media', terrain)).toBeVisible();
    const altitudes = await terrain.locator('.data-row').allTextContents();
    await (await app.section('Catastro')).scrollIntoViewIfNeeded();
    save('panel', await page.screenshot());

    // The central point, from the row with the UTM coordinates.
    const places = await app.section('Coordenadas');
    await places.getByRole('button', { name: 'UTM 29N' }).click();
    const centreText = await places.getByRole('row', { name: /Punto central/ }).textContent();
    const centre = centreText!
      .match(/\d{6}[.,]\d+|\d{7}[.,]\d+/g)!
      .map((n) => Number(n.replace(',', '.'))) as XY;

    // The line of the app over the one of the Catastro, on the longest side of the plot.
    await showCadastre(page);
    const [a, b] = official.rings
      .flatMap((ring) => ring.slice(1).map((p, i): [XY, XY] => [ring[i], p]))
      .sort(
        ([p, q], [r, s]) => Math.hypot(r[0] - s[0], r[1] - s[1]) - Math.hypot(p[0] - q[0], p[1] - q[1]),
      )[0];
    await app.lookAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 0.1);
    await app.mapDrawn();
    const map = page.locator('.map-canvas');
    const box = (await map.boundingBox())!;
    const zoomed = await page.screenshot({ clip: box });
    const extent = await page.evaluate(() => {
      const { map: olMap } = (window as unknown as MonteWindow).__monte;
      const [w, h] = olMap!.getSize();
      const [x, y] = olMap!.getView().getCenter();
      const half = olMap!.getView().getResolution() / 2;
      return [x - w * half, y - h * half, x + w * half, y + h * half];
    });
    const { official: wms, ...line } = await alignment(
      page,
      zoomed,
      extent,
      Math.round(box.width),
      Math.round(box.height),
    );
    save('2d-zoom', zoomed);
    save('2d-zoom-wms', wms);

    await page.reload();
    await app.mapSettled();
    await showCadastre(page);
    await app.mapDrawn();
    save('2d', await page.screenshot());

    await page.getByRole('button', { name: 'Relevo en tres dimensións' }).click();
    await page.waitForFunction(
      (r) => ((window as unknown as MonteWindow).__monte.scene?.boundaryVertices(r).length ?? 0) > 0,
      ref,
    );
    await expect(page.getByText('Cargando a ortofoto…')).toBeHidden();
    // Centres of cells of the official model, along the boundary and across the plot.
    const all = official.rings.flat();
    const points = Array.from({ length: 20 }, (_, i): XY => {
      const [x, y] =
        i < 10
          ? all[Math.floor((i * all.length) / 10)]
          : [
              centre[0] + (all[Math.floor(((i - 10) * all.length) / 10)][0] - centre[0]) / 2,
              centre[1] + (all[Math.floor(((i - 10) * all.length) / 10)][1] - centre[1]) / 2,
            ];
      return [2 * Math.floor(x / 2) + 1, 2 * Math.floor(y / 2) + 1];
    });
    const [real, drawn] = await Promise.all([
      officialHeights(points),
      page.evaluate(
        (p) => p.map((at) => (window as unknown as MonteWindow).__monte.scene!.elevationAt(at)),
        points,
      ),
    ]);
    const differences = real.map((z, i) => (z === null ? null : Math.abs(z - drawn[i])));
    await page.getByRole('button', { name: 'Axustes da vista 3D' }).click();
    await expect(page.getByRole('slider', { name: 'Esaxeración' })).toBeHidden();
    save('3d', await page.screenshot());

    await page.setViewportSize({ width: 390, height: 844 });
    await app.open({ refs: [ref], debug: true });
    await expect(page.locator('.title-ref')).toContainText(ref);
    await app.mapDrawn();
    save('mobile', await page.screenshot());

    const known = differences.filter((d) => d !== null);
    const result = {
      ref,
      registered,
      calculated,
      official: { area: official.area, areaValue: official.areaValue, rings: official.rings.length },
      centre,
      centreInside: inside(centre, official.rings),
      plotLink: plot,
      access: { at: road, walk, metresToOfficialRoad: await distanceToRoad([road[1], road[0]]) },
      altitudes,
      heights: {
        points: known.length,
        max: Math.max(...known),
        mean: known.reduce((s, d) => s + d, 0) / known.length,
      },
      pixelsToOfficialLine: line,
      errors,
    };
    writeFileSync(join(OUT, `${ref}.json`), JSON.stringify(result, null, 2));

    expect(Math.abs(calculated / official.area - 1)).toBeLessThan(0.01);
    expect(Math.abs(calculated / registered - 1)).toBeLessThan(0.01);
    expect(result.centreInside).toBe(true);
    expect(result.access.metresToOfficialRoad).toBeLessThan(1);
    expect(line.median).toBeLessThan(2.5);
    expect(known.length).toBeGreaterThan(15);
    expect(result.heights.mean).toBeLessThan(0.5);
    expect(errors).toEqual([]);
  });
}
