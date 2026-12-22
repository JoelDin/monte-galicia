import { describe, expect, it } from 'vitest';
import { SOURCES } from '../../src/domain/sources';
import { translate, type MessageKey } from '../../src/i18n';
import { en } from '../../src/i18n/en';
import { es } from '../../src/i18n/es';
import { gl } from '../../src/i18n/gl';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const keys = Object.keys(gl) as MessageKey[];

describe('dictionaries', () => {
  it.each([
    ['es', es],
    ['en', en],
  ])('%s has the keys and placeholders of the Galician one', (_, dictionary) => {
    expect(Object.keys(dictionary).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect(dictionary[key].trim(), key).not.toBe('');
      expect(placeholders(dictionary[key]), key).toEqual(placeholders(gl[key]));
    }
  });

  it('names every data source', () => {
    for (const id of Object.keys(SOURCES)) expect(gl).toHaveProperty([`source.${id}`]);
  });
});

describe('translate', () => {
  it('fills placeholders', () => {
    expect(translate('gl', 'title.polygonParcel', { polygon: 56, parcel: 2 })).toBe('Polígono 56, parcela 2');
    expect(translate('en', 'title.plots', { n: 3 })).toBe('3 plots');
  });

  it('leaves unknown placeholders visible instead of printing undefined', () => {
    expect(translate('gl', 'title.plots', {})).toBe('{n} parcelas');
  });
});
