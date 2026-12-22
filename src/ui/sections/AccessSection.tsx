import { useStore, type LoadedPlot, type Scope } from '../../app/store';
import { compassPoint, directionsUrl, placeUrl, qrSvg } from '../../access';
import { useResource } from '../../app/resources';
import type { AccessPoint } from '../../domain/types';
import { useI18n } from '../../i18n';
import { DataList, DataRow } from '../common/DataList';
import { Icon } from '../common/Icon';
import { Segmented } from '../common/Segmented';
import { SourcedView } from '../common/Status';
import { WhenNear } from '../common/WhenNear';
import { useAccess } from './useAccess';

/** Under this distance the road touches the plot for any practical purpose. */
const TOUCHING = 3;
const MAX_SEARCH_KM = 3;

function AccessFigures({ access }: { access: AccessPoint }) {
  const { t, f } = useI18n();
  const { road, walkDistance, bearing } = access;
  const surface = road.paved === null ? null : road.paved ? t('access.paved') : t('access.unpaved');
  return (
    <DataList>
      <DataRow label={t('access.road')} value={t(`access.kind.${road.kind}`)} note={road.name} />
      <DataRow label={t('access.surface')} value={surface} />
      <DataRow
        label={t('access.walk')}
        value={walkDistance < TOUCHING ? t('access.touching') : f.distance(walkDistance)}
        note={
          walkDistance >= TOUCHING && bearing !== null
            ? t('access.direction', {
                direction: t(`dir.${compassPoint(bearing)}`),
                degrees: f.degrees(bearing),
              })
            : null
        }
      />
    </DataList>
  );
}

function Qr({ url }: { url: string }) {
  const { t } = useI18n();
  const svg = useResource({ key: `qr:${url}`, load: () => qrSvg(url) });
  if (svg.status !== 'ok') return null;
  return (
    <figure className="qr">
      <img src={`data:image/svg+xml;utf8,${encodeURIComponent(svg.value)}`} alt={t('access.qrAlt')} />
      <figcaption>{t('access.qr')}</figcaption>
    </figure>
  );
}

function SingleAccess({ plot }: { plot: LoadedPlot }) {
  const { t } = useI18n();
  const { resource, chosen, paved } = useAccess(plot);
  return (
    <>
      <SourcedView
        resource={resource}
        source="ign-transportes"
        loadingLabel={t('access.loading')}
        missing={t('access.none', { km: MAX_SEARCH_KM })}
      >
        {(result) =>
          chosen ? (
            <>
              {result.nearestPaved && (
                <Segmented
                  legend={t('access.option')}
                  value={paved ? 'paved' : 'nearest'}
                  onChange={(v) => useStore.setState({ accessPaved: v === 'paved' })}
                  options={[
                    { value: 'nearest', label: t('access.nearest') },
                    { value: 'paved', label: t('access.nearestPaved') },
                  ]}
                />
              )}
              <AccessFigures access={chosen} />
              {chosen.road.kind === 'track' && <p className="explain">{t('access.trackNotice')}</p>}
            </>
          ) : (
            <p className="missing">{t('access.none', { km: result.searchedRadius / 1000 })}</p>
          )
        }
      </SourcedView>
      <div className="button-stack">
        {chosen && (
          <a className="button route" href={directionsUrl(chosen.point)} target="_blank" rel="noreferrer">
            <Icon name="route" size={20} />
            {t('access.go')}
          </a>
        )}
        <a className="button" href={placeUrl(plot.metrics.centralPoint)} target="_blank" rel="noreferrer">
          <Icon name="pick" size={20} />
          {t('access.viewPlot')}
        </a>
      </div>
      <Qr url={chosen ? directionsUrl(chosen.point) : placeUrl(plot.metrics.centralPoint)} />
      <p className="note">{t('access.notice')}</p>
    </>
  );
}

function CompactAccess({ plot }: { plot: LoadedPlot }) {
  const { t, f } = useI18n();
  const { resource, chosen } = useAccess(plot);
  return (
    <div className="context-layer">
      <h3>
        <code>{plot.ref14}</code>
      </h3>
      <SourcedView
        resource={resource}
        source="ign-transportes"
        loadingLabel={t('access.loading')}
        missing={t('access.none', { km: MAX_SEARCH_KM })}
      >
        {(result) =>
          chosen ? (
            <p>
              {t(`access.kind.${chosen.road.kind}`)},{' '}
              {chosen.walkDistance < TOUCHING ? t('access.touching') : f.distance(chosen.walkDistance)}
            </p>
          ) : (
            <p className="missing">{t('access.none', { km: result.searchedRadius / 1000 })}</p>
          )
        }
      </SourcedView>
      <a
        className="button route"
        href={chosen ? directionsUrl(chosen.point) : placeUrl(plot.metrics.centralPoint)}
        target="_blank"
        rel="noreferrer"
      >
        <Icon name={chosen ? 'route' : 'pick'} size={20} />
        {chosen ? t('access.go') : t('access.viewPlot')}
      </a>
    </div>
  );
}

export function AccessSection({ scope }: { scope: Scope }) {
  const { t } = useI18n();
  if (scope.plots.length === 1) return <SingleAccess plot={scope.plots[0]} />;
  return (
    <>
      {scope.plots.map((plot) => (
        <WhenNear key={plot.ref14}>
          <CompactAccess plot={plot} />
        </WhenNear>
      ))}
      <p className="note">{t('access.notice')}</p>
    </>
  );
}
