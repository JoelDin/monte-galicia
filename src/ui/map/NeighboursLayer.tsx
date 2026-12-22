import { useEffect } from 'react';
import { useResource } from '../../app/resources';
import { isLoaded, useStore } from '../../app/store';
import type { BBox } from '../../domain/types';
import type { MapController } from '../../map/MapController';
import { useMapView } from '../../map/viewStore';
import { fetchNeighbours } from '../../services/catastro';

/** The WFS answers about 1 km² per request; wider views would need too many. */
const MAX_VIEW_AREA = 2_500_000;
/** Requested areas snap to this grid, so small pans reuse the previous answer. */
const SNAP = 250;

function snappedView(bbox: BBox | null): BBox | null {
  if (!bbox) return null;
  const [x0, y0, x1, y1] = bbox;
  if ((x1 - x0) * (y1 - y0) > MAX_VIEW_AREA) return null;
  return [
    Math.floor(x0 / SNAP) * SNAP,
    Math.floor(y0 / SNAP) * SNAP,
    Math.ceil(x1 / SNAP) * SNAP,
    Math.ceil(y1 / SNAP) * SNAP,
  ];
}

export function useNeighbours() {
  const bbox = snappedView(useMapView((s) => s.bbox));
  const resource = useResource(
    bbox && { key: `neighbours:${bbox.join()}`, load: (signal) => fetchNeighbours(bbox, signal) },
  );
  return { resource, tooFar: bbox === null };
}

export function NeighboursLayer({ controller }: { controller: MapController }) {
  const { resource } = useNeighbours();
  const own = useStore((s) => s.plots);
  const parcels = resource.value ?? null;
  useEffect(() => {
    if (!parcels) return; // Keep the previous ones on screen while the next area loads.
    const loaded = new Set(own.filter(isLoaded).map((p) => p.ref14));
    controller.setNeighbours(parcels.filter((p) => !loaded.has(p.ref14)));
  }, [controller, parcels, own]);
  return null;
}
