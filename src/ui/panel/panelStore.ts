import { create } from 'zustand';

export const SECTIONS = [
  'cadastre',
  'own',
  'measures',
  'access',
  'terrain',
  'vegetation',
  'surroundings',
  'coordinates',
  'export',
  'ground',
] as const;
export type SectionId = (typeof SECTIONS)[number];

/** Sheet positions on small screens, from almost closed to full height. */
export type Snap = 'peek' | 'half' | 'full';

interface PanelState {
  current: SectionId;
  snap: Snap;
  /** Pixels of the map covered by the sheet; 0 on wide screens. */
  covered: number;
}

export const usePanel = create<PanelState>()(() => ({ current: 'cadastre', snap: 'half', covered: 0 }));

/** While jumping, sections pass by the reading area and must not steal the mark in the index. */
let jumpingUntil = 0;

export function markCurrent(current: SectionId): void {
  if (performance.now() > jumpingUntil) usePanel.setState({ current });
}

/**
 * Jumps without animation: sections load when they come into view, so a smooth scroll through them would
 * start every request on the way and end in the wrong place as they grow.
 */
export function goToSection(id: SectionId): void {
  jumpingUntil = performance.now() + 500;
  usePanel.setState((s) => ({ current: id, snap: s.snap === 'peek' ? 'half' : s.snap }));
  const section = document.getElementById(`section-${id}`);
  section?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  section?.scrollIntoView({ block: 'start' });
  if (section) holdPlace(section);
}

const HOLD_MS = 10_000;
const USER_SCROLLS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
let release: (() => void) | null = null;

/** The sections above keep loading and growing: the chosen one stays put until the user moves. */
function holdPlace(section: HTMLElement): void {
  release?.();
  const observer = new ResizeObserver(() => {
    jumpingUntil = performance.now() + 300;
    section.scrollIntoView({ block: 'start' });
  });
  for (let above = section.previousElementSibling; above; above = above.previousElementSibling)
    if (above.classList.contains('section')) observer.observe(above);
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const type of USER_SCROLLS) window.removeEventListener(type, stop);
  };
  const timer = setTimeout(stop, HOLD_MS);
  for (const type of USER_SCROLLS) window.addEventListener(type, stop, { passive: true });
  release = stop;
}
