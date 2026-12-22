import { create } from 'zustand';

export interface Recent {
  ref14: string;
  /** Place name or municipality, once known. */
  label?: string;
}

const KEY = 'monte.recents';
const MAX = 8;

function read(): Recent[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is Recent =>
        typeof (r as Recent | null)?.ref14 === 'string' && (r as Recent).ref14.length === 14,
    );
  } catch {
    return [];
  }
}

export const useRecents = create<{ items: Recent[] }>()(() => ({ items: read() }));

function save(items: Recent[]): void {
  useRecents.setState({ items });
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Storage blocked: recents last until the page is closed.
  }
}

/** Kept only on this device. */
export function rememberRecent(recent: Recent): void {
  const { items } = useRecents.getState();
  const known = items.find((r) => r.ref14 === recent.ref14);
  if (known && recent.label && known.label === recent.label) return;
  if (known && recent.label) {
    save(items.map((r) => (r.ref14 === recent.ref14 ? recent : r)));
    return;
  }
  save([known ?? recent, ...items.filter((r) => r.ref14 !== recent.ref14)].slice(0, MAX));
}

export function clearRecents(): void {
  save([]);
}
