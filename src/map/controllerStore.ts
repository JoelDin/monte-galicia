import { create } from 'zustand';
import type { Parcel, XY } from '../domain/types';
import type { MapController } from './MapController';

export type Popover = { at: XY; kind: 'pick' } | { at: XY; kind: 'neighbour'; parcel: Parcel };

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
