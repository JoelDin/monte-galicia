import { app, shell } from 'electron';
import { isExternalLink, isOwnPage } from './policy.mjs';

const HOMEPAGE = 'https://github.com/JoelDin/monte-galicia';

/** What the app uses: position, copy buttons, and keeping the screen on while walking. */
const PERMISSIONS = new Set(['geolocation', 'clipboard-sanitized-write', 'screen-wake-lock']);

/** @param {string} url */
function openOutside(url) {
  if (isExternalLink(url)) void shell.openExternal(url);
}

/**
 * Links open in the system browser and the window never leaves the app.
 * @param {Electron.WebContents} contents
 */
export function blockForeignContent(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event) => {
    if (isOwnPage(event.url)) return;
    event.preventDefault();
    openOutside(event.url);
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
}

/** @param {Electron.Session} session */
export function restrictSession(session) {
  session.setPermissionRequestHandler((_contents, permission, done, details) =>
    done(PERMISSIONS.has(permission) && isOwnPage(details.requestingUrl)),
  );
  session.setPermissionCheckHandler((_contents, permission) => PERMISSIONS.has(permission));
  // The tile policy of OpenStreetMap asks every application to identify itself.
  session.webRequest.onBeforeSendHeaders(
    { urls: ['https://tile.openstreetmap.org/*'] },
    ({ requestHeaders }, done) =>
      done({
        requestHeaders: { ...requestHeaders, 'User-Agent': `Monte/${app.getVersion()} (+${HOMEPAGE})` },
      }),
  );
}
