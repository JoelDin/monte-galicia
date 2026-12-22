import type { SourceId } from './types';

export interface SourceInfo {
  /** Official name, not translated. */
  name: string;
  owner: string;
  url: string;
  /** Attribution text required by the licence. */
  attribution: string;
  licence: string;
}

const CATASTRO = {
  owner: 'Dirección General del Catastro',
  attribution: '© Dirección General del Catastro',
  licence: 'Condicións de uso da Sede Electrónica do Catastro',
};
const IGN = {
  owner: 'Instituto Geográfico Nacional / CNIG',
  licence: 'CC BY 4.0',
};
const XUNTA = {
  owner: 'Xunta de Galicia, Instituto de Estudos do Territorio',
  attribution: '© Xunta de Galicia',
  licence: 'Reutilización libre con cita da fonte, compatible con CC BY 4.0',
};
const EEA = {
  owner: 'European Environment Agency',
  attribution: '© European Environment Agency',
  licence: 'EEA standard re-use policy',
};

export const SOURCES: Record<SourceId, SourceInfo> = {
  'catastro-wfs': {
    ...CATASTRO,
    name: 'WFS INSPIRE de Parcela Catastral',
    url: 'https://www.catastro.hacienda.gob.es/webinspire/index.html',
  },
  'catastro-datos': {
    ...CATASTRO,
    name: 'Servizos web libres (datos non protexidos)',
    url: 'https://www.catastro.hacienda.gob.es/ws/Webservices_Libres.pdf',
  },
  'catastro-edificios': {
    ...CATASTRO,
    name: 'WFS INSPIRE de Edificios',
    url: 'https://www.catastro.hacienda.gob.es/webinspire/index.html',
  },
  'catastro-wms': {
    ...CATASTRO,
    name: 'WMS INSPIRE de Cartografía Catastral',
    url: 'https://www.catastro.hacienda.gob.es/webinspire/index.html',
  },
  'xunta-mdt2': {
    ...XUNTA,
    name: 'MDT 2 m (LiDAR PNOA 2009-2010)',
    url: 'https://mapas.xunta.gal/gl/mapas/productos-cartograficos/relevo',
  },
  'ign-mdt5': {
    ...IGN,
    name: 'MDT05 (WCS)',
    attribution: 'MDT05 CC-BY 4.0 scne.es',
    url: 'https://servicios.idee.es/wcs-inspire/mdt',
  },
  'ign-curvas': {
    ...IGN,
    name: 'Curvas de nivel (BTN)',
    attribution: 'BTN CC-BY 4.0 ign.es',
    url: 'https://servicios.idee.es/wms-inspire/mdt',
  },
  'xunta-alturas': {
    ...XUNTA,
    name: 'Altura de obxectos (LiDAR PNOA 2009-2010)',
    url: 'https://mapas.xunta.gal/gl/mapas/productos-cartograficos/relevo',
  },
  'xunta-lidar': {
    ...XUNTA,
    name: 'LiDAR 2015-2016 clasificado',
    url: 'https://mapas.xunta.gal/visores/descargas/',
  },
  'cnig-lidar': {
    ...IGN,
    name: 'PNOA-LiDAR 3ª cobertura',
    attribution: 'LiDAR-PNOA CC-BY 4.0 scne.es',
    url: 'https://centrodedescargas.cnig.es/CentroDescargas/lidar-tercera-cobertura',
  },
  'lidar-local': {
    owner: '',
    name: 'Ficheiro LiDAR importado',
    attribution: 'LiDAR-PNOA CC-BY 4.0 scne.es / © Xunta de Galicia',
    licence: 'A da folla importada',
    url: 'https://pnoa.ign.es/pnoa-lidar',
  },
  'ign-pnoa': {
    ...IGN,
    name: 'PNOA máxima actualidade',
    attribution: 'PNOA CC-BY 4.0 scne.es',
    url: 'https://pnoa.ign.es',
  },
  'ign-mtn': {
    ...IGN,
    name: 'Mapa topográfico (MTN ráster)',
    attribution: 'MTN CC-BY 4.0 ign.es',
    url: 'https://www.ign.es/wmts/mapa-raster',
  },
  'xunta-sombreado': {
    ...XUNTA,
    name: 'Sombreado do MDT 1 m (LiDAR PNOA 2015-2016)',
    url: 'https://mapas.xunta.gal/gl/mapas/productos-cartograficos/relevo',
  },
  'ign-transportes': {
    ...IGN,
    name: 'Redes de Transporte (RT)',
    attribution: 'Redes de Transporte CC-BY 4.0 scne.es',
    url: 'https://api-features.idee.es/collections/roadlink',
  },
  'ign-hidrografia': {
    ...IGN,
    name: 'Hidrografía (IGR-HI)',
    attribution: 'Hidrografía CC-BY 4.0 scne.es',
    url: 'https://api-features.idee.es/collections/watercourselink',
  },
  osm: {
    owner: 'OpenStreetMap contributors',
    name: 'OpenStreetMap',
    attribution: '© OpenStreetMap contributors',
    licence: 'ODbL 1.0',
    url: 'https://www.openstreetmap.org/copyright',
  },
  sigpac: {
    owner: 'FEGA, Ministerio de Agricultura, Pesca y Alimentación',
    name: 'SIGPAC (recintos)',
    attribution: '© FEGA - SIGPAC',
    licence: 'CC BY 4.0',
    url: 'https://sigpac-hubcloud.es',
  },
  'xunta-mvmc': {
    owner: 'Xunta de Galicia, Consellería do Medio Rural',
    name: 'Montes veciñais en man común (decembro de 2025)',
    attribution: 'copyright Xunta de Galicia',
    licence: 'Uso exclusivamente non comercial con cita da fonte',
    url: 'https://ovmediorural.xunta.gal/gl/consultas-publicas/montes-vecinais-en-man-comun',
  },
  'eea-natura': {
    ...EEA,
    name: 'Natura 2000',
    url: 'https://www.eea.europa.eu/en/datahub/datahubitem-view/6fc8ad2d-195d-40f4-bdec-576e7d1268e4',
  },
  'eea-cdda': {
    ...EEA,
    name: 'Nationally designated areas (CDDA)',
    url: 'https://www.eea.europa.eu/en/datahub',
  },
  effis: {
    owner: 'European Commission, Copernicus EMS',
    name: 'EFFIS, áreas queimadas',
    attribution: '© European Union, Copernicus EMS / EFFIS',
    licence: 'CC BY 4.0',
    url: 'https://forest-fire.emergency.copernicus.eu',
  },
  'igme-geode': {
    owner: 'Instituto Geológico y Minero de España (IGME-CSIC)',
    name: 'GEODE, xeoloxía continua 1:50.000',
    attribution: 'Source: © NC Geological Survey of Spain (IGME)',
    licence: 'Uso libre con cita da fonte',
    url: 'https://info.igme.es/cartografiadigital/geologica/Geode.aspx',
  },
  ferrados: {
    owner: 'Edu.galiza e fonte.es',
    name: 'Táboas de equivalencia do ferrado por concellos',
    attribution: 'Edu.galiza, fonte.es',
    licence: 'Dato factual citado',
    url: 'https://fonte.es/A-UTILIDADES/de%20ferrados%20a%20metros%20cadrados.html',
  },
  calculo: {
    owner: '',
    name: 'Cálculo propio en EPSG:25829',
    attribution: '',
    licence: '',
    url: '',
  },
};
