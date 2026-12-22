import { translate } from '../i18n';
import { formatters } from '../i18n/format';
import { LANGS } from '../i18n/lang';
import { PLOT_COLUMN_KEYS, type PlotColumnKey } from '../export/xlsx';
import { xlsxLabels } from '../ui/export/xlsxLabels';

/** What a column of the file is for; 'official' is data that is always read again from the services. */
export type ColumnRole = 'ref' | 'name' | 'notes' | 'official';

/** "Observacións:" and "OBSERVACIONS" are the same title. */
export const headerKey = (title: string): string =>
  title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9²%]+/g, ' ')
    .trim();

const NAMES = [
  'nome',
  'nombre',
  'name',
  'monte',
  'alias',
  'nome do monte',
  'nombre del monte',
  'denominacion',
];
const MORE_NAMES = [
  'montes',
  'finca',
  'leira',
  'nome da finca',
  'nombre de la finca',
  'descricion',
  'descripcion',
];
const NOTES = [
  'notas',
  'nota',
  'notes',
  'observacions',
  'observaciones',
  'comentarios',
  'comentario',
  'comments',
];

export const LOCATION_HEADERS = {
  municipality: [
    'concello',
    'municipio',
    'municipality',
    'ayuntamiento',
    'termino municipal',
    'termo municipal',
  ],
  province: ['provincia', 'provicia', 'province'],
  polygon: [
    'poligono',
    'polygon',
    'pol',
    'polig',
    'n poligono',
    'num poligono',
    'numero poligono',
    'numero de poligono',
  ],
  parcel: [
    'parcela',
    'parcel',
    'parc',
    'plot',
    'n parcela',
    'num parcela',
    'numero parcela',
    'numero de parcela',
  ],
} as const;
export type LocationField = keyof typeof LOCATION_HEADERS;

/** Words that open a total row, which is never a plot. */
export const isTotal = (text: string): boolean =>
  /^(?:sub ?)?tota(?:l|ls|is|les)\b|^suma?\b/.test(headerKey(text));

/** Preference of a title as the name of the plot, 0 if it is not one. */
export function nameRank(title: string): number {
  const key = headerKey(title);
  const i = [...NAMES, ...MORE_NAMES].indexOf(key);
  return i < 0 ? 0 : 100 - i;
}
export const isNotes = (title: string): boolean => NOTES.includes(headerKey(title));

export const roleOfKey = (key: PlotColumnKey): ColumnRole =>
  key === 'ref' || key === 'name' || key === 'notes' ? key : 'official';

/** How the main sheet of our own workbook is recognised. */
export interface OwnTitles {
  /** By title, except those of the user. */
  roles: Map<string, ColumnRole>;
  /** Titles over the columns of the user, which may be called like ours ("Ferrados"). */
  groups: Set<string>;
}

let known: OwnTitles | null = null;

/** Titles of the columns this application writes, in its three languages. */
export function ownTitles(): OwnTitles {
  if (known) return known;
  known = { roles: new Map(), groups: new Set() };
  for (const lang of LANGS) {
    const { columns, groups } = xlsxLabels((key, params) => translate(lang, key, params), formatters(lang));
    for (const key of PLOT_COLUMN_KEYS) known.roles.set(headerKey(columns[key]), roleOfKey(key));
    known.groups.add(headerKey(groups.own));
  }
  return known;
}
