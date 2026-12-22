import { create } from 'zustand';
import { isTooSpread } from '../../app/useTerrain';
import { scopeOf, useStore } from '../../app/store';
import type { ImageOptions } from '../../export/image';

export const SIZES = {
  square: { width: 2160, height: 2160 },
  landscape: { width: 1920, height: 1080 },
  story: { width: 1080, height: 1920 },
  a4: { width: 2480, height: 3508, dpi: 300 },
  a3: { width: 3508, height: 4961, dpi: 300 },
} as const;
export type SizeId = keyof typeof SIZES;

export const isPaper = (size: SizeId): boolean => 'dpi' in SIZES[size];

export interface ImageChoice extends Pick<
  ImageOptions,
  'layout' | 'background' | 'cadastre' | 'labels' | 'table' | 'format'
> {
  /** Null: the title the app suggests, which follows the chosen plots. */
  title: string | null;
  size: SizeId;
  /** Only for paper sizes. */
  sideways: boolean;
}

interface ImageDialogState {
  open: boolean;
  refs: string[];
  /** Remembered while the page is open, so the next image starts from the last choice. */
  choice: ImageChoice;
}

export const useImageDialog = create<ImageDialogState>()(() => ({
  open: false,
  refs: [],
  choice: {
    layout: 'together',
    background: 'ortho',
    cadastre: true,
    labels: 'name',
    table: true,
    format: 'png',
    title: null,
    size: 'square',
    sideways: false,
  },
}));

export function areFarApart(refs: string[]): boolean {
  const plots = useStore.getState().plots.filter((p) => refs.includes(p.ref14));
  const scope = scopeOf(plots, 'all');
  return scope !== null && scope.plots.length > 1 && isTooSpread(scope);
}

export function openImageDialog(refs: string[]): void {
  useImageDialog.setState((s) => ({
    open: true,
    refs,
    choice: { ...s.choice, layout: areFarApart(refs) ? 'grid' : 'together' },
  }));
}

export const setChoice = (patch: Partial<ImageChoice>): void =>
  useImageDialog.setState((s) => ({ choice: { ...s.choice, ...patch } }));

/** Size in pixels; `longSide` shrinks it for the preview keeping the size on paper. */
export function outputSize({ size, sideways }: ImageChoice, longSide = Infinity) {
  const full = SIZES[size];
  const factor = Math.min(1, longSide / Math.max(full.width, full.height));
  const width = Math.round(full.width * factor);
  const height = Math.round(full.height * factor);
  return {
    size: sideways && isPaper(size) ? { width: height, height: width } : { width, height },
    ...('dpi' in full ? { dpi: full.dpi * factor } : {}),
  };
}
