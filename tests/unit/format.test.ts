import { describe, expect, it } from 'vitest';
import { formatters } from '../../src/i18n/format';

const gl = formatters('gl');
const en = formatters('en');
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('numbers', () => {
  it('uses the decimal comma in Galician, whatever locales the browser has', () => {
    expect(gl.num(1234567.891, 2)).toBe('1.234.567,89');
    expect(gl.num(2609)).toBe('2.609');
    expect(en.num(2609.5, 1)).toBe('2,609.5');
  });

  it('never prints a negative zero', () => {
    expect(plain(gl.percent(-0.000002, 2))).toBe('0,00 %');
    expect(plain(gl.percent(-0.0123, 2))).toBe('-1,23 %');
  });

  it('does not round a small plot down to zero ferrados', () => {
    expect(gl.ferrados(27 / 725)).toBe('0,04');
    expect(gl.ferrados(27.31)).toBe('27,3');
    expect(gl.ferrados(2608.8)).toBe('2.609');
  });

  it('chooses units by size', () => {
    expect(plain(gl.distance(4.04))).toBe('4,0 m');
    expect(plain(gl.distance(787.4))).toBe('787 m');
    expect(plain(gl.distance(2546))).toBe('2,55 km');
    expect(plain(gl.ha(301))).toBe('0,0301 ha');
    expect(plain(gl.ha(1_891_389))).toBe('189,14 ha');
    expect(gl.degrees(11.4)).toBe('11°');
  });

  it('does not round a small share down to zero', () => {
    expect(plain(gl.share(0.002))).toBe('< 1 %');
    expect(plain(gl.share(0))).toBe('0 %');
    expect(plain(gl.share(0.29))).toBe('29 %');
  });
});

describe('dates', () => {
  it('accepts every precision the sources use', () => {
    expect(gl.date('2012')).toBe('2012');
    expect(gl.date('2025-12')).toBe('decembro de 2025');
    expect(gl.date('2011-06-15')).toBe('15 de xuño de 2011');
    expect(gl.date('2009/2010')).toBe('2009–2010');
    expect(gl.date('2026-12-22T23:30:00.000Z')).toBe('22 de decembro de 2026');
    expect(en.date('2011-06-15')).toBe('15 June 2011');
  });

  it('returns unknown text untouched', () => {
    expect(gl.date('s/d')).toBe('s/d');
  });
});
