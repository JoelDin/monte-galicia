import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import MultiPolygonGeom from 'ol/geom/MultiPolygon';
import type { MultiPolygon, XY } from '../domain/types';

const mutable = (p: XY): number[] => [p[0], p[1]];

export function polygonFeature(geometry: MultiPolygon, properties: Record<string, unknown> = {}): Feature {
  const feature = new Feature(
    new MultiPolygonGeom(geometry.map((polygon) => polygon.map((ring) => ring.map(mutable)))),
  );
  feature.setProperties(properties);
  return feature;
}

export function lineFeature(line: XY[]): Feature {
  return new Feature(new LineString(line.map(mutable)));
}

export function toXY(coordinate: number[]): XY {
  return [coordinate[0], coordinate[1]];
}
