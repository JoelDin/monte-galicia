import { expect, type Locator, type Page } from '@playwright/test';

/** Public example plots of Xove. */
export const SMALL = '27025A00400386';
export const HOLED = '27025A00100155';
export const MULTIPART = '27025A02900001';
export const BUILT = '27025A04100006';
export const LARGE = '27025A05600002';

type XY = [number, number];

/** What the app leaves in `window.__monte` with `?debug` (src/app/debug.ts), as far as the tests need. */
interface DrawnLayer {
  getSource?(): { getFeatures?(): { getGeometry(): { getType(): string; getLength?(): number } }[] } | null;
}

export interface Monte {
  store: { getState(): { plots: { ref14: string; status: string }[]; cloud: unknown } };
  map: {
    getPixelFromCoordinate(at: XY): XY | null;
    getView(): {
      getCenter(): XY;
      getAnimating(): boolean;
      getResolution(): number;
      setCenter(at: XY): void;
      setResolution(metresPerPixel: number): void;
    };
    getSize(): XY;
    once(event: 'rendercomplete', listener: () => void): void;
    render(): void;
    renderSync(): void;
    getLayers(): { getArray(): DrawnLayer[] };
  } | null;
  scene: {
    elevationAt(at: XY): number;
    boundaryVertices(ref14: string): Float32Array;
    readonly origin: readonly [number, number, number];
  } | null;
}
export type MonteWindow = { __monte: Monte };

interface OpenOptions {
  refs?: string[];
  view?: '2d' | '3d' | 'list';
  lang?: 'gl' | 'es' | 'en';
  debug?: boolean;
}

/** The app as the user sees it, in Galician unless said otherwise. */
export class App {
  readonly refInput: Locator;
  readonly title: Locator;
  readonly searchButton: Locator;

  constructor(readonly page: Page) {
    this.refInput = page.getByRole('textbox', { name: 'Referencia catastral' });
    this.title = page.getByRole('heading', { level: 1 });
    this.searchButton = page.getByRole('button', { name: 'Buscar', exact: true });
  }

  async open({ refs = [], view, lang, debug = false }: OpenOptions = {}): Promise<void> {
    const params = [
      debug && 'debug',
      refs.length > 0 && `rc=${refs.join(',')}`,
      view && `v=${view}`,
      lang && `l=${lang}`,
    ].filter(Boolean);
    await this.page.goto(params.length > 0 ? `./?${params.join('&')}` : './');
  }

  async search(text: string): Promise<void> {
    await this.refInput.fill(text);
    await this.searchButton.click();
  }

  /** Section of the panel by its title, brought into view (its data is not asked for until then). */
  async section(name: string): Promise<Locator> {
    await this.page
      .getByRole('navigation', { name: 'Apartados' })
      .getByRole('link', { name, exact: true })
      .click();
    return this.page.getByRole('region', { name, exact: true });
  }

  /** Value beside a label of the panel. */
  value(label: string, inside: Locator | Page = this.page): Locator {
    return inside
      .locator('.data-row')
      .filter({ has: this.page.locator('dt').getByText(label, { exact: true }) })
      .locator('dd');
  }

  /** The map has stopped moving and has this plot in view. */
  async mapSettled(): Promise<void> {
    await this.page.waitForFunction(() => {
      const map = (window as unknown as MonteWindow).__monte?.map;
      return (
        !!map && !map.getView().getAnimating() && !!map.getPixelFromCoordinate(map.getView().getCenter())
      );
    });
  }

  /** Every image of the map has arrived and is drawn. Needs `debug`. */
  async mapDrawn(): Promise<void> {
    await this.mapSettled();
    await this.page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const map = (window as unknown as MonteWindow).__monte.map!;
          map.once('rendercomplete', () => resolve());
          map.render();
        }),
    );
  }

  /** Moves the map at once. Needs `debug`. */
  async lookAt(at: XY, metresPerPixel: number): Promise<void> {
    await this.mapSettled();
    await this.page.evaluate(
      ([xy, resolution]) => {
        const view = (window as unknown as MonteWindow).__monte.map!.getView();
        view.setCenter(xy);
        view.setResolution(resolution);
        // Positions on the screen are those of the last frame drawn.
        (window as unknown as MonteWindow).__monte.map!.renderSync();
      },
      [at, metresPerPixel] as const,
    );
  }

  /** Length in metres of the longest line on the map, such as the one of the measuring tool. Needs `debug`. */
  drawnLength(): Promise<number> {
    return this.page.evaluate(() => {
      const layers = (window as unknown as MonteWindow).__monte.map!.getLayers().getArray();
      const shapes = layers
        .flatMap((l) => l.getSource?.()?.getFeatures?.() ?? [])
        .map((f) => f.getGeometry());
      return Math.max(0, ...shapes.map((g) => (g.getType() === 'LineString' ? g.getLength!() : 0)));
    });
  }

  /** Clicks the map on a point given in EPSG:25829. `gap`: a second click, that many milliseconds later. */
  async clickMap(at: XY, gap?: number): Promise<void> {
    await this.mapSettled();
    const pixel = await this.page.evaluate(
      (xy) => (window as unknown as MonteWindow).__monte.map!.getPixelFromCoordinate(xy),
      at,
    );
    expect(pixel).not.toBeNull();
    const map = this.page.locator('.map-canvas');
    if (gap === undefined) return map.click({ position: { x: pixel![0], y: pixel![1] } });
    // With their own times, as a real mouse: otherwise a busy computer would put them further apart.
    const box = (await map.boundingBox())!;
    const [x, y] = [box.x + pixel![0], box.y + pixel![1]];
    const session = await this.page.context().newCDPSession(this.page);
    const start = Date.now() / 1000;
    const press = (type: 'mousePressed' | 'mouseReleased', ms: number, clickCount: number) =>
      session.send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: 'left',
        clickCount,
        timestamp: start + ms / 1000,
      });
    await Promise.all([
      press('mousePressed', 0, 1),
      press('mouseReleased', 20, 1),
      press('mousePressed', gap, 2),
      press('mouseReleased', gap + 20, 2),
    ]);
    await session.detach();
  }
}
