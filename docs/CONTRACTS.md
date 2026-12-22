# Module contracts

Types live in `src/domain/types.ts`. All geometry is EPSG:25829, `[easting, northing]`, metres.
Every network call goes through `src/lib/http.ts`. Failures are `ServiceError` / `LidarError` (translated by `code`).

## Cadastre and context — `src/services/catastro/`, `src/services/context/`, `src/lib/geometry.ts`, `src/lib/refcat.ts`

```ts
// lib/refcat.ts
parseRefcat(input: string): RefcatResult              // 14 or 20 chars, spaces, dots, dashes, lowercase; checks control letters
parseRefcatList(text: string): RefcatResult[]         // separated by newline, comma, semicolon or spaces; de-duplicated by ref14
splitRusticRef(ref14: string): { province; municipality; section; polygon; parcel } | null
// lib/geometry.ts   (pure, planar, metres)
ringArea, polygonArea, multiPolygonArea, multiPolygonPerimeter, bboxOf(mp): BBox, expandBBox(b, m), mergeBBox(bs)
pointInMultiPolygon(p: XY, mp): boolean
centroidOf(mp): XY; interiorPoint(mp): XY; plotMetrics(mp): PlotMetrics
nearestPointOnSegment(p,a,b): XY; distanceToBoundary(p, mp): { distance; point: XY }   // distance to outline, also from inside
clipShare(plot: MultiPolygon, other: MultiPolygon): number    // share of plot covered by other, 0..1
// services/catastro/index.ts
fetchParcel(ref14, signal?): Promise<Parcel>                  // ServiceError 'not-found' if it does not exist
fetchAttributes(ref14, signal?): Promise<Sourced<ParcelAttributes>>
fetchNeighbours(bbox: BBox, signal?): Promise<Parcel[]>       // respects the ~1 km² WFS limit by tiling, capped
fetchBuildings(plot: MultiPolygon, signal?, ref14?): Promise<Sourced<Building[]>>
findByPolygonParcel(m: Municipality, polygon: string, parcel: string, signal?): Promise<string>   // ref14
findByPoint(p: XY, signal?): Promise<string>                  // ref14
listMunicipalities(provinceCode: '15'|'27'|'32'|'36', signal?): Promise<Municipality[]>
sedeUrl(ref14): string                                        // Sede Electrónica del Catastro page of the parcel
// services/ferrado.ts
ferradoFor(municipality: string | null): FerradoValue | null
// services/context/index.ts   (each returns its own Sourced so one outage does not affect the others)
fetchSigpac(ref14, plot, signal?): Promise<Sourced<ContextItem[]>>
fetchMvmc(plot, signal?, base?)  fetchNatura(plot, signal?)  fetchProtected(plot, signal?)
fetchFires(plot, signal?) fetchGeology(plot, signal?) fetchWater(plot, signal?)     // same return type
```

## Terrain and LiDAR — `src/services/terrain/`, `src/lidar/`

```ts
// services/terrain/index.ts
loadTerrain(bbox: BBox, signal?, opts?: { maxCells?: number }): Promise<TerrainGrid>   // Xunta 2 m, falls back to IGN 5 m
readTerrainFile(file: File, bbox: BBox): Promise<TerrainGrid>       // MDT50cm GeoTIFF/COG downloaded by the user
sampleElevation(g: TerrainGrid, p: XY): number                      // bilinear, NaN outside
terrainMetrics(g: TerrainGrid, plot: MultiPolygon): TerrainMetrics | null
elevationProfile(g: TerrainGrid, line: XY[], step?: number): ProfilePoint[]
longestProfileLine(plot: MultiPolygon): [XY, XY]                    // default profile axis through the plot
loadHeightClasses(bbox: BBox, signal?): Promise<HeightClassGrid>
vegetationFromClasses(g: HeightClassGrid, plot: MultiPolygon): VegetationStats | null
HEIGHT_CLASSES: { from: number; to: number | null; color: string }[]
// lidar/index.ts
findLidarTiles(plot: MultiPolygon, signal?): Promise<LidarTile[]>   // Xunta 2015-16 with permalink + CNIG 3rd coverage names
importLidar(files: File[], plot: MultiPolygon, opts: { buffer?: number; maxPoints?: number; terrain?: TerrainGrid | null;
            signal?: AbortSignal; onProgress?: (fraction: number, file: string) => void }): Promise<PointCloud>
vegetationFromCloud(c: PointCloud, plot: MultiPolygon): VegetationStats | null
```

## 3D scene — `src/scene/`

```ts
class MonteScene {
  constructor(canvas: HTMLCanvasElement, callbacks: { onError(e: unknown): void; onHeading?(deg: number): void; onModeChange?(m): void })
  setTerrain(grid: TerrainGrid, texture: { image: ImageBitmap | HTMLCanvasElement; bbox: BBox } | null): void
  setPlots(plots: { ref14: string; geometry: MultiPolygon; color: string }[], focus?: MultiPolygon): void
  setAccess(a: { point: XY; central: XY } | null): void
  setPointCloud(cloud: PointCloud | null): void
  setCloudStyle(s: { mode: 'class' | 'height' | 'rgb'; visible: boolean; size: number; hiddenClasses: number[] }): void
  setExaggeration(f: number): void
  setMode(m: 'orbit' | 'walk' | 'flyover'): void      // walk: eye height 1.7 m, WASD/arrows + drag, touch joystick API below
  setWalkInput(forward: number, strafe: number): void // -1..1, used by the on-screen joystick
  resetView(): void
  elevationAt(p: XY): number                          // from the rendered terrain, without exaggeration (used by tests)
  boundaryVertices(ref14: string): Float32Array       // world xyz relative to `origin`, without exaggeration (used by tests)
  readonly origin: readonly [number, number, number]
  readonly maxTextureSize: number
  screenshot(): Promise<Blob>
  dispose(): void
}
loadOrthophoto(bbox: BBox, maxSize: number, signal?): Promise<{ image: ImageBitmap; bbox: BBox }>  // scene/ortho.ts
CLASS_COLORS: Record<number, string>; HEIGHT_RAMP: [number, string][]                              // scene/palette.ts
```

## Access — `src/access/`

```ts
fetchRoads(bbox: BBox, signal?): Promise<{ roads: RoadSegment[]; source: 'ign-transportes' | 'osm'; fetchedAt: string }>
computeAccess(plot: MultiPolygon, roads: RoadSegment[]): { nearest: AccessPoint | null; nearestPaved: AccessPoint | null }
findAccess(plot: MultiPolygon, signal?): Promise<Sourced<AccessResult>>      // widens the search radius up to 3 km
formatDecimal(p: XY): string      // "43.676797, -7.548539" (lat, lon: the order Google Maps expects)
formatDms(p: XY): string          // 43° 40′ 36.47″ N, 7° 32′ 54.74″ W
formatUtm(p: XY): string          // "617000.00, 4837000.00" + helper parts
compassPoint(bearing: number): 'N' | 'NNE' | ...  (16 points)
directionsUrl(p: XY): string      // https://www.google.com/maps/dir/?api=1&destination=lat,lon&travelmode=driving
placeUrl(p: XY): string           // https://www.google.com/maps/search/?api=1&query=lat,lon
qrSvg(text: string): Promise<string>
toGpx(d: ExportData): string; toKml(d: ExportData): string; toGeoJson(d: ExportData): string
interface ExportData { plots: { ref14: string; geometry: MultiPolygon; name: string }[]; access: AccessPoint | null; central: XY | null; generatedAt: string; notes?: string; labels?: { access: string; central: string } }
downloadText(name: string, mime: string, text: string): void
```

## Frontend — `src/app/`, `src/ui/`, `src/map/`, `src/i18n/`

Owns the store, 2D map, panels, the React wrapper around `MonteScene`, GPS and all visible text (gl, es, en).
URL state: `?rc=REF1,REF2&v=2d|3d|list&l=gl|es|en` (`rc` is left out above 40 plots; the list itself is stored on the device).

## List, Excel and image — `src/export/`

The plots currently loaded are "a lista": it persists between sessions and each plot can carry the user's own name and
notes (kept only on the device).

```ts
// export/collect.ts : everything known about each plot, without UI. One failing source never stops the rest.
interface PlotReport {
  ref14: string; userName: string | null; notes: string | null;
  parcel: Parcel; metrics: PlotMetrics; ferrado: FerradoValue | null;
  attributes: Sourced<ParcelAttributes>; buildings: Sourced<Building[]>;
  terrain: Sourced<TerrainMetrics>; vegetation: Sourced<VegetationStats>;
  sigpac, mvmc, natura, protectedAreas, fires, geology, water: Sourced<ContextItem[]>;
  access: Sourced<AccessResult>;
}
collectReport(ref14: string, opts?: { userName?, notes?, signal? }): Promise<PlotReport>
collectReports(items: { ref14; userName?; notes? }[], opts: { signal?; onProgress?(done, total, ref14): void }):
  Promise<{ reports: PlotReport[]; failed: { ref14: string; error: unknown }[] }>
// export/xlsx.ts : real .xlsx, numbers as numbers. All visible text comes in `labels` (typed, provided by i18n).
buildWorkbook(reports: PlotReport[], labels: XlsxLabels, opts: { generatedAt: Date }): Promise<Blob>
// export/image.ts : composes a map sheet in a canvas, at the chosen size, from official WMS in EPSG:25829
type ImageBackground = 'ortho' | 'topo' | 'hillshade' | 'plain'
interface ImageOptions {
  layout: 'together' | 'grid';             // one map with all of them / one frame per plot (for plots far apart)
  background: ImageBackground; cadastre: boolean; labels: 'name' | 'ref' | 'none';
  size: { width: number; height: number }; format: 'png' | 'jpeg';
  table: boolean;                          // area table with total under the map
  title: string | null; texts: ImageTexts; // translated
}
renderImage(plots: { ref14; name; geometry; area; color }[], o: ImageOptions, signal?, onProgress?): Promise<Blob>
```

## Desktop — `electron/`

The same web build in Electron, served from a privileged `app://monte/` scheme. `window.monteDesktop` exists only there.

## Import a list from a file — `src/import/index.ts`

```ts
interface ImportedPlot {
  ref14: string; userName: string | null; notes: string | null;
  extra: Record<string, string | number>;   // the user's own columns, kept and exported again
  row: number;                               // where it was in the file, for messages
  warning: { code: 'repaired' | 'control' | 'resolved'; original: string } | null;
}
interface ImportResult {
  plots: ImportedPlot[];                     // de-duplicated by ref14
  rejected: { row: number; text: string; code: RefcatErrorCode | 'not-found' | 'ambiguous' | 'service'; candidates?: string[] }[];
  kind: 'monte-xlsx' | 'xlsx' | 'csv' | 'txt';
}
importList(file: File, opts?: { signal?; onProgress?(done, total) }): Promise<ImportResult>   // throws ImportError:
// 'empty' | 'no-references' | 'too-large' | 'unsupported-format' | 'unreadable' | 'aborted'
```

Excel files exported by Monte come back complete (name, notes, own columns). In any other spreadsheet the reference
column is detected by content, not by its title; if there is none, municipality + polígono + parcela columns are
resolved through the Catastro. Official data is always read again from the services, never trusted from the file.
