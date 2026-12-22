import { formatDecimal } from '../../access';
import { OVERLAY_IDS, useStore } from '../../app/store';
import { SOURCES } from '../../domain/sources';
import { useI18n } from '../../i18n';
import { BASE_SOURCES } from '../../map/baseLayers';
import { OVERLAY_SOURCES, isDrawnAt } from '../../map/overlayLayers';
import { useMapView } from '../../map/viewStore';

function ScaleBar() {
  const { t, f } = useI18n();
  const resolution = useMapView((s) => s.resolution);
  const wanted = resolution * 120;
  const magnitude = 10 ** Math.floor(Math.log10(wanted));
  const metres = [5, 2, 1].map((s) => s * magnitude).find((s) => s <= wanted) ?? magnitude;
  const label = f.distance(metres).replace(/[,.]0+(?=\D)/, '');
  return (
    <div className="scale-bar" role="img" aria-label={t('map.scale', { length: label })}>
      <span className="scale-ladder" style={{ width: metres / resolution }} />
      <span>{label}</span>
    </div>
  );
}

function Position() {
  const { t } = useI18n();
  const pointer = useMapView((s) => s.pointer);
  const center = useMapView((s) => s.center);
  const at = pointer ?? center;
  if (!at) return null;
  return (
    <p className="map-position">
      <span className="visually-hidden">{pointer ? t('map.pointer') : t('map.center')}: </span>
      <code>
        {Math.round(at[0])} E {Math.round(at[1])} N
      </code>
      <code className="lonlat">{formatDecimal(at)}</code>
    </p>
  );
}

/** Attribution of what is on screen, as each licence asks. */
function Attribution() {
  const { t } = useI18n();
  const hasPlots = useStore((s) => s.plots.length > 0);
  const base = useStore((s) => s.base) ?? (hasPlots ? 'ortho' : 'topo');
  const overlays = useStore((s) => s.overlays);
  const resolution = useMapView((s) => s.resolution);
  const ids = [
    BASE_SOURCES[base],
    ...OVERLAY_IDS.filter((id) => overlays[id] && isDrawnAt(id, resolution)).map((id) => OVERLAY_SOURCES[id]),
  ];
  if (hasPlots) ids.push('catastro-wfs');
  const texts = [...new Map(ids.map((id) => [SOURCES[id].attribution, SOURCES[id].url]))];
  return (
    <p className="attribution">
      <span className="visually-hidden">{t('map.sources')}: </span>
      {texts.map(([text, url], i) => (
        <span key={text}>
          {i > 0 && ', '}
          <a href={url} target="_blank" rel="noreferrer">
            {text}
          </a>
        </span>
      ))}
    </p>
  );
}

export function MapReadout() {
  return (
    <div className="map-readout">
      <div className="readout-main">
        <ScaleBar />
        <Position />
      </div>
      <Attribution />
    </div>
  );
}
