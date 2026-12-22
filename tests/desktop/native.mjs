// Checks what the desktop version adds to the page (downloads, links, permissions, menu, window), from inside:
//   node tests/desktop/native.mjs <executable> [-- extra arguments for the app]
import { _electron } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const split = args.includes('--') ? args.indexOf('--') : args.length;
assert.ok(split > 0, 'usage: native.mjs <executable>');
const executablePath = resolve(args[0]);
const folder = mkdtempSync(join(tmpdir(), 'monte-native-'));
const appArgs = [`--user-data-dir=${join(folder, 'profile')}`, ...args.slice(split + 1)];
const timeout = setTimeout(() => {
  console.error('FAILED: timed out');
  process.exit(1);
}, 180_000);

async function launch() {
  const app = await _electron.launch({ executablePath, args: appArgs });
  const page = await app.firstWindow();
  await page.waitForFunction(() => document.getElementById('root')?.childElementCount > 0);
  return { app, page };
}
const menuTitles = (app) =>
  app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map((item) => item.label));

let { app, page } = await launch();

// Links: recorded instead of opened.
await app.evaluate(({ shell }) => {
  globalThis.opened = [];
  shell.openExternal = async (url) => void globalThis.opened.push(url);
});
await page.evaluate(() => {
  for (const href of ['https://www.google.com/maps/', 'http://example.com/', 'file:///etc/hosts']) {
    const link = Object.assign(document.createElement('a'), { href, target: '_blank' });
    document.body.append(link);
    link.click();
    link.remove();
  }
  location.href = 'https://www1.sedecatastro.gob.es/';
});
await page.waitForTimeout(500);
assert.deepEqual((await app.evaluate(() => globalThis.opened)).toSorted(), [
  'https://www.google.com/maps/',
  'https://www1.sedecatastro.gob.es/',
]);
assert.equal(app.windows().length, 1);
assert.match(page.url(), /^app:\/\/monte\//);
console.log('ok links open in the system browser');

// Downloads: the save dialog is native, so the test answers it with a path.
const saved = join(folder, 'saved.gpx');
const suggested = app.evaluate(
  ({ session }, path) =>
    new Promise((done) => {
      session.defaultSession.once('will-download', (_event, item) => {
        const answered = item.getSavePath() !== '';
        item.setSavePath(path);
        item.once('done', (_e, state) => done({ name: item.getFilename(), state, answered }));
      });
    }),
  saved,
);
await page.waitForTimeout(200);
await page.evaluate(() => {
  const href = URL.createObjectURL(new Blob(['<gpx/>'], { type: 'application/gpx+xml' }));
  Object.assign(document.createElement('a'), { href, download: '27025A04100006.gpx' }).click();
});
assert.deepEqual(await suggested, { name: '27025A04100006.gpx', state: 'completed', answered: false });
assert.equal(readFileSync(saved, 'utf8'), '<gpx/>');
console.log('ok downloads ask where to save, with the suggested name');

const permissions = await page.evaluate(async () => {
  const state = async (name) => (await navigator.permissions.query({ name })).state;
  const camera = await navigator.mediaDevices?.getUserMedia({ video: true }).then(
    () => 'granted',
    (error) => error.name,
  );
  return { geolocation: await state('geolocation'), notifications: await state('notifications'), camera };
});
assert.equal(permissions.notifications, 'denied');
assert.notEqual(permissions.camera, 'granted');
console.log('ok permissions', permissions);
// Windows and macOS have a location service of their own, which may ask or be switched off.
if (process.platform === 'linux') {
  assert.equal(permissions.geolocation, 'granted');
  const position = await page.evaluate(
    () =>
      new Promise((done) =>
        navigator.geolocation.getCurrentPosition(
          () => done('found'),
          (error) => done(error.code),
          { timeout: 20_000 },
        ),
      ),
  );
  assert.ok(position === 'found' || position === 2, `position: ${position}`);
  console.log('ok position without asking Google:', position);
}

await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus());
await page.evaluate(() => navigator.clipboard.writeText('27025A04100006'));
assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), '27025A04100006');
console.log('ok copy');

const mac = process.platform === 'darwin';
assert.ok((await menuTitles(app)).includes('Ficheiro'));
// By hand: after the navigation blocked above, Playwright waits for it to finish before clicking.
await page.evaluate(() =>
  [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'es').click(),
);
await page.waitForTimeout(300);
assert.ok((await menuTitles(app)).includes('Archivo'));
console.log('ok menu follows the language');

const second = spawnSync(executablePath, appArgs, { timeout: 30_000 });
assert.equal(second.status, 0, 'a second start hands over to the first and exits');
assert.equal(app.windows().length, 1);
console.log('ok single instance');

const size = await app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows()[0];
  win.setSize(700, 560);
  return win.getNormalBounds();
});
await page.waitForTimeout(500);
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => {});
if (mac) await app.evaluate(({ app: self }) => self.quit()).catch(() => {});
await app.close().catch(() => {});

({ app } = await launch());
const restored = await app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows()[0].getNormalBounds(),
);
// Window managers may move it or round it by a few pixels.
assert.ok(Math.abs(restored.width - size.width) <= 40, `${restored.width} ~ ${size.width}`);
assert.ok(Math.abs(restored.height - size.height) <= 60, `${restored.height} ~ ${size.height}`);
assert.ok((await menuTitles(app)).includes('Archivo'));
console.log('ok window size and language remembered', restored);
await app.close();

clearTimeout(timeout);
rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
process.exit(0);
