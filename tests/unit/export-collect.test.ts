import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceError } from '../../src/domain/errors';
import { collectReports, type PlotReport } from '../../src/export/collect';
import * as catastro from '../../src/services/catastro';
import * as context from '../../src/services/context';

const [sample] = JSON.parse(readFileSync('tests/fixtures/export/reports.json', 'utf8')) as PlotReport[];
const later = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 1));

vi.mock('../../src/services/catastro');
vi.mock('../../src/services/context');
vi.mock('../../src/access', () => ({ findAccess: () => Promise.reject(new Error('unexpected')) }));
vi.mock('../../src/app/requests', () => {
  const missing = () => ({ load: () => Promise.reject(new ServiceError('not-found', 'xunta-mdt2')) });
  return { terrainFiguresRequest: missing, heightClassesRequest: missing };
});

let working = 0;
let most = 0;
beforeEach(() => {
  working = most = 0;
  vi.mocked(catastro.fetchParcel).mockImplementation(async (ref14, signal) => {
    most = Math.max(most, ++working);
    await later(null);
    working--;
    if (signal?.aborted) throw new ServiceError('aborted', 'catastro-wfs');
    if (ref14.endsWith('99')) throw new ServiceError('not-found', 'catastro-wfs');
    return { ...sample.parcel, ref14 };
  });
  vi.mocked(catastro.fetchAttributes).mockImplementation(() => later(sample.attributes));
  vi.mocked(catastro.fetchBuildings).mockRejectedValue(new ServiceError('timeout', 'catastro-edificios'));
  for (const name of ['Sigpac', 'Mvmc', 'Natura', 'Protected', 'Fires', 'Geology', 'Water'] as const) {
    vi.mocked(context[`fetch${name}`]).mockImplementation(() => later(sample.water));
  }
});

const refs = (n: number) => Array.from({ length: n }, (_, i) => `27025A001${String(i + 1).padStart(5, '0')}`);

describe('collectReports', () => {
  it('collects sixty plots two at a time, in order', async () => {
    const progress: number[] = [];
    const items = refs(60).map((ref14) => ({ ref14 }));
    const { reports, failed } = await collectReports(items, { onProgress: (done) => progress.push(done) });
    expect(reports.map((r) => r.ref14)).toEqual(refs(60));
    expect(failed).toEqual([]);
    expect(most).toBe(2);
    expect(progress).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
  });

  it('keeps the plot when some sources fail, telling a failure from an absence', async () => {
    const extra = { Prezo: 5 };
    const { reports } = await collectReports([{ ref14: refs(1)[0], userName: ' Fonte ', notes: ' ', extra }]);
    expect(reports[0]).toMatchObject({ userName: 'Fonte', notes: null, extra });
    expect(reports[0].attributes.status).toBe('ok');
    expect(reports[0].buildings).toMatchObject({ value: null, status: 'error' });
    expect(reports[0].access).toMatchObject({ value: null, status: 'error' });
    expect(reports[0].terrain).toMatchObject({ value: null, status: 'missing' });
  });

  it('goes on after a plot that does not exist', async () => {
    const items = ['27025A00100001', '27025A00100099', '27025A00100002'].map((ref14) => ({ ref14 }));
    const { reports, failed } = await collectReports(items);
    expect(reports).toHaveLength(2);
    expect(failed).toEqual([{ ref14: '27025A00100099', error: expect.any(ServiceError) }]);
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    const onProgress = vi.fn((done: number) => done === 3 && controller.abort());
    const items = refs(60).map((ref14) => ({ ref14 }));
    const all = collectReports(items, { signal: controller.signal, onProgress });
    await expect(all).rejects.toMatchObject({ code: 'aborted' });
    expect(vi.mocked(catastro.fetchParcel).mock.calls.length).toBeLessThan(80);
    expect(onProgress.mock.calls.length).toBeLessThan(6);
  });
});
