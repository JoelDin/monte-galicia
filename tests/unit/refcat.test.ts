import { describe, expect, it } from 'vitest';
import { controlCharacters, parseRefcat, parseRefcatList, splitRusticRef } from '../../src/lib/refcat';

const FULL = ['27025A041000060000JY', '27025A041000060001KU', '27025A056000020000JS'];

describe('parseRefcat', () => {
  it.each(FULL)('accepts the real reference %s', (ref) => {
    expect(parseRefcat(ref)).toEqual({
      ok: true,
      ref14: ref.slice(0, 14),
      ref20: ref,
      rustic: true,
      input: ref,
    });
  });

  it.each([
    '27025A04100006',
    '27025a04100006',
    ' 27025A 041 00006 ',
    '27025A-041-00006',
    '27.025.A.041.00006',
    '27025A04100006\u200b',
  ])('normalises "%s"', (input) => {
    expect(parseRefcat(input)).toMatchObject({
      ok: true,
      ref14: '27025A04100006',
      ref20: null,
      rustic: true,
    });
  });

  it('accepts urban references', () => {
    // Real parcel next to the coast of Xove.
    expect(parseRefcat('3398077PJ2339N')).toMatchObject({ ok: true, rustic: false });
  });

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['27025A0410000', 'length'],
    ['27025A041000061', 'length'],
    ['27025A0410000600', 'length'],
    ['27025A04100006€', 'characters'],
    ['27025A041000060000JZ', 'control'],
    ['27025A041000070000JY', 'control'],
    ['27025A04100006000AJY', 'format'],
    ['27025A04100006000012', 'format'],
    ['12345678901234', 'format'],
    ['ABCDEFGHIJKLMN', 'format'],
  ])('rejects "%s" as %s', (input, code) => {
    expect(parseRefcat(input)).toEqual({ ok: false, code, input });
  });

  it('computes the control characters', () => {
    for (const ref of FULL) expect(controlCharacters(ref.slice(0, 18))).toBe(ref.slice(18));
  });
});

describe('parseRefcatList', () => {
  const refs = (text: string) => parseRefcatList(text).map((r) => (r.ok ? r.ref14 : r.code));

  it('splits by any separator and removes duplicates', () => {
    const text = '27025A04100006, 27025A05600002;27025A00400386\n27025a04100006  27025A041000060000JY\n\n';
    expect(refs(text)).toEqual(['27025A04100006', '27025A05600002', '27025A00400386']);
  });

  it('separates by spaces without breaking grouped references', () => {
    expect(refs('27025A04100006 27025A05600002')).toEqual(['27025A04100006', '27025A05600002']);
    expect(refs('27025A 041 00006 0000 JY')).toEqual(['27025A04100006']);
    expect(refs('27025A04100006 27025A 056 00002')).toEqual(['27025A04100006', '27025A05600002']);
    expect(refs('27025A041000060000JY 27025A056000020000JS')).toEqual(['27025A04100006', '27025A05600002']);
  });

  it('keeps invalid entries so the user can see them', () => {
    expect(refs('27025A04100006, foo')).toEqual(['27025A04100006', 'length']);
    expect(refs(' \n ')).toEqual([]);
  });
});

describe('splitRusticRef', () => {
  it('splits the parts', () => {
    expect(splitRusticRef('27025A04100006')).toEqual({
      province: '27',
      municipality: '025',
      section: 'A',
      polygon: '041',
      parcel: '00006',
    });
    expect(splitRusticRef('3398077PJ2339N')).toBeNull();
  });
});
