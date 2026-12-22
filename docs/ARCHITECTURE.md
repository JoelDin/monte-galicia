# Architecture

Monte is a static web page. It has no backend: the browser asks the public services directly and does every
calculation. The desktop app is the same page inside Electron.

For the reasons behind the choices see [DECISIONS.md](DECISIONS.md); for the exact functions each module offers,
[CONTRACTS.md](CONTRACTS.md); for the services, [DATA_SOURCES.md](DATA_SOURCES.md).

- [Modules](#modules)
- [Data flow](#data-flow)
- [Coordinates](#coordinates)
- [Requests, cache and offline use](#requests-cache-and-offline-use)
- [State](#state)
- [Terrain](#terrain)
- [LiDAR](#lidar)
- [3D engine](#3d-engine)
- [Lists, Excel and images](#lists-excel-and-images)
- [Desktop app](#desktop-app)
- [Tests](#tests)
- [Adding a map layer](#adding-a-map-layer)

## Modules

TypeScript, React and Vite. OpenLayers draws the map, three.js the relief, zustand holds the state.

| Folder         | What it does                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| `src/domain`   | Shared types, the table of sources and the error classes. Depends on nothing else                          |
| `src/lib`      | Coordinate systems, geometry, cadastral references, HTTP with cache                                        |
| `src/services` | One client per kind of data: `catastro`, `context` (SIGPAC, protected areas, fires…), `terrain`, `ferrado` |
| `src/access`   | Nearest access by road, links to Google Maps, QR code, GPX, KML and GeoJSON                                |
| `src/lidar`    | Reading of LAS, LAZ and ZIP files in a worker, tile index, vegetation figures                              |
| `src/scene`    | The 3D engine. Knows nothing about React                                                                   |
| `src/map`      | The 2D map: base maps, overlays, tools, graticule                                                          |
| `src/import`   | Reading of lists in Excel, CSV and TXT                                                                     |
| `src/export`   | Collection of the data of many plots, Excel workbook, composition of images                                |
| `src/app`      | State, address bar, saved list, shared requests, GPS, service worker                                       |
| `src/ui`       | React components                                                                                           |
| `src/i18n`     | Texts in Galician, Spanish and English, and number formats                                                 |
| `electron`     | Desktop wrapper                                                                                            |

Modules exchange only the types in `src/domain/types.ts`.

## Data flow

```mermaid
flowchart TD
  I["Reference, polygon and parcel,<br>tap, link or file"] --> P["fetchParcel<br>official geometry"]
  P --> Z["store: plots"]
  Z --> R["resources<br>one shared load per key"]
  R --> C["services/catastro<br>attributes, buildings"]
  R --> X["services/context"]
  R --> T["services/terrain"]
  R --> A["access"]
  C & X & T & A --> H["lib/http<br>queue, retries, cache"]
  R --> UI["Panel, map, 3D, list"]
  Z --> E["export/collect"] --> C & X & T & A
  E --> F["Excel"]
```

Each value travels as a `Sourced<T>`: the value, its source, the date of the data and a status.

| Status    | Meaning                             | What the user sees               |
| --------- | ----------------------------------- | -------------------------------- |
| `ok`      | The source answered                 | The value, with source and date  |
| `missing` | The source answered and has no data | "Not available"                  |
| `error`   | The service failed                  | The reason and a button to retry |

`estimate` marks values that come from a model, and `stale` an expired copy used because the service failed. A missing
value is never replaced with a guess.

Panel sections load on their own. If one service is down, the others still show their data.

## Coordinates

All geometry is in **EPSG:25829** (ETRS89 / UTM 29N), in metres. Areas, distances and slopes are never calculated in
degrees or in Web Mercator. The map itself uses that projection, with the tile matrix that the IGN publishes for it.

Longitude and latitude (type `LonLat`) appear only at the edges: GPS, links, GPX, KML, GeoJSON and the coordinates
shown. `src/lib/crs.ts` does the conversions with proj4.

The IGN terrain model comes in EPSG:25830 and is resampled bilinearly. LiDAR files in zone 30 are converted when read.

## Requests, cache and offline use

Every data request goes through `src/lib/http.ts`:

- four requests at a time per host at most, and equal requests share one download;
- 20 seconds per attempt by default, and one retry after a delay;
- `validate` checks the body before it is stored, because several services answer HTTP 200 with an error inside;
- answers are kept in IndexedDB (`monte-http`) for 7 days by default, and up to 90 for data that rarely changes;
- if the service fails, an expired copy is used and marked as `stale`. A "not found" answer is final: it is not retried
  and no old copy is shown.

The service worker, generated by `vite-plugin-pwa`, keeps the page itself, the map tiles already seen (IGN orthophoto and
OpenStreetMap, 1,500 tiles or 30 days) and the communal forests already used. Overlays and base maps served by WMS are
not kept. It is off in development and in the desktop app.

Offline you therefore have the page, the plots already opened and the parts of the orthophoto already seen.

## State

- `src/app/store.ts`: what is on screen (plots, active plot, view, layers, tool, GPS).
- `src/app/list.ts`: the saved list, with names, notes and own columns, in `localStorage`.
- `src/app/resources.ts`: asynchronous values by key. Components that ask for the same key share one load, which is
  cancelled when nobody needs it.
- `src/app/url.ts`: the address bar, `?rc=REF1,REF2&v=2d|3d|list&l=gl|es|en`. Lists of more than 40 plots are left out
  of it.

Opening a link never changes the saved list. The page offers to add its plots.

## Terrain

`src/services/terrain` loads a grid that covers the plot plus a margin of 35 % (140 to 700 m), with 1.2 million cells at
most. The panel and the 3D view share it. It uses the Xunta 2 m model, and the IGN 5 m one when the first fails or has
data in less than half of the area.

Slope and aspect use Horn's method on the cells inside the plot. Small plots are sampled more finely, so that their
outline is well represented.

## LiDAR

`importLidar` starts a worker for each import, so the page never freezes:

1. **Open.** LAS or LAZ, directly or inside a ZIP. The file is read in pieces, not loaded whole into memory. LAZ is
   decompressed with laz-perf (WebAssembly).
2. **Check.** The coordinate system must be ETRS89 / UTM 29 or 30, and files that do not touch
   the plot are skipped.
3. **Clip.** Points inside the plot or within 25 m of it are kept.
4. **Thin.** Above 3 million points, the cloud is thinned evenly.
5. **Heights.** A ground surface is built from the points classified as ground. Where there are none nearby, the terrain
   model is used. Each point gets its height above that surface.

The result goes back to the page as typed arrays, without copying. A GeoTIFF terrain model takes another path
(`src/services/terrain/file.ts`) and replaces the loaded grid.

## 3D engine

`src/scene/MonteScene.ts` is a class with no dependency on React; `src/ui/scene` connects it to the state. three.js is
only downloaded when the 3D view is opened. It needs WebGL 2.

- World axes: x east, y up, z south, in metres from a local origin. That keeps the precision of 32-bit floats.
- The mesh keeps full resolution inside the plot and drops grid lines outside it when there are too many vertices.
- The orthophoto is requested for the same area and laid over the mesh, up to 4,096 pixels per side, or 2,048 on phones.
- The boundary follows the terrain. Where a hill hides it, it shows through faintly.
- Exaggeration only changes the vertical scale of the scene. It starts at 1.0 and the interface always shows it.
- A frame is drawn only when something changes. Heavy clouds draw fewer points while the camera moves.
- Modes: orbit, walk at eye level, and flyover.

Plots spread over more than 8 km do not share one terrain. The app asks to choose one.

## Lists, Excel and images

**Import** (`src/import`). The type of the file is found by its content. In tables, the column of references is found by
its values, not by its title. Without one, municipality, polygon and parcel are resolved through the Catastro. A mistyped
reference is only corrected when other data of the row proves it, and the correction is shown. The other columns are kept
as own data.

**Excel** (`collect.ts`, `workbook.ts`, `xlsx.ts`). `collectReports` gathers the data of two plots at a time. A failed
service leaves its cells marked, and the export goes on. The workbook has a hidden marker sheet, so that Monte recognises
its own files when they are imported again. Own columns are read back; official data is requested again.

**Images** (`image*.ts`). `imageLayout.ts` decides the frames, `imageRaster.ts` requests the background at the size
needed, and `image.ts` draws everything on a canvas, with scale, north and credits.

## Desktop app

`electron/` serves `dist/` through its own scheme, `app://monte/`, so that storage and workers behave as on the web.

- The page runs sandboxed, with context isolation and without Node.
- The content security policy in `electron/policy.mjs` only allows the hosts of the public services.
- Links open in the system browser. Only location, clipboard and keep-awake permissions are granted.
- The network location service of Chromium is blocked, so nearby Wi-Fi networks are not sent to Google. A computer
  usually has no position.
- 3D falls back to software rendering when there is no usable graphics driver.

`electron-builder.yml` defines the packages. `.github/workflows/release.yml` builds them when a tag `v*` that matches the
version in `package.json` is pushed. `pages.yml` publishes the web version.

## Tests

| Command                                     | What it checks                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `npm test`                                  | Unit tests in `tests/unit`, with recorded answers in `tests/fixtures`. No network                |
| `npm run test:live`                         | `tests/live`, against the real services. It can fail because one of them is down                 |
| `npm run test:e2e`                          | `tests/e2e`, the production build in Chromium with recorded answers. Needs `npm run build` first |
| `node --test tests/desktop/policy.test.mjs` | The rules of the desktop app. Fails if the web code uses a host that the policy does not allow   |
| `node tests/desktop/smoke.mjs <executable>` | A packaged app, from outside                                                                     |

`npm run lint` and `npm run typecheck` run without a network too. With `?debug` in the address, the page exposes
`window.__monte` (store, map and scene) for browser tests.

## Adding a map layer

1. Add the id to `OVERLAY_IDS` in `src/app/store.ts`. TypeScript then points at most of the places that are missing.
2. If the source is new, add it to `SourceId` in `src/domain/types.ts` and to `SOURCES` in `src/domain/sources.ts`, with
   its real licence and credit.
3. In `src/map/overlayLayers.ts`, link the layer with its source in `OVERLAY_SOURCES`. If it is a WMS, add it to
   `RasterOverlayId` and `WMS`, and it is done.
4. If it is a vector layer, write the client in `src/services/context`, returning `Sourced<ContextItem[]>`; add its kind to
   `CONTEXT_KINDS` and `contextRequest` in `src/app/requests.ts`; and draw it in `src/ui/map/OverlayData.tsx`.
5. Add the texts `overlay.*` and `source.*` in the three languages in `src/i18n`.
6. If the host is new, add it to `SERVICE_HOSTS` in `electron/policy.mjs`.
7. If it should appear in the Excel file, add it to `src/export/collect.ts` and `workbook.ts`.
8. Add a unit test with a small recorded answer, a live test, and a section in [DATA_SOURCES.md](DATA_SOURCES.md).
