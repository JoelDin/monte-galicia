import { HOLED, MULTIPART, SMALL } from './app';

/**
 * Figures worked out apart from the app, with other tools (shapely, pyproj and rasterio), from the same official
 * answers. They change only if the Catastro or the source models change: see tests/fixtures/e2e/README.md.
 */
export const EXPECTED = {
  [SMALL]: {
    place: 'Sobre Muiño',
    registered: 301,
    area: 300.99,
    perimeter: 80.36,
    vertices: 4,
    corners: [
      [619679.99, 4841574.86],
      [619669.58, 4841576.98],
      [619682.31, 4841605.36],
      [619691.19, 4841601.6],
    ],
    /** Inside the plot. */
    centre: { utm: [619680.64, 4841589.54], lat: 43.717681, lon: -7.514275 },
    /** Nearest point of the nearest mapped road and its distance to the plot. */
    access: { lat: 43.717852, lon: -7.514236, distance: 3.47 },
    elevation: { min: 7.08, mean: 8.92, max: 9.54 },
  },
  [HOLED]: {
    registered: 2526,
    area: 2525.88,
    perimeter: 275.15,
    vertices: 37,
    centre: { utm: [618470.66, 4842490.05], lat: 43.72598, lon: -7.529093 },
    access: { lat: 43.725469, lon: -7.529093, distance: 15.21 },
    elevation: { min: 70.85, mean: 73.71, max: 76.67 },
  },
  [MULTIPART]: {
    /** Sum of its four crop subplots; the drawing service only gives the area of one of the parts. */
    registered: 19_802,
    area: 19_799.65,
    vertices: 287,
  },
} as const;

/** Official equivalence in Xove. */
export const FERRADO = 725;
