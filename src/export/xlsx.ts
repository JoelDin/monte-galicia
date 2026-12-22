import { type CompassPoint, compassPoint, directionsUrl } from '../access';
import { SOURCES } from '../domain/sources';
import type { Aspect, ContextItem, RoadKind, SourceId, Sourced, XY } from '../domain/types';
import { toLonLat } from '../lib/crs';
import { multiPolygonArea } from '../lib/geometry';
import { sedeUrl } from '../services/catastro';
import { municipalityName } from '../services/ferrado';
import { titleCase } from '../ui/panel/titleCase';
import type { PlotReport } from './collect';
import { type SheetCell, type SheetColumn, type SheetSpec, writeWorkbook } from './workbook';

/** Groups of data with their own source, one row per plot in the sheet of sources. */
export type SourceGroup =
  | 'parcel'
  | 'attributes'
  | 'buildings'
  | 'measures'
  | 'ferrado'
  | 'terrain'
  | 'vegetation'
  | 'access'
  | 'sigpac'
  | 'mvmc'
  | 'natura'
  | 'protected'
  | 'fires'
  | 'geology'
  | 'water';

/** Every visible text of the workbook, already translated. Codes are translated by the functions. */
export interface XlsxLabels {
  /** Document title in the file properties. */
  title: string;
  /** At most 31 characters, without []/\:*? and all different. */
  sheets: {
    plots: string;
    crops: string;
    sigpac: string;
    buildings: string;
    vertices: string;
    sources: string;
  };
  status: {
    ok: string;
    /** The source answered and has no data: "Non dispoñible". */
    missing: string;
    /** The service failed: "Erro do servizo". */
    error: string;
    /** Added to `ok` when an old copy was used because the service failed. */
    stale: string;
  };
  /** Consulted and there is none: "Non hai". */
  none: string;
  yes: string;
  no: string;
  /** Bands above the headers of the main sheet. */
  groups: {
    plot: string;
    location: string;
    areas: string;
    shape: string;
    terrain: string;
    vegetation: string;
    uses: string;
    buildings: string;
    surroundings: string;
    coordinates: string;
    access: string;
    links: string;
    /** Notes and columns of the user: "Os teus datos". */
    own: string;
  };
  columns: {
    name: string;
    ref: string;
    municipality: string;
    province: string;
    polygon: string;
    parcel: string;
    placeName: string;
    address: string;
    class: string;
    use: string;
    validFrom: string;
    areaOfficial: string;
    areaCalculated: string;
    difference: string;
    hectares: string;
    ferrados: string;
    /** Square metres of a ferrado in the municipality. */
    ferradoValue: string;
    perimeter: string;
    length: string;
    width: string;
    parts: string;
    holes: string;
    elevationMin: string;
    elevationMean: string;
    elevationMax: string;
    slopeMean: string;
    slopeMax: string;
    aspect: string;
    /** These five must say that they are estimates. */
    vegetationCover: string;
    vegetationMean: string;
    vegetationP95: string;
    vegetationMax: string;
    vegetationClasses: string;
    vegetationYear: string;
    crops: string;
    sigpac: string;
    buildingCount: string;
    builtArea: string;
    buildingYears: string;
    mvmc: string;
    natura: string;
    protected: string;
    fires: string;
    geology: string;
    water: string;
    centralLat: string;
    centralLon: string;
    centralX: string;
    centralY: string;
    accessLat: string;
    accessLon: string;
    accessRoad: string;
    accessSurface: string;
    accessWalk: string;
    accessDirection: string;
    pavedWalk: string;
    linkMaps: string;
    linkMapsPaved: string;
    linkSede: string;
    notes: string;
    queried: string;
    /* Detail sheets */
    subplot: string;
    cropCode: string;
    crop: string;
    intensity: string;
    area: string;
    useCode: string;
    share: string;
    shareArea: string;
    kind: string;
    identifier: string;
    floors: string;
    year: string;
    footprint: string;
    part: string;
    ring: string;
    vertex: string;
    lat: string;
    lon: string;
    x: string;
    y: string;
    /* Sheet of sources */
    group: string;
    source: string;
    owner: string;
    dataDate: string;
    fetched: string;
    status: string;
    estimate: string;
    licence: string;
    attribution: string;
    officialPage: string;
  };
  sourceGroups: Record<SourceGroup, string>;
  total: {
    /** "TOTAL" */
    label: string;
    /** Unit after the number of plots: "1 monte", "6 montes". Without quotes. */
    plot: string;
    plots: string;
    /** Under the total when some plot has no value in that column. */
    incomplete: (column: string, plots: number) => string;
  };
  /** Kinds of row in the sheet of buildings. */
  building: { drawn: string; registered: string };
  ring: { outer: string; hole: (n: number) => string };
  links: { maps: string; sede: string; open: string };
  /** Text for a road under 3 m from the plot: "xunto á parcela". */
  touching: string;
  paved: string;
  unpaved: string;
  roads: Record<RoadKind, string>;
  aspects: Record<Aspect, string>;
  compass: Record<CompassPoint, string>;
  /** Class of a height range in metres: "menos de 1 m", "1-5 m", "máis de 50 m". */
  heightClass: (from: number, to: number | null) => string;
  /** 'RU', 'UR', 'BI'. */
  plotClass: (code: string) => string;
  /** INSPIRE code of the use of a building. */
  buildingUse: (code: string) => string;
  /** Same text as the panel for an item of the surroundings. */
  context: (item: ContextItem) => { title: string; detail: string | null };
  /** Share from 0 to 1, as in the panel: "35 %". */
  percent: (share: number) => string;
  /** Number in the format of the language, for the summaries in a single cell. */
  number: (value: number, digits: number) => string;
  /** Name of a source: the official one of SOURCES, translated for 'calculo' and 'lidar-local'. */
  sourceName: (source: SourceId) => string;
  /** ISO date, partial date or period ("2009/2010"). */
  date: (iso: string) => string;
  /** For data without date in its source. */
  noDate: string;
  notices: {
    title: string;
    /** Not a legal survey; owner and cadastral value are not public; a track does not prove right of way... */
    lines: string[];
    /** Before the list of plots that could not be loaded. */
    failed: string;
  };
}

export interface WorkbookOptions {
  generatedAt: Date;
  /** Plots that could not be loaded, with the translated reason: they are listed in the sheet of sources. */
  failed?: { ref14: string; reason: string }[];
}

const FORMAT = {
  integer: '#,##0',
  decimal: '#,##0.00',
  metres: '#,##0.0',
  hectares: '#,##0.0000',
  degrees: '0.000000',
  vertexDegrees: '0.0000000',
  utm: '0.00',
  percent: '0.0%',
  difference: '+0.00%;-0.00%;0.00%',
  dateTime: 'dd/mm/yyyy hh:mm',
} as const;

/** Under this distance the road touches the plot for any practical purpose, as in the panel. */
const TOUCHING = 3;

const text = (value: string): SheetCell => ({ value });
const number = (value: number, format: string = FORMAT.integer): SheetCell => ({ value, format });

/** Zero-padded or alphanumeric codes stay as text; plain numbers can then be sorted and filtered. */
const code = (value: string): SheetCell =>
  /^[1-9]\d{0,8}$/.test(value) ? { value: Number(value), format: '0' } : text(value);

const round = (value: number, digits: number): number => Number(value.toFixed(digits));

/** Cells that explain why there is no value: never a zero nor an empty cell. */
function gaps(l: XlsxLabels) {
  const missing: SheetCell = { value: l.status.missing, tone: 'missing' };
  const error: SheetCell = { value: l.status.error, tone: 'error' };
  return {
    missing,
    error,
    orMissing: <T>(value: T | null | undefined, cell: (value: T) => SheetCell): SheetCell =>
      value === null || value === undefined ? missing : cell(value),
    from: <T>(data: Sourced<T>, cell: (value: T) => SheetCell | null): SheetCell => {
      if (data.status === 'error') return error;
      return (data.value === null ? null : cell(data.value)) ?? missing;
    },
  };
}

/** Columns of the main sheet in all its variants; the importer recognises them by their titles. */
export const PLOT_COLUMN_KEYS = [
  ...(['name', 'ref', 'municipality', 'province', 'polygon', 'parcel', 'placeName', 'address'] as const),
  ...(['class', 'use', 'validFrom', 'areaOfficial', 'areaCalculated', 'difference', 'hectares'] as const),
  ...(['ferrados', 'ferradoValue', 'perimeter', 'length', 'width', 'parts', 'holes'] as const),
  ...(['elevationMin', 'elevationMean', 'elevationMax', 'slopeMean', 'slopeMax', 'aspect'] as const),
  ...(['vegetationCover', 'vegetationMean', 'vegetationP95', 'vegetationMax'] as const),
  ...(['vegetationClasses', 'vegetationYear', 'crops', 'sigpac', 'buildingCount', 'builtArea'] as const),
  ...(['buildingYears', 'mvmc', 'natura', 'protected', 'fires', 'geology', 'water'] as const),
  ...(['centralLat', 'centralLon', 'centralX', 'centralY', 'accessLat', 'accessLon'] as const),
  ...(['accessRoad', 'accessSurface', 'accessWalk', 'accessDirection', 'pavedWalk'] as const),
  ...(['linkMaps', 'linkMapsPaved', 'linkSede', 'notes', 'queried'] as const),
];
export type PlotColumnKey = (typeof PLOT_COLUMN_KEYS)[number];

interface PlotColumn extends SheetColumn {
  /** 'extra' for the columns of the user. */
  key: PlotColumnKey | 'extra';
  cell: (r: PlotReport) => SheetCell;
}

const unique = (values: (number | null)[]): number[] =>
  [...new Set(values.filter((v) => v !== null))].sort((a, b) => a - b);

function sumKnown(values: (number | null)[]): number | null {
  const known = values.filter((v) => v !== null);
  return known.length > 0 ? known.reduce((a, b) => a + b, 0) : null;
}

/** The name given by the user or, in the quiet style, the place name of the Catastro. */
function plotName({ userName, attributes }: PlotReport): SheetCell {
  if (userName) return text(userName);
  const place = attributes.value?.placeName;
  return place ? { value: titleCase(place), tone: 'missing' } : { value: null };
}

function contextSummary(items: ContextItem[], l: XlsxLabels): SheetCell {
  if (items.length === 0) return text(l.none);
  const parts = items.map((item) => {
    const { title, detail } = l.context(item);
    const more = [detail, item.date && l.date(item.date), item.share !== null && l.percent(item.share)];
    const extra = more.filter(Boolean).join(', ');
    return extra ? `${title} (${extra})` : title;
  });
  return text(parts.join('; '));
}

function plotColumns(l: XlsxLabels, reports: PlotReport[]): PlotColumn[] {
  const { columns: c, groups: g } = l;
  const { missing, error, orMissing, from } = gaps(l);
  type Attributes = NonNullable<PlotReport['attributes']['value']>;
  type Terrain = NonNullable<PlotReport['terrain']['value']>;
  type Vegetation = NonNullable<PlotReport['vegetation']['value']>;
  type Access = NonNullable<NonNullable<PlotReport['access']['value']>['nearest']>;

  const attribute =
    (pick: (a: Attributes) => string | null, cell = text) =>
    (r: PlotReport) =>
      from(r.attributes, (a) => orMissing(pick(a), cell));
  const terrain = (pick: (t: Terrain) => number, format: string) => (r: PlotReport) =>
    from(r.terrain, (t) => number(pick(t), format));
  const vegetation = (pick: (v: Vegetation) => number | null, format: string) => (r: PlotReport) =>
    from(r.vegetation, (v) => orMissing(pick(v), (n) => number(n, format)));
  const context = (pick: (r: PlotReport) => Sourced<ContextItem[]>) => (r: PlotReport) =>
    from(pick(r), (items) => contextSummary(items, l));
  const access = (cell: (a: Access) => SheetCell | null) => (r: PlotReport) =>
    from(r.access, ({ nearest }) => nearest && cell(nearest));
  /** The nearest road when it is already paved, otherwise the alternative that is. */
  const paved = (cell: (a: Access) => SheetCell) => (r: PlotReport) =>
    from(r.access, ({ nearest, nearestPaved }) => {
      const chosen = nearest?.road.paved ? nearest : nearestPaved;
      return chosen && cell(chosen);
    });
  const point = (pick: (r: PlotReport) => XY, axis: 0 | 1) => (r: PlotReport) =>
    number(round(toLonLat(pick(r))[axis], 6), FORMAT.degrees);
  const central = (r: PlotReport) => r.metrics.centralPoint;
  const linkTo = (label: string) => (a: Access) => ({ value: label, href: directionsUrl(a.point) });

  const group = (name: string, list: Omit<PlotColumn, 'group'>[]) =>
    list.map((column) => ({ ...column, group: name }));

  // The raster of object heights only gives classes; heights in metres need an imported LiDAR file.
  const measured = reports.some((r) => (r.vegetation.value?.meanHeight ?? null) !== null);
  const heights: Omit<PlotColumn, 'group'>[] = [
    {
      key: 'vegetationMean',
      header: c.vegetationMean,
      width: 13,
      cell: vegetation((v) => v.meanHeight, FORMAT.metres),
    },
    {
      key: 'vegetationP95',
      header: c.vegetationP95,
      width: 13,
      cell: vegetation((v) => v.p95Height, FORMAT.metres),
    },
    {
      key: 'vegetationMax',
      header: c.vegetationMax,
      width: 13,
      cell: vegetation((v) => v.maxHeight, FORMAT.metres),
    },
  ];

  const own = [...new Set(reports.flatMap((r) => Object.keys(r.extra)))];

  return [
    ...group(g.plot, [
      { key: 'name', header: c.name, width: 24, cell: (r) => ({ value: r.userName }) },
      { key: 'ref', header: c.ref, width: 18, cell: (r) => text(r.ref14) },
    ]),
    ...group(g.location, [
      {
        key: 'municipality',
        header: c.municipality,
        width: 16,
        cell: attribute((a) => a.municipality && municipalityName(a.municipality)),
      },
      {
        key: 'province',
        header: c.province,
        width: 13,
        cell: attribute((a) => a.province && titleCase(a.province)),
      },
      { key: 'polygon', header: c.polygon, width: 11, cell: attribute((a) => a.polygon, code) },
      { key: 'parcel', header: c.parcel, width: 11, cell: attribute((a) => a.parcel, code) },
      {
        key: 'placeName',
        header: c.placeName,
        width: 24,
        cell: attribute((a) => a.placeName && titleCase(a.placeName)),
      },
      { key: 'address', header: c.address, width: 34, cell: attribute((a) => a.address) },
      { key: 'class', header: c.class, width: 12, cell: attribute((a) => a.class && l.plotClass(a.class)) },
      { key: 'use', header: c.use, width: 14, cell: attribute((a) => a.use) },
      {
        key: 'validFrom',
        header: c.validFrom,
        width: 20,
        cell: (r) => orMissing(r.parcel.validFrom, (d) => text(l.date(d))),
      },
    ]),
    ...group(g.areas, [
      {
        key: 'areaOfficial',
        header: c.areaOfficial,
        width: 15,
        sum: true,
        cell: (r) => orMissing(r.parcel.officialArea, (v) => number(v)),
      },
      {
        key: 'areaCalculated',
        header: c.areaCalculated,
        width: 15,
        sum: true,
        cell: (r) => number(r.metrics.area, FORMAT.decimal),
      },
      {
        key: 'difference',
        header: c.difference,
        width: 12,
        cell: ({ parcel, metrics }) =>
          parcel.officialArea
            ? // Rounded as shown, not to read "-0.00%".
              number(
                Math.round(((metrics.area - parcel.officialArea) / parcel.officialArea) * 1e4) / 1e4 + 0,
                FORMAT.difference,
              )
            : missing,
      },
      {
        key: 'hectares',
        header: c.hectares,
        width: 13,
        sum: true,
        cell: (r) => number(r.metrics.area / 10_000, FORMAT.hectares),
      },
      {
        key: 'ferrados',
        header: c.ferrados,
        width: 13,
        sum: true,
        cell: (r) => {
          if (r.ferrado) return number(r.metrics.area / r.ferrado.squareMetres, FORMAT.decimal);
          return r.attributes.status === 'error' ? error : missing;
        },
      },
      {
        key: 'ferradoValue',
        header: c.ferradoValue,
        width: 14,
        cell: (r) => {
          const value = r.ferrado?.squareMetres;
          if (value) return number(value, Number.isInteger(value) ? FORMAT.integer : '#,##0.0#');
          return r.attributes.status === 'error' ? error : missing;
        },
      },
    ]),
    ...group(g.shape, [
      {
        key: 'perimeter',
        header: c.perimeter,
        width: 12,
        cell: (r) => number(r.metrics.perimeter, FORMAT.metres),
      },
      { key: 'length', header: c.length, width: 11, cell: (r) => number(r.metrics.length, FORMAT.metres) },
      { key: 'width', header: c.width, width: 11, cell: (r) => number(r.metrics.width, FORMAT.metres) },
      { key: 'parts', header: c.parts, width: 9, cell: (r) => number(r.metrics.parts) },
      { key: 'holes', header: c.holes, width: 9, cell: (r) => number(r.metrics.holes) },
    ]),
    ...group(g.terrain, [
      { key: 'elevationMin', header: c.elevationMin, width: 11, cell: terrain((t) => t.min, FORMAT.metres) },
      {
        key: 'elevationMean',
        header: c.elevationMean,
        width: 11,
        cell: terrain((t) => t.mean, FORMAT.metres),
      },
      { key: 'elevationMax', header: c.elevationMax, width: 11, cell: terrain((t) => t.max, FORMAT.metres) },
      {
        key: 'slopeMean',
        header: c.slopeMean,
        width: 12,
        cell: terrain((t) => t.slopeMean / 100, FORMAT.percent),
      },
      {
        key: 'slopeMax',
        header: c.slopeMax,
        width: 12,
        cell: terrain((t) => t.slopeMax / 100, FORMAT.percent),
      },
      {
        key: 'aspect',
        header: c.aspect,
        width: 14,
        cell: (r) => from(r.terrain, (t) => text(l.aspects[t.dominantAspect])),
      },
    ]),
    ...group(g.vegetation, [
      {
        key: 'vegetationCover',
        header: c.vegetationCover,
        width: 15,
        cell: vegetation((v) => v.cover, FORMAT.percent),
      },
      ...(measured ? heights : []),
      {
        key: 'vegetationClasses',
        header: c.vegetationClasses,
        width: 44,
        cell: (r) =>
          from(r.vegetation, (v) =>
            text(
              v.classes
                .filter((k) => k.share > 0.0005)
                .map((k) => `${l.heightClass(k.from, k.to)}: ${l.percent(k.share)}`)
                .join('; '),
            ),
          ),
      },
      {
        key: 'vegetationYear',
        header: c.vegetationYear,
        width: 13,
        cell: (r) => from(r.vegetation, () => text(r.vegetation.date ? l.date(r.vegetation.date) : l.noDate)),
      },
    ]),
    ...group(g.uses, [
      {
        key: 'crops',
        header: c.crops,
        width: 44,
        cell: (r) =>
          from(r.attributes, ({ crops }) => {
            const names = [...new Set(crops.map((k) => k.crop))];
            const list = names.map((name) => {
              const area = sumKnown(crops.filter((k) => k.crop === name).map((k) => k.area));
              return titleCase(name) + (area === null ? '' : ` (${l.number(area, 0)} m²)`);
            });
            return list.length > 0 ? text(list.join('; ')) : null;
          }),
      },
      { key: 'sigpac', header: c.sigpac, width: 40, cell: context((r) => r.sigpac) },
    ]),
    ...group(g.buildings, [
      {
        key: 'buildingCount',
        header: c.buildingCount,
        width: 12,
        sum: true,
        cell: (r) => from(r.buildings, (b) => number(b.length)),
      },
      {
        key: 'builtArea',
        header: c.builtArea,
        width: 13,
        sum: true,
        cell: (r) =>
          from(r.buildings, (list) =>
            list.length === 0
              ? number(0)
              : orMissing(sumKnown(list.map((b) => b.builtArea)), (area) => number(area)),
          ),
      },
      {
        key: 'buildingYears',
        header: c.buildingYears,
        width: 16,
        cell: (r) =>
          from(r.buildings, (list) => {
            if (list.length === 0) return text(l.none);
            const years = unique(list.map((b) => b.year));
            return years.length > 0 ? text(years.join(', ')) : null;
          }),
      },
    ]),
    ...group(g.surroundings, [
      { key: 'mvmc', header: c.mvmc, width: 34, cell: context((r) => r.mvmc) },
      { key: 'natura', header: c.natura, width: 34, cell: context((r) => r.natura) },
      { key: 'protected', header: c.protected, width: 34, cell: context((r) => r.protectedAreas) },
      { key: 'fires', header: c.fires, width: 34, cell: context((r) => r.fires) },
      { key: 'geology', header: c.geology, width: 44, cell: context((r) => r.geology) },
      {
        key: 'water',
        header: c.water,
        width: 38,
        cell: (r) => from(r.water, (items) => contextSummary(items.slice(0, 1), l)),
      },
    ]),
    ...group(g.coordinates, [
      { key: 'centralLat', header: c.centralLat, width: 12, cell: point(central, 1) },
      { key: 'centralLon', header: c.centralLon, width: 12, cell: point(central, 0) },
      { key: 'centralX', header: c.centralX, width: 13, cell: (r) => number(central(r)[0], FORMAT.utm) },
      { key: 'centralY', header: c.centralY, width: 13, cell: (r) => number(central(r)[1], FORMAT.utm) },
    ]),
    ...group(g.access, [
      {
        key: 'accessLat',
        header: c.accessLat,
        width: 12,
        cell: access((a) => number(round(toLonLat(a.point)[1], 6), FORMAT.degrees)),
      },
      {
        key: 'accessLon',
        header: c.accessLon,
        width: 12,
        cell: access((a) => number(round(toLonLat(a.point)[0], 6), FORMAT.degrees)),
      },
      {
        key: 'accessRoad',
        header: c.accessRoad,
        width: 22,
        cell: access(({ road }) => text([l.roads[road.kind], road.name].filter(Boolean).join(', '))),
      },
      {
        key: 'accessSurface',
        header: c.accessSurface,
        width: 14,
        cell: access(({ road }) => (road.paved === null ? null : text(road.paved ? l.paved : l.unpaved))),
      },
      {
        key: 'accessWalk',
        header: c.accessWalk,
        width: 13,
        cell: access((a) => number(a.walkDistance, FORMAT.metres)),
      },
      {
        key: 'accessDirection',
        header: c.accessDirection,
        width: 20,
        cell: access(({ walkDistance, bearing }) =>
          text(
            walkDistance < TOUCHING || bearing === null
              ? l.touching
              : `${l.compass[compassPoint(bearing)]} (${Math.round(bearing)}°)`,
          ),
        ),
      },
      {
        key: 'pavedWalk',
        header: c.pavedWalk,
        width: 14,
        cell: paved((a) => number(a.walkDistance, FORMAT.metres)),
      },
    ]),
    ...group(g.links, [
      { key: 'linkMaps', header: c.linkMaps, width: 24, cell: access(linkTo(l.links.maps)) },
      { key: 'linkMapsPaved', header: c.linkMapsPaved, width: 24, cell: paved(linkTo(l.links.maps)) },
      {
        key: 'linkSede',
        header: c.linkSede,
        width: 22,
        cell: (r) => ({ value: l.links.sede, href: sedeUrl(r.ref14) }),
      },
      {
        key: 'queried',
        header: c.queried,
        width: 17,
        cell: (r) => ({ value: new Date(r.parcel.fetchedAt), format: FORMAT.dateTime }),
      },
    ]),
    // Kept apart from everything official, as they may have the same titles.
    ...group(g.own, [
      { key: 'notes', header: c.notes, width: 40, cell: (r) => ({ value: r.notes }) },
      ...own.map((header) => ({
        key: 'extra' as const,
        header,
        width: Math.min(40, Math.max(14, header.length + 4)),
        cell: (r: PlotReport) => ({ value: r.extra[header] ?? null }),
      })),
    ]),
  ];
}

function plotsSheet(reports: PlotReport[], l: XlsxLabels): SheetSpec {
  const columns = plotColumns(l, reports);
  const unit = (word: string) => `0 "${word.replaceAll('"', '')}"`;
  return {
    name: l.sheets.plots,
    columns,
    rows: reports.map((r) => columns.map((column) => column.cell(r))),
    frozenColumns: 2,
    total: {
      label: l.total.label,
      countFormat: `[=1]${unit(l.total.plot)};${unit(l.total.plots)}`,
      incomplete: l.total.incomplete,
    },
    marker: columns.map(({ key, header }) => [key, header]),
  };
}

/** Name and reference in every row, so that any sheet can be filtered by plot. */
const plotKey = (l: XlsxLabels): SheetColumn[] => [
  { header: l.columns.name, width: 24 },
  { header: l.columns.ref, width: 18 },
];

/** Rows of one plot in a detail sheet; a single one with the reason when there is no data. */
function detailRows<T>(
  r: PlotReport,
  l: XlsxLabels,
  data: Sourced<T[]>,
  cells: (item: T) => SheetCell[],
): SheetCell[][] {
  const key = [plotName(r), text(r.ref14)];
  if (data.value === null) return [[...key, data.status === 'error' ? gaps(l).error : gaps(l).missing]];
  return data.value.map((item) => [...key, ...cells(item)]);
}

function detailSheet(l: XlsxLabels, name: string, columns: SheetColumn[], rows: SheetCell[][]): SheetSpec {
  const all = [...plotKey(l), ...columns];
  const filled = rows.length > 0 ? rows : [[{ value: l.none, tone: 'missing' as const }]];
  return {
    name,
    columns: all,
    rows: filled.map((row) => all.map((_, i) => row[i] ?? { value: null })),
    frozenColumns: 2,
  };
}

function cropsSheet(reports: PlotReport[], l: XlsxLabels): SheetSpec {
  const { columns: c } = l;
  const { orMissing } = gaps(l);
  return detailSheet(
    l,
    l.sheets.crops,
    [
      { header: c.subplot, width: 16 },
      { header: c.cropCode, width: 12 },
      { header: c.crop, width: 34 },
      { header: c.intensity, width: 12 },
      { header: c.area, width: 15 },
      { header: c.hectares, width: 13 },
    ],
    reports.flatMap((r) => {
      const crops = r.attributes.value?.crops.toSorted((a, b) => a.code.localeCompare(b.code)) ?? null;
      return detailRows(r, l, { ...r.attributes, value: crops }, (k) => [
        orMissing(k.code || null, text),
        orMissing(k.cropCode || null, text),
        text(titleCase(k.crop)),
        orMissing(k.intensity, text),
        orMissing(k.area, (v) => number(v)),
        orMissing(k.area, (v) => number(v / 10_000, FORMAT.hectares)),
      ]);
    }),
  );
}

function sigpacSheet(reports: PlotReport[], l: XlsxLabels): SheetSpec {
  const { columns: c } = l;
  const { orMissing } = gaps(l);
  return detailSheet(
    l,
    l.sheets.sigpac,
    [
      { header: c.useCode, width: 16 },
      { header: c.use, width: 34 },
      { header: c.share, width: 14 },
      { header: c.shareArea, width: 16 },
    ],
    reports.flatMap((r) =>
      detailRows(r, l, r.sigpac, (item) => [
        orMissing(item.detail, text),
        text(l.context(item).title),
        orMissing(item.share, (s) => number(s, FORMAT.percent)),
        orMissing(item.share, (s) => number(s * r.metrics.area)),
      ]),
    ),
  );
}

function buildingsSheet(reports: PlotReport[], l: XlsxLabels): SheetSpec {
  const { columns: c } = l;
  const { orMissing, missing } = gaps(l);
  const area = (v: number | null) => orMissing(v || null, (n) => number(n));
  const year = (v: number | null) => orMissing(v, (n) => number(n, '0'));
  return detailSheet(
    l,
    l.sheets.buildings,
    [
      { header: c.kind, width: 24 },
      { header: c.identifier, width: 26 },
      { header: c.use, width: 20 },
      { header: c.floors, width: 14 },
      { header: c.builtArea, width: 15 },
      { header: c.year, width: 14 },
      { header: c.footprint, width: 15 },
      { header: c.address, width: 40 },
    ],
    reports.flatMap((r) => {
      // The rustic unit of a plot is the land itself, not a building.
      const units = r.attributes.value?.units.filter((u) => u.builtArea || u.class !== 'RU') ?? [];
      return [
        ...detailRows(r, l, r.buildings, (b) => [
          text(l.building.drawn),
          text(b.id),
          orMissing(b.use, (use) => text(l.buildingUse(use))),
          orMissing(b.floors, (n) => number(n)),
          area(b.builtArea),
          year(b.year),
          number(multiPolygonArea(b.geometry), FORMAT.decimal),
          missing,
        ]),
        ...detailRows(r, l, { ...r.attributes, value: units }, (u) => [
          text(l.building.registered),
          text(u.ref20),
          orMissing(u.use ?? (u.class && l.plotClass(u.class)), text),
          missing,
          area(u.builtArea),
          year(u.year),
          missing,
          orMissing(u.address, text),
        ]),
      ];
    }),
  );
}

function verticesSheet(reports: PlotReport[], l: XlsxLabels): SheetSpec {
  const { columns: c } = l;
  return detailSheet(
    l,
    l.sheets.vertices,
    [
      { header: c.part, width: 9 },
      { header: c.ring, width: 14 },
      { header: c.vertex, width: 10 },
      { header: c.lat, width: 14 },
      { header: c.lon, width: 14 },
      { header: c.x, width: 14 },
      { header: c.y, width: 14 },
    ],
    reports.flatMap((r) =>
      r.parcel.geometry.flatMap((polygon, part) =>
        polygon.flatMap((ring, hole) =>
          // The last point of a ring repeats the first one.
          ring.slice(0, -1).map((p, i) => {
            const [lon, lat] = toLonLat(p);
            return [
              plotName(r),
              text(r.ref14),
              number(part + 1),
              text(hole === 0 ? l.ring.outer : l.ring.hole(hole)),
              number(i + 1),
              number(round(lat, 7), FORMAT.vertexDegrees),
              number(round(lon, 7), FORMAT.vertexDegrees),
              number(p[0], FORMAT.utm),
              number(p[1], FORMAT.utm),
            ];
          }),
        ),
      ),
    ),
  );
}

type Provenance = Omit<Sourced<unknown>, 'value'>;

/** Where each group of data of a plot comes from. */
function provenance(r: PlotReport): Record<SourceGroup, Provenance> {
  const { parcel, attributes } = r;
  const own = { date: null, status: 'ok' } as const;
  return {
    parcel: {
      source: 'catastro-wfs',
      date: parcel.validFrom,
      fetchedAt: parcel.fetchedAt,
      status: 'ok',
      stale: parcel.stale,
    },
    attributes,
    buildings: r.buildings,
    measures: { ...own, source: 'calculo' },
    ferrado: {
      source: 'ferrados',
      date: null,
      status: r.ferrado ? 'ok' : attributes.status === 'error' ? 'error' : 'missing',
    },
    terrain: r.terrain,
    vegetation: r.vegetation,
    access: r.access,
    sigpac: r.sigpac,
    mvmc: r.mvmc,
    natura: r.natura,
    protected: r.protectedAreas,
    fires: r.fires,
    geology: r.geology,
    water: r.water,
  };
}

function sourcesSheet(reports: PlotReport[], l: XlsxLabels, failed: WorkbookOptions['failed']): SheetSpec {
  const { columns: c } = l;
  const tones = { ok: undefined, missing: 'missing', error: 'error' } as const;
  const rows = reports.flatMap((r) =>
    Object.entries(provenance(r)).map(([group, p]) => {
      const info = SOURCES[p.source];
      const status = l.status[p.status] + (p.stale ? ` (${l.status.stale})` : '');
      return [
        plotName(r),
        text(r.ref14),
        text(l.sourceGroups[group as SourceGroup]),
        { value: status, tone: tones[p.status] },
        text(p.estimate ? l.yes : l.no),
        text(l.sourceName(p.source)),
        { value: info.owner || null },
        text(p.date ? l.date(p.date) : l.noDate),
        p.fetchedAt ? { value: new Date(p.fetchedAt), format: FORMAT.dateTime } : text(l.noDate),
        { value: info.licence || null },
        { value: info.attribution || null },
        info.url ? { value: l.links.open, href: info.url } : { value: null },
      ];
    }),
  );
  const spec = detailSheet(
    l,
    l.sheets.sources,
    [
      { header: c.group, width: 26 },
      { header: c.status, width: 20 },
      { header: c.estimate, width: 12 },
      { header: c.source, width: 44 },
      { header: c.owner, width: 48 },
      { header: c.dataDate, width: 22 },
      { header: c.fetched, width: 17 },
      { header: c.licence, width: 44 },
      { header: c.attribution, width: 44 },
      { header: c.officialPage, width: 18 },
    ],
    rows,
  );
  const lost = (failed ?? []).map((f) => `${f.ref14}: ${f.reason}`);
  const intro = [
    l.notices.title,
    ...l.notices.lines,
    ...(lost.length > 0 ? [l.notices.failed, ...lost] : []),
  ];
  return { ...spec, intro };
}

/** Real .xlsx with numbers as numbers and dates as dates. */
export async function buildWorkbook(
  reports: PlotReport[],
  labels: XlsxLabels,
  opts: WorkbookOptions,
): Promise<Blob> {
  return writeWorkbook(
    [
      plotsSheet(reports, labels),
      cropsSheet(reports, labels),
      sigpacSheet(reports, labels),
      buildingsSheet(reports, labels),
      verticesSheet(reports, labels),
      sourcesSheet(reports, labels, opts.failed),
    ],
    labels.title,
    opts.generatedAt,
  );
}
