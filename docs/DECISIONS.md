# Decision log

Dates are the day the decision was taken. Every service was tested with real requests before deciding.

## 2026-12-22

1. **Browser-only app, no backend.** Catastro (WFS, WMS, JSON), IGN (WCS, WMS, WMTS, OGC API), Xunta (ArcGIS
   REST), SIGPAC, IGME, EEA and EFFIS all send CORS headers over HTTPS. Without a server the app is free to
   host, private by design (references go only to the official services) and each user consumes their own
   service quota.
2. **OpenLayers with the map view in EPSG:25829** instead of a Web Mercator library. Boundaries, WMS overlays,
   scale bar and measurements share the official coordinate system, so nothing is distorted or resampled.
3. **Terrain: Xunta 2 m DTM (2009-10 LiDAR, float32) first; IGN MDT05 as fallback.** The IGN WCS returns
   16-bit integers (whole metres) on a 5 m grid. Over 4,000 random points near Xove the two models differ by
   -0.33 m on average (standard deviation 1.26 m).
4. **LiDAR tiles are imported by hand.** Both CNIG and the Xunta download centre put a reCAPTCHA before each
   file. We do not bypass it. The app works out which tiles cover the plot, links to their official pages and
   reads the downloaded file locally, in the browser.
5. **The 50 cm DTM of the 3rd coverage** was published for Galicia on 2026-12-15 (version V1, provisional), but
   only through the same captcha-protected centre and with no web service. It can be imported as GeoTIFF.
6. **Vegetation without LiDAR files** uses the Xunta object-height raster (2009-10), which only exposes height
   classes. It is shown as an estimate with its date.
7. **Roads: IGN "Redes de Transporte" (OGC API) first, OpenStreetMap/Overpass as fallback.** The public Overpass
   servers were saturated during testing; the IGN dataset is official and includes tracks and surface type.
8. **Ferrado: 725 m² in Xove**, the same in the two per-municipality tables consulted (Edu.galiza and fonte.es).
   Each value records its source. Municipalities whose sources give several values depending on the parish have
   no value rather than an arbitrary one.
9. **Test plots.** No reference was supplied, so real parcels of Xove are used. `27025A02900001` is a true multi-part
   parcel: the WFS returns one feature per part, all with the same reference, and `areaValue` belongs to a single
   part. For those parcels the registered area is read from the attribute service instead. 24 references in Xove
   are split this way.
10. **Protected areas come from the EEA services** at run time. The Xunta shapefiles have no CORS and restrict
    use to non-commercial purposes.
11. **Web and desktop from the same code.** The web version goes to GitHub Pages; the desktop one wraps the same
    build with Electron for Windows, macOS and Linux and is published on the Releases page. Electron instead of a
    system-webview wrapper because the 3D view and the LiDAR reader need WebGL 2, WASM workers and
    OffscreenCanvas, which WebKitGTK does not support reliably; Electron ships the engine we test with.
12. **Excel with `write-excel-file`**: small, maintained and runs in the browser, so the list never leaves the device.
13. **Images are composed locally** from official WMS maps in EPSG:25829, with scale bar, north arrow and the
    attribution each source requires.
14. **Imported spreadsheets provide references, names, notes and the user's own columns only.** Official data (areas,
    crops, elevations...) is always requested again, so an old file never shows outdated figures as current.
15. **Mistyped references are repaired only with proof.** The control letters narrow the possible corrections, and one is
    accepted only if it also matches the polígono and parcela of the same row. Every repair is shown to the user.
16. **A double click opens the card of a plot instead of zooming.** It is what people try first, and there are already
    buttons, a wheel and pinching to zoom. Far away, where plots cannot be told apart, it still goes closer. The app
    times the clicks itself, up to half a second, because OpenLayers only waits a quarter. Adding or removing from the
    card never moves the map, so that several plots can be chosen one after another.
17. **Installing from the browser is offered first, the downloads second.** The installed page needs no download, shows no
    warning about unsigned programs, keeps the list and updates itself. Browsers that cannot do it get the file for
    their system. The downloaded app keeps its own list, and the dialog says so.
