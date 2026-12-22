import { useState, type MouseEvent } from 'react';
import { removePlot, retryPlot, showOnMap, toggleChosen } from '../../app/actions';
import { useList } from '../../app/list';
import { useStore } from '../../app/store';
import { useI18n, type MessageKey } from '../../i18n';
import { Icon } from '../common/Icon';
import { COLUMNS, type Sort, type Totals } from './columns';
import { ListCell } from './ListCell';
import { NameField } from './NameField';
import { NotesField } from './NotesField';
import { useSeenRef } from './seen';
import type { ListRow } from './useListRows';

interface Props {
  rows: ListRow[];
  totals: Totals;
  sort: Sort | null;
  onSort: (sort: Sort | null) => void;
}

const WIDTH = COLUMNS.length + 5;

function SortHeader({
  id,
  label,
  numeric,
  sort,
  onSort,
}: { id: string; label: MessageKey; numeric?: boolean } & Pick<Props, 'sort' | 'onSort'>) {
  const { t } = useI18n();
  const current = sort?.column === id;
  // Third press: back to the order in which they were added.
  const next = !current
    ? { column: id, descending: false }
    : sort.descending
      ? null
      : { ...sort, descending: true };
  return (
    <th
      scope="col"
      className={numeric ? 'is-numeric' : undefined}
      aria-sort={current ? (sort.descending ? 'descending' : 'ascending') : undefined}
    >
      <button type="button" onClick={() => onSort(next)}>
        <span>{t(label)}</span>
        <Icon name="chevron" size={14} />
      </button>
    </th>
  );
}

function Row({ row }: { row: ListRow }) {
  const { t, f } = useI18n();
  const chosen = useStore((s) => s.chosen.includes(row.ref14));
  const hasNotes = useList((s) => !!s.notes[row.ref14]?.notes);
  const seenRef = useSeenRef<HTMLTableRowElement>(row.ref14);
  const [open, setOpen] = useState(false);
  const { ref14, plot } = row;

  const onRowClick = (event: MouseEvent<HTMLElement>) => {
    if (event.target instanceof Element && event.target.closest('button, input, textarea')) return;
    // Selecting text to copy it is not a click on the plot.
    if (row.loaded && !window.getSelection()?.toString()) showOnMap(ref14);
  };

  return (
    <>
      <tr
        ref={seenRef}
        className={`${chosen ? 'is-chosen' : ''} ${row.loaded ? 'is-link' : ''}`}
        onClick={onRowClick}
      >
        <td className="cell-check">
          <label>
            <input
              type="checkbox"
              checked={chosen}
              disabled={!row.loaded}
              onChange={() => toggleChosen(ref14)}
              aria-label={t('list.choose', { ref: row.name ?? ref14 })}
            />
          </label>
        </td>
        <td className="cell-name">
          <NameField ref14={ref14} />
        </td>
        <th scope="row" className="cell-ref">
          <button
            type="button"
            disabled={!row.loaded}
            onClick={() => showOnMap(ref14)}
            title={t('list.showOnMap')}
          >
            <code>{ref14}</code>
          </button>
        </th>
        {plot.status === 'error' ? (
          <td colSpan={COLUMNS.length} className="cell-error">
            <span>{plot.code === 'not-found' ? t('plots.notFound') : t(`error.${plot.code}`)}</span>
            <button type="button" className="link-button" onClick={() => retryPlot(ref14)}>
              {t('action.retry')}
            </button>
          </td>
        ) : (
          COLUMNS.map((column) => (
            <td key={column.id} className={`cell-${column.id} ${column.numeric ? 'is-numeric' : ''}`}>
              <ListCell cell={row.loaded ? column.render(row, f) : { state: 'loading' }} row={row} />
            </td>
          ))
        )}
        <td className="cell-tools">
          <button
            type="button"
            className={`icon-button ${hasNotes ? 'has-notes' : ''}`}
            aria-expanded={open}
            aria-label={t('list.notesOf', { ref: row.name ?? ref14 })}
            title={t('list.notes')}
            onClick={() => setOpen(!open)}
          >
            <Icon name="note" size={18} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t('list.remove', { ref: row.name ?? ref14 })}
            title={t('list.remove', { ref: row.name ?? ref14 })}
            onClick={() => removePlot(ref14)}
          >
            <Icon name="close" size={18} />
          </button>
        </td>
      </tr>
      {open && (
        <tr className="row-notes">
          <td />
          <td colSpan={WIDTH - 2}>
            <NotesField ref14={ref14} />
          </td>
          <td />
        </tr>
      )}
    </>
  );
}

export function ListTable({ rows, totals, sort, onSort }: Props) {
  const { t, f } = useI18n();
  const chosen = useStore((s) => s.chosen);
  const selectable = rows.filter((r) => r.loaded).map((r) => r.ref14);
  const all = selectable.length > 0 && selectable.every((r) => chosen.includes(r));
  const value: Record<string, string> = {
    official: totals.official === null ? '–' : f.num(totals.official),
    area: f.num(totals.area),
    hectares: f.num(totals.area / 10_000, 2),
    ferrados: totals.ferrados === null ? '–' : f.num(totals.ferrados, 1),
  };
  return (
    <div className="list-scroll" tabIndex={0} role="region" aria-label={t('view.listName')}>
      <table className="list-table">
        <thead>
          <tr>
            <th scope="col" className="cell-check">
              <label>
                <input
                  type="checkbox"
                  checked={all}
                  ref={(box) => {
                    if (box) box.indeterminate = !all && chosen.length > 0;
                  }}
                  onChange={() => useStore.setState({ chosen: all ? [] : selectable })}
                  aria-label={t('list.chooseAll')}
                />
              </label>
            </th>
            <SortHeader id="name" label="list.name" sort={sort} onSort={onSort} />
            <SortHeader id="ref" label="cadastre.reference" sort={sort} onSort={onSort} />
            {COLUMNS.map((c) => (
              <SortHeader key={c.id} {...c} sort={sort} onSort={onSort} />
            ))}
            <td />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Row key={row.ref14} row={row} />
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            <th scope="row" colSpan={2}>
              {chosen.length > 0 ? t('list.totalChosen', { n: totals.count }) : t('list.total')}
            </th>
            {COLUMNS.map((c) => (
              <td key={c.id} className={c.numeric ? 'is-numeric' : undefined}>
                {value[c.id]}
              </td>
            ))}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
