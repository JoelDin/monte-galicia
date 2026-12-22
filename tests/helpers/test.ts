import { test as base, expect } from '@playwright/test';
import { App } from './app';
import { Imagery, Network } from './network';

interface Fixtures {
  net: Network;
  app: App;
  /** Errors of the console and of the page so far. */
  errors: string[];
}

/** Every test runs against recordings and fails if the app logs an error or asks for something unexpected. */
export const test = base.extend<Fixtures, { imagery: Imagery }>({
  imagery: [
    async ({ browser }, use) => {
      const imagery = new Imagery(browser);
      await use(imagery);
      await imagery.close();
    },
    { scope: 'worker' },
  ],
  net: [
    async ({ context, imagery, baseURL }, use) => {
      const net = new Network(imagery, new URL(baseURL!).origin);
      await net.attach(context);
      await use(net);
      await context.unrouteAll({ behavior: 'ignoreErrors' });
      expect(net.unknown, 'requests without a recording').toEqual([]);
    },
    { auto: true },
  ],
  errors: [
    async ({ page, net }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(`uncaught: ${e.message}`));
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        // The browser and OpenLayers report by themselves what a service that is down did not send.
        const expected = net.wasBroken && /^(Failed to load resource|EncodingError)/.test(message.text());
        if (!expected) errors.push(`${message.text()} ${message.location().url}`);
      });
      await use(errors);
      expect(errors, 'errors in the console').toEqual([]);
    },
    { auto: true },
  ],
  app: async ({ page }, provide) => {
    await provide(new App(page));
  },
});

export { expect };
