import { create } from 'zustand';
import type { XY } from '../domain/types';
import type { MapController } from './MapController';

/** Card of the plot at a point. Without `ref14`, the Catastro has to say which one it is. */
export interface Popover {
  at: XY;
  ref14: string | null;
}

/** The live map object and what is anchored to it. */
export const useMapController = create<{ controller: MapController | null; popover: Popover | null }>()(
  () => ({
    controller: null,
    popover: null,
  }),
);

export function closePopover(): void {
  useMapController.setState({ popover: null });
}
