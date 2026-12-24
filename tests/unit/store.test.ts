import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addFromMap,
  addPlots,
  emptyList,
  goHome,
  importPlots,
  keepLinkedPlots,
  removeFromMap,
  removePlot,
  retryPlot,
  selectPlot,
  setPlots,
  setTool,
  setView,
  undoRemove,
} from '../../src/app/actions';
import { nameOf, resetList, setNote, useList } from '../../src/app/list';
import { clearRecents, rememberRecent, useRecents } from '../../src/app/recents';
import { ALL, chosenRefs, INITIAL_STATE, scopeOf, useStore } from '../../src/app/store';
import { readUrl, startUrlSync, writeUrl } from '../../src/app/url';
import type { ImportedPlot } from '../../src/import';
import { totalsOf, sortRows } from '../../src/ui/list/columns';
import type { ListRow } from '../../src/ui/list/useListRows';
import { outputSize, useImageDialog } from '../../src/ui/export/imageStore';
import { isoDay } from '../../src/ui/export/saveBlob';
import { ServiceError } from '../../src/domain/errors';
import type { MultiPolygon, Parcel } from '../../src/domain/types';
import { fetchParcel } from '../../src/services/catastro';

vi.mock('../../src/services/catastro', () => ({ fetchParcel: vi.fn() }));

const A = '27025A05600002';
const B = '27025A07500172';
const MISSING = '27025A99900001';

function parcel(ref14: string): Parcel {
  const x = ref14 === A ? 0 : 1000;
  const geometry: MultiPolygon = [
    [
      [
        [x, 0],
        [x + 100, 0],
        [x + 100, 50],
        [x, 50],
        [x, 0],
      ],
    ],
  ];
  return {
    ref14,
    geometry,
    officialArea: 5000,
    validFrom: null,
    referencePoint: null,
    fetchedAt: '2026-01-01',
  };
}

const settled = () => vi.waitFor(() => expect(state().plots.some((p) => p.status === 'loading')).toBe(false));
const state = () => useStore.getState();

beforeEach(() => {
  setPlots([]);
  resetList();
  useStore.setState(INITIAL_STATE);
  vi.mocked(fetchParcel).mockReset();
  vi.mocked(fetchParcel).mockImplementation(async (ref14) => {
    if (ref14 === MISSING) throw new ServiceError('not-found', 'catastro-wfs');
    return parcel(ref14);
  });
});

describe('plots', () => {
  it('selects a single plot and measures it', async () => {
    setPlots([A]);
    expect(state().plots).toEqual([{ ref14: A, status: 'loading' }]);
    await settled();
    expect(state().active).toBe(A);
    expect(state().plots[0]).toMatchObject({ status: 'ok', metrics: { area: 5000, perimeter: 300 } });
  });

  it('keeps the valid plots when another one fails', async () => {
    setPlots([A, MISSING, B]);
    await settled();
    expect(state().plots.map((p) => p.status)).toEqual(['ok', 'error', 'ok']);
    expect(state().active).toBe(ALL);
    const scope = scopeOf(state().plots, ALL);
    expect(scope?.plots.map((p) => p.ref14)).toEqual([A, B]);
    expect(scope?.geometry).toHaveLength(2);
  });

  it('does not download again what is already loaded', async () => {
    setPlots([A]);
    await settled();
    addPlots([A, B]);
    await settled();
    expect(vi.mocked(fetchParcel).mock.calls.map(([ref]) => ref)).toEqual([A, B]);
  });

  it('retries only the plot that failed', async () => {
    setPlots([MISSING]);
    await settled();
    vi.mocked(fetchParcel).mockImplementation(async (ref14) => parcel(ref14));
    retryPlot(MISSING);
    await settled();
    expect(state().plots[0].status).toBe('ok');
  });

  it('ignores the answer for a plot removed meanwhile', async () => {
    setPlots([A, B]);
    removePlot(B);
    await settled();
    expect(state().plots.map((p) => p.ref14)).toEqual([A]);
    expect(state().active).toBe(A);
  });

  it('goes back to the map when the last plot is removed', async () => {
    setPlots([A]);
    await settled();
    setView('3d');
    removePlot(A);
    expect(state()).toMatchObject({ plots: [], view: '2d' });
  });

  it('forgets the drawn profile when another plot is selected', async () => {
    setPlots([A, B]);
    await settled();
    useStore.setState({ profileLine: [[0, 0], [1, 1]] }); // prettier-ignore
    selectPlot(B);
    expect(state().profileLine).toBeNull();
  });

  it('shows the map when a map tool starts, and toggles it', () => {
    useStore.setState({ view: '3d' });
    setTool('profile');
    expect(state()).toMatchObject({ view: '2d', tool: 'profile' });
    setTool('profile');
    expect(state().tool).toBeNull();
  });
});

describe('choosing on the map', () => {
  it('adds and removes without asking again or moving the map', async () => {
    addPlots([A]);
    await settled();
    addFromMap(parcel(B));
    expect(state()).toMatchObject({ active: ALL, keepView: true });
    expect(state().plots.map((p) => p.status)).toEqual(['ok', 'ok']);
    expect(useList.getState().saved).toEqual([A, B]);
    expect(vi.mocked(fetchParcel).mock.calls.map(([ref]) => ref)).toEqual([A]);
    removeFromMap(A);
    expect(useList.getState().saved).toEqual([B]);
    undoRemove();
    expect(state().keepView).toBe(true);
    expect(useList.getState().saved).toEqual([A, B]);
    selectPlot(A);
    expect(state().keepView).toBe(false);
  });

  it('does not touch the saved list while looking at a link', async () => {
    addPlots([A]);
    history.replaceState(null, '', `/?rc=${A}`);
    useStore.setState({ linked: true });
    addFromMap(parcel(B));
    expect(state().plots.map((p) => p.ref14)).toEqual([A, B]);
    expect(useList.getState().saved).toEqual([A]);
    await settled();
  });
});

describe('url', () => {
  it('reads plots, view and language, and drops invalid values', () => {
    expect(readUrl(`?rc=${A},nada,${B}&v=3d&l=es`)).toEqual({
      refs: [A, B],
      savedList: false,
      view: '3d',
      lang: 'es',
    });
    expect(readUrl('?v=4d&l=fr')).toEqual({
      refs: [],
      savedList: true,
      view: '2d',
      lang: null,
    });
  });

  it('writes a readable address and keeps other parameters', async () => {
    setPlots([A, B]);
    await settled();
    expect(writeUrl('?debug=1', state())).toBe(`?debug=1&rc=${A},${B}&v=2d&l=gl`);
    setPlots([]);
    expect(writeUrl(`?rc=${A}&v=3d&l=gl`, state())).toBe('?l=gl');
  });
});

describe('recent searches', () => {
  it('keeps the last ones first, without repeating, and learns their name', () => {
    clearRecents();
    rememberRecent({ ref14: A });
    rememberRecent({ ref14: B });
    rememberRecent({ ref14: A });
    rememberRecent({ ref14: A, label: 'Monte Laxamoura, Xove' });
    expect(useRecents.getState().items).toEqual([{ ref14: A, label: 'Monte Laxamoura, Xove' }, { ref14: B }]);
    expect(JSON.parse(localStorage.getItem('monte.recents') ?? '')).toHaveLength(2);
    clearRecents();
    expect(useRecents.getState().items).toEqual([]);
  });
});

const saved = () => useList.getState().saved;

const imported = (ref14: string, patch: Partial<ImportedPlot> = {}): ImportedPlot => ({
  ref14,
  userName: null,
  notes: null,
  extra: {},
  row: 1,
  warning: null,
  ...patch,
});

describe('saved list', () => {
  const openAt = (search: string) => {
    history.replaceState(null, '', search);
    return startUrlSync();
  };

  it('is kept on the device and survives going to the start screen', () => {
    addPlots([A, B]);
    expect(JSON.parse(localStorage.getItem('monte.list') ?? '')).toEqual([A, B]);
    goHome();
    expect(state().plots).toEqual([]);
    expect(saved()).toEqual([A, B]);
    addPlots([MISSING]);
    expect(state().plots.map((p) => p.ref14)).toEqual([A, B, MISSING]);
    removePlot(MISSING);
    expect(saved()).toEqual([A, B]);
    emptyList();
    expect(saved()).toEqual([]);
  });

  it('opens when the address has no plots', () => {
    addPlots([A, B]);
    setPlots([]);
    openAt('/')();
    expect(state()).toMatchObject({ linked: false });
    expect(state().plots.map((p) => p.ref14)).toEqual([A, B]);
  });

  it('is not changed by a link until the user accepts', () => {
    addPlots([A]);
    openAt(`/?rc=${B}`)();
    expect(state().linked).toBe(true);
    expect(saved()).toEqual([A]);
    removePlot(B);
    expect(saved()).toEqual([A]);
    addPlots([B]);
    keepLinkedPlots();
    expect(state().linked).toBe(false);
    expect(saved()).toContain(A);
    expect(saved()).toContain(B);
  });

  it('leaves a long list out of the address, but not the plots of a link', () => {
    const plots = Array.from({ length: 41 }, (_, i) => ({
      ref14: `27025A001${String(i + 1).padStart(5, '0')}`,
      status: 'loading' as const,
    }));
    const view = { plots, view: 'list' as const, lang: 'gl' as const };
    expect(writeUrl('', { ...view, linked: false })).toBe('?v=list&l=gl');
    expect(readUrl('?v=list&l=gl').savedList).toBe(true);
    expect(readUrl(writeUrl('', { ...view, linked: true })).refs).toHaveLength(41);
  });
});

describe('plots from a file', () => {
  it('adds them with their names and columns, without losing what was there', () => {
    addPlots([A]);
    setNote(A, { name: 'O Souto', notes: 'rozar' });
    importPlots([imported(A, { extra: { Valor: 10 } }), imported(B, { userName: 'A Costa' })], false);
    const { notes } = useList.getState();
    expect(saved()).toEqual([A, B]);
    expect(notes[A]).toEqual({ name: 'O Souto', notes: 'rozar', extra: { Valor: 10 } });
    expect(nameOf(notes, B)).toBe('A Costa');
    expect(state().view).toBe('list');
    expect(writeUrl('', state())).not.toMatch(/Valor|Costa/);
  });

  it('keeps the own columns that a second file does not bring', () => {
    importPlots([imported(A, { extra: { Prezo: 1500, Titular: 'Ana' } })], false);
    importPlots([imported(A, { extra: { Prezo: 1600, Data: 2020 } })], false);
    expect(useList.getState().notes[A].extra).toEqual({ Prezo: 1600, Titular: 'Ana', Data: 2020 });
  });

  it('updates a column whose title only changes in capitals', () => {
    importPlots([imported(A, { extra: { Valor: 1200, Zona: 'x' } })], false);
    importPlots([imported(A, { extra: { VALOR: 1500 } })], false);
    expect(useList.getState().notes[A].extra).toEqual({ Valor: 1500, Zona: 'x' });
  });

  it('starts again when the user chooses to replace', () => {
    addPlots([A]);
    setNote(A, { name: 'O Souto' });
    importPlots([imported(B)], true);
    expect(saved()).toEqual([B]);
    expect(useList.getState().notes).toEqual({});
  });
});

describe('list table', () => {
  const row = (ref14: string, area: number, ferrados: number | null) =>
    ({
      ref14,
      loaded: {},
      name: null,
      official: area,
      area,
      ferrados: ferrados === null ? { state: 'missing' } : { state: 'ok', value: ferrados },
    }) as unknown as ListRow;
  const rows = [row(A, 200, 2), row(B, 100, null), row(MISSING, 300, 1)];

  it('sorts both ways and leaves unknown values at the end', () => {
    const order = (descending: boolean) =>
      sortRows(rows, { column: 'ferrados', descending }).map((r) => r.ref14);
    expect(order(false)).toEqual([MISSING, A, B]);
    expect(order(true)).toEqual([A, MISSING, B]);
  });

  it('does not give a total that lacks a plot', () => {
    expect(totalsOf(rows)).toEqual({ count: 3, official: 600, area: 600, ferrados: null });
    expect(totalsOf([rows[0], rows[2]]).ferrados).toBe(3);
  });
});

describe('exports', () => {
  it('are about the ticked plots, or all of them', () => {
    setPlots([A, B]);
    expect(chosenRefs(state())).toEqual([A, B]);
    expect(chosenRefs({ ...state(), chosen: [B] })).toEqual([B]);
  });

  it('gives paper sizes at 300 dpi and a smaller preview', () => {
    const { choice } = useImageDialog.getState();
    const a4 = { ...choice, size: 'a4' as const, sideways: false };
    expect(outputSize(a4)).toEqual({ size: { width: 2480, height: 3508 }, dpi: 300 });
    expect(outputSize({ ...a4, sideways: true }).size).toEqual({ width: 3508, height: 2480 });
    const preview = outputSize(a4, 1000);
    expect(preview.size.height).toBe(1000);
    expect(preview.dpi).toBeCloseTo((300 * 1000) / 3508);
  });

  it('dates the files with the local day', () => {
    expect(isoDay(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
  });
});
