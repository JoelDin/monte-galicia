import { app, screen } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { currentLanguage } from './menu.mjs';

/** @typedef {{ x?: number, y?: number, width: number, height: number, maximized?: boolean, lang?: string }} State */

const path = () => join(app.getPath('userData'), 'window.json');

/** @returns {State} */
export function loadState() {
  const { workAreaSize } = screen.getPrimaryDisplay();
  const initial = { width: Math.min(1280, workAreaSize.width), height: Math.min(820, workAreaSize.height) };
  try {
    const saved = JSON.parse(readFileSync(path(), 'utf8'));
    return saved.width > 0 && saved.height > 0 ? saved : initial;
  } catch {
    return initial; // First run, or a damaged file.
  }
}

/** @param {Electron.BrowserWindow} win */
export function saveState(win) {
  const state = { ...win.getNormalBounds(), maximized: win.isMaximized(), lang: currentLanguage() };
  try {
    writeFileSync(path(), JSON.stringify(state));
  } catch {
    // Read-only profile: the window opens with its default size next time.
  }
}

/**
 * The saved position is dropped when that monitor is no longer connected.
 * @param {State} state
 */
export function visibleBounds({ x, y, width, height }) {
  if (x === undefined || y === undefined) return { width, height };
  const { workArea } = screen.getDisplayMatching({ x, y, width, height });
  const visible =
    x < workArea.x + workArea.width - 80 &&
    x + width > workArea.x + 80 &&
    y >= workArea.y - 10 &&
    y < workArea.y + workArea.height - 80;
  return visible ? { x, y, width, height } : { width, height };
}
