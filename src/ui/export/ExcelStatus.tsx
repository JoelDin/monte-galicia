import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { cancelExcel, closeExcelReport, useExcelJob, type ExcelJob } from './excelJob';

function Result({ job }: { job: Extract<ExcelJob, { status: 'done' }> }) {
  const { t } = useI18n();
  const { file, count, failed, partial, own } = job;
  return (
    <div className="excel-result">
      <p>
        {file === null
          ? t('excel.nothing')
          : count === 1
            ? t('excel.doneOne', { file })
            : t('excel.done', { file, n: count })}
      </p>
      {own.length > 0 && <p>{t('excel.ownData', { names: own.join(', ') })}</p>}
      {failed.length > 0 && (
        <>
          <p>{t('excel.failed', { n: failed.length })}</p>
          <ul>
            {failed.map((f) => (
              <li key={f.ref14}>
                <code>{f.ref14}</code> {f.code === 'not-found' ? t('plots.notFound') : t(`error.${f.code}`)}
              </li>
            ))}
          </ul>
        </>
      )}
      {partial.length > 0 && (
        <>
          <p>{t('excel.partial')}</p>
          <ul>
            {partial.map((p) => (
              <li key={p.ref14}>
                <code>{p.ref14}</code> {p.sources.map((s) => t(`source.${s}`)).join(', ')}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Progress and result of the export to Excel, next to the button that started it. */
export function ExcelStatus() {
  const { t } = useI18n();
  const job = useExcelJob((s) => s.job);
  if (job.status === 'idle') return null;
  if (job.status === 'running') {
    const text =
      job.done < job.total ? t('excel.running', { done: job.done, total: job.total }) : t('excel.writing');
    return (
      <div className="excel-status">
        <label className="excel-progress">
          <span role="status">{text}</span>
          <progress value={job.done} max={job.total} />
        </label>
        <button type="button" className="button small" onClick={cancelExcel}>
          {t('action.cancel')}
        </button>
      </div>
    );
  }
  const clean = job.status === 'done' && job.file && job.failed.length + job.partial.length === 0;
  return (
    <div
      className={`excel-status ${clean || job.status === 'cancelled' ? '' : 'has-problems'}`}
      role="status"
    >
      {job.status === 'done' ? (
        <Result job={job} />
      ) : (
        <p className="excel-result">{t(job.status === 'cancelled' ? 'excel.cancelled' : 'excel.broken')}</p>
      )}
      <button type="button" className="icon-button" aria-label={t('action.close')} onClick={closeExcelReport}>
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
