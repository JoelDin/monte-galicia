import { SOURCES } from '../../domain/sources';
import type { SourceId } from '../../domain/types';
import { useI18n } from '../../i18n';
import { Icon } from './Icon';

interface Props {
  source: SourceId;
  /** Date or period of the data; null when the service does not say. */
  date?: string | null;
  fetchedAt?: string;
  stale?: boolean;
  estimate?: boolean;
}

/** Source and date next to the values. Opens in place, so it works the same with touch and keyboard. */
export function Provenance({ source, date = null, fetchedAt, stale = false, estimate = false }: Props) {
  const { t, f } = useI18n();
  const info = SOURCES[source];
  const own = source === 'calculo';
  // Live services rarely date their data: then the day it was read is what can be said.
  const when = date
    ? f.date(date)
    : fetchedAt
      ? t('prov.fetchedOn', { date: f.day(fetchedAt) })
      : t('prov.noDate');
  return (
    <details className="provenance">
      <summary>
        {estimate && <span className="estimate">{t('prov.estimate')}</span>}
        <span>
          {t(`source.${source}`)}
          {!own && `, ${when}`}
        </span>
        <Icon name="info" size={15} />
        {stale && fetchedAt && <span className="stale">{t('prov.stale', { date: f.day(fetchedAt) })}</span>}
      </summary>
      <dl>
        <dt>{t('prov.source')}</dt>
        <dd>{own ? t('prov.ownCalculation') : info.name}</dd>
        {info.owner && (
          <>
            <dt>{t('prov.owner')}</dt>
            <dd>{info.owner}</dd>
          </>
        )}
        {!own && (
          <>
            <dt>{t('prov.dataDate')}</dt>
            <dd>{date ? f.date(date) : t('prov.noDate')}</dd>
          </>
        )}
        {fetchedAt && (
          <>
            <dt>{t('prov.fetched')}</dt>
            <dd>{f.date(fetchedAt)}</dd>
          </>
        )}
        {info.licence && (
          <>
            <dt>{t('prov.licence')}</dt>
            <dd>{info.licence}</dd>
          </>
        )}
      </dl>
      {info.url && (
        <a href={info.url} target="_blank" rel="noreferrer">
          {t('prov.open')} <Icon name="external" size={14} />
        </a>
      )}
    </details>
  );
}
