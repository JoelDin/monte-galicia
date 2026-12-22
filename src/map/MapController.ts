import 'ol/ol.css';
import Feature from 'ol/Feature';
import Circle from 'ol/geom/Circle';
import Point from 'ol/geom/Point';
import { defaults as defaultInteractions } from 'ol/interaction/defaults';
import type BaseLayer from 'ol/layer/Base';
import VectorLayer from 'ol/layer/Vector';
import OlMap from 'ol/Map';
import type MapBrowserEvent from 'ol/MapBrowserEvent';
import Overlay from 'ol/Overlay';
import VectorSource from 'ol/source/Vector';
import type ImageWMS from 'ol/source/ImageWMS';
import View from 'ol/View';
import { OVERLAY_IDS, type BaseId, type GpsState, type MapTool, type OverlayId } from '../app/store';
import type { AccessPoint, BBox, MultiPolygon, Parcel, XY } from '../domain/types';
import { createBaseLayer } from './baseLayers';
import { createGridLayer } from './gridLayer';
import { DrawTool, type Measure } from './DrawTool';
import { lineFeature, polygonFeature, toXY } from './features';
import { cadastreStyle, createRasterOverlay, isRasterOverlay } from './overlayLayers';
import { START_CENTER, plotProjection, viewExtent } from './projection';
import {
  CONTEXT_STYLES,
  accessLineStyle,
  accessPointStyle,
  centralPointStyle,
  gpsAccuracyStyle,
  gpsPointStyle,
  neighbourStyle,
  plotLabelStyle,
  plotStyle,
  profileCursorStyle,
  profileLineStyle,
} from './styles';
import { useMapView } from './viewStore';

export interface MapCallbacks {
  onPick(at: XY): void;
  onNeighbour(parcel: Parcel, at: XY): void;
  onPlot(ref14: string): void;
  onProfile(line: XY[]): void;
}

export interface MapPlot {
  ref14: string;
  geometry: MultiPolygon;
  active: boolean;
  label: string | null;
  /** Inside the plot, also when it is concave or has several parts. */
  labelAt: XY;
}

type Padding = [top: number, right: number, bottom: number, left: number];

const START_RESOLUTION = 26;

/** Leaves Xove in the part of the map that the start screen does not cover. */
function startCenter(target: HTMLElement): [number, number] {
  const wide = target.clientWidth > 860;
  const [dx, dy] = wide ? [300, 0] : [0, target.clientHeight * 0.34];
  return [START_CENTER[0] - dx * START_RESOLUTION, START_CENTER[1] - dy * START_RESOLUTION];
}

/** Imperative wrapper around the OpenLayers map. React only pushes state into it. */
export class MapController {
  readonly map: OlMap;
  /** React renders the popover content inside this element. */
  readonly popoverElement = document.createElement('div');
  readonly draw: DrawTool;

  private base: { id: BaseId; layer: BaseLayer } | null = null;
  private readonly overlays = new Map<OverlayId, BaseLayer>();
  private cadastreSource: ImageWMS | null = null;
  private readonly vectors = new Map<OverlayId, VectorSource>();
  private readonly plots = new VectorSource();
  private readonly plotLayer = new VectorLayer({ source: this.plots, zIndex: 40, style: plotStyle });
  private readonly access: VectorSource;
  private readonly profile: VectorSource;
  private readonly gps: VectorSource;
  private readonly popover: Overlay;
  private tool: MapTool | null = null;

  constructor(
    private readonly target: HTMLElement,
    private readonly callbacks: MapCallbacks,
  ) {
    this.map = new OlMap({
      target,
      controls: [],
      interactions: defaultInteractions({ altShiftDragRotate: false, pinchRotate: false }),
      view: new View({
        projection: plotProjection,
        center: startCenter(target),
        resolution: START_RESOLUTION,
        minResolution: 0.12,
        maxResolution: 500,
        extent: viewExtent,
        constrainOnlyCenter: true,
        enableRotation: false,
      }),
    });
    for (const id of OVERLAY_IDS) this.createOverlay(id);
    this.map.addLayer(this.plotLayer);
    this.map.addLayer(
      new VectorLayer({ source: this.plots, zIndex: 41, style: plotLabelStyle, declutter: true }),
    );
    this.access = this.addVector(45);
    this.profile = this.addVector(50);
    this.gps = this.addVector(55);
    this.map.addLayer(createGridLayer());
    this.map.on('change:size', () => {
      cancelAnimationFrame(this.fitFrame);
      this.fitFrame = requestAnimationFrame(() => this.applyFit());
    });
    this.draw = new DrawTool(this.map, callbacks.onProfile);

    this.popover = new Overlay({
      element: this.popoverElement,
      positioning: 'bottom-center',
      offset: [0, -10],
      stopEvent: true,
      autoPan: { animation: { duration: 200 }, margin: 24 },
    });
    this.map.addOverlay(this.popover);
    this.listen();
  }

  private addVector(zIndex: number): VectorSource {
    const source = new VectorSource();
    this.map.addLayer(new VectorLayer({ source, zIndex, updateWhileInteracting: true }));
    return source;
  }

  private createOverlay(id: OverlayId): void {
    if (isRasterOverlay(id)) {
      const layer = createRasterOverlay(id);
      layer.setVisible(false);
      if (id === 'cadastre') this.cadastreSource = layer.getSource();
      this.overlays.set(id, layer);
    } else {
      const source = new VectorSource();
      const style = id === 'neighbours' ? neighbourStyle : CONTEXT_STYLES[id];
      this.vectors.set(id, source);
      this.overlays.set(
        id,
        new VectorLayer({ source, style, visible: false, zIndex: id === 'neighbours' ? 32 : 25 }),
      );
    }
    this.map.addLayer(this.overlays.get(id)!);
  }

  private listen(): void {
    const publish = () => {
      const view = this.map.getView();
      const size = this.map.getSize();
      const center = view.getCenter();
      const resolution = view.getResolution();
      if (!size || !center || !resolution) return;
      this.updateCadastreStyle(resolution);
      const [x0, y0, x1, y1] = view.calculateExtent(size);
      useMapView.setState({ center: toXY(center), resolution, bbox: [x0, y0, x1, y1] });
    };
    this.map.on('moveend', publish);
    this.map.getView().on('change:resolution', () => {
      const resolution = this.map.getView().getResolution();
      if (resolution) useMapView.setState({ resolution });
    });
    this.map.on('loadstart', () => useMapView.setState({ loading: true }));
    this.map.on('loadend', () => useMapView.setState({ loading: false }));
    this.map.on('pointermove', (event) => {
      if (event.dragging) return;
      useMapView.setState({ pointer: toXY(event.coordinate) });
    });
    this.map.getViewport()?.addEventListener('pointerleave', () => useMapView.setState({ pointer: null }));
    this.map.on('singleclick', (event) => this.click(event));
  }

  private updateCadastreStyle(resolution: number): void {
    const style = cadastreStyle(resolution);
    if (this.cadastreSource?.getParams()['STYLES'] !== style)
      this.cadastreSource?.updateParams({ STYLES: style });
  }

  private click(event: MapBrowserEvent): void {
    const at = toXY(event.coordinate);
    if (this.tool === 'pick') return this.callbacks.onPick(at);
    if (this.tool) return;
    const neighbours = this.overlays.get('neighbours');
    this.map.forEachFeatureAtPixel(
      event.pixel,
      (feature) => {
        const ref14 = feature.get('ref14') as string | undefined;
        if (ref14) {
          this.callbacks.onPlot(ref14);
          return true;
        }
        const parcel = feature.get('parcel') as Parcel | undefined;
        if (parcel) {
          this.callbacks.onNeighbour(parcel, at);
          return true;
        }
        return false;
      },
      { hitTolerance: 4, layerFilter: (layer) => layer === this.plotLayer || layer === neighbours },
    );
  }

  setBase(id: BaseId): void {
    if (this.base?.id === id) return;
    const layer = createBaseLayer(id);
    this.map.addLayer(layer);
    if (this.base) this.map.removeLayer(this.base.layer);
    this.base = { id, layer };
    this.map.getTargetElement()?.setAttribute('data-base', id);
  }

  setOverlayVisible(id: OverlayId, visible: boolean): void {
    this.overlays.get(id)?.setVisible(visible);
  }

  setCadastreOpacity(opacity: number): void {
    this.overlays.get('cadastre')?.setOpacity(opacity);
  }

  setPlots(plots: MapPlot[]): void {
    this.plots.clear();
    this.plots.addFeatures(plots.map(({ geometry, ...properties }) => polygonFeature(geometry, properties)));
  }

  setNeighbours(parcels: Parcel[]): void {
    const source = this.vectors.get('neighbours');
    source?.clear();
    source?.addFeatures(parcels.map((parcel) => polygonFeature(parcel.geometry, { parcel })));
  }

  /** Replaces what one plot (`owner`) contributes to an overlay. */
  setOverlayGeometry(id: OverlayId, owner: string, geometries: MultiPolygon[]): void {
    const source = this.vectors.get(id);
    if (!source) return;
    source.removeFeatures(source.getFeatures().filter((f) => f.get('owner') === owner));
    source.addFeatures(geometries.map((g) => polygonFeature(g, { owner })));
  }

  setAccess(access: { point: AccessPoint | null; central: XY | null }): void {
    this.access.clear();
    if (access.point) {
      const { point, boundaryPoint, walkDistance } = access.point;
      if (walkDistance > 1) {
        const line = lineFeature([point, boundaryPoint]);
        line.setStyle(accessLineStyle);
        this.access.addFeature(line);
      }
      const marker = new Feature(new Point([...point]));
      marker.setStyle(accessPointStyle);
      this.access.addFeature(marker);
    }
    if (access.central) {
      const marker = new Feature(new Point([...access.central]));
      marker.setStyle(centralPointStyle);
      this.access.addFeature(marker);
    }
  }

  setProfile(line: XY[] | null, cursor: XY | null): void {
    this.profile.clear();
    if (line) {
      const feature = lineFeature(line);
      feature.setStyle(profileLineStyle);
      this.profile.addFeature(feature);
    }
    if (cursor) {
      const marker = new Feature(new Point([...cursor]));
      marker.setStyle(profileCursorStyle);
      this.profile.addFeature(marker);
    }
  }

  setGps({ position, accuracy, heading }: GpsState): void {
    this.gps.clear();
    if (!position) return;
    if (accuracy) {
      const circle = new Feature(new Circle([...position], accuracy));
      circle.setStyle(gpsAccuracyStyle);
      this.gps.addFeature(circle);
    }
    const marker = new Feature(new Point([...position]));
    marker.setStyle(gpsPointStyle(heading));
    this.gps.addFeature(marker);
  }

  setTool(tool: MapTool | null): void {
    this.tool = tool;
    this.draw.start(tool && tool !== 'pick' ? tool : null);
    this.map.getTargetElement()?.setAttribute('data-tool', tool ?? 'none');
  }

  setMeasureFormat(format: (measure: Measure) => string): void {
    this.draw.formatMeasure = format;
    this.draw.refresh();
  }

  showPopover(at: XY | null): void {
    this.popover.setPosition(at ? [...at] : undefined);
  }

  /** Pans until `element` does not touch `obstacle`, by the shortest way to the right or upwards. */
  moveClearOf(element: Element, obstacle: Element): void {
    const [a, b] = [element.getBoundingClientRect(), obstacle.getBoundingClientRect()];
    if (a.width === 0 || a.left > b.right || a.right < b.left || a.top > b.bottom || a.bottom < b.top) return;
    const view = this.map.getView();
    const resolution = view.getResolution() ?? 1;
    const [x, y] = view.getCenter() ?? [0, 0];
    const right = b.right + 16 - a.left;
    const up = a.bottom + 16 - b.top;
    const fits = a.right + right < window.innerWidth;
    this.centerOn(fits ? [x - right * resolution, y] : [x, y - up * resolution]);
  }

  private pendingFit: { bbox: BBox; padding: () => Padding } | null = null;
  private fitFrame = 0;

  /** `padding` is read when the fit happens: by then the bottom sheet knows its height. */
  fit(bbox: BBox, padding: () => Padding): void {
    // The map may have just appeared, or still be hidden behind the 3D scene or the list.
    this.pendingFit = { bbox, padding };
    cancelAnimationFrame(this.fitFrame);
    this.fitFrame = requestAnimationFrame(() => {
      this.map.updateSize();
      this.applyFit();
    });
  }

  private applyFit(): void {
    const [width = 0, height = 0] = this.map.getSize() ?? [];
    if (!this.pendingFit || width === 0 || height === 0) return;
    const { bbox, padding } = this.pendingFit;
    this.pendingFit = null;
    const view = this.map.getView();
    view.cancelAnimations();
    view.fit([...bbox], { padding: padding(), duration: this.duration(), minResolution: 0.2 });
  }

  centerOn(at: XY, resolution?: number): void {
    this.map.getView().animate({ center: [...at], resolution, duration: this.duration() });
  }

  /** Opening view: the coast of Xove and its hills. */
  home(): void {
    this.map.updateSize();
    this.pendingFit = null;
    this.map.getView().animate({
      center: startCenter(this.target),
      resolution: START_RESOLUTION,
      duration: this.duration(),
    });
  }

  zoomBy(factor: number): void {
    const view = this.map.getView();
    const resolution = view.getResolution();
    if (resolution) view.animate({ resolution: resolution * factor, duration: this.duration() / 2 });
  }

  private duration(): number {
    return matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450;
  }

  dispose(): void {
    cancelAnimationFrame(this.fitFrame);
    this.map.setTarget(undefined);
    this.map.dispose();
  }
}
