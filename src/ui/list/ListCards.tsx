import { useState } from 'react';
import { removePlot, retryPlot, showOnMap, toggleChosen } from '../../app/actions';
import { useList } from '../../app/list';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { COLUMNS, SORTABLE, type Sort, type Totals } from './columns';
import { ListCell } from './ListCell';
import { NameField } from './NameField';
import { NotesField } from './NotesField';
import { useSeenRef } from './seen';
import type { ListRow } from './useListRows';

function Card({ row }: { row: ListRow }) {
  const { t, f } = useI18n();
  const chosen = useStore((s) => s.chosen.includes(row.ref14));
  const hasNotes = useList((s) => !!s.notes[row.ref14]?.notes);
  const seenRef = useSeenRef<HTMLLIElement>(row.ref14);
  const [open, setOpen] = useState(false);
  const { ref14, plot } = row;
  return (
    <li ref={seenRef} className={`list-card ${chosen ? 'is-chosen' : ''}`}>
      <div className="card-head">
        <label className="card-check">
          <input
            type="checkbox"
            checked={chosen}
            disabled={!row.loaded}
            onChange={() => toggleChosen(ref14)}
            aria-label={t('list.choose', { ref: row.name ?? ref14 })}
          />
        </label>
        <NameField ref14={ref14} />
        <button
          type="button"
          className="icon-button"
          aria-label={t('list.remove', { ref: row.name ?? ref14 })}
          onClick={() => removePlot(ref14)}
        >
          <Icon name="close" size={18} />
        </button>
      </div>
      <p className="card-ref">
        <code>{ref14}</code>
        {row.area !== null && <strong>{f.ha(row.area)}</strong>}
      </p>
      {plot.status === 'error' ? (
        <p className="cell-error">
          <span>{plot.code === 'not-found' ? t('plots.notFound') : t(`error.${plot.code}`)}</span>
          <button type="button" className="link-button" onClick={() => retryPlot(ref14)}>
            {t('action.retry')}
          </button>
        </p>
      ) : (
        <dl className="card-data">
          {COLUMNS.filter((c) => c.id !== 'hectares').map((c) => (
            <div key={c.id} className={`cell-${c.id}`}>
              <dt>{t(c.label)}</dt>
              <dd>
                <ListCell cell={row.loaded ? c.render(row, f) : { state: 'loading' }} row={row} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="button-row">
        <button
          type="button"
          className="button small"
          disabled={!row.loaded}
          onClick={() => showOnMap(ref14)}
        >
          <Icon name="pick" size={18} />
          {t('list.showOnMap')}
        </button>
        <button
          type="button"
          className={`button small ${hasNotes ? 'has-notes' : ''}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="note" size={18} />
          {t('list.notes')}
        </button>
      </div>
      {open && <NotesField ref14={ref14} />}
    </li>
  );
}

function SortControl({ sort, onSort }: { sort: Sort | null; onSort: (sort: Sort | null) => void }) {
  const { t } = useI18n();
  return (
    <div className="list-sort">
      <label>
        <span>{t('list.sortBy')}</span>
        <select
          value={sort?.column ?? ''}
          onChange={(e) => onSort(e.target.value ? { column: e.target.value, descending: false } : null)}
        >
          <option value="">{t('list.sortAdded')}</option>
          {SORTABLE.map((c) => (
            <option key={c.id} value={c.id}>
              {t(c.label)}
            </option>
          ))}
        </select>
      </label>
      {sort && (
        <button
          type="button"
          className={`icon-button ${sort.descending ? '' : 'is-ascending'}`}
          aria-label={t(sort.descending ? 'list.sortDesc' : 'list.sortAsc')}
          onClick={() => onSort({ ...sort, descending: !sort.descending })}
        >
          <Icon name="chevron" size={20} />
        </button>
      )}
    </div>
  );
}

interface Props {
  rows: ListRow[];
  totals: Totals;
  sort: Sort | null;
  onSort: (sort: Sort | null) => void;
}

/** The list for narrow screens: one block per plot instead of a table to scroll sideways. */
export function ListCards({ rows, totals, sort, onSort }: Props) {
  const { t, f } = useI18n();
  const chosen = useStore((s) => s.chosen);
  return (
    <>
      {rows.length > 1 && <SortControl sort={sort} onSort={onSort} />}
      <ul className="list-cards">
        {rows.map((row) => (
          <Card key={row.ref14} row={row} />
        ))}
      </ul>
      {totals.count > 1 && (
        <p className="cards-total">
          <span>{chosen.length > 0 ? t('list.totalChosen', { n: totals.count }) : t('list.total')}</span>
          <strong>{f.ha(totals.area)}</strong>
          <span>{f.m2(totals.area)}</span>
          {totals.ferrados !== null && (
            <span>{t('measures.ferradosValue', { n: f.ferrados(totals.ferrados) })}</span>
          )}
        </p>
      )}
    </>
  );
}
