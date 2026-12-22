import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// Relative base so the same build works at / (Docker) and /monte-galicia/ (GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    // Woods often have no coverage: the app shell and the map tiles already seen keep working offline.
    // Service data is cached separately in IndexedDB (src/lib/http.ts).
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Monte: parcelas de Galicia en 2D e 3D',
        short_name: 'Monte',
        lang: 'gl',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#e9ecea',
        theme_color: '#17362b',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
        maximumFileSizeToCacheInBytes: 4_000_000,
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              (url.hostname === 'www.ign.es' && url.pathname.startsWith('/wmts/')) ||
              url.hostname === 'tile.openstreetmap.org',
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 1500, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/data/mvmc/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'mvmc', expiration: { maxEntries: 60 } },
          },
        ],
      },
    }),
  ],
  // Discovered late (inside the worker); without this the dev server reloads the page during the first import.
  optimizeDeps: {
    include: [
      'laz-perf/lib/worker/laz-perf.js',
      'geotiff',
      'read-excel-file/browser',
      'write-excel-file/browser',
      'write-excel-file/features',
      'write-excel-file/utility',
    ],
  },
  worker: { format: 'es' },
  build: { target: 'es2023', chunkSizeWarningLimit: 900, license: { fileName: 'licenses.md' } },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['tests/unit/**/*.test.{ts,tsx}'], environment: 'jsdom' },
      },
      {
        extends: true,
        test: {
          name: 'live',
          include: ['tests/live/**/*.test.ts'],
          environment: 'node',
          testTimeout: 60_000,
        },
      },
    ],
  },
});
