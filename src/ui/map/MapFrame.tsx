import { useEffect, useRef } from 'react';
import { drawFrame } from '../../map/frame';
import { useMapController } from '../../map/controllerStore';
import { useMapView } from '../../map/viewStore';
import type { BBox } from '../../domain/types';
import { MOBILE, useMediaQuery } from '../common/useMediaQuery';

const WIDE = { top: 22, right: 22, bottom: 22, left: 22 };
const NARROW = { top: 17, right: 0, bottom: 0, left: 17 };

/** Coordinate border of the sheet. It follows the map while it moves. */
export function MapFrame() {
  const ref = useRef<HTMLCanvasElement>(null);
  const controller = useMapController((s) => s.controller);
  const sides = useMediaQuery(MOBILE) ? NARROW : WIDE;

  useEffect(() => {
    if (!controller) return;
    const { map } = controller;
    const draw = () => {
      const size = map.getSize();
      if (!ref.current || !size || size[0] === 0) return;
      const extent = map.getView().calculateExtent(size) as unknown as BBox;
      drawFrame(ref.current, extent, sides);
    };
    map.on('postrender', draw);
    map.updateSize();
    map.render();
    // Canvas text does not wait for web fonts.
    void document.fonts.load("450 10.5px 'Spline Sans Mono Variable'").then(draw, draw);
    return () => map.un('postrender', draw);
  }, [controller, sides]);

  const loading = useMapView((s) => s.loading);
  return (
    <>
      <canvas ref={ref} className="map-frame" aria-hidden="true" />
      <div className={`map-progress ${loading ? 'is-loading' : ''}`} aria-hidden="true" />
    </>
  );
}
