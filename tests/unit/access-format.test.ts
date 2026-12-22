import { describe, expect, it } from 'vitest';
import {
  compassPoint,
  directionsUrl,
  formatDecimal,
  formatDms,
  formatUtm,
  gridConvergence,
  placeUrl,
  qrSvg,
  trueBearing,
  utmParts,
} from '../../src/access';
import { degreesToDms } from '../../src/access/format';
import type { XY } from '../../src/domain/types';

const XOVE: XY = [617000, 4837000];

// Expected values computed with pyproj 3 (PROJ).
describe('coordinate formats', () => {
  it('writes latitude first with six decimals', () => {
    expect(formatDecimal(XOVE)).toBe('43.676797, -7.548539');
    expect(formatDecimal([480000.5, 4640000.25])).toBe('41.911697, -9.241155');
  });

  it('writes degrees, minutes and seconds', () => {
    expect(formatDms(XOVE)).toBe('43° 40′ 36.47″ N, 7° 32′ 54.74″ W');
  });

  it('carries rounded seconds into minutes and degrees', () => {
    expect(degreesToDms(43 + 40 / 60 + 59.999 / 3600, 'N', 'S')).toBe('43° 41′ 00.00″ N');
    expect(degreesToDms(-(7 + 59 / 60 + 59.996 / 3600), 'E', 'W')).toBe('8° 00′ 00.00″ W');
    expect(degreesToDms(42 + 5 / 60 + 3.5 / 3600, 'N', 'S')).toBe('42° 05′ 03.50″ N');
  });

  it('writes UTM with two decimals', () => {
    expect(formatUtm([617000.126, 4837000])).toBe('617000.13, 4837000.00');
    expect(utmParts(XOVE)).toMatchObject({ zone: '29T', epsg: 25829, easting: '617000.00' });
  });

  it('names the 16 compass points', () => {
    expect([0, 11.24, 11.26, 45, 90, 180, 247.5, 270, 348.74, 348.76, 360, -90].map(compassPoint)).toEqual([
      'N',
      'N',
      'NNE',
      'NE',
      'E',
      'S',
      'WSW',
      'W',
      'NNW',
      'N',
      'N',
      'W',
    ]);
  });
});

describe('true bearing', () => {
  it.each([
    [[617000, 4837000], 1.00248],
    [[500000, 4700000], 0],
    [[480000.5, 4640000.25], -0.16109],
    [[685000, 4750000], 1.54188],
  ] as [XY, number][])('grid convergence at %j is %f°', (p, expected) => {
    expect(gridConvergence(p)).toBeCloseTo(expected, 3);
  });

  it('adds the convergence to the grid bearing', () => {
    // Grid north in Xove points about one degree east of true north.
    expect(trueBearing(XOVE, [617000, 4837100])).toBeCloseTo(1.0025, 3);
    expect(trueBearing(XOVE, [616900, 4837000])).toBeCloseTo(271.0025, 3);
    expect(trueBearing(XOVE, [616999, 4837100])).toBeCloseTo(0.4296, 3);
  });
});

describe('Google Maps links', () => {
  it('uses latitude,longitude with an encoded comma', () => {
    expect(directionsUrl(XOVE)).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=43.676797%2C-7.548539&travelmode=driving',
    );
    expect(placeUrl(XOVE)).toBe('https://www.google.com/maps/search/?api=1&query=43.676797%2C-7.548539');
  });

  it('decodes to the same pair in the same order', () => {
    const pair = new URL(directionsUrl(XOVE)).searchParams.get('destination')!.split(',').map(Number);
    expect(pair).toEqual([43.676797, -7.548539]);
  });

  it('draws a square QR code with a quiet zone', async () => {
    const svg = new DOMParser().parseFromString(await qrSvg(directionsUrl(XOVE)), 'image/svg+xml');
    const root = svg.documentElement;
    expect(root.nodeName).toBe('svg');
    expect(root.getAttribute('width')).toBe('240');
    const [, , w, h] = root.getAttribute('viewBox')!.split(' ').map(Number);
    expect(w).toBe(h);
    // Two modules of margin on each side: (size - 4) must be a valid QR version (17 + 4n).
    expect((w! - 4 - 17) % 4).toBe(0);
  });
});
