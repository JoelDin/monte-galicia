import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { Municipality } from '../../domain/types';
import { useI18n } from '../../i18n';

/** Accents and articles are ignored, so "coruna" finds "A Coruña". */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

interface Props {
  options: Municipality[];
  value: Municipality | null;
  onChange: (value: Municipality | null) => void;
  disabled?: boolean;
}

export function MunicipalityCombobox({ options, value, onChange, disabled = false }: Props) {
  const { t } = useI18n();
  const id = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [cursor, setCursor] = useState(0);
  const [open, setOpen] = useState(false);

  const matches = useMemo(() => {
    const wanted = fold(query ?? '').trim();
    const found = options.filter((m) => fold(m.name).includes(wanted));
    return found.sort(
      (a, b) => Number(fold(b.name).startsWith(wanted)) - Number(fold(a.name).startsWith(wanted)),
    );
  }, [options, query]);

  const choose = (m: Municipality | undefined) => {
    if (m) onChange(m);
    setQuery(null);
    setCursor(0);
    setOpen(false);
  };

  const unfold = () => {
    if (query === null)
      setCursor(
        Math.max(
          0,
          matches.findIndex((m) => m.code === value?.code),
        ),
      );
    setOpen(true);
  };

  /** What was typed is never swapped for the previous municipality: that would open a plot somewhere else. */
  const leave = () => {
    setOpen(false);
    if (query === null) return choose(undefined);
    const typed = fold(query).trim();
    if (typed === '') return onChange(null);
    const exact = matches.filter((m) => fold(m.name) === typed);
    if (exact.length === 1) return choose(exact[0]);
    if (matches.length === 1 || cursor > 0) return choose(matches[cursor]);
    onChange(null);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return unfold();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = Math.min(matches.length - 1, Math.max(0, cursor + step));
      setCursor(next);
      document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (matches[cursor]) choose(matches[cursor]);
      else leave();
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      choose(undefined);
    }
  };

  return (
    <div className="combobox">
      <label htmlFor={id}>{t('search.municipality')}</label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-invalid={!open && query !== null}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[cursor] ? `${id}-${cursor}` : undefined}
        autoComplete="off"
        disabled={disabled}
        value={query ?? value?.name ?? ''}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setQuery(e.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onClick={(e) => {
          // The click undoes the selection made on focus, and typing would add to the name.
          if (query === null) e.currentTarget.select();
          unfold();
        }}
        onBlur={leave}
        onKeyDown={onKeyDown}
      />
      <ul id={`${id}-list`} role="listbox" aria-label={t('search.municipality')} hidden={!open}>
        {matches.map((m, i) => (
          <li
            key={m.code}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === cursor}
            // mousedown, not click: the input's blur would close the list first
            onMouseDown={(e) => {
              e.preventDefault();
              choose(m);
            }}
          >
            {m.name}
          </li>
        ))}
        {matches.length === 0 && <li className="missing">{t('search.noMunicipality')}</li>}
      </ul>
    </div>
  );
}
