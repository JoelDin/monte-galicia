import { useMemo, useState } from 'react';
import { useList } from '../../app/list';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { useMediaQuery } from '../common/useMediaQuery';
import { ExcelStatus } from '../export/ExcelStatus';
import { RejectedRows } from '../panel/PlotList';
import { InstallButton } from '../install/InstallButton';
import { SearchTabs } from '../search/SearchTabs';
import { sortRows, totalsOf, type Sort } from './columns';
import { EmptyList } from './EmptyList';
import { LinkedNotice } from './LinkedNotice';
import { ListActions } from './ListActions';
import { ListCards } from './ListCards';
import { ListTable } from './ListTable';
import { SeenContext, useSeen } from './seen';
import { useListRows } from './useListRows';

/** All the plots with their main data: the place to compare, name, choose and export them. */
export function ListView() {
  const { t, f } = useI18n();
  const mobile = useMediaQuery('(max-width: 1000px)');
  const plots = useStore((s) => s.plots);
  const loading = plots.filter((p) => p.status === 'loading').length;
  const failed = plots.filter((p) => p.status === 'error').length;
  const chosen = useStore((s) => s.chosen);
  const linked = useStore((s) => s.linked);
  const returned = useStore((s) => s.returned);
  const rejected = useStore((s) => s.rejected);
  const blocked = useList((s) => s.blocked);
  const [adding, setAdding] = useState(false);
  const [sort, setSort] = useState<Sort | null>(null);
  const [seen, markSeen] = useSeen();
  const rows = useListRows(plots, seen, sort?.column);
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort]);
  const totals = totalsOf(chosen.length > 0 ? rows.filter((r) => chosen.includes(r.ref14)) : rows);
  const all = totalsOf(rows);
  const View = mobile ? ListCards : ListTable;

  return (
    <main className="list-view">
      <LinkedNotice />
      <header className="list-head">
        <div>
          <h1>{linked ? t(returned ? 'linked.returnedTitle' : 'linked.title') : t('list.title')}</h1>
          <p>
            {[
              plots.length === 1 ? t('list.countOne') : t('list.count', { n: plots.length }),
              failed > 0 && t('list.failed', { n: failed }),
              all.count > 0 && f.ha(all.area),
              all.count === 0 || all.ferrados === null
                ? null
                : t('measures.ferradosValue', { n: f.ferrados(all.ferrados) }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <ListActions adding={adding} onAdd={() => setAdding(!adding)} />
      </header>
      {loading > 1 && (
        <label className="excel-progress">
          <span role="status">
            {t('plots.progress', { done: plots.length - loading, total: plots.length })}
          </span>
          <progress value={plots.length - loading} max={plots.length} />
        </label>
      )}
      {adding && (
        <div className="list-adding">
          <SearchTabs autoFocus onDone={() => setAdding(false)} />
        </div>
      )}
      <ExcelStatus />
      {rejected.length > 0 && (
        <ul className="plot-list">
          <RejectedRows />
        </ul>
      )}
      <SeenContext value={markSeen}>
        <View rows={sorted} totals={totals} sort={sort} onSort={setSort} />
      </SeenContext>
      <footer className="list-foot">
        {blocked ? (
          <p className="failure" role="alert">
            {t('list.blocked')}
          </p>
        ) : (
          <p className="hint">{t('list.localOnly')}</p>
        )}
        <InstallButton className="link-button list-empty" />
        {!linked && <EmptyList />}
      </footer>
    </main>
  );
}
