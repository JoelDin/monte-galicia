import { describe, expect, it } from 'vitest';
import table from '../../src/data/ferrados.json';
import { ferradoFor, municipalityName } from '../../src/services/ferrado';

describe('ferradoFor', () => {
  it.each([
    ['XOVE', 725],
    ['Cervo', 725],
    ['VIVEIRO', 548],
    ['Lugo', 436],
    ['A CORUÑA', 444],
    ['OURENSE', 639],
    // Both sources disagree with each other here; the press quotes 424 for Dumbría too.
    ['Dumbría', 424],
    // Spellings of the Catastro.
    ['A CANIZA', 437],
    ['ALFOZ DO CASTRODOURO', 714],
    ['CANGAS DE MORRAZO', 472],
    ['CARBALLEDA', 639],
    ['O CASTRO DE CALDELAS', 639],
    ['O PORTO DO SON', 480],
    ['OZA CESURAS', 436],
  ])('%s: %i m²', (name, squareMetres) => {
    expect(ferradoFor(name)?.squareMetres).toBe(squareMetres);
  });

  it.each(['O Vicedo', 'Vicedo (O)', 'VICEDO, O', 'vicedo', '  O VICEDO '])('matches "%s"', (name) => {
    expect(ferradoFor(name)).toEqual({ municipality: 'O Vicedo', squareMetres: 548 });
  });

  it.each([null, '', 'MADRID', 'Marín', 'Curtis', 'A GUARDA', 'CERDEDO COTOBADE'])(
    'never guesses for %s',
    (name) => {
      expect(ferradoFor(name)).toBeNull();
    },
  );

  it('has every municipality, with a source for each value', () => {
    expect(table.municipalities).toHaveLength(317);
    for (const m of table.municipalities) {
      expect(m.sources.length > 0).toBe(m.squareMetres !== null);
    }
  });

  it('restores the official spelling', () => {
    expect(municipalityName('A CANIZA')).toBe('A Cañiza');
    expect(municipalityName('MADRID')).toBe('MADRID');
  });
});
