import { useEffect, useRef } from 'react';
import { selectPlot } from '../../app/actions';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { MapController } from '../../map/MapController';
import { useMapController } from '../../map/controllerStore';
import { MapFrame } from './MapFrame';
import { MapPopover } from './MapPopover';
import { useMapSync } from './useMapSync';
import { OverlayData } from './OverlayData';

/** Creates the OpenLayers map once and keeps it alive for the whole session, also behind the 3D view. */
export function MapCanvas({ hidden }: { hidden: boolean }) {
  const { t } = useI18n();
  const target = useRef<HTMLDivElement>(null);
  const controller = useMapController((s) => s.controller);

  useEffect(() => {
    if (!target.current) return;
    const created = new MapController(target.current, {
      onPick: (at) => useMapController.setState({ popover: { at, kind: 'pick' } }),
      onNeighbour: (parcel, at) => useMapController.setState({ popover: { at, kind: 'neighbour', parcel } }),
      onPlot: selectPlot,
      onProfile: (line) => useStore.setState({ profileLine: line, tool: null }),
    });
    useMapController.setState({ controller: created });
    return () => {
      useMapController.setState({ controller: null, popover: null });
      created.dispose();
    };
  }, []);

  return (
    <div className="map-stage" hidden={hidden}>
      <div ref={target} className="map-canvas" tabIndex={0} role="application" aria-label={t('map.label')} />
      <MapFrame />
      {controller && <MapSync controller={controller} />}
    </div>
  );
}

function MapSync({ controller }: { controller: MapController }) {
  useMapSync(controller);
  return (
    <>
      <OverlayData controller={controller} />
      <MapPopover controller={controller} />
    </>
  );
}
