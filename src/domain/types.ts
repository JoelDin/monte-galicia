/**
 * Shared contracts. Every module talks to the others only through these types.
 *
 * RULE: all geometry is EPSG:25829 (ETRS89 / UTM 29N) in metres, [easting, northing],
 * unless a name explicitly says otherwise (LonLat = WGS84 degrees, [longitude, latitude]).
 * Areas, distances and slopes are never computed in degrees or Web Mercator.
 */

export type XY = readonly [easting: number, northing: number];
export type LonLat = readonly [longitude: number, latitude: number];
/** Closed ring: first point equals last point. */
export type Ring = XY[];
/** First ring is the exterior, the rest are holes. */
export type PolygonRings = Ring[];
export type MultiPolygon = PolygonRings[];
/** [minX, minY, maxX, maxY] in EPSG:25829. */
export type BBox = readonly [number, number, number, number];

/** Keys of SOURCES in domain/sources.ts. */
export type SourceId =
  | 'catastro-wfs'
  | 'catastro-datos'
  | 'catastro-edificios'
  | 'catastro-wms'
  | 'xunta-mdt2'
  | 'ign-mdt5'
  | 'ign-curvas'
  | 'xunta-alturas'
  | 'xunta-lidar'
  | 'cnig-lidar'
  | 'lidar-local'
  | 'ign-pnoa'
  | 'ign-mtn'
  | 'xunta-sombreado'
  | 'ign-transportes'
  | 'ign-hidrografia'
  | 'osm'
  | 'sigpac'
  | 'xunta-mvmc'
  | 'eea-natura'
  | 'eea-cdda'
  | 'effis'
  | 'igme-geode'
  | 'ferrados'
  | 'calculo';

/**
 * A value plus its provenance. `value === null` must be rendered as "Non dispoñible"
 * (status 'missing': the source answered and has no data) or as a retryable service error
 * (status 'error'). Never replace a missing value with a guess.
 */
export interface Sourced<T> {
  value: T | null;
  source: SourceId;
  /** ISO date (YYYY, YYYY-MM or YYYY-MM-DD) or period ("2009/2010") of the DATA; null if unknown. */
  date: string | null;
  /** ISO timestamp at which it was fetched. */
  fetchedAt?: string;
  status: 'ok' | 'missing' | 'error';
  /** Why it failed, when status is 'error'. */
  error?: ServiceErrorCode;
  /** True for model-based values that must be labelled as estimates. */
  estimate?: boolean;
  /** True when served from cache because the service failed. */
  stale?: boolean;
}

/* ---------- Cadastre ---------- */

export type RefcatErrorCode = 'empty' | 'length' | 'characters' | 'control' | 'format';
export type RefcatResult =
  | { ok: true; ref14: string; ref20: string | null; rustic: boolean; input: string }
  | { ok: false; code: RefcatErrorCode; input: string };

export interface Parcel {
  ref14: string;
  geometry: MultiPolygon;
  /** Registered area, m²: WFS areaValue, or the attribute service for multi-part parcels. */
  officialArea: number | null;
  /** Present when the area does not come from the WFS. */
  areaSource?: 'catastro-datos';
  /** beginLifespanVersion, ISO date. */
  validFrom: string | null;
  referencePoint: XY | null;
  fetchedAt: string;
  stale?: boolean;
}

export interface CropSubplot {
  code: string;
  cropCode: string;
  crop: string;
  /** Intensidad productiva */
  intensity: string | null;
  area: number | null;
}

export interface PropertyUnit {
  ref20: string;
  /** 'RU' rustic, 'UR' urban, 'BI' special */
  class: string | null;
  use: string | null;
  builtArea: number | null;
  year: number | null;
  address: string | null;
}

export interface ParcelAttributes {
  municipality: string | null;
  province: string | null;
  polygon: string | null;
  parcel: string | null;
  placeName: string | null;
  address: string | null;
  class: string | null;
  use: string | null;
  crops: CropSubplot[];
  units: PropertyUnit[];
}

export interface Building {
  id: string;
  geometry: MultiPolygon;
  use: string | null;
  floors: number | null;
  builtArea: number | null;
  year: number | null;
}

export interface Municipality {
  name: string;
  province: string;
  /** Catastro codes, zero padded: "27" + "025". Not always equal to the INE code. */
  provinceCode: string;
  code: string;
}

/* ---------- Geometry results ---------- */

export interface PlotMetrics {
  area: number;
  perimeter: number;
  parts: number;
  holes: number;
  bbox: BBox;
  /** Oriented minimum bounding rectangle. */
  length: number;
  width: number;
  centroid: XY;
  centroidInside: boolean;
  /** Guaranteed inside (centroid if it falls inside, otherwise pole of inaccessibility). */
  centralPoint: XY;
}

export interface FerradoValue {
  municipality: string;
  squareMetres: number;
}

/* ---------- Terrain ---------- */

export interface TerrainGrid {
  /** Centre of the top-left (north-west) cell. */
  x0: number;
  y0: number;
  /** Cell size in metres. Rows go from north to south. */
  cell: number;
  width: number;
  height: number;
  /** Orthometric elevation, metres. NaN = no data. */
  data: Float32Array;
  source: SourceId;
  date: string | null;
  /** Native resolution of the source, metres (the grid may be resampled for very large plots). */
  nativeCell: number;
  stale?: boolean;
}

export type Aspect = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'flat';

export interface TerrainMetrics {
  min: number;
  mean: number;
  max: number;
  /** Percent. */
  slopeMean: number;
  slopeMax: number;
  slopeMeanDegrees: number;
  dominantAspect: Aspect;
  /** Share (0..1) of the plot facing each direction. */
  aspectShares: Record<Aspect, number>;
  /** Fraction (0..1) of plot cells with data. */
  coverage: number;
  /** Distance between the samples used, metres. */
  cell: number;
}

export interface ProfilePoint {
  /** Distance along the line, metres. */
  d: number;
  z: number;
  xy: XY;
}

/** Object heights raster by class (Xunta, from the 2009-10 LiDAR). */
export interface HeightClassGrid {
  x0: number;
  y0: number;
  cell: number;
  width: number;
  height: number;
  /** Index into HEIGHT_CLASSES; 255 = no data. */
  data: Uint8Array;
}

export interface VegetationStats {
  /** Fraction (0..1) of the plot covered by vegetation taller than `threshold` metres. */
  cover: number;
  threshold: number;
  /** Metres; null if the source only has classes. */
  meanHeight: number | null;
  p95Height: number | null;
  maxHeight: number | null;
  /** Share (0..1) of the plot per height class. */
  classes: { from: number; to: number | null; share: number }[];
}

/* ---------- LiDAR ---------- */

export interface LidarTile {
  name: string;
  bbox: BBox;
  source: 'xunta-lidar' | 'cnig-lidar';
  date: string;
  /** Official page where the user downloads the tile (it has a captcha we do not bypass). */
  url: string;
  sizeHint: string | null;
}

export interface PointCloud {
  count: number;
  /** Local origin subtracted from positions so they fit in float32. */
  origin: readonly [number, number, number];
  /** x (east), y (north), z (up), metres, relative to origin. */
  positions: Float32Array;
  /** Height above ground, metres; NaN if unknown. */
  heights: Float32Array;
  /** ASPRS class. */
  classes: Uint8Array;
  /** 0-255 RGB triplets; null if the file has no colour. */
  colors: Uint8Array | null;
  fileNames: string[];
  /** Total points inside the clip area before thinning. */
  totalInClip: number;
  /** Points of each class inside the clip area, before thinning. */
  classCounts?: Uint32Array;
  date: string | null;
  bbox: BBox;
}

export type LidarErrorCode =
  'not-las' | 'unsupported-format' | 'unsupported-crs' | 'outside-plot' | 'corrupt' | 'too-large' | 'aborted';

/* ---------- Access ---------- */

export type RoadKind = 'road' | 'track' | 'path';
export interface RoadSegment {
  id: string;
  line: XY[];
  kind: RoadKind;
  paved: boolean | null;
  name: string | null;
  source: 'ign-transportes' | 'osm';
}

export interface AccessPoint {
  /** Point on the mapped road or track. */
  point: XY;
  /** Nearest point of the plot boundary (equals `point` when the road touches or crosses it). */
  boundaryPoint: XY;
  /** Straight-line distance from the access point to the plot, metres. */
  walkDistance: number;
  /** Degrees clockwise from north, from access point to plot; null when walkDistance is ~0. */
  bearing: number | null;
  road: RoadSegment;
}

export interface AccessResult {
  /** Nearest drivable road or track (paths are never used). */
  nearest: AccessPoint | null;
  /** Nearest paved road, when different from `nearest`. */
  nearestPaved: AccessPoint | null;
  source: SourceId;
  searchedRadius: number;
}

/* ---------- Context layers ---------- */

export interface ContextItem {
  kind: 'mvmc' | 'natura' | 'protected' | 'fire' | 'geology' | 'water' | 'sigpac';
  title: string;
  detail: string | null;
  date: string | null;
  /** Share (0..1) of the plot affected; null if unknown. */
  share: number | null;
  geometry: MultiPolygon | null;
  link?: string;
}

/* ---------- Service errors ---------- */

export type ServiceErrorCode =
  'not-found' | 'timeout' | 'network' | 'http' | 'bad-response' | 'rate-limit' | 'aborted';
