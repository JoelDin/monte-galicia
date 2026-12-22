import { setNote, useList } from '../../app/list';
import { useI18n } from '../../i18n';

export function NotesField({ ref14, id }: { ref14: string; id?: string }) {
  const { t } = useI18n();
  const notes = useList((s) => s.notes[ref14]?.notes ?? '');
  return (
    <textarea
      id={id}
      className="notes-field"
      rows={2}
      value={notes}
      placeholder={t('list.notesPlaceholder')}
      aria-label={id ? undefined : t('list.notesOf', { ref: ref14 })}
      maxLength={2000}
      onChange={(e) => setNote(ref14, { notes: e.target.value })}
    />
  );
}
