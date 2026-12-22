import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import Polygon from 'ol/geom/Polygon';
import { noModifierKeys } from 'ol/events/condition';
import Draw from 'ol/interaction/Draw';
import VectorLayer from 'ol/layer/Vector';
import type OlMap from 'ol/Map';
import VectorSource from 'ol/source/Vector';
import type { MapTool } from '../app/store';
import type { XY } from '../domain/types';
import { toXY } from './features';
import { measureStyle } from './styles';

/** A double tap on the last point ends the drawing with the first tap: the second one must not start another. */
const REST_MS = 400;

export type DrawKind = Exclude<MapTool, 'pick'>;
export type Measure = { kind: 'distance' | 'area'; value: number };

/** Measuring and profile drawing. The view is already in EPSG:25829, so planar values are correct. */
export class DrawTool {
  private readonly source = new VectorSource();
  private readonly layer = new VectorLayer({ source: this.source, zIndex: 60 });
  private draw: Draw | null = null;
  formatMeasure: (measure: Measure) => string = (m) => m.value.toFixed(0);

  constructor(
    private readonly map: OlMap,
    private readonly onProfile: (line: XY[]) => void,
  ) {
    this.layer.setStyle((f) => measureStyle(this.labelOf(f as Feature)));
    map.addLayer(this.layer);
  }

  start(kind: DrawKind | null): void {
    if (this.draw) this.map.removeInteraction(this.draw);
    this.draw = null;
    this.source.clear();
    if (!kind) return;
    let ended = -Infinity;
    const draw = new Draw({
      condition: (event) => noModifierKeys(event) && performance.now() - ended > REST_MS,
      source: kind === 'profile' ? undefined : this.source,
      type: kind === 'area' ? 'Polygon' : 'LineString',
      style: (f) => measureStyle(kind === 'profile' ? null : this.labelOf(f as Feature)),
    });
    draw.on('drawstart', () => this.source.clear());
    draw.on('drawend', ({ feature }) => {
      ended = performance.now();
      const geometry = feature.getGeometry();
      if (kind === 'profile' && geometry instanceof LineString) {
        this.onProfile(geometry.getCoordinates().map(toXY));
      }
    });
    this.map.addInteraction(draw);
    this.draw = draw;
  }

  refresh(): void {
    this.layer.changed();
  }

  undo(): void {
    this.draw?.removeLastPoint();
  }

  private labelOf(feature: Feature): string | null {
    const geometry = feature.getGeometry();
    if (geometry instanceof Polygon) return this.formatMeasure({ kind: 'area', value: geometry.getArea() });
    if (geometry instanceof LineString)
      return this.formatMeasure({ kind: 'distance', value: geometry.getLength() });
    return null;
  }
}
