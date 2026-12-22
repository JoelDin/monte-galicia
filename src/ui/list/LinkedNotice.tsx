import { keepLinkedPlots, openSavedList } from '../../app/actions';
import { useList } from '../../app/list';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';

/** Shown while the plots on screen come from a link and not from the saved list. */
export function LinkedNotice() {
  const { t } = useI18n();
  const linked = useStore((s) => s.linked);
  const returned = useStore((s) => s.returned);
  const plots = useStore((s) => s.plots);
  const saved = useList((s) => s.saved);
  if (!linked) return null;
  const hasNew = plots.some((p) => !saved.includes(p.ref14));
  return (
    <div className="linked-notice" role="status">
      <p>{t(returned ? 'linked.returned' : 'linked.text')}</p>
      <div className="button-row">
        {hasNew && (
          <button type="button" className="button small primary" onClick={keepLinkedPlots}>
            {t('linked.keep')}
          </button>
        )}
        <button type="button" className="button small" onClick={openSavedList}>
          {t('linked.open')}
        </button>
      </div>
    </div>
  );
}
