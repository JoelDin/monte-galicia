import { toggleOverlay } from '../../app/actions';
import { buildingsRequest, contextRequest } from '../../app/requests';
import { useResourceList, type ResourceRequest } from '../../app/resources';
import { OVERLAY_IDS, useStore, type BaseId, type LoadedPlot, type OverlayId } from '../../app/store';
import { useScope } from '../../app/useScope';
import type { Sourced } from '../../domain/types';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { isDrawnAt } from '../../map/overlayLayers';
import { useMapView } from '../../map/viewStore';
import { useNeighbours } from './NeighboursLayer';
import { CONTEXT_OVERLAYS } from './OverlayData';

const BASES: BaseId[] = ['ortho', 'topo', 'relief', 'osm'];
type VectorId = keyof typeof CONTEXT_OVERLAYS | 'buildings';
const isVector = (id: OverlayId): id is VectorId => id === 'buildings' || id in CONTEXT_OVERLAYS;

/** Tells apart "nothing here" from "still loading" and "the service failed" when a layer looks empty. */
function VectorStatus({ id, plots }: { id: VectorId; plots: LoadedPlot[] }) {
  const { t } = useI18n();
  const results = useResourceList<Sourced<unknown[]>>(
    plots.map((p): ResourceRequest<Sourced<unknown[]>> => {
      if (id === 'buildings') return buildingsRequest(p.ref14, p.parcel.geometry);
      return contextRequest(CONTEXT_OVERLAYS[id], p.ref14, p.parcel.geometry);
    }),
  );
  if (plots.length === 0) return <span className="layer-status">{t('layers.needsPlot')}</span>;
  if (results.some((r) => r.status === 'error' || r.value?.status === 'error'))
    return <span className="layer-status is-error">{t('layers.failed')}</span>;
  if (results.some((r) => r.status !== 'ok'))
    return <span className="layer-status">{t('status.loading')}</span>;
  const count = results.reduce((sum, r) => sum + (r.value?.value?.length ?? 0), 0);
  return (
    <span className="layer-status">{count === 0 ? t('layers.none') : t('layers.count', { n: count })}</span>
  );
}

function NeighboursStatus() {
  const { t } = useI18n();
  const { resource, tooFar } = useNeighbours();
  const text = tooFar
    ? t('layers.zoomIn')
    : resource.status === 'error'
      ? t('layers.failed')
      : resource.status === 'ok'
        ? t('layers.tapNeighbour')
        : t('status.loading');
  return <span className="layer-status">{text}</span>;
}

export function LayersPanel({ onClose }: { onClose: () => void }) {
  const { t, f } = useI18n();
  const plots = useStore((s) => s.plots);
  const base = useStore((s) => s.base) ?? (plots.length > 0 ? 'ortho' : 'topo');
  const overlays = useStore((s) => s.overlays);
  const opacity = useStore((s) => s.cadastreOpacity);
  const scope = useScope();
  const resolution = useMapView((s) => s.resolution);
  return (
    <div
      className="layers-panel"
      role="dialog"
      aria-label={t('map.layers')}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="floating-head">
        <h2>{t('map.layers')}</h2>
        <button type="button" className="icon-button" aria-label={t('action.close')} onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </div>
      <fieldset>
        <legend>{t('layers.base')}</legend>
        {BASES.map((id) => (
          <label key={id} className="check-row">
            <input
              type="radio"
              name="base"
              checked={base === id}
              onChange={() => useStore.setState({ base: id })}
            />
            <span>{t(`base.${id}`)}</span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>{t('layers.overlays')}</legend>
        {OVERLAY_IDS.map((id) => (
          <div key={id}>
            <label className="check-row">
              <input type="checkbox" checked={overlays[id]} onChange={() => toggleOverlay(id)} />
              <span className={`swatch swatch-${id}`} aria-hidden="true" />
              <span>
                {t(`overlay.${id}`)}
                {overlays[id] && id !== 'neighbours' && !isDrawnAt(id, resolution) && (
                  <span className="layer-status">{t('layers.zoomInLayer')}</span>
                )}
                {overlays[id] && isVector(id) && <VectorStatus id={id} plots={scope?.plots ?? []} />}
                {overlays[id] && id === 'neighbours' && <NeighboursStatus />}
              </span>
            </label>
            {id === 'cadastre' && overlays.cadastre && (
              <label className="range-row">
                <span>{t('layers.opacity')}</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={(e) => useStore.setState({ cadastreOpacity: Number(e.target.value) })}
                />
                <output>{f.percent(opacity)}</output>
              </label>
            )}
          </div>
        ))}
      </fieldset>
    </div>
  );
}
