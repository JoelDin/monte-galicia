import { plotMetrics } from '../lib/geometry';
import type { Parcel } from '../domain/types';
import { fetchParcel } from '../services/catastro';
import { dropFromList, mergeNotes, resetList, restoreToList, saveToList, useList } from './list';
import { rememberRecent } from './recents';
import type { ImportedPlot } from '../import';
import { failureCode, forgetResources } from './resources';
import { ALL, useStore, type MapTool, type OverlayId, type PlotEntry, type ViewMode } from './store';

const controllers = new Map<string, AbortController>();

function replacePlot(ref14: string, next: PlotEntry): void {
  useStore.setState((s) => ({ plots: s.plots.map((p) => (p.ref14 === ref14 ? next : p)) }));
}

async function loadPlot(ref14: string): Promise<void> {
  controllers.get(ref14)?.abort();
  const controller = new AbortController();
  controllers.set(ref14, controller);
  replacePlot(ref14, { ref14, status: 'loading' });
  try {
    const parcel = await fetchParcel(ref14, controller.signal);
    if (controller.signal.aborted) return;
    replacePlot(ref14, loadedPlot(parcel));
    rememberRecent({ ref14 });
  } catch (error) {
    if (controller.signal.aborted) return;
    replacePlot(ref14, { ref14, status: 'error', code: failureCode(error) });
    // Nothing to show for this one: go back to the others.
    if (useStore.getState().active === ref14 && useStore.getState().plots.length > 1) selectPlot(ALL);
  }
}

/** Per-plot tools and results that make no sense for a different selection. */
const SELECTION_RESET = {
  profileLine: null,
  profileCursor: null,
  tool: null,
  accessPaved: false,
  keepView: false,
} as const;

const loadedPlot = (parcel: Parcel): PlotEntry => ({
  ref14: parcel.ref14,
  status: 'ok',
  parcel,
  metrics: plotMetrics(parcel.geometry),
});

/**
 * Makes the list of plots exactly this one: loads what is new, keeps what was there, drops the rest.
 * `ready` is a plot that does not have to be asked for again.
 */
export function setPlots(refs: string[], ready?: Parcel): void {
  const wanted = [...new Set(refs)];
  const current = useStore.getState().plots;
  for (const plot of current) {
    if (!wanted.includes(plot.ref14)) controllers.get(plot.ref14)?.abort();
  }
  const added = wanted.filter((ref14) => !current.some((p) => p.ref14 === ref14));
  const plots = wanted.map(
    (ref14): PlotEntry =>
      current.find((p) => p.ref14 === ref14) ??
      (ready?.ref14 === ref14 ? loadedPlot(ready) : { ref14, status: 'loading' }),
  );
  useStore.setState((s) => ({
    plots,
    active: wanted.length === 1 ? wanted[0] : wanted.includes(s.active) ? s.active : ALL,
    ...SELECTION_RESET,
    chosen: s.chosen.filter((r) => wanted.includes(r)),
    rejected: [],
    removed: null,
    ...(wanted.length === 0 ? { view: '2d' as const, cloud: null, terrainFile: null } : {}),
  }));
  for (const ref14 of added) if (ref14 !== ready?.ref14) void loadPlot(ref14);
}

const currentRefs = () => useStore.getState().plots.map((p) => p.ref14);

/** Adds plots to the list and shows them. From the start screen, the saved list opens with them. */
export function addPlots(refs: string[]): void {
  // The saved list, and not the plots on screen: another tab may have changed it.
  const before = useStore.getState().linked ? currentRefs() : useList.getState().saved;
  if (!useStore.getState().linked) saveToList([...before, ...refs]);
  setPlots([...before, ...refs]);
  const added = [...new Set(refs)].filter((r) => !before.includes(r));
  // One plot: it is what the user wants to see. Several: all of them.
  const target = added.length === 1 ? added[0] : added.length === 0 && refs.length === 1 ? refs[0] : ALL;
  if (currentRefs().length > 1) selectPlot(target);
}

/** Adds a plot chosen on the map. The view stays where it is, to go on choosing. */
export function addFromMap(parcel: Parcel): void {
  const { linked, active } = useStore.getState();
  const before = linked ? currentRefs() : useList.getState().saved;
  const refs = [...before, parcel.ref14];
  if (!linked) saveToList(refs);
  setPlots(refs, parcel);
  rememberRecent({ ref14: parcel.ref14 });
  // With a single plot open, the panel goes on to the figures of them all.
  const next =
    before.length === 0 ? parcel.ref14 : before.length > 1 && before.includes(active) ? active : ALL;
  useStore.setState({ active: next, keepView: true });
}

/** Takes a plot out of the list without moving the map. */
export function removeFromMap(ref14: string): void {
  removePlot(ref14);
  useStore.setState({ keepView: true });
}

export function removePlot(ref14: string): void {
  const at = currentRefs().indexOf(ref14);
  if (!useStore.getState().linked) dropFromList([ref14]);
  setPlots(currentRefs().filter((r) => r !== ref14));
  useStore.setState({ removed: { ref14, at } });
}

export function undoRemove(): void {
  const { removed, linked, keepView } = useStore.getState();
  if (!removed) return;
  if (!linked) restoreToList(removed.ref14, removed.at);
  setPlots(currentRefs().toSpliced(removed.at, 0, removed.ref14));
  useStore.setState({ keepView });
}

/** Empties the list for good. Names and notes stay in case a plot comes back. */
export function emptyList(): void {
  dropFromList(currentRefs());
  setPlots([]);
}

/** Plots of a file, with what the user had written in it, which wins over what was here. */
export function importPlots(items: ImportedPlot[], replace: boolean): void {
  if (replace) resetList();
  mergeNotes(
    items.map(({ ref14, userName, notes, extra }) => ({
      ref14,
      ...(userName ? { name: userName } : {}),
      ...(notes ? { notes } : {}),
      ...(Object.keys(extra).length > 0 ? { extra } : {}),
    })),
  );
  saveToList(items.map((p) => p.ref14));
  openSavedList();
  setView('list');
}

/** Start screen. The saved list is untouched. */
export function goHome(): void {
  setPlots([]);
  useStore.setState({ linked: false });
}

export function openSavedList(): void {
  useStore.setState({ linked: false });
  setPlots(useList.getState().saved);
}

/** Adds the plots of a link to the saved list, which becomes the one on screen. */
export function keepLinkedPlots(): void {
  saveToList(currentRefs());
  openSavedList();
}

export function toggleChosen(ref14: string): void {
  useStore.setState((s) => ({
    chosen: s.chosen.includes(ref14) ? s.chosen.filter((r) => r !== ref14) : [...s.chosen, ref14],
  }));
}

/** From the list view to the map of one plot. */
export function showOnMap(ref14: string): void {
  setView('2d');
  selectPlot(ref14);
}

export function retryPlot(ref14: string): void {
  forgetResources(`attributes:${ref14}`);
  void loadPlot(ref14);
}

export function selectPlot(active: string): void {
  if (useStore.getState().active !== active) useStore.setState({ active, ...SELECTION_RESET });
}

export function setView(view: ViewMode): void {
  useStore.setState({ view, tool: null, profileCursor: null });
}

export function toggleOverlay(id: OverlayId): void {
  useStore.setState((s) => ({ overlays: { ...s.overlays, [id]: !s.overlays[id] } }));
}

export function setTool(tool: MapTool | null): void {
  useStore.setState((s) => ({ tool: s.tool === tool ? null : tool, view: tool ? '2d' : s.view }));
}
