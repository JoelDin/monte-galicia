import { get as getProjection } from 'ol/proj';
import { register } from 'ol/proj/proj4';
import proj4 from 'proj4';
import { EPSG_PLOT, GALICIA_BBOX } from '../lib/crs';

register(proj4);

const projection = getProjection(EPSG_PLOT);
if (!projection) throw new Error(`${EPSG_PLOT} is not registered`);
// Extent of the PNOA tile matrix set. Needed so OpenLayers can reproject OSM tiles.
projection.setExtent([-495_135.76, 3_400_000, 1_200_000, 5_023_068]);

export const plotProjection = projection;
export const viewExtent: number[] = [
  GALICIA_BBOX[0] - 40_000,
  GALICIA_BBOX[1] - 40_000,
  GALICIA_BBOX[2] + 40_000,
  GALICIA_BBOX[3] + 40_000,
];
/** A Mariña, with Xove in the middle. */
export const START_CENTER: [number, number] = [620_000, 4_838_000];
