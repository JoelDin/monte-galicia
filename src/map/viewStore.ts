import { create } from 'zustand';
import type { BBox, XY } from '../domain/types';

/** Fast-changing map state, apart from the app store so that panning does not touch the panel. */
export interface MapViewState {
  resolution: number;
  bbox: BBox | null;
  center: XY | null;
  pointer: XY | null;
  loading: boolean;
}

export const useMapView = create<MapViewState>()(() => ({
  resolution: 50,
  bbox: null,
  center: null,
  pointer: null,
  loading: false,
}));
