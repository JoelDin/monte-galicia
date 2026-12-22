import table from '../data/ferrados.json';
import type { FerradoValue } from '../domain/types';

/** Names the Catastro uses for some municipalities. */
const ALIASES: Record<string, string> = {
  'alfoz do castrodouro': 'alfoz',
  carballeda: 'carballeda de valdeorras',
  'castro de caldelas': 'castro caldelas',
  'cangas de morrazo': 'cangas',
};

/** Same key for "O Vicedo", "Vicedo (O)", "VICEDO, O" and "vicedo", without accents. */
export function municipalityKey(name: string): string {
  const key = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/^(.*?)\s*[,(]\s*(?:o|a|os|as)\)?$/, '$1')
    .replace(/^(?:o|a|os|as)\s+/, '')
    .replace(/[^a-z]+/g, ' ')
    .trim();
  return ALIASES[key] ?? key;
}

const BY_KEY = new Map(table.municipalities.map((m) => [municipalityKey(m.name), m]));

/** Official name, with accents and article, for any spelling. */
export function municipalityName(name: string): string {
  return BY_KEY.get(municipalityKey(name))?.name ?? name;
}

/** Null when the municipality is unknown or has no single reliable value. Never a default. */
export function ferradoFor(municipality: string | null): FerradoValue | null {
  if (!municipality) return null;
  const row = BY_KEY.get(municipalityKey(municipality));
  if (!row || row.squareMetres === null) return null;
  return { municipality: row.name, squareMetres: row.squareMetres };
}
