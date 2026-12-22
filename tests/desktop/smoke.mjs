// Checks a packaged app from outside, as the user gets it (installed, portable, AppImage...):
//   node tests/desktop/smoke.mjs <executable> [screenshot.png] [-- extra arguments for the app]
// On a Linux computer without a screen: -- --ozone-platform=headless --use-angle=swiftshader
// It needs no public service, so an outage of one of them cannot stop a release.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const START_TIMEOUT = 120_000;
const args = process.argv.slice(2);
const split = args.includes('--') ? args.indexOf('--') : args.length;
const [executable, screenshot] = args.slice(0, split);
const extraArgs = args.slice(split + 1);
assert.ok(executable, 'usage: smoke.mjs <executable> [screenshot.png]');
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf8'));

const freePort = () =>
  new Promise((done) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

const port = await freePort();
const profile = mkdtempSync(join(tmpdir(), 'monte-smoke-'));
const app = spawn(
  resolve(executable),
  [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, ...extraArgs],
  {
    stdio: ['ignore', 'inherit', 'inherit'],
  },
);
// A step that never answers must fail instead of blocking the release.
setTimeout(() => {
  console.error('FAILED: timed out');
  app.kill();
  process.exit(1);
}, START_TIMEOUT + 60_000).unref();
const failedToStart = new Promise((_, reject) => app.once('error', reject));

async function connect() {
  const end = Date.now() + START_TIMEOUT;
  for (;;) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    } catch (error) {
      if (Date.now() > end) throw error;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

try {
  const browser = await Promise.race([connect(), failedToStart]);
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.waitForEvent('page'));
  await page.waitForFunction(() => document.getElementById('root')?.childElementCount > 0, null, {
    timeout: 30_000,
  });

  const result = await page.evaluate(async () => {
    const violations = [];
    document.addEventListener('securitypolicyviolation', (e) => violations.push(e.blockedURI));

    // Every chunk reachable from the page, by the names written in the code.
    const files = new Set([
      [...document.scripts]
        .find((s) => s.type === 'module')
        .src.split('/')
        .pop(),
    ]);
    for (const name of files) {
      if (!name.endsWith('.js')) continue;
      const code = await (await fetch(`./assets/${name}`)).text();
      for (const [found] of code.matchAll(/[\w.-]+-[\w-]{8}\.(?:js|wasm)\b/g)) files.add(found);
    }
    const workerName = [...files].find((name) => /^worker-.*\.js$/.test(name));
    const wasmName = [...files].find((name) => /^laz-perf-.*\.wasm$/.test(name));

    // The bytes the LiDAR reader loads, compiled where it compiles them: in a worker.
    const wasm = await fetch(`./assets/${wasmName}`);
    const wasmBytes = await wasm.arrayBuffer();
    const source =
      'onmessage = async ({ data }) => postMessage(WebAssembly.Module.exports(await WebAssembly.compile(data)).length)';
    const wasmExports = await new Promise((done) => {
      const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
      worker.onmessage = (e) => done(e.data);
      worker.onerror = () => done(0);
      worker.postMessage(wasmBytes);
    });
    // The real worker answers with an error to a file that is not LiDAR: it loaded and it runs.
    const workerAnswer = await new Promise((done) => {
      const worker = new Worker(`./assets/${workerName}`, { type: 'module' });
      worker.onmessage = (e) => done(e.data.type);
      worker.onerror = (e) => done(`failed: ${e.message}`);
      worker.postMessage({ files: [new File(['not lidar'], 'x.las')], plot: [] });
    });

    localStorage.setItem('smoke', '1');
    const indexed = await new Promise((done) => {
      const request = indexedDB.open('smoke');
      request.onsuccess = () => done(true);
      request.onerror = () => done(false);
    });
    const gl = new OffscreenCanvas(8, 8).getContext('webgl2');
    return {
      url: location.href,
      title: document.title,
      desktop: window.monteDesktop,
      node: typeof window.require + typeof window.process,
      secure: isSecureContext,
      storage: localStorage.getItem('smoke') === '1' && indexed,
      webgl2: gl ? gl.getParameter(gl.VERSION) : null,
      wasmType: wasm.headers.get('content-type'),
      wasmExports,
      workerAnswer,
      serviceWorkers: (await navigator.serviceWorker?.getRegistrations().catch(() => []))?.length ?? 0,
      escape: (await fetch('./..%2f..%2fpackage.json').catch(() => null))?.status,
      violations,
    };
  });
  console.log(result);
  if (screenshot) await page.screenshot({ path: screenshot });

  assert.match(result.url, /^app:\/\/monte\//);
  assert.match(result.title, /Monte/);
  assert.deepEqual(result.desktop, { version, platform: process.platform });
  assert.equal(result.node, 'undefinedundefined');
  assert.ok(result.secure && result.storage, 'secure context with storage');
  // Some virtual machines have no graphics: the 3D view cannot be checked there, and the log must say so.
  if (process.env.MONTE_NO_GPU && !result.webgl2)
    console.warn('NOT CHECKED: WebGL 2, this machine has no graphics');
  else assert.ok(result.webgl2, 'WebGL 2');
  assert.equal(result.wasmType, 'application/wasm');
  assert.ok(result.wasmExports > 0, 'WebAssembly in a worker');
  assert.equal(result.workerAnswer, 'error');
  assert.equal(result.serviceWorkers, 0);
  assert.equal(result.escape, 404);
  assert.deepEqual(result.violations, []);
  // Closing the browser over CDP quits the app itself, also behind a launcher (AppImage, portable .exe).
  const session = await browser.newBrowserCDPSession();
  await session.send('Browser.close').catch(() => {});
  await browser.close().catch(() => {});
} finally {
  const exited =
    app.exitCode !== null ||
    (await Promise.race([
      new Promise((done) => app.once('exit', () => done(true))),
      new Promise((done) => setTimeout(done, 15_000, false)),
    ]));
  if (!exited) app.kill();
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  } catch {
    // Windows may still hold a file for a moment: it is in the temporary folder.
  }
}
console.log(`ok ${executable}`);
process.exit(0);
