import { useEffect, useRef } from 'react';
import { undoRemove } from '../../app/actions';
import { nameOf, useList } from '../../app/list';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';

/** Long enough to read it and reach the button. */
const VISIBLE_MS = 12_000;

/** A plot leaves the list with a single tap, so for a while it can come back with another one. */
export function UndoNotice() {
  const { t } = useI18n();
  const removed = useStore((s) => s.removed);
  const name = useList((s) => (removed ? nameOf(s.notes, removed.ref14) : null));
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!removed) return;
    // The button that removed the plot is gone, and the keyboard would start again from the top of the page.
    if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
    const timer = setInterval(() => {
      if (document.activeElement !== button.current) useStore.setState({ removed: null });
    }, VISIBLE_MS);
    return () => clearInterval(timer);
  }, [removed]);
  if (!removed) return null;
  return (
    <div className="undo-notice" role="status">
      <p>{t('plots.removed', { ref: name ?? removed.ref14 })}</p>
      <button ref={button} type="button" className="button small" onClick={undoRemove}>
        <Icon name="retry" size={16} />
        {t('plots.undo')}
      </button>
    </div>
  );
}
