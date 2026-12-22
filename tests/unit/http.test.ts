import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchJson } from '../../src/lib/http';
import { fetchNatura } from '../../src/services/context';

const plot = [
  [
    [
      [622000, 4828000],
      [622100, 4828000],
      [622100, 4828100],
      [622000, 4828000],
    ],
  ],
] as [number, number][][][];

afterEach(() => vi.unstubAllGlobals());

describe('answers that say nothing about the plot', () => {
  it('an HTTP 404 is a failure of the service, not missing data', async () => {
    vi.stubGlobal('fetch', async () => new Response('gone', { status: 404 }));
    await expect(
      fetchJson('https://a.example/x', { source: 'eea-natura', retries: 0 }),
    ).rejects.toMatchObject({ code: 'http' });
    expect(await fetchNatura(plot)).toMatchObject({ status: 'error', error: 'http', value: null });
  });

  it('a web page with status 200 is not accepted as JSON', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>portal</html>'));
    await expect(
      fetchJson('https://a.example/y', { source: 'xunta-mvmc', retries: 0 }),
    ).rejects.toMatchObject({ code: 'bad-response' });
  });
});
