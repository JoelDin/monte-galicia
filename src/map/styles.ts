import type { FeatureLike } from 'ol/Feature';
import Point from 'ol/geom/Point';
import CircleStyle from 'ol/style/Circle';
import Fill from 'ol/style/Fill';
import RegularShape from 'ol/style/RegularShape';
import Stroke from 'ol/style/Stroke';
import Style from 'ol/style/Style';
import Text from 'ol/style/Text';
import type { OverlayId } from '../app/store';
import type { XY } from '../domain/types';
import { FENTO, FONT_MONO, FONT_SANS, GPS_BLUE, INK, QUEIROGA, TOXO, WHITE } from './palette';

const label = (text: string, options: { font?: string; offsetY?: number; color?: string } = {}) =>
  new Text({
    text,
    font: options.font ?? `600 13px ${FONT_SANS}`,
    offsetY: options.offsetY ?? 0,
    fill: new Fill({ color: options.color ?? INK }),
    stroke: new Stroke({ color: WHITE, width: 4 }),
    overflow: true,
  });

/** Yellow line with a dark casing: readable on the orthophoto and on the topographic map. */
/** Seen from afar, the usual line would hide the shape of the plots. */
const FAR = 9;

export function plotStyle(feature: FeatureLike, resolution: number): Style[] {
  const thin = resolution > FAR ? 0.5 : 1;
  const active = feature.get('active') === true;
  return [
    new Style({ stroke: new Stroke({ color: INK, width: (active ? 7 : 4.5) * thin }), zIndex: 1 }),
    new Style({
      stroke: new Stroke({ color: TOXO, width: (active ? 3.5 : 2) * thin }),
      fill: new Fill({ color: active ? 'rgba(255, 212, 0, 0.08)' : 'rgba(255, 212, 0, 0.02)' }),
      zIndex: 2,
    }),
  ];
}

/** Own layer: labels that would overlap are left out until there is room for them. */
export function plotLabelStyle(feature: FeatureLike): Style | undefined {
  const text = feature.get('label') as string | null;
  if (!text) return undefined;
  return new Style({ geometry: new Point([...(feature.get('labelAt') as XY)]), text: label(text) });
}

/** A plot that the user is looking at but does not have in the list. */
export const previewStyle = [
  new Style({ stroke: new Stroke({ color: INK, width: 5 }) }),
  new Style({
    stroke: new Stroke({ color: TOXO, width: 2.5, lineDash: [8, 6] }),
    fill: new Fill({ color: 'rgba(255, 212, 0, 0.18)' }),
  }),
];

const hairline = (color: string, width: number, fill: string, lineDash?: number[]) =>
  new Style({ stroke: new Stroke({ color, width, lineDash }), fill: new Fill({ color: fill }) });

export const neighbourStyle = [
  hairline('rgba(23, 54, 43, 0.75)', 3, 'rgba(255, 255, 255, 0.01)'),
  hairline(WHITE, 1.25, 'rgba(255, 255, 255, 0.05)'),
];

type VectorOverlayId = Exclude<OverlayId, 'cadastre' | 'neighbours' | 'water' | 'contours'>;

/** Overlays differ by line pattern as well as by colour. */
export const CONTEXT_STYLES: Record<VectorOverlayId, Style[]> = {
  buildings: [hairline('#7A2E1D', 1.5, 'rgba(196, 92, 66, 0.55)')],
  sigpac: [hairline(INK, 3, 'rgba(0,0,0,0)'), hairline('#9FD8C6', 1.5, 'rgba(159, 216, 198, 0.12)', [8, 4])],
  mvmc: [hairline(WHITE, 4, 'rgba(75, 127, 82, 0.22)'), hairline(FENTO, 2, 'rgba(0,0,0,0)', [12, 4, 2, 4])],
  natura: [hairline(WHITE, 4, 'rgba(27, 94, 140, 0.15)'), hairline(GPS_BLUE, 2, 'rgba(0,0,0,0)', [2, 5])],
  protected: [hairline(WHITE, 4, 'rgba(23, 54, 43, 0.15)'), hairline(INK, 2, 'rgba(0,0,0,0)', [10, 6])],
  fire: [hairline(WHITE, 4, 'rgba(154, 42, 30, 0.2)'), hairline('#9A2A1E', 2, 'rgba(0,0,0,0)', [4, 4])],
};

export const accessLineStyle = [
  new Style({ stroke: new Stroke({ color: WHITE, width: 6 }) }),
  new Style({ stroke: new Stroke({ color: QUEIROGA, width: 3, lineDash: [2, 7], lineCap: 'round' }) }),
];

export const accessPointStyle = new Style({
  image: new RegularShape({
    points: 4,
    radius: 11,
    angle: 0,
    fill: new Fill({ color: QUEIROGA }),
    stroke: new Stroke({ color: WHITE, width: 3 }),
  }),
  zIndex: 6,
});

const cross = (color: string, width: number, radius: number) =>
  new Style({
    image: new RegularShape({
      points: 4,
      radius,
      radius2: 0,
      angle: 0,
      stroke: new Stroke({ color, width }),
    }),
    zIndex: 5,
  });
export const centralPointStyle = [cross(WHITE, 5, 9), cross(INK, 2, 8)];

export const profileLineStyle = [
  new Style({ stroke: new Stroke({ color: WHITE, width: 5 }) }),
  new Style({ stroke: new Stroke({ color: INK, width: 2 }) }),
];

export const profileCursorStyle = new Style({
  image: new CircleStyle({
    radius: 7,
    fill: new Fill({ color: WHITE }),
    stroke: new Stroke({ color: INK, width: 4 }),
  }),
  zIndex: 7,
});

export function measureStyle(text: string | null): Style[] {
  return [
    new Style({ stroke: new Stroke({ color: WHITE, width: 5 }) }),
    new Style({
      stroke: new Stroke({ color: INK, width: 2.5, lineDash: [8, 5] }),
      fill: new Fill({ color: 'rgba(255, 255, 255, 0.25)' }),
      image: new CircleStyle({
        radius: 5,
        fill: new Fill({ color: INK }),
        stroke: new Stroke({ color: WHITE, width: 2 }),
      }),
      text: text ? label(text, { font: `500 13px ${FONT_MONO}`, offsetY: -14 }) : undefined,
    }),
  ];
}

export const gpsAccuracyStyle = new Style({
  fill: new Fill({ color: 'rgba(27, 94, 140, 0.16)' }),
  stroke: new Stroke({ color: GPS_BLUE, width: 1.5 }),
});

export function gpsPointStyle(heading: number | null): Style[] {
  const dot = new Style({
    image: new CircleStyle({
      radius: 8,
      fill: new Fill({ color: GPS_BLUE }),
      stroke: new Stroke({ color: WHITE, width: 3 }),
    }),
    zIndex: 9,
  });
  if (heading === null) return [dot];
  const arrow = new Style({
    image: new RegularShape({
      points: 3,
      radius: 9,
      displacement: [0, 15],
      rotation: (heading * Math.PI) / 180,
      rotateWithView: true,
      fill: new Fill({ color: GPS_BLUE }),
      stroke: new Stroke({ color: WHITE, width: 2 }),
    }),
    zIndex: 8,
  });
  return [arrow, dot];
}
