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
import type Style from 'ol/style/Style';
import View from 'ol/View';
import { OVERLAY_IDS, type BaseId, type GpsState, type MapTool, type OverlayId } from '../app/store';
import type { AccessPoint, BBox, MultiPolygon, Parcel, XY } from '../domain/types';
import { createBaseLayer } from './baseLayers';
import { createGridLayer } from './gridLayer';
import { DrawTool, type Measure } from './DrawTool';
import { lineFeature, polygonFeature, toXY } from './features';
import { cadastreStyle, createRasterOverlay, isDrawnAt, isRasterOverlay } from './overlayLayers';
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
  previewStyle,
  profileCursorStyle,
  profileLineStyle,
} from './styles';
import { useMapView } from './viewStore';

export interface MapCallbacks {
  /** The user wants to know about the plot at a point; `ref14` if the map already knows which one it is. */
  onInspect(at: XY, ref14: string | null): void;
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

/** Many people double-click more slowly than the quarter of a second that OpenLayers allows. */
const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PIXELS = 16;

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
  private readonly preview: VectorSource;
  private readonly popover: Overlay;
  private tool: MapTool | null = null;

  constructor(
    private readonly target: HTMLElement,
    private readonly callbacks: MapCallbacks,
  ) {
    this.map = new OlMap({
      target,
      controls: [],
      interactions: defaultInteractions({
        altShiftDragRotate: false,
        pinchRotate: false,
        doubleClickZoom: false,
      }),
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
    this.preview = this.addVector(42, previewStyle);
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
    });
    this.map.addOverlay(this.popover);
    this.listen();
  }

  private addVector(zIndex: number, style?: Style[]): VectorSource {
    const source = new VectorSource();
    this.map.addLayer(new VectorLayer({ source, zIndex, style, updateWhileInteracting: true }));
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
    this.map
      .getViewport()
      ?.addEventListener('pointerdown', (event) => (this.pressedAt = event.timeStamp), { capture: true });
    this.map.on('singleclick', (event) => this.click(event));
    this.map.on('click', (event) => this.detectDouble(event));
  }

  private updateCadastreStyle(resolution: number): void {
    const style = cadastreStyle(resolution);
    if (this.cadastreSource?.getParams()['STYLES'] !== style)
      this.cadastreSource?.updateParams({ STYLES: style });
  }

  /** Plot drawn at a pixel, own or neighbouring. */
  private plotAt(pixel: number[]): { ref14: string; own: boolean } | null {
    const neighbours = this.overlays.get('neighbours');
    return (
      this.map.forEachFeatureAtPixel(
        pixel,
        (feature) => {
          const ref14 = feature.get('ref14') as string | undefined;
          if (ref14) return { ref14, own: true };
          const parcel = feature.get('parcel') as Parcel | undefined;
          return parcel ? { ref14: parcel.ref14, own: false } : null;
        },
        { hitTolerance: 4, layerFilter: (layer) => layer === this.plotLayer || layer === neighbours },
      ) ?? null
    );
  }

  private click(event: MapBrowserEvent): void {
    const at = toXY(event.coordinate);
    if (this.tool === 'pick') return this.callbacks.onInspect(at, null);
    if (this.tool) return;
    const plot = this.plotAt(event.pixel);
    if (plot?.own) this.callbacks.onPlot(plot.ref14);
    else if (plot) this.callbacks.onInspect(at, plot.ref14);
  }

  /** When the button went down, not when a busy computer gets round to it. OpenLayers does not keep it. */
  private pressedAt = 0;
  private lastClick: { time: number; pixel: number[]; at: XY; ref14: string | null } | null = null;

  private detectDouble({ pixel, coordinate }: MapBrowserEvent): void {
    const first = this.lastClick;
    const time = this.pressedAt;
    if (
      first &&
      time - first.time < DOUBLE_CLICK_MS &&
      Math.hypot(pixel[0] - first.pixel[0], pixel[1] - first.pixel[1]) < DOUBLE_CLICK_PIXELS
    ) {
      this.lastClick = null;
      // The first click may have moved the map: what counts is where it was.
      this.doubleClick(first.at, first.ref14);
    } else {
      this.lastClick = { time, pixel, at: toXY(coordinate), ref14: this.plotAt(pixel)?.ref14 ?? null };
    }
  }

  /** Card of the plot. From too far to tell one plot from another, it goes closer instead. */
  private doubleClick(at: XY, ref14: string | null): void {
    if (this.tool && this.tool !== 'pick') return;
    const view = this.map.getView();
    const resolution = view.getResolution() ?? START_RESOLUTION;
    if (ref14 || isDrawnAt('cadastre', resolution)) return this.callbacks.onInspect(at, ref14);
    view.animate({ resolution: resolution / 5, anchor: [...at], duration: this.duration() });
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

  /** Outline of a plot that is not in the list. */
  setPreview(geometry: MultiPolygon | null): void {
    this.preview.clear();
    if (geometry) this.preview.addFeature(polygonFeature(geometry, {}));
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

  /**
   * Pans just enough to have the card away from the edges, the tools and the start sheet. When the card is not
   * anchored to the point but at the foot of a phone, it is the point that has to be seen.
   */
  reveal(at: XY, card: Element, anchored: boolean): void {
    const view = this.map.getView();
    if (view.getAnimating()) {
      this.map.once('moveend', () => card.isConnected && this.reveal(at, card, anchored));
      return;
    }
    const map = this.target.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const pixel = this.map.getPixelFromCoordinate([...at]);
    if (!pixel || box.width === 0) return;
    const free = { left: map.left + 14, right: map.right - 76, top: map.top + 72, bottom: map.bottom - 40 };
    const [x, y] = [map.left + pixel[0], map.top + pixel[1]];
    const sheet = document.querySelector('.start-sheet')?.getBoundingClientRect();
    if (!anchored) free.bottom = box.top - 24;
    else if (sheet && sheet.right + box.width + 16 < free.right) free.left = sheet.right + 16;
    const it = anchored ? box : { left: x, right: x, top: y, bottom: y };
    const dx = it.left < free.left ? free.left - it.left : Math.min(0, free.right - it.right);
    const dy = it.top < free.top ? free.top - it.top : Math.min(0, free.bottom - it.bottom);
    const [cx, cy] = view.getCenter() ?? [0, 0];
    const resolution = view.getResolution() ?? 1;
    if (dx || dy) this.centerOn([cx - dx * resolution, cy + dy * resolution]);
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
