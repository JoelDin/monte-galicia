// Pure rules, with no Electron import: tests/desktop/policy.test.mjs runs them with plain Node.
import { resolve, sep } from 'node:path';

const HOST = 'monte';
export const APP_URL = `app://${HOST}/`;

/** Public services the app reads. tests/desktop/policy.test.mjs fails if the web code uses one missing here. */
export const SERVICE_HOSTS = [
  'api-features.idee.es',
  'bio.discomap.eea.europa.eu',
  'ideg.xunta.gal',
  'mapas.igme.es',
  'maps.effis.emergency.copernicus.eu',
  'ovc.catastro.meh.es',
  'overpass-api.de',
  'servicios.idee.es',
  'sigpac-hubcloud.es',
  'tile.openstreetmap.org',
  'www.ign.es',
];

const services = SERVICE_HOSTS.map((host) => `https://${host}`).join(' ');

export const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  `img-src 'self' data: blob: ${services}`,
  `connect-src 'self' data: blob: ${services}`,
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** @param {string} url */
export function isExternalLink(url) {
  return URL.canParse(url) && new URL(url).protocol === 'https:';
}

/** Node gives custom schemes an opaque origin, so compare the text.
 * @param {string} url */
export const isOwnPage = (url) => url.startsWith(APP_URL);

/**
 * File inside `root` for a request, or null when it points anywhere else.
 * @param {string} root
 * @param {string} url
 */
export function resolveFile(root, url) {
  const { host, pathname } = new URL(url);
  if (host !== HOST) return null;
  let path;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (path.includes('\0')) return null;
  const file = resolve(root, `.${path.endsWith('/') ? `${path}index.html` : path}`);
  return file.startsWith(root + sep) ? file : null;
}
