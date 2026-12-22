// Sandboxed preloads must be CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { contextBridge } = require('electron');

const version = process.argv.find((arg) => arg.startsWith('--monte-version='))?.split('=')[1] ?? '';

contextBridge.exposeInMainWorld('monteDesktop', { version, platform: process.platform });
