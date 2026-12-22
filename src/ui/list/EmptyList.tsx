import { useState } from 'react';
import { emptyList } from '../../app/actions';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';

/** Removes everything, after a second press. */
export function EmptyList() {
  const { t } = useI18n();
  const count = useStore((s) => s.plots.length);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className="link-button list-empty" onClick={() => setConfirming(true)}>
        <Icon name="trash" size={16} />
        {t('list.empty')}
      </button>
    );
  }
  return (
    <div className="button-row" role="alertdialog" aria-label={t('list.empty')}>
      <button type="button" className="button" autoFocus onClick={() => setConfirming(false)}>
        {t('list.emptyKeep')}
      </button>
      <button type="button" className="button danger" onClick={emptyList}>
        {count === 1 ? t('list.empty') : t('list.emptyConfirm', { n: count })}
      </button>
    </div>
  );
}
