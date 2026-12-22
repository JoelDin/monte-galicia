# Data sources

Every service Monte reads, what it takes from it, under which terms, and what is known to go wrong. The list matches
`src/domain/sources.ts`. Terms and pages were checked on 2026-12-22. **Not found** means that we looked for a published
statement and did not find one; it does not mean that there is no restriction.

All services are public and need no key. The app asks each host for at most four things at a time and caches the
answers (see [ARCHITECTURE.md](ARCHITECTURE.md#requests-cache-and-offline-use)).

- [Summary of licences](#summary-of-licences)
- [Catastro](#catastro)
- [Xunta de Galicia, terrain](#xunta-de-galicia-terrain)
- [Xunta de Galicia, communal forests](#xunta-de-galicia-communal-forests)
- [IGN and CNIG](#ign-and-cnig)
- [LiDAR files](#lidar-files)
- [OpenStreetMap](#openstreetmap)
- [SIGPAC](#sigpac)
- [European Environment Agency](#european-environment-agency)
- [EFFIS](#effis)
- [IGME](#igme)
- [Ferrados](#ferrados)

## Summary of licences

| Source                  | Licence                                                                                                      | Credit                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Catastro                | [Own licence](https://www.catastro.hacienda.gob.es/webinspire/documentos/Licencia_en.pdf)                    | Exact text not found. We use "© Dirección General del Catastro" |
| Xunta, terrain          | [Legal notice](https://mapas.xunta.gal/gl/aviso-legal): reuse citing the source, compatible with CC BY 4.0   | "© Xunta de Galicia"                                            |
| Xunta, communal forests | [Non-commercial use only](https://ovmediorural.xunta.gal/gl/consultas-publicas/montes-vecinais-en-man-comun) | "copyright Xunta de Galicia"                                    |
| IGN and CNIG            | [CC BY 4.0](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf)                           | "PNOA CC-BY 4.0 scne.es" and the equivalent for each product    |
| OpenStreetMap           | [ODbL 1.0](https://www.openstreetmap.org/copyright)                                                          | "© OpenStreetMap contributors"                                  |
| SIGPAC                  | [CC BY 4.0](https://sigpac-hubcloud.es)                                                                      | "© FEGA - SIGPAC"                                               |
| EEA                     | [Free re-use with acknowledgement](https://www.eea.europa.eu/en/legal-notice)                                | "© European Environment Agency"                                 |
| EFFIS                   | [CC BY 4.0](https://forest-fire.emergency.copernicus.eu/about-effis/data-license)                            | "© European Union, Copernicus EMS / EFFIS"                      |
| IGME                    | [Free use with credit](https://info.igme.es/media/Pdfs/LicUsoIGME_GENERICA_EN_2022.pdf)                      | "Source: © NC Geological Survey of Spain (IGME)"                |
| Ferrados                | Not found. Conversion factors quoted as facts                                                                | "Edu.galiza, fonte.es"                                          |

The map, the 3D view and the exported images show the credit of what they draw. The Excel file has a sheet with the
source and date of every group of columns.

## Catastro

Boundary, area, use, crops and buildings of each plot, from the Dirección General del Catastro.

| Id                   | Endpoint                                                         | What we use                                                                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catastro-wfs`       | `https://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx`                 | `GetParcel` stored query: official geometry and area in EPSG:25829. `BBOX` query: neighbouring plots                                                                                                                    |
| `catastro-edificios` | `https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx`                 | `GetBuildingByParcel`: footprints of the buildings                                                                                                                                                                      |
| `catastro-wms`       | `https://ovc.catastro.meh.es/cartografia/INSPIRE/spadgcwms.aspx` | Layer `CP.CadastralParcel`, drawn over the map and the exported images                                                                                                                                                  |
| `catastro-datos`     | `https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/`        | `COVCCallejero.svc/json/Consulta_DNPRC` (data by reference), `ObtenerMunicipios`, `COVCCallejeroCodigos.svc/json/Consulta_DNPPP_Codigos` (by polygon and parcel), `COVCCoordenadas.svc/json/Consulta_RCCOOR` (by point) |

**Date.** The services answer with the current state. The date shown is the one the parcel carries in the WFS.

**Accuracy.** Not found for the parcels as a whole. The licence says that the information gives no legal certainty.

**Terms.** The [licence](https://www.catastro.hacienda.gob.es/webinspire/documentos/Licencia_en.pdf)
([Spanish original](https://www.catastro.hacienda.gob.es/webinspire/documentos/Licencia.pdf)) allows own use, and
publishing products that transform the information, also commercially. It does not allow redistributing the original
information or presenting the result as cadastral cartography. Access may be suspended if use is too intensive, and the
WMS forbids massive downloads and tiled requests. That is why the app asks for one image per view instead of tiles,
and never downloads whole areas.

**Not public.** The owner and the cadastral value are protected data. The app does not request them.

**Known problems**

- Errors arrive with HTTP 200 and an exception in the body. Each answer is validated before it is cached.
- The WFS parameter of the stored query is spelled `STOREDQUERIE_ID`, unlike in the WFS standard.
- The `BBOX` query only accepts small areas. Neighbours are requested in tiles of up to 1 km, nine at most.
- `Consulta_DNPRC` in JSON returns an object when there is one item and a list when there are several.
- The registered and the calculated area differ slightly in some plots. Both are shown.

The non-protected data services are described in
[Webservices_Libres.pdf](https://www.catastro.hacienda.gob.es/ws/Webservices_Libres.pdf), and the INSPIRE ones on
[their page](https://www.catastro.hacienda.gob.es/webinspire/index.html).

## Xunta de Galicia, terrain

From the Instituto de Estudos do Territorio, served at `https://ideg.xunta.gal/servizos/rest/services/`.

| Id                | Service                                             | What we use                                                            | Date      |
| ----------------- | --------------------------------------------------- | ---------------------------------------------------------------------- | --------- |
| `xunta-mdt2`      | `Elevacions/Mdt2_PNOA09_10/ImageServer/exportImage` | Terrain model, 2 m, 32-bit floats: relief, elevation, slope, aspect    | 2009-2010 |
| `xunta-alturas`   | `Elevacions/AlturaObxectos_PNOA09_10/MapServer`     | Height of what stands on the ground, in 9 classes, exported at 1 m     | 2009-2010 |
| `xunta-sombreado` | `Elevacions/Sombreado_Mdt1_PNOA15_16/MapServer`     | Hillshade base map                                                     | 2015-2016 |
| `xunta-lidar`     | `Cendes/Mallas/MapServer/69/query`                  | Index of the LiDAR tiles that cover the plot, with their download link | 2015-2016 |

**Date.** The service is labelled 2009-2010. The IGN
[table of the first coverage](https://pnoa.ign.es/pnoa-lidar/primera-cobertura) dates the flights of eastern Galicia in
September and October 2009, and those of western Galicia between February and April 2011.

**Accuracy.** Not found for the 2 m model. The LiDAR flights it comes from have 0.5 points per m² and a vertical RMSE of
40 cm or better, according to the [IGN specifications](https://pnoa.ign.es/pnoa-lidar/especificaciones-tecnicas). We
compared it with the IGN 5 m model at 4,000 points near Xove: mean difference −0.33 m, standard deviation 1.26 m (see
[DECISIONS.md](DECISIONS.md)).

**Terms.** The [legal notice](https://mapas.xunta.gal/gl/aviso-legal) allows commercial and non-commercial reuse citing
the source, with a licence compatible with CC BY 4.0. The products are described on the
[relief page](https://mapas.xunta.gal/gl/mapas/productos-cartograficos/relevo).

**Limits and known problems**

- `exportImage` gives at most 4,100 pixels per side. Large plots are read at a coarser step, which the app shows.
- When the service fails, or less than half of the area has data, the app uses the IGN 5 m model and says so.
- The height classes include buildings, and only what stood there in 2009-2010. They give an estimate, not an inventory.
- The height map is requested in up to 16 tiles, about 16 km².

## Xunta de Galicia, communal forests

`xunta-mvmc`: outlines of the _montes veciñais en man común_, from the Consellería do Medio Rural. There is no web
service, so the app carries a copy: 3,330 forests in 281 tiles, 7.7 MB, in `public/data/mvmc`. It is made by
`scripts/build-mvmc.py` from the official download, edition of December 2025. See
[public/data/mvmc/README.md](../public/data/mvmc/README.md).

**Terms.** The
[official page](https://ovmediorural.xunta.gal/gl/consultas-publicas/montes-vecinais-en-man-comun) grants the data
**exclusively for non-commercial uses**, with the credit "copyright Xunta de Galicia". It also says that the
cartography may contain errors and never implies ownership. Anyone who reuses this project commercially has to remove
these files.

**Known problems.** The outlines do not follow the cadastral ones exactly. An overlap below 0.5 % of the plot is ignored.

## IGN and CNIG

Instituto Geográfico Nacional and Centro Nacional de Información Geográfica.

| Id                | Endpoint                                                                                                                  | What we use                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `ign-pnoa`        | WMTS `https://www.ign.es/wmts/pnoa-ma`, WMS `https://www.ign.es/wms-inspire/pnoa-ma`                                      | Orthophoto: tiles for the map, single images for the 3D view and the exported images      |
| `ign-mtn`         | WMS `https://www.ign.es/wms-inspire/mapa-raster`                                                                          | Topographic map, layer `mtn_rasterizado`                                                  |
| `ign-mdt5`        | WCS `https://servicios.idee.es/wcs-inspire/mdt`                                                                           | Coverage `Elevacion25830_5`: terrain model, 5 m, used when the Xunta one is not available |
| `ign-mdt5`        | WMS `https://servicios.idee.es/wms-inspire/mdt`                                                                           | Contour lines, layer `EL.ContourLine`                                                     |
| `ign-transportes` | `https://api-features.idee.es/collections/roadlink/items`                                                                 | Roads and tracks near the plot, with their surface, to find the access                    |
| `ign-hidrografia` | `https://api-features.idee.es/collections/watercourselink/items`, WMS `https://servicios.idee.es/wms-inspire/hidrografia` | Watercourses within 100 m of the plot, and the overlay of the map                         |
| `cnig-lidar`      | [Download centre](https://centrodedescargas.cnig.es/CentroDescargas/lidar-tercera-cobertura)                              | Only linked. See [LiDAR files](#lidar-files)                                              |

**Date.** The orthophoto is the "latest" mosaic, which joins flights of different dates. The app does not know the date
of each spot and does not invent one. The services do not state a date for the 5 m model either.

**Accuracy.** Orthophoto: 25 cm pixel, planimetric RMSE of 0.50 m or better, or 0.70 m where the flight was made at
35 cm ([specifications](https://pnoa.ign.es/pnoa-imagen/especificaciones-tecnicas)). 5 m terrain model: vertical RMSE of
50 cm or better for the first LiDAR coverage
([specifications](https://pnoa.ign.es/pnoa-lidar/especificaciones-tecnicas)). Not found for roads and watercourses.

**Terms.** [CC BY 4.0](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf). The credit names the
product, its date and the producers, such as "PNOA CC-BY 4.0 scne.es"; the raster map credits `ign.es`. Works derived
from the data have to say so ("Obra derivada de…").

**Limits and known problems**

- The orthophoto WMS gives at most 4,096 pixels per side.
- The WCS gives heights in whole metres, so slopes calculated from it come in steps. It is requested in EPSG:25830 and
  resampled to EPSG:25829.
- The features API gives 1,000 items per page. The app reads ten pages at most.
- The contour lines come from the topographic database of the IGN, not from the 5 m model, although they share a service.
- The surface attribute of a track is not a check of its condition, and no dataset says whether there is a gate or a
  right of way. Paths are never used as an access.

## LiDAR files

Point clouds are never downloaded by the app. Both download centres ask for a captcha, and the app does not try to get
around it: it names the tiles and links to the official page.

| Coverage                                                                                               | Flown in Galicia                                                 | Density   | Vertical RMSE   | Tile                        |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | --------- | --------------- | --------------------------- |
| Xunta 2015-2016, `xunta-lidar` ([2nd PNOA coverage](https://pnoa.ign.es/pnoa-lidar/segunda-cobertura)) | West, July to September 2015. East, August 2016 to February 2017 | 0.5 pt/m² | 20 cm           | 2 × 2 km, ZIP, about 170 MB |
| CNIG, `cnig-lidar` ([3rd PNOA coverage](https://pnoa.ign.es/pnoa-lidar/tercera-cobertura))             | May 2024 to February 2026                                        | 5 pt/m²   | 10 cm or better | 1 × 1 km, LAZ               |

- The Xunta tiles are classified and coloured. Links have the form `https://descargas.xunta.es/<permalink>`.
- The Galician tiles of the 3rd coverage were published in June 2026 with the initial, automatic classification
  (`NPC01`). Expect mistakes between ground, low vegetation and buildings.
- The app gives the kilometres of the north-west corner of each CNIG tile in UTM zone 29, such as `622-4829`, not the
  complete file name.
- The CNIG also publishes a
  [50 cm terrain model](https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm), provisional
  for Galicia since December 2026, with a vertical RMSE of 15 cm or better. Its GeoTIFF can be imported too.

**Formats read.** LAS and LAZ with point formats 0 to 3 and 6 to 8, ZIP files that contain them, and GeoTIFF terrain
models. ETRS89 / UTM zones 29 and 30. ED50 files are rejected.

**Terms.** Those of the file: CC BY 4.0 for the CNIG, and the legal notice above for the Xunta. In the app an imported
file is `lidar-local`, with the credit of both.

## OpenStreetMap

| Id    | Endpoint                                         | What we use                                          |
| ----- | ------------------------------------------------ | ---------------------------------------------------- |
| `osm` | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | Optional base map                                    |
| `osm` | `https://overpass-api.de/api/interpreter`        | Roads near the plot, only when the IGN service fails |

**Date and accuracy.** Edited continuously by volunteers. No accuracy is published.

**Terms.** [ODbL 1.0](https://www.openstreetmap.org/copyright) for the data. The
[tile policy](https://operations.osmfoundation.org/policies/tiles/) asks for visible attribution and an identifiable
client, and forbids bulk downloads and offline prefetching: only tiles that were actually viewed are kept. The desktop
app identifies itself with its own `User-Agent`. The public Overpass server suggests staying
[below 10,000 requests and 1 GB a day](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html).

## SIGPAC

`sigpac`: agricultural land use, from the FEGA (Ministerio de Agricultura, Pesca y Alimentación).

- `https://sigpac-hubcloud.es/servicioconsultassigpac/query/recinfoparc/{prov}/{mun}/0/0/{pol}/{par}.json`: enclosures
  of the plot, with their use and outline.
- `https://sigpac-hubcloud.es/codigossigpac/cod_uso_sigpac.json`: names of the uses.

**Date.** Current campaign. **Accuracy.** Not found. **Terms.** CC BY 4.0, stated at the foot of the
[service page](https://sigpac-hubcloud.es).

**Known problems.** SIGPAC and the Cadastre are updated separately, so the enclosures may not match the current
boundary, and a recent plot may be missing. The declared use may differ from what grows there.

## European Environment Agency

| Id           | Endpoint                                                                                             | What we use                                 |
| ------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `eea-natura` | `https://bio.discomap.eea.europa.eu/arcgis/rest/services/ProtectedSites/Natura2000Sites/MapServer/2` | Natura 2000 sites that overlap the plot     |
| `eea-cdda`   | `https://bio.discomap.eea.europa.eu/arcgis/rest/services/ProtectedSites/CDDA_Dyna_WM/MapServer/4`    | Nationally designated areas that overlap it |

**Date.** Natura 2000: dataset version of 2024. CDDA: not found in the service. **Accuracy.** Not found.

**Terms.** The [legal notice](https://www.eea.europa.eu/en/legal-notice) allows free re-use, also commercial, with
acknowledgement of the source.

**Known problems.** These are European datasets and may lag behind the official Galician limits. Near the edge of a
protected area, check with the Xunta. An overlap below 0.5 % of the plot is ignored.

## EFFIS

`effis`: burnt areas, from the European Forest Fire Information System of Copernicus. WFS
`https://maps.effis.emergency.copernicus.eu/effis`, layer `ms:modis.ba.poly`.

**Date.** That of each fire. **Terms.**
[CC BY 4.0](https://forest-fire.emergency.copernicus.eu/about-effis/data-license), © European Union.

**Limits.** Perimeters are drawn from satellite images. Older ones come from MODIS, with 250 m pixels, and leave out most
fires below about 30 ha. Since 2018 Sentinel-2 images add smaller ones. The absence of a fire does not prove that the plot
never burned.

## IGME

`igme-geode`: geology under the plot, from the Instituto Geológico y Minero de España. An `identify` request to layer 8 of
`https://mapas.igme.es/gis/rest/services/Cartografia_Geologica/IGME_Geode_50/MapServer`.

**Date.** Not found. **Accuracy.** Scale 1:50,000: enough for the type of rock in the area, not for a boundary between two
rocks inside a small plot.

**Terms.** [Free use](https://info.igme.es/media/Pdfs/LicUsoIGME_GENERICA_EN_2022.pdf), commercial or not, without
altering the meaning and with the credit "Source: © NC Geological Survey of Spain (IGME)"
([conditions page](https://www.igme.es/condiciones-de-uso/)).

## Ferrados

`ferrados`: square metres of a _ferrado_ in each municipality, in `src/data/ferrados.json`. The values come from tables
by Edu.galiza (2002) and [fonte.es](https://fonte.es/A-UTILIDADES/de%20ferrados%20a%20metros%20cadrados.html). In Xove, for
example, a ferrado is 725 m².

**Limits.** The ferrado is a traditional measure and may change from one parish to the next. Six municipalities have no
value in the tables; there the app says so instead of using an average. The original page of Edu.galiza and a licence were
not found.
