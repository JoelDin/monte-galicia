<div align="center">

# Monte

**Type the cadastral reference of a plot of land in Galicia (Spain) and see where it is, how big it is, what surrounds it and how to get there, in 2D and 3D.**

[![CI](https://github.com/JoelDin/monte-galicia/actions/workflows/ci.yml/badge.svg)](https://github.com/JoelDin/monte-galicia/actions/workflows/ci.yml)
![Web · Windows · macOS · Linux](https://img.shields.io/badge/Web%20·%20Windows%20·%20macOS%20·%20Linux-ffd400?labelColor=17362b)
![MIT licence](https://img.shields.io/badge/licence-MIT-4b7f52?labelColor=17362b)

[Galego](README.md) · **English**

<img src="docs/img/vista-3d.webp" alt="Monte Laxamoura, in Xove, in 3D: the orthophoto over the relief, the cadastral boundary in yellow and, on the right, elevation, slope, aspect and the terrain profile" width="860">

</div>

**Open it in your browser**, with nothing to install and no account:

<p align="center">
<a href="https://joeldin.github.io/monte-galicia/?l=en"><img src="https://img.shields.io/badge/▶%20Open%20Monte%20in%20your%20browser-ffd400?style=for-the-badge&labelColor=17362b" alt="Open Monte in your browser" height="46"></a>
</p>

<sub>It works on computers and phones, in Galician, Spanish and English. To try it: <a href="https://joeldin.github.io/monte-galicia/?rc=27025A05600002&v=2d&l=en">Monte Laxamoura, 189 ha</a>.</sub>

**Or install it on your computer**, with a single button:

<p align="center">
<a href="https://joeldin.github.io/monte-galicia/?l=en#instalar"><img src="https://img.shields.io/badge/⬇%20Install%20on%20your%20computer-17362b?style=for-the-badge" alt="Install Monte on your computer" height="46"></a>
</p>

<sub>With Chrome or Edge it installs in one click, with no warnings, and updates itself. Other browsers get the file for their system.<br>
Direct download: <a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-windows-setup.exe">Windows</a> ·
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-windows-portable.exe">Windows portable</a> ·
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-macos-arm64.dmg">Mac with Apple chip</a> ·
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-macos-x64.dmg">Mac with Intel</a> ·
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-linux-x64.deb">Linux .deb</a> ·
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-linux-x64.AppImage">Linux AppImage</a>.<br>
The first time, your system shows a warning about these files because they are not signed with a paid certificate: see <a href="#opening-the-app-for-the-first-time">how to open them</a>.</sub>

## What it does

- **Several plots at once.** Paste one or many references, search by municipality, polygon and parcel, or tap the
  map. Spaces and lowercase are fine, and it tells you when the control letters do not match.
- **Double-click on the map.** Double-click any plot, or double-tap it on a phone, to see its polygon and parcel, its
  area and its use. From the same card you can add it to your list or remove it.
- **2D map.** Orthophoto, topographic map, hillshade or OpenStreetMap. On top of them: the cadastral map,
  neighbouring plots, SIGPAC land use, communal forests, Natura 2000, fires, rivers and contour lines. You can
  measure distances and areas.
- **3D relief.** The orthophoto over the terrain, with the boundary hugging the ground. Orbit, walk or fly over the
  plot. Heights are real unless you exaggerate them, and the scale is always shown. With a LiDAR file you also see
  the trees.
- **Data with its source and date.** Registered and calculated area, hectares and the local _ferrado_, crops,
  buildings, elevation, slope, aspect, vegetation and geology. When something is missing it says "Not available".
- **How to get there.** The nearest point reached by a road or track, the walking distance, the direction and the
  route in Google Maps, with a QR code to send it to your phone. Also the nearest paved access.
- **On the ground.** With the phone's GPS it tells you whether you are inside the plot, how far the boundary is and
  how accurate the position is.
- **Export.** Excel, image, GPX, KML and GeoJSON.

<table>
<tr>
<td width="50%"><img src="docs/img/mapa-2d.webp" alt="2D map of Monte Laxamoura with the orthophoto, the boundary, the central point and the access point"></td>
<td width="50%"><img src="docs/img/lista.webp" alt="My list with five plots in Xove, their areas, ferrados, elevation, slope, crop and access, and the total"></td>
</tr>
<tr>
<td align="center"><b>Map</b>: the official boundary over the orthophoto</td>
<td align="center"><b>My list</b>: every plot, with totals</td>
</tr>
</table>

### My list

The list stays on your device between visits. You can give each plot your own name and notes, sort by any column and
tick only some of them to export.

**Load a list.** Drag the file onto the window or use **Load list**. It accepts:

| File                | What it may contain                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Excel** (`.xlsx`) | A column of references, or municipality, polygon and parcel columns. Also an Excel file exported by Monte. |
| **CSV**             | The same, separated by semicolons, commas, tabs or vertical bars.                                          |
| **TXT**             | Loose references. The text before each one becomes its name, and the text after it, the notes.             |

For example, this TXT loads two plots, the first one with a name:

```text
Monte Laxamoura: 27025A05600002
27 025 A 075 00172
```

Before saving anything, Monte shows what it found, the rows with problems and the references it corrected. Your own
columns are kept and come out again in the Excel file. Official data in the file is not reused: it is requested again
from the services. Old `.xls` and `.ods` files have to be saved as `.xlsx` first.

**Export to Excel.** The workbook has sheets for plots, crops, SIGPAC, buildings, vertices, and sources and notices.
Numbers are numbers and totals are formulas.

**Create image.** You choose the plots, all together or one frame per plot, the background, the labels, the area
table, the title, the size (square, landscape, portrait, A4 or A3) and the format, PNG or JPEG.

<div align="center">
<img src="docs/img/imaxe-exportada.webp" alt="Image created with Monte: four plots in Xove, each one in its own frame with scale and north, and the table of areas" width="860">

<sub>An image exactly as the app saves it.</sub>
</div>

### On the phone

<div align="center">
<img src="docs/img/mobil-mapa.webp" alt="Monte on a phone: the map and, below it, the data of the plot" width="270">
&nbsp;&nbsp;
<img src="docs/img/mobil-acceso.webp" alt="Monte on a phone: the section on how to get there, with the button to go with Google Maps" width="270">
</div>

Open it before leaving home: the app and the data of the plots you have already looked at stay available without
coverage, and so do the parts of the orthophoto that were loaded. You can add it to the home screen from the browser
menu.

## Finding the cadastral reference

It is the 20-character code that the Spanish Cadastre gives to each property (_referencia catastral_). The first 14
identify the plot, and Monte only needs those, such as `27025A05600002`. You can find it:

- on the property tax bill (IBI), in the deeds or on a cadastral certificate;
- on the [map of the Cadastre's electronic office](https://www1.sedecatastro.gob.es/Cartografia/mapa.aspx?buscar=S);
- in Monte itself, by polygon and parcel or by tapping the map.

## Seeing the trees: importing LiDAR

Without LiDAR files the 3D view shows the bare ground. The official point clouds are free, but the download centres
ask for a captcha, so you have to download the file yourself.

<img src="docs/img/importar-lidar.webp" alt="The Import LiDAR panel, with the names of the tiles that cover the plot and the download links" width="250" align="right">

1. Open the plot, switch to **3D** and press **No LiDAR loaded: bare ground only**, in the strip at the bottom. You will see the tiles that cover it.
2. Download one:
   - **Xunta, 2015-2016.** Points already classified as ground, vegetation and buildings, in 2 × 2 km tiles of about
     170 MB. The link goes straight to the file.
   - **CNIG, 3rd coverage.** Flown from 2024 to 2026, with 5 points per m², in 1 × 1 km tiles. The link goes
     to the product page. Find the area on its map and choose the file whose name has the numbers of the tile, such as
     `622-4829`: they are the kilometres of its north-west corner in UTM zone 29. For now, the classification of
     Galicia is the initial, automatic one.
3. Drop the file on the window just as you downloaded it. It can be `.laz`, `.las` or `.zip`, and you can drop several
   together.

You can also drop the
[50 cm terrain model of the CNIG](https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm)
as a GeoTIFF (`.tif`), which replaces the 2 m one. Everything is read on your device and nothing is uploaded.

<br clear="right">

## Opening the app for the first time

The app is free and is not signed with a paid certificate, so your system warns you once.

| System                       | File                                                                                                                 | How to open it                                                                                                                                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Windows** 10 and 11        | `Monte-windows-setup.exe`                                                                                            | It installs for your user only, with no administrator password. If you see "Windows protected your PC", press **More info** and then **Run anyway**.                                            |
| **Windows**, no installation | `Monte-windows-portable.exe`                                                                                         | It opens directly, also from a USB stick. The warning is the same.                                                                                                                              |
| **macOS**                    | `Monte-macos-arm64.dmg` (M1 or later), `Monte-macos-x64.dmg` (Intel)                                                 | Open the `.dmg` and drag Monte to Applications. Open it and close the warning. Go to **System Settings → Privacy & Security**, scroll down to the notice about Monte and press **Open Anyway**. |
| **Ubuntu, Debian, Mint**     | `Monte-linux-x64.deb`                                                                                                | With your software installer, or `sudo apt install ./Monte-linux-x64.deb`.                                                                                                                      |
| **Other Linux**              | `Monte-linux-x64.AppImage`                                                                                           | `chmod +x Monte-linux-x64.AppImage` and double-click.                                                                                                                                           |
| **Other Linux**, no AppImage | [`Monte-linux-x64.tar.gz`](https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-linux-x64.tar.gz) | Unpack it and run `monte-galicia`.                                                                                                                                                              |

To update, download the new version and install it on top. All of them are on the
[Releases](https://github.com/JoelDin/monte-galicia/releases) page, with `SHA256SUMS` to check the downloads.

## Accuracy and legal limits

- **This is not a boundary survey.** The boundary drawn is the one of the Cadastre, which may differ from the real one.
  A phone's GPS is several metres off, and more under trees. A legally valid boundary needs a professional surveyor.
- **A track on the map proves no right of way**, nor that it is open or in good condition. The walking distance is
  measured in a straight line.
- **The registered and the calculated area may differ.** The first one is published by the Cadastre; the second one
  comes from measuring its official drawing.
- **The relief dates from 2009-2010**, with one value every 2 m. If that source fails, the 5 m model of the IGN is used,
  which gives heights in whole metres. Later earthworks do not show.
- **Vegetation is an estimate.** Without an imported LiDAR file it comes from the heights of 2009-2010, which also
  count buildings. Trees may have been felled since.
- **The owner and the cadastral value are not public.** Only the owner can see them, by signing in at the
  [electronic office of the Cadastre](https://www1.sedecatastro.gob.es/). Monte neither requests nor shows them.

## Privacy

Monte has no server of its own, no accounts and no usage statistics. The references and coordinates you look up go
straight from your device to the official services that provide the data. Google only receives a point when you press a
Google Maps link.

The list, the names, the notes and the columns of your files stay on the device. If you clear the browser's data they
are lost: save an Excel file now and then, which can be loaded again. Your columns and notes go into the Excel files you
export, but not into the page link, the image, GPX, KML or GeoJSON. The names you give to the plots do appear in those
files.

## How it works

```mermaid
flowchart LR
  U["Reference, list or point on the map"] --> A
  subgraph D["Your device"]
    A["Monte<br>browser or desktop app"] --> M["2D map<br>OpenLayers"]
    A --> S["3D relief<br>three.js"]
    A --> X["Excel, image,<br>GPX, KML, GeoJSON"]
    A <--> C[("List and copy<br>of the data")]
    L["LiDAR file"] --> W["Background<br>reader"] --> S
  end
  A <--> K["Public services<br>Catastro, IGN, Xunta, SIGPAC,<br>IGME, EEA, EFFIS, OpenStreetMap"]
```

Every calculation is made in ETRS89 / UTM 29N (EPSG:25829), the official system in Galicia. The details are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and the reasons behind each decision in
[docs/DECISIONS.md](docs/DECISIONS.md).

## Data sources

| Data                                  | Source                                         | Date of the data                  |
| ------------------------------------- | ---------------------------------------------- | --------------------------------- |
| Boundary, area, crops and buildings   | Dirección General del Catastro                 | the current one of each plot      |
| Relief                                | Xunta de Galicia, 2 m; as a fallback, IGN, 5 m | 2009-2010; not stated for the IGN |
| Height of the vegetation              | Xunta de Galicia; or the LiDAR file you import | 2009-2010; the one of the file    |
| Orthophoto and topographic map        | IGN                                            | the latest published              |
| Hillshade                             | Xunta de Galicia                               | 2015-2016                         |
| Roads, tracks and rivers              | IGN; for roads, OpenStreetMap as a fallback    | the latest published              |
| Agricultural land use                 | SIGPAC (FEGA)                                  | current campaign                  |
| Communal forests                      | Xunta de Galicia, Medio Rural                  | December 2025                     |
| Natura 2000 and other protected areas | European Environment Agency                    | Natura: 2024 version              |
| Fires                                 | EFFIS, Copernicus                              | the one of each fire              |
| Geology                               | IGME-CSIC, GEODE map 1:50,000                  | not stated                        |
| _Ferrado_ of each municipality        | Edu.galiza and fonte.es                        | does not change                   |

Endpoints, licences, required credits and known problems are in [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Troubleshooting

- **"The cadastre has no plot with this reference".** Check for a mistyped character: a 0 for an O, or an 8 for a B. If
  the plot changed after a land consolidation or a division, the old reference is no longer valid.
- **Some data says that the service does not respond.** Public services stop now and then. Press **Try again**; the rest
  of the page keeps working.
- **The 3D view does not open.** It needs WebGL 2. Update your browser and turn on hardware acceleration, or try the
  desktop app.
- **The GPS does not work.** Give the browser permission to use your location. It only works on `https` pages. Computers
  may have no position at all: use a phone on the ground.
- **"The file does not cover this plot".** The LiDAR tile belongs to another area. Compare its name with the list.
- **The LiDAR file is too large.** Import it on a computer: a phone may run out of memory.

## Development

With Docker, one command is enough. Then open <http://localhost:8080>:

```bash
git clone https://github.com/JoelDin/monte-galicia
cd monte-galicia
docker compose up
```

If port 8080 is taken: `MONTE_PORT=8090 docker compose up`.

Without Docker you need [Node 22](https://nodejs.org/en/download) or later. The page opens at <http://localhost:5173>:

```bash
npm ci
npm run dev
```

| Command                             | What it is for                                                              |
| ----------------------------------- | --------------------------------------------------------------------------- |
| `npm test`                          | Unit tests, offline                                                         |
| `npm run test:live`                 | Tests against the real official services                                    |
| `npm run build && npm run test:e2e` | Browser tests; the first time, run `npx playwright install chromium` before |
| `npm run lint`                      | ESLint and formatting                                                       |
| `npm run build`                     | Web version in `dist/`, static files only                                   |
| `npm run desktop`                   | Opens the desktop app                                                       |
| `npm run desktop:dist`              | Builds the installers for your system in `release/`, after `npm run build`  |

If you find a bug or a wrong value, open an [issue](https://github.com/JoelDin/monte-galicia/issues). Do not include
references of plots you do not want to make public.

## Licence

The code is under the [MIT](LICENSE) licence. The data is not: each source has its own terms, listed in
[docs/DATA_SOURCES.md](docs/DATA_SOURCES.md). In particular, the files in
[public/data/mvmc](public/data/mvmc/README.md) are copyright Xunta de Galicia and may only be used for non-commercial
purposes and crediting the source. IGN and SIGPAC data are under CC BY 4.0 and must be credited.

Monte is an independent project, not affiliated with the Cadastre, the Xunta or the IGN.
