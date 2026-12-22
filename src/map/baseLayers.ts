import TileLayer from 'ol/layer/Tile';
import OSM from 'ol/source/OSM';
import TileArcGISRest from 'ol/source/TileArcGISRest';
import TileWMS from 'ol/source/TileWMS';
import WMTS from 'ol/source/WMTS';
import TileGrid from 'ol/tilegrid/TileGrid';
import WMTSTileGrid from 'ol/tilegrid/WMTS';
import type { BaseId } from '../app/store';
import type { SourceId } from '../domain/types';
import { plotProjection } from './projection';

/** Tile matrix set EPSG:25829 of https://www.ign.es/wmts/pnoa-ma, copied from its capabilities. */
const PNOA_SCALE_0 = 2.795411320714286e8;
const PNOA_ORIGIN_X = -495_135.75545113813;
const PNOA_ORIGINS_Y = [
  23_025_516, 13_006_762, 7_997_385, 5_492_697, 5_492_697, 5_492_697, 5_179_611, 5_023_068, 5_023_068,
  4_983_932, 4_983_932, 4_974_148, 4_969_256, 4_969_256, 4_969_256, 4_968_644, 4_968_339, 4_968_186,
  4_968_186, 4_968_148,
];
/** Metres per pixel of the standard OGC rendering pixel (0.28 mm). */
const OGC_PIXEL = 0.00028;

const pnoaResolutions = PNOA_ORIGINS_Y.map((_, z) => (PNOA_SCALE_0 / 2 ** z) * OGC_PIXEL);

/** 512 px tiles: fewer requests to the dynamic services than the 256 px default. */
const dynamicGrid = new TileGrid({
  origin: [PNOA_ORIGIN_X, 5_023_068],
  resolutions: pnoaResolutions,
  tileSize: 512,
});

const factories: Record<BaseId, () => TileLayer> = {
  ortho: () =>
    new TileLayer({
      source: new WMTS({
        url: 'https://www.ign.es/wmts/pnoa-ma',
        layer: 'OI.OrthoimageCoverage',
        matrixSet: 'EPSG:25829',
        format: 'image/jpeg',
        style: 'default',
        projection: plotProjection,
        crossOrigin: 'anonymous',
        tileGrid: new WMTSTileGrid({
          origins: PNOA_ORIGINS_Y.map((y) => [PNOA_ORIGIN_X, y]),
          resolutions: pnoaResolutions,
          matrixIds: PNOA_ORIGINS_Y.map((_, z) => String(z)),
          tileSize: 256,
        }),
      }),
    }),
  topo: () =>
    new TileLayer({
      source: new TileWMS({
        url: 'https://www.ign.es/wms-inspire/mapa-raster',
        params: { LAYERS: 'mtn_rasterizado', FORMAT: 'image/jpeg', TRANSPARENT: 'FALSE', VERSION: '1.3.0' },
        projection: plotProjection,
        tileGrid: dynamicGrid,
        crossOrigin: 'anonymous',
      }),
    }),
  relief: () =>
    new TileLayer({
      source: new TileArcGISRest({
        url: 'https://ideg.xunta.gal/servizos/rest/services/Elevacions/Sombreado_Mdt1_PNOA15_16/MapServer',
        params: { FORMAT: 'JPG', TRANSPARENT: false },
        projection: plotProjection,
        tileGrid: dynamicGrid,
        crossOrigin: 'anonymous',
      }),
    }),
  osm: () => new TileLayer({ source: new OSM() }),
};

export const BASE_SOURCES: Record<BaseId, SourceId> = {
  ortho: 'ign-pnoa',
  topo: 'ign-mtn',
  relief: 'xunta-sombreado',
  osm: 'osm',
};

export function createBaseLayer(id: BaseId): TileLayer {
  const layer = factories[id]();
  layer.setZIndex(0);
  return layer;
}
