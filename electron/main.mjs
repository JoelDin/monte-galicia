import { app, BrowserWindow, session } from 'electron';
import { fileURLToPath } from 'node:url';
import { attachContextMenu, setMenu } from './menu.mjs';
import { APP_URL } from './policy.mjs';
import { handleAppScheme, registerAppScheme } from './scheme.mjs';
import { blockForeignContent, restrictSession } from './security.mjs';
import { loadState, saveState, visibleBounds } from './state.mjs';

const file = (/** @type {string} */ path) => fileURLToPath(new URL(path, import.meta.url));

/** @type {BrowserWindow | null} */
let win = null;

registerAppScheme();
// The app only draws its own scenes, so the software renderer is safe: without it, computers with no
// usable graphics driver (and virtual machines) would have no 3D at all.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
// Without a Google key, Chromium would send the nearby Wi-Fi networks to Google just to be refused. With the
// host unknown nothing leaves the computer and the page says that there is no position.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP www.googleapis.com ~NOTFOUND');

function openWindow() {
  const state = loadState();
  win = new BrowserWindow({
    ...visibleBounds(state),
    minWidth: 360,
    minHeight: 480,
    show: false,
    title: 'Monte',
    backgroundColor: '#e9ecea',
    // Windows and macOS take the icon from the executable.
    ...(process.platform === 'linux' ? { icon: file('../dist/icon-512.png') } : {}),
    webPreferences: {
      preload: file('./preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // It would download dictionaries from a third party, and there is no prose to check.
      spellcheck: false,
      additionalArguments: [`--monte-version=${app.getVersion()}`],
    },
  });
  if (state.maximized) win.maximize();
  win.once('ready-to-show', () => win?.show());
  win.on('close', () => win && saveState(win));
  win.on('closed', () => (win = null));
  attachContextMenu(win.webContents);
  // The page writes its language in the address when somebody changes it: the menu follows.
  win.webContents.on('did-navigate-in-page', (_event, url) => {
    const lang = new URL(url).searchParams.get('l');
    if (lang) setMenu(lang);
  });
  void win.loadURL(APP_URL);
}

function start() {
  handleAppScheme(file('../dist'));
  restrictSession(session.defaultSession);
  setMenu(loadState().lang ?? 'gl');
  openWindow();
  app.on('activate', () => {
    if (!win) openWindow();
  });
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on('web-contents-created', (_event, contents) => blockForeignContent(contents));
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  if (process.platform === 'win32') app.setAppUserModelId('io.github.joeldin.monte');
  // Not a top-level await: Electron is only ready once this module has finished loading.
  void app.whenReady().then(start);
} else {
  app.quit();
}
