import { accessRequest, attributesRequest, terrainSummaryRequest } from '../../app/requests';
import { resourceEntry } from '../../app/resources';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import type { Cell, ListRow } from './useListRows';

function retryAll(row: ListRow): void {
  if (!row.loaded) return;
  const { geometry } = row.loaded.parcel;
  if ([row.municipality, row.place, row.use].some((c) => c.state === 'failed'))
    resourceEntry(attributesRequest(row.ref14)).retry();
  if (row.elevation.state === 'failed') resourceEntry(terrainSummaryRequest(row.ref14, geometry)).retry();
  if (row.access.state === 'failed') resourceEntry(accessRequest(row.ref14, geometry)).retry();
}

export function ListCell({ cell, row }: { cell: Cell<string>; row: ListRow }) {
  const { t } = useI18n();
  switch (cell.state) {
    case 'ok':
      return <span title={cell.value.length > 24 ? cell.value : undefined}>{cell.value}</span>;
    case 'missing':
      return (
        <span className="missing" title={t('status.missing')}>
          –<span className="visually-hidden"> {t('status.missing')}</span>
        </span>
      );
    case 'loading':
      return (
        <span className="cell-loading">
          <span className="visually-hidden">{t('status.loading')}</span>
        </span>
      );
    case 'failed':
      return (
        <button
          type="button"
          className="cell-failed"
          title={t('list.retryCell')}
          aria-label={t('list.retryCell')}
          onClick={() => retryAll(row)}
        >
          <Icon name="retry" size={14} />
          {t('list.failedCell')}
        </button>
      );
  }
}
