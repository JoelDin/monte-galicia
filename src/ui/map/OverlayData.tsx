import { useEffect } from 'react';
import { buildingsRequest, contextRequest, type ContextKind } from '../../app/requests';
import { useResource } from '../../app/resources';
import { useStore, type LoadedPlot, type OverlayId } from '../../app/store';
import { useScope } from '../../app/useScope';
import type { MapController } from '../../map/MapController';
import { NeighboursLayer } from './NeighboursLayer';

/** Overlays whose shapes come from the same requests as the "Contorno" section. */
export const CONTEXT_OVERLAYS = {
  sigpac: 'sigpac',
  mvmc: 'mvmc',
  natura: 'natura',
  protected: 'protected',
  fire: 'fire',
} as const satisfies Partial<Record<OverlayId, ContextKind>>;

interface LayerProps {
  controller: MapController;
  plot: LoadedPlot;
}

function ContextLayer({ controller, plot, id }: LayerProps & { id: keyof typeof CONTEXT_OVERLAYS }) {
  const resource = useResource(contextRequest(CONTEXT_OVERLAYS[id], plot.ref14, plot.parcel.geometry));
  const items = resource.value?.value ?? null;
  useEffect(() => {
    const shapes = (items ?? []).flatMap((item) => (item.geometry ? [item.geometry] : []));
    controller.setOverlayGeometry(id, plot.ref14, shapes);
    return () => controller.setOverlayGeometry(id, plot.ref14, []);
  }, [controller, id, plot.ref14, items]);
  return null;
}

function BuildingsLayer({ controller, plot }: LayerProps) {
  const resource = useResource(buildingsRequest(plot.ref14, plot.parcel.geometry));
  const items = resource.value?.value ?? null;
  useEffect(() => {
    controller.setOverlayGeometry(
      'buildings',
      plot.ref14,
      (items ?? []).map((b) => b.geometry),
    );
    return () => controller.setOverlayGeometry('buildings', plot.ref14, []);
  }, [controller, plot.ref14, items]);
  return null;
}

/** Loads and draws the vector overlays that are switched on, one request per plot and layer. */
export function OverlayData({ controller }: { controller: MapController }) {
  const overlays = useStore((s) => s.overlays);
  const plots = useScope()?.plots ?? [];
  const ids = Object.keys(CONTEXT_OVERLAYS) as (keyof typeof CONTEXT_OVERLAYS)[];
  return (
    <>
      {overlays.neighbours && <NeighboursLayer controller={controller} />}
      {plots.map((plot) => (
        <div key={plot.ref14} hidden>
          {overlays.buildings && <BuildingsLayer controller={controller} plot={plot} />}
          {ids
            .filter((id) => overlays[id])
            .map((id) => (
              <ContextLayer key={id} controller={controller} plot={plot} id={id} />
            ))}
        </div>
      ))}
    </>
  );
}
