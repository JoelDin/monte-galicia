import { useEffect, useRef } from 'react';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { ListFileButton } from './ListFileButton';
import { closeListJob, useListJob, type ListJob } from './listJob';
import { ListReview } from './ListReview';

function Content({ job }: { job: ListJob }) {
  const { t } = useI18n();
  switch (job.status) {
    case 'idle':
      return null;
    case 'reading':
      return (
        <div className="file-review">
          <label className="excel-progress">
            <span role="status">
              {job.total > 0
                ? t('file.resolving', { done: job.done, total: job.total })
                : t('file.reading', { file: job.file })}
            </span>
            <progress {...(job.total > 0 ? { value: job.done, max: job.total } : {})} />
          </label>
          <div className="button-row">
            <button type="button" className="button" onClick={closeListJob}>
              {t('action.cancel')}
            </button>
          </div>
        </div>
      );
    case 'review':
      return <ListReview file={job.file} result={job.result} />;
    case 'failed':
      return (
        <div className="file-review">
          <div className="failure" role="alert">
            <Icon name="warning" />
            <p>
              {job.message === 'lidar-needs-plot'
                ? t('file.lidarNeedsPlot')
                : job.message === 'aborted'
                  ? t('error.aborted')
                  : t(`file.error.${job.message}`)}
            </p>
          </div>
          {job.message !== 'lidar-needs-plot' && (
            <>
              <p className="hint">{t('file.hint')}</p>
              <div className="button-row">
                <ListFileButton className="button primary" />
              </div>
            </>
          )}
        </div>
      );
  }
}

/** Steps of loading a list from a file: reading, summary to confirm, or what went wrong. */
export function ListDialog() {
  const { t } = useI18n();
  const job = useListJob((s) => s.job);
  const ref = useRef<HTMLDialogElement>(null);
  const open = job.status !== 'idle';
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open) ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} className="file-dialog" aria-labelledby="file-title" onClose={closeListJob}>
      {open && (
        <>
          <header className="image-head">
            <h2 id="file-title">{t('file.title')}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label={t('action.close')}
              onClick={closeListJob}
            >
              <Icon name="close" />
            </button>
          </header>
          <Content job={job} />
        </>
      )}
    </dialog>
  );
}
