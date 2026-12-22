/// <reference types="vite-plugin-pwa/client" />

declare global {
  interface Window {
    /** Only in the desktop version. */
    monteDesktop?: { version: string; platform: string };
  }
}

/** Offline copy of the app for browsers. The desktop version already has its files on disk. */
export function startServiceWorker(): void {
  if (!import.meta.env.PROD || window.monteDesktop || !('serviceWorker' in navigator)) return;
  void import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));
}
