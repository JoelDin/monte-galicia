import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/**
 * Checks against the real services, without recordings. Not for CI: they depend on the network and on public servers,
 * which are asked for one plot at a time. Usage, after `npm run build`:
 *   npx playwright test -c tests/acceptance/playwright.config.ts [-g 27025A00400386]
 * The evidence is left in the folder of MONTE_EVIDENCE, or in the temporary folder of the system.
 */
const PORT = Number(process.env.E2E_PORT ?? 4174);

export default defineConfig({
  testDir: '.',
  workers: 1,
  retries: 0,
  timeout: 110_000,
  expect: { timeout: 45_000 },
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}/`,
    viewport: { width: 1280, height: 800 },
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort --outDir ${process.env.E2E_DIST ?? 'dist'}`,
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    port: PORT,
    reuseExistingServer: true,
  },
});
