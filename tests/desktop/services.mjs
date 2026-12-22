// Asks each public service one small question from inside the app, with its real origin and policy.
//   node tests/desktop/services.mjs <executable> [-- extra arguments for the app]
// Not part of a release: these services have outages of their own.
import { _electron } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const B25829 = '625000,4833000,625500,4833500';
const URLS = {
  'catastro WFS':
    'https://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx?service=wfs&version=2&request=getfeature&STOREDQUERIE_ID=GetParcel&srsname=EPSG:25829&refcat=27025A04100006',
  'catastro WMS': `https://ovc.catastro.meh.es/cartografia/INSPIRE/spadgcwms.aspx?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=CP.CadastralParcel&STYLES=&CRS=EPSG:25829&BBOX=${B25829}&WIDTH=64&HEIGHT=64&FORMAT=image/png`,
  'catastro JSON':
    'https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/COVCCallejero.svc/json/Consulta_DNPRC?RefCat=27025A04100006',
  'IGN WMS': `https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:25829&BBOX=${B25829}&WIDTH=64&HEIGHT=64&FORMAT=image/jpeg`,
  'IGN WMTS':
    'https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX=6&TILEROW=23&TILECOL=30',
  'IGN WMS hydrography': `https://servicios.idee.es/wms-inspire/hidrografia?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=HY.PhysicalWaters.Waterbodies&STYLES=&CRS=EPSG:25829&BBOX=${B25829}&WIDTH=64&HEIGHT=64&FORMAT=image/png`,
  'IGN WCS': 'https://servicios.idee.es/wcs-inspire/mdt?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCapabilities',
  'IGN OGC API':
    'https://api-features.idee.es/collections/roadlink/items?f=json&limit=1&bbox=-7.46,43.63,-7.45,43.64',
  'Xunta ArcGIS':
    'https://ideg.xunta.gal/servizos/rest/services/Elevacions/Mdt2_PNOA09_10/ImageServer?f=json',
  SIGPAC: 'https://sigpac-hubcloud.es/servicioconsultassigpac/query/recinfobypoint/25829/625250/4833250.json',
  IGME: 'https://mapas.igme.es/gis/rest/services/Cartografia_Geologica/IGME_Geode_50/MapServer?f=json',
  EEA: 'https://bio.discomap.eea.europa.eu/arcgis/rest/services/ProtectedSites/Natura2000Sites/MapServer?f=json',
  EFFIS: 'https://maps.effis.emergency.copernicus.eu/effis?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities',
  OpenStreetMap: 'https://tile.openstreetmap.org/12/1963/1490.png',
  Overpass: 'https://overpass-api.de/api/interpreter?data=[out:json];out;',
};

const args = process.argv.slice(2);
const split = args.includes('--') ? args.indexOf('--') : args.length;
const profile = mkdtempSync(join(tmpdir(), 'monte-services-'));
const app = await _electron.launch({
  executablePath: resolve(args[0]),
  args: [`--user-data-dir=${profile}`, ...args.slice(split + 1)],
});
const page = await app.firstWindow();
await app.evaluate(({ session }) =>
  session.defaultSession.webRequest.onSendHeaders(
    { urls: ['https://tile.openstreetmap.org/*'] },
    ({ requestHeaders }) => (globalThis.osmAgent = requestHeaders['User-Agent']),
  ),
);
const rows = await page.evaluate(
  (urls) =>
    Promise.all(
      Object.entries(urls).map(async ([name, url]) => {
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout(25_000) });
          const body = await response.arrayBuffer();
          return {
            name,
            status: response.status,
            type: response.headers.get('content-type'),
            bytes: body.byteLength,
          };
        } catch (error) {
          return { name, status: 0, type: String(error), bytes: 0 };
        }
      }),
    ),
  URLS,
);
console.table(rows);
console.log('OpenStreetMap sees:', await app.evaluate(() => globalThis.osmAgent));
await app.close();
rmSync(profile, { recursive: true, force: true });
process.exit(rows.every((row) => row.status === 200) ? 0 : 1);
