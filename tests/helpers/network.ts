import type { Browser, BrowserContext, Page, Route } from '@playwright/test';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';

/** Another folder while recording, so that a failed session never spoils the good recordings. */
const DIR = process.env.E2E_FIXTURES ?? join(import.meta.dirname, '../fixtures/e2e');
const RECORDING = process.env.E2E_RECORD === '1';

interface Recorded {
  file: string;
  type: string;
  status: number;
}
type Index = Record<string, Recorded>;

const indexFile = join(DIR, 'index.json');
const readIndex = (): Index =>
  existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, 'utf8')) as Index) : {};

/** One real tile of each map: they stand for all the imagery, repeated to the size of each request. */
const TILES = {
  photo:
    'https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage' +
    '&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX=17&TILEROW=47802&TILECOL=62800',
  lines:
    'https://ovc.catastro.meh.es/cartografia/INSPIRE/spadgcwms.aspx?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap' +
    '&LAYERS=CP.CadastralParcel&STYLES=CP.CadastralParcel.BoundariesOnly&FORMAT=image/png&TRANSPARENT=TRUE' +
    '&CRS=EPSG:25829&BBOX=619552,4841462,619808,4841718&WIDTH=256&HEIGHT=256',
} as const;
type Tile = keyof typeof TILES;

/** Which services only draw. Anything else is data and has to be recorded as it is. */
function imageryOf(url: URL): Tile | null {
  const at = url.host + url.pathname;
  if (at.startsWith('ovc.catastro.meh.es/cartografia/')) return 'lines';
  if (/^servicios\.idee\.es\/wms-inspire\//.test(at)) return 'lines';
  if (/^www\.ign\.es\/(wmts|wms-inspire)\//.test(at)) return 'photo';
  if (/Sombreado_Mdt1_PNOA15_16\/MapServer\//.test(at)) return 'photo';
  if (url.host === 'tile.openstreetmap.org') return 'photo';
  return null;
}

/** Requests that mean the same share a recording. */
export function keyOf(address: string): string {
  const url = new URL(address);
  if (url.pathname.endsWith('/Consulta_RCCOOR')) {
    // A click never falls on the same centimetre: squares of 10 m.
    for (const axis of ['CoorX', 'CoorY'])
      url.searchParams.set(axis, String(Math.floor(Number(url.searchParams.get(axis)) / 10) * 10 + 5));
  }
  return url.href;
}

/** With curl: some of these servers send headers that Node refuses to read and browsers accept. */
async function download(url: string): Promise<{ body: Buffer; type: string; status: number }> {
  const { stdout } = await promisify(execFile)(
    'curl',
    ['-sS', '--compressed', '-m', '60', '--retry', '4', '--retry-all-errors', '-D', '-', url],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
  );
  // Headers of each attempt or "100 Continue" come first; the last block is the one of the answer.
  let body = stdout;
  let head = '';
  while (body.subarray(0, 5).toString() === 'HTTP/') {
    const end = body.indexOf('\r\n\r\n');
    head = body.subarray(0, end).toString('latin1');
    body = body.subarray(end + 4);
  }
  const status = Number(/^HTTP\/\S+ (\d+)/.exec(head)?.[1]);
  if (!status || status >= 500) throw new Error(`could not record ${url}: HTTP ${status}`);
  const type = /^content-type:\s*(.+)$/im.exec(head)?.[1].trim() ?? 'application/octet-stream';
  return { body, type, status };
}

async function record(key: string): Promise<Recorded> {
  const { body, type, status } = await download(key);
  const name = new URL(key).pathname.split('/').findLast(Boolean)?.replace(/\W+/g, '-').toLowerCase();
  const entry = {
    file: `${name}-${createHash('sha1').update(key).digest('hex').slice(0, 8)}.gz`,
    type,
    status,
  };
  mkdirSync(DIR, { recursive: true });
  writeFileSync(join(DIR, entry.file), gzipSync(body, { level: 9 }));
  const index = { ...readIndex(), [key]: entry };
  const sorted = Object.fromEntries(Object.entries(index).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(indexFile, `${JSON.stringify(sorted, null, 2)}\n`);
  return entry;
}

async function recorded(key: string): Promise<{ entry: Recorded; body: Buffer } | null> {
  const entry = readIndex()[key] ?? (RECORDING ? await record(key) : null);
  return entry && { entry, body: gunzipSync(readFileSync(join(DIR, entry.file))) };
}

/** Repeats a tile until it fills the size of each request, in a page of its own. */
export class Imagery {
  private page: Promise<Page> | null = null;
  private readonly made = new Map<string, Promise<Buffer>>();

  constructor(private readonly browser: Browser) {}

  private async open(): Promise<Page> {
    const page = await this.browser.newPage();
    const sources: Record<string, string> = {};
    for (const [name, url] of Object.entries(TILES)) {
      const tile = await recorded(url);
      if (!tile) throw new Error(`the ${name} tile is not recorded`);
      sources[name] = `data:${tile.entry.type};base64,${tile.body.toString('base64')}`;
    }
    await page.setContent(
      Object.entries(sources)
        .map(([name, src]) => `<img id="${name}" src="${src}">`)
        .join(''),
      { waitUntil: 'load' },
    );
    return page;
  }

  get(tile: Tile, type: string, width: number, height: number): Promise<Buffer> {
    const key = [tile, type, width, height].join();
    let image = this.made.get(key);
    if (!image) this.made.set(key, (image = this.make(tile, type, width, height)));
    return image;
  }

  private async make(tile: Tile, type: string, width: number, height: number): Promise<Buffer> {
    const page = await (this.page ??= this.open());
    const url = await page.evaluate(
      ([id, mime, w, h]) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const context = canvas.getContext('2d')!;
        context.fillStyle = context.createPattern(document.getElementById(id) as HTMLImageElement, 'repeat')!;
        context.fillRect(0, 0, w, h);
        return canvas.toDataURL(mime, 0.7);
      },
      [tile, type, width, height] as const,
    );
    return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  }

  async close(): Promise<void> {
    await (await this.page)?.close();
  }
}

function imageRequest(url: URL): { type: string; width: number; height: number } {
  const params = new Map([...url.searchParams].map(([k, v]) => [k.toLowerCase(), v]));
  const [w, h] = (params.get('size') ?? '256,256').split(',').map(Number);
  return {
    type:
      /png/i.test(params.get('format') ?? '') || url.host.includes('openstreetmap')
        ? 'image/png'
        : 'image/jpeg',
    width: Number(params.get('width') ?? w),
    height: Number(params.get('height') ?? h),
  };
}

/** The internet of a test: recorded answers, services that can be switched off and nothing else. */
export class Network {
  /** Every request that would have left the computer, also the ones that failed. */
  readonly requests: string[] = [];
  /** Requests without a recording: any of them makes the test fail. */
  readonly unknown: string[] = [];
  private broken: RegExp | null = null;
  /** True once a service has been switched off: the browser itself then logs the failed downloads. */
  wasBroken = false;

  constructor(
    private readonly imagery: Imagery,
    private readonly origin: string,
  ) {}

  /** From now on the services whose address matches cannot be reached. */
  down(services: RegExp): void {
    this.broken = services;
    this.wasBroken = true;
  }

  up(): void {
    this.broken = null;
  }

  async attach(context: BrowserContext): Promise<void> {
    await context.route(
      (url) => /^https?:$/.test(url.protocol) && url.origin !== this.origin,
      (route) => this.answer(route),
    );
  }

  private async answer(route: Route): Promise<void> {
    const address = route.request().url();
    this.requests.push(address);
    if (this.broken?.test(address)) return route.abort('internetdisconnected');
    const url = new URL(address);
    const headers = { 'access-control-allow-origin': '*' };
    const tile = imageryOf(url);
    if (tile) {
      const { type, width, height } = imageRequest(url);
      return route.fulfill({
        body: await this.imagery.get(tile, type, width, height),
        contentType: type,
        headers,
      });
    }
    const answer = await recorded(keyOf(address));
    if (!answer) {
      this.unknown.push(address);
      return route.abort('blockedbyclient');
    }
    const { entry, body } = answer;
    return route.fulfill({ status: entry.status, body, contentType: entry.type, headers });
  }
}
