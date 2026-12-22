import { removePlot, retryPlot, selectPlot } from '../../app/actions';
import { nameOf, useList } from '../../app/list';
import { ALL, isLoaded, useStore, type PlotEntry } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { RejectedText } from '../search/RejectedText';

function PlotRow({ plot, selected }: { plot: PlotEntry; selected: boolean }) {
  const { t, f } = useI18n();
  const name = useList((s) => nameOf(s.notes, plot.ref14));
  const remove = (
    <button
      type="button"
      className="icon-button"
      aria-label={t('plots.remove', { ref: plot.ref14 })}
      onClick={() => removePlot(plot.ref14)}
    >
      <Icon name="close" size={18} />
    </button>
  );
  if (plot.status === 'error') {
    return (
      <li className="plot-row has-error">
        <div role="alert">
          <code>{plot.ref14}</code>
          <p>{plot.code === 'not-found' ? t('plots.notFound') : t(`error.${plot.code}`)}</p>
        </div>
        <button type="button" className="button small" onClick={() => retryPlot(plot.ref14)}>
          <Icon name="retry" size={16} />
          {t('action.retry')}
        </button>
        {remove}
      </li>
    );
  }
  return (
    <li className="plot-row">
      <button
        type="button"
        className="plot-select"
        aria-pressed={selected}
        disabled={!isLoaded(plot)}
        onClick={() => selectPlot(plot.ref14)}
      >
        {name ? <span className="plot-name">{name}</span> : <code>{plot.ref14}</code>}
        <span>{isLoaded(plot) ? f.ha(plot.metrics.area) : t('status.loading')}</span>
      </button>
      {remove}
    </li>
  );
}

/** References of the last search that are not valid. */
export function RejectedRows() {
  const { t } = useI18n();
  const rejected = useStore((s) => s.rejected);
  return rejected.map((r) => (
    <li key={r.input} className="plot-row has-error" role="alert">
      <p className="plot-rejected">
        <RejectedText rejected={r} />
      </p>
      <button
        type="button"
        className="icon-button"
        aria-label={t('plots.dismiss', { ref: r.input.trim() })}
        onClick={() => useStore.setState({ rejected: rejected.filter((other) => other !== r) })}
      >
        <Icon name="close" size={18} />
      </button>
    </li>
  ));
}

/** Plots on the map. With a single healthy plot the title is enough and the list is not shown. */
export function PlotList() {
  const { t, f } = useI18n();
  const plots = useStore((s) => s.plots);
  const active = useStore((s) => s.active);
  const rejected = useStore((s) => s.rejected);
  if (plots.length === 1 && plots[0].status === 'ok' && rejected.length === 0) return null;
  const loaded = plots.filter(isLoaded);
  const total = loaded.reduce((sum, p) => sum + p.metrics.area, 0);

  return (
    <ul className="plot-list" aria-label={t('plots.label')}>
      {plots.length > 1 && loaded.length > 1 && (
        <li className="plot-row is-total">
          <button
            type="button"
            className="plot-select"
            aria-pressed={active === ALL}
            onClick={() => selectPlot(ALL)}
          >
            <span className="plot-all">{t('plots.all', { n: loaded.length })}</span>
            <span>{f.ha(total)}</span>
          </button>
        </li>
      )}
      {plots.map((plot) => (
        <PlotRow key={plot.ref14} plot={plot} selected={active === plot.ref14} />
      ))}
      <RejectedRows />
    </ul>
  );
}
