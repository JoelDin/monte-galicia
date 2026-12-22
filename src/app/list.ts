import { create } from 'zustand';

/** What the user writes about a plot. It never leaves this device. */
export interface PlotNote {
  name?: string;
  notes?: string;
  /** Own columns of the file the plot was loaded from. */
  extra?: Extra;
}

export type Extra = Record<string, string | number>;

/** More plots than anyone owns: beyond this it is a mistake, and too many requests for the public services. */
export const MAX_PLOTS = 500;

interface ListState {
  /** ref14 of the saved plots, in the order they were added. */
  saved: string[];
  /** Kept when a plot leaves the list, so its name is still there if it comes back. */
  notes: Record<string, PlotNote>;
  /** The browser refuses to store anything: the list will not survive a reload. */
  blocked: boolean;
}

const LIST_KEY = 'monte.list';
const NOTES_KEY = 'monte.notes';

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    if (useList.getState().blocked) useList.setState({ blocked: false });
  } catch {
    useList.setState({ blocked: true });
  }
}

const isRef = (value: unknown): value is string => typeof value === 'string' && value.length === 14;

const isExtra = (value: unknown): value is Extra =>
  typeof value === 'object' &&
  value !== null &&
  Object.values(value).every((v) => typeof v === 'string' || typeof v === 'number');

function readNotes(): Record<string, PlotNote> {
  const parsed = readJson(NOTES_KEY);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
  const notes: Record<string, PlotNote> = {};
  for (const [ref14, value] of Object.entries(parsed)) {
    const { name, notes: text, extra } = (value ?? {}) as Record<string, unknown>;
    if (!isRef(ref14)) continue;
    notes[ref14] = {
      ...(typeof name === 'string' ? { name } : {}),
      ...(typeof text === 'string' ? { notes: text } : {}),
      ...(isExtra(extra) ? { extra } : {}),
    };
  }
  return notes;
}

function readList(): ListState {
  const saved = readJson(LIST_KEY);
  return { saved: Array.isArray(saved) ? saved.filter(isRef) : [], notes: readNotes(), blocked: false };
}

export const useList = create<ListState>()(readList);

function save(saved: string[]): void {
  useList.setState({ saved });
  writeJson(LIST_KEY, saved);
}

export function saveToList(refs: string[]): void {
  const { saved } = useList.getState();
  const next = [...new Set([...saved, ...refs])];
  if (next.length !== saved.length) save(next);
}

export function dropFromList(refs: string[]): void {
  save(useList.getState().saved.filter((r) => !refs.includes(r)));
}

/** Puts a plot back where it was. */
export function restoreToList(ref14: string, at: number): void {
  const { saved } = useList.getState();
  if (!saved.includes(ref14)) save(saved.toSpliced(at, 0, ref14));
}

/** Without the empty fields; null if nothing is left. */
function tidy({ name, notes, extra }: PlotNote): PlotNote | null {
  const note = {
    ...(name?.trim() ? { name } : {}),
    ...(notes?.trim() ? { notes } : {}),
    ...(extra && Object.keys(extra).length > 0 ? { extra } : {}),
  };
  return Object.keys(note).length > 0 ? note : null;
}

function saveNotes(notes: Record<string, PlotNote>): void {
  useList.setState({ notes });
  writeJson(NOTES_KEY, notes);
}

export function setNote(ref14: string, patch: PlotNote): void {
  mergeNotes([{ ref14, ...patch }]);
}

/** The stored column that a title of a file refers to: capitals may change from one file to another. */
export function sameColumn(stored: Extra | undefined, title: string, others: string[]): string {
  if (!stored || title in stored) return title;
  const key = (text: string) => text.trim().toLowerCase();
  const twins = Object.keys(stored).filter((t) => key(t) === key(title));
  return twins.length === 1 && others.filter((t) => key(t) === key(title)).length === 1 ? twins[0] : title;
}

function mergeExtra(stored: Extra | undefined, extra: Extra | undefined): Extra {
  const titles = Object.keys(extra ?? {});
  const renamed = Object.entries(extra ?? {}).map(([t, value]) => [sameColumn(stored, t, titles), value]);
  return { ...stored, ...(Object.fromEntries(renamed) as Extra) };
}

/** Only the fields present in each patch change, and only the own columns it brings. */
export function mergeNotes(patches: ({ ref14: string } & PlotNote)[]): void {
  const notes = { ...useList.getState().notes };
  for (const { ref14, ...patch } of patches) {
    const old = notes[ref14];
    const next = tidy({ ...old, ...patch, extra: mergeExtra(old?.extra, patch.extra) });
    if (next) notes[ref14] = next;
    else delete notes[ref14];
  }
  saveNotes(notes);
}

/** Starts the list again from a file: the previous plots, names and notes are gone. */
export function resetList(): void {
  save([]);
  saveNotes({});
}

export const nameOf = (notes: Record<string, PlotNote>, ref14: string): string | null =>
  notes[ref14]?.name?.trim() || null;

/** Another tab of the app may change the list. */
export function watchList(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === LIST_KEY || event.key === NOTES_KEY || event.key === null) {
      useList.setState(readList());
      onChange();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
