import { useEffect, useRef, useState } from 'react';
import { nameOf, setNote, useList } from '../../app/list';
import { useI18n } from '../../i18n';

/** Own name of a plot, editable in place. Saved on leaving the field: sorting while typing would move it. */
export function NameField({ ref14, id }: { ref14: string; id?: string }) {
  const { t } = useI18n();
  const saved = useList((s) => nameOf(s.notes, ref14)) ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  // Reloading, closing the tab or going back does not leave the field.
  const pending = useRef<string | null>(null);
  useEffect(() => {
    pending.current = draft;
  }, [draft]);
  useEffect(() => {
    const keep = () => {
      if (pending.current !== null) setNote(ref14, { name: pending.current });
    };
    window.addEventListener('pagehide', keep);
    document.addEventListener('visibilitychange', keep);
    return () => {
      window.removeEventListener('pagehide', keep);
      document.removeEventListener('visibilitychange', keep);
      keep();
    };
  }, [ref14]);
  return (
    <input
      id={id}
      type="text"
      className="name-field"
      value={draft ?? saved}
      placeholder={t('list.namePlaceholder')}
      aria-label={id ? undefined : t('list.nameOf', { ref: ref14 })}
      maxLength={80}
      autoComplete="off"
      enterKeyHint="done"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) setNote(ref14, { name: draft });
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setDraft(saved);
      }}
    />
  );
}
