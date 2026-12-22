import { useId, useState } from 'react';
import { useList } from '../../app/list';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { NameField } from './NameField';
import { NotesField } from './NotesField';

/** Own name and notes of the plot on the panel. */
export function NoteEditor({ ref14 }: { ref14: string }) {
  const { t } = useI18n();
  const id = useId();
  const note = useList((s) => s.notes[ref14]);
  const [editing, setEditing] = useState(false);

  if (!editing) {
    return (
      <div className="note-view">
        {note?.notes && <p>{note.notes}</p>}
        <button type="button" className="link-button" onClick={() => setEditing(true)}>
          <Icon name="note" size={16} />
          {note ? t('note.edit') : t('note.add')}
        </button>
      </div>
    );
  }
  return (
    <form
      className="note-editor"
      onSubmit={(e) => {
        e.preventDefault();
        setEditing(false);
      }}
    >
      <label htmlFor={`${id}-name`}>{t('note.name')}</label>
      <NameField ref14={ref14} id={`${id}-name`} />
      <label htmlFor={`${id}-notes`}>{t('list.notes')}</label>
      <NotesField ref14={ref14} id={`${id}-notes`} />
      <p className="hint">{t('list.localOnly')}</p>
      <button type="submit" className="button">
        {t('note.done')}
      </button>
    </form>
  );
}
