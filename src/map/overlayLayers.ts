import ImageLayer from 'ol/layer/Image';
import ImageWMS from 'ol/source/ImageWMS';
import type { OverlayId } from '../app/store';
import type { SourceId } from '../domain/types';
import { plotProjection } from './projection';

/** Overlays drawn by an official WMS; the rest are vectors for the selected plots. */
export type RasterOverlayId = Extract<OverlayId, 'cadastre' | 'water' | 'contours'>;

const WMS: Record<RasterOverlayId, { url: string; layers: string; zIndex: number; maxResolution: number }> = {
  cadastre: {
    url: 'https://ovc.catastro.meh.es/cartografia/INSPIRE/spadgcwms.aspx',
    layers: 'CP.CadastralParcel',
    zIndex: 30,
    maxResolution: 6,
  },
  water: {
    url: 'https://servicios.idee.es/wms-inspire/hidrografia',
    layers: 'HY.Network,HY.PhysicalWaters.Waterbodies',
    zIndex: 21,
    maxResolution: 60,
  },
  contours: {
    url: 'https://servicios.idee.es/wms-inspire/mdt',
    layers: 'EL.ContourLine',
    zIndex: 20,
    maxResolution: 20,
  },
};

export function isRasterOverlay(id: OverlayId): id is RasterOverlayId {
  return id in WMS;
}

/** Whether an overlay that is switched on is actually drawn at this zoom. */
export function isDrawnAt(id: OverlayId, resolution: number): boolean {
  return !isRasterOverlay(id) || resolution < WMS[id].maxResolution;
}

/** Coarser than this the parcel numbers of the Catastro pile up into a smudge. */
const LABELS_RESOLUTION = 0.9;

export function cadastreStyle(resolution: number): string {
  return resolution > LABELS_RESOLUTION ? 'CP.CadastralParcel.BoundariesOnly' : 'CP.CadastralParcel.Default';
}

/** One image per view instead of tiles: labels are not cut and the services get fewer requests. */
export function createRasterOverlay(id: RasterOverlayId): ImageLayer<ImageWMS> {
  const { url, layers, zIndex, maxResolution } = WMS[id];
  return new ImageLayer({
    className: `ol-layer overlay-${id}`,
    zIndex,
    maxResolution,
    source: new ImageWMS({
      url,
      params: { LAYERS: layers, STYLES: '', FORMAT: 'image/png', TRANSPARENT: 'TRUE', VERSION: '1.3.0' },
      projection: plotProjection,
      ratio: 1.15,
      hidpi: false,
      crossOrigin: 'anonymous',
    }),
  });
}

export const OVERLAY_SOURCES: Record<OverlayId, SourceId> = {
  cadastre: 'catastro-wms',
  neighbours: 'catastro-wfs',
  buildings: 'catastro-edificios',
  sigpac: 'sigpac',
  mvmc: 'xunta-mvmc',
  natura: 'eea-natura',
  protected: 'eea-cdda',
  fire: 'effis',
  water: 'ign-hidrografia',
  contours: 'ign-curvas',
};
