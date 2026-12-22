import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { addPlots } from '../../app/actions';
import { MAX_PLOTS, useList } from '../../app/list';
import { useStore, type RejectedRef } from '../../app/store';
import { useI18n } from '../../i18n';
import { parseRefcatList } from '../../lib/refcat';
import { ListFileButton } from '../import/ListFileButton';
import { RejectedText } from './RejectedText';
import { Icon } from '../common/Icon';

interface Props {
  autoFocus?: boolean;
  onDone?: () => void;
}

/** One or several references, typed or pasted as a list. Valid ones load even if others are wrong. */
export function RefInput({ autoFocus = false, onDone }: Props) {
  const { t } = useI18n();
  const id = useId();
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState<RejectedRef[]>([]);
  const [empty, setEmpty] = useState(false);
  const [tooMany, setTooMany] = useState(false);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const results = parseRefcatList(text);
    const wrong = results.filter((r): r is RejectedRef => !r.ok);
    const refs = results.flatMap((r) => (r.ok ? [r.ref14] : []));
    setEmpty(results.length === 0);
    const { saved } = useList.getState();
    const over = new Set([...saved, ...refs]).size > MAX_PLOTS;
    setTooMany(over);
    if (over) return;
    if (refs.length === 0) return setInvalid(wrong);
    // This form may disappear with the first plot, so the panel shows what could not be read.
    addPlots(refs);
    useStore.setState({ rejected: wrong });
    setInvalid([]);
    setText('');
    onDone?.();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const hasError = invalid.length > 0 || empty || tooMany;
  return (
    <form className="ref-form" onSubmit={submit} noValidate>
      <label htmlFor={id}>{t('search.refLabel')}</label>
      <div className={`ref-field ${hasError ? 'has-error' : ''}`}>
        <textarea
          id={id}
          rows={1}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => {
            setText(e.target.value);
            setEmpty(false);
            setTooMany(false);
          }}
          onKeyDown={onKeyDown}
          placeholder="27025A05600002"
          spellCheck={false}
          autoCapitalize="characters"
          autoComplete="off"
          enterKeyHint="search"
          aria-invalid={hasError}
          aria-describedby={`${id}-hint ${id}-errors`}
        />
        <button type="submit" className="button primary">
          <Icon name="search" size={20} />
          {t('search.submit')}
        </button>
      </div>
      <p id={`${id}-hint`} className="hint">
        {t('search.refHint')}
      </p>
      <ListFileButton className="link-button file-load" />
      <ul id={`${id}-errors`} className="field-errors" aria-live="polite">
        {empty && <li>{t('refcat.empty')}</li>}
        {tooMany && <li>{t('list.tooMany', { n: MAX_PLOTS })}</li>}
        {invalid.map((r) => (
          <li key={r.input}>
            <RejectedText rejected={r} />
          </li>
        ))}
      </ul>
    </form>
  );
}
