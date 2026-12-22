import type { ReactNode } from 'react';
import type { FailureCode, Resource } from '../../app/resources';
import type { SourceId, Sourced } from '../../domain/types';
import { useI18n } from '../../i18n';
import { Icon } from './Icon';
import { Provenance } from './Provenance';

export function Loading({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <p className="loading" role="status">
      {label ?? t('status.loading')}
    </p>
  );
}

/** Failure of one service: says which one and lets the user try again without losing the rest. */
export function Failure({
  code,
  source,
  onRetry,
}: {
  code: FailureCode;
  source?: SourceId;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="failure" role="alert">
      <Icon name="warning" size={18} />
      <p>
        {source && <strong>{t(`source.${source}`)}: </strong>}
        {t(`error.${code}`)}
      </p>
      {onRetry && (
        <button type="button" className="button small" onClick={onRetry}>
          <Icon name="retry" size={16} />
          {t('action.retry')}
        </button>
      )}
    </div>
  );
}

interface SourcedViewProps<T> {
  resource: Resource<Sourced<T>> & { retry: () => void };
  source: SourceId;
  loadingLabel?: string;
  /** Text when the source answered that it has nothing. Defaults to "Non dispoñible". */
  missing?: ReactNode;
  children: (value: T, sourced: Sourced<T>) => ReactNode;
}

/** Renders the four states every official datum can be in, always with its provenance. */
export function SourcedView<T>({ resource, source, loadingLabel, missing, children }: SourcedViewProps<T>) {
  const { t } = useI18n();
  if (resource.status === 'error')
    return <Failure code={resource.code} source={source} onRetry={resource.retry} />;
  if (resource.status !== 'ok') return <Loading label={loadingLabel} />;
  const sourced = resource.value;
  if (sourced.status === 'error')
    return <Failure code={sourced.error ?? 'network'} source={sourced.source} onRetry={resource.retry} />;
  return (
    <>
      {sourced.value === null || sourced.status === 'missing' ? (
        <p className="missing">{missing ?? t('status.missing')}</p>
      ) : (
        children(sourced.value, sourced)
      )}
      <Provenance
        source={sourced.source}
        date={sourced.date}
        fetchedAt={sourced.fetchedAt}
        stale={sourced.stale}
        estimate={sourced.estimate}
      />
    </>
  );
}
