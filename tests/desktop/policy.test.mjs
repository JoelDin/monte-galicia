// Run with: node --test tests/desktop/policy.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { isExternalLink, isOwnPage, resolveFile, SERVICE_HOSTS } from '../../electron/policy.mjs';

/** Hosts the web code only links to: they open in the browser, so the policy does not list them. */
const LINK_ONLY = new Set([
  'centrodedescargas.cnig.es',
  'descargas.xunta.es',
  'fonte.es',
  'forest-fire.emergency.copernicus.eu',
  'github.com',
  'info.igme.es',
  'joeldin.github.io',
  'maps.google.com',
  'mapas.xunta.gal',
  'ovmediorural.xunta.gal',
  'pnoa.ign.es',
  'www.catastro.hacienda.gob.es',
  'www.eea.europa.eu',
  'www.google.com',
  'www.openstreetmap.org',
  'www1.sedecatastro.gob.es',
]);

test('every service the web code uses is allowed by the content security policy', () => {
  const src = join(import.meta.dirname, '../../src');
  const missing = new Set();
  for (const name of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(name)) continue;
    for (const [, host] of readFileSync(join(src, name), 'utf8').matchAll(
      /https:\/\/([a-z0-9.-]+\.[a-z]+)/g,
    )) {
      if (!SERVICE_HOSTS.includes(host) && !LINK_ONLY.has(host)) missing.add(`${host} (${name})`);
    }
  }
  assert.deepEqual([...missing], []);
});

test('files are only served from the web build', () => {
  const root = resolve('/srv/dist');
  assert.equal(resolveFile(root, 'app://monte/?rc=27025A04100006'), join(root, 'index.html'));
  assert.equal(resolveFile(root, 'app://monte/assets/a%20b.js'), join(root, 'assets', 'a b.js'));
  assert.equal(resolveFile(root, 'app://other/index.html'), null);
  for (const path of [
    '%2e%2e/secret',
    '..%2fsecret',
    'a/..%2f..%2fsecret',
    '%00',
    '%E0%A4%A',
    '..%5csecret',
  ]) {
    const file = resolveFile(root, `app://monte/${path}`);
    assert.ok(file === null || file.startsWith(root + sep), `${path} -> ${file}`);
  }
});

test('only https leaves the app', () => {
  assert.ok(isExternalLink('https://www.google.com/maps/dir/?api=1'));
  for (const url of [
    'http://example.com',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'ms-settings:',
    'x',
  ]) {
    assert.ok(!isExternalLink(url), url);
  }
  assert.ok(isOwnPage('app://monte/?v=3d'));
  for (const url of ['app://other/', 'https://monte/', 'file:///x']) assert.ok(!isOwnPage(url), url);
});
