import { app, Menu, shell } from 'electron';

const REPO = 'https://github.com/JoelDin/monte-galicia';

const TEXT = {
  gl: {
    file: 'Ficheiro',
    close: 'Pechar a xanela',
    quit: 'Saír',
    edit: 'Editar',
    undo: 'Desfacer',
    redo: 'Refacer',
    cut: 'Cortar',
    copy: 'Copiar',
    paste: 'Pegar',
    selectAll: 'Seleccionar todo',
    view: 'Ver',
    reload: 'Recargar',
    zoomIn: 'Ampliar',
    zoomOut: 'Reducir',
    resetZoom: 'Tamaño normal',
    fullscreen: 'Pantalla completa',
    window: 'Xanela',
    help: 'Axuda',
    website: 'Páxina do proxecto',
    latest: 'Descargar a última versión',
    issue: 'Avisar dun problema',
    about: 'Sobre Monte',
    credits: 'Licenza MIT. Os datos son dos organismos que se citan en cada apartado.',
  },
  es: {
    file: 'Archivo',
    close: 'Cerrar la ventana',
    quit: 'Salir',
    edit: 'Editar',
    undo: 'Deshacer',
    redo: 'Rehacer',
    cut: 'Cortar',
    copy: 'Copiar',
    paste: 'Pegar',
    selectAll: 'Seleccionar todo',
    view: 'Ver',
    reload: 'Recargar',
    zoomIn: 'Ampliar',
    zoomOut: 'Reducir',
    resetZoom: 'Tamaño normal',
    fullscreen: 'Pantalla completa',
    window: 'Ventana',
    help: 'Ayuda',
    website: 'Página del proyecto',
    latest: 'Descargar la última versión',
    issue: 'Avisar de un problema',
    about: 'Acerca de Monte',
    credits: 'Licencia MIT. Los datos son de los organismos que se citan en cada apartado.',
  },
  en: {
    file: 'File',
    close: 'Close Window',
    quit: 'Quit',
    edit: 'Edit',
    undo: 'Undo',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    selectAll: 'Select All',
    view: 'View',
    reload: 'Reload',
    zoomIn: 'Zoom In',
    zoomOut: 'Zoom Out',
    resetZoom: 'Actual Size',
    fullscreen: 'Full Screen',
    window: 'Window',
    help: 'Help',
    website: 'Project Page',
    latest: 'Download the Latest Version',
    issue: 'Report a Problem',
    about: 'About Monte',
    credits: 'MIT licence. The data belongs to the organisations named in each section.',
  },
};

/** @typedef {keyof typeof TEXT} Lang */

/** @type {Lang} */
let current = 'gl';

export const currentLanguage = () => current;

/** @param {string} lang */
export function setMenu(lang) {
  current = Object.hasOwn(TEXT, lang) ? /** @type {Lang} */ (lang) : 'gl';
  const t = TEXT[current];
  const mac = process.platform === 'darwin';
  app.setAboutPanelOptions({
    applicationName: 'Monte',
    applicationVersion: app.getVersion(),
    version: '',
    copyright: '© 2026 JoelDin',
    credits: t.credits,
    website: REPO,
    ...(mac ? {} : { copyright: `© 2026 JoelDin. ${t.credits}` }),
  });

  /** @type {Electron.MenuItemConstructorOptions[]} */
  const template = [
    ...(mac ? [/** @type {Electron.MenuItemConstructorOptions} */ ({ role: 'appMenu' })] : []),
    { label: t.file, submenu: [mac ? { role: 'close', label: t.close } : { role: 'quit', label: t.quit }] },
    {
      label: t.edit,
      submenu: [
        { role: 'undo', label: t.undo },
        { role: 'redo', label: t.redo },
        { type: 'separator' },
        { role: 'cut', label: t.cut },
        { role: 'copy', label: t.copy },
        { role: 'paste', label: t.paste },
        { role: 'selectAll', label: t.selectAll },
      ],
    },
    {
      label: t.view,
      submenu: [
        { role: 'reload', label: t.reload },
        { type: 'separator' },
        { role: 'zoomIn', label: t.zoomIn },
        // On most keyboards "+" needs Shift; the unshifted key has to work too.
        {
          role: 'zoomIn',
          accelerator: 'CommandOrControl+=',
          visible: false,
          acceleratorWorksWhenHidden: true,
        },
        { role: 'zoomOut', label: t.zoomOut },
        { role: 'resetZoom', label: t.resetZoom },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t.fullscreen },
        .../** @type {Electron.MenuItemConstructorOptions[]} */ (
          app.isPackaged ? [] : [{ role: 'toggleDevTools' }]
        ),
      ],
    },
    ...(mac
      ? [/** @type {Electron.MenuItemConstructorOptions} */ ({ role: 'windowMenu', label: t.window })]
      : []),
    {
      role: 'help',
      label: t.help,
      submenu: [
        { label: t.website, click: () => void shell.openExternal(REPO) },
        { label: t.latest, click: () => void shell.openExternal(`${REPO}/releases/latest`) },
        { label: t.issue, click: () => void shell.openExternal(`${REPO}/issues`) },
        { type: 'separator' },
        { label: t.about, click: () => app.showAboutPanel() },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/**
 * Electron has no right-click menu of its own, and many people paste the reference that way.
 * @param {Electron.WebContents} contents
 */
export function attachContextMenu(contents) {
  contents.on('context-menu', (_event, { isEditable, selectionText, editFlags }) => {
    const t = TEXT[current];
    /** @type {Electron.MenuItemConstructorOptions[]} */
    const items = isEditable
      ? [
          { role: 'cut', label: t.cut, enabled: editFlags.canCut },
          { role: 'copy', label: t.copy, enabled: editFlags.canCopy },
          { role: 'paste', label: t.paste, enabled: editFlags.canPaste },
        ]
      : selectionText.trim()
        ? [{ role: 'copy', label: t.copy }]
        : [];
    if (items.length > 0) Menu.buildFromTemplate(items).popup();
  });
}
