import { useState } from 'react';
import { importPlots } from '../../app/actions';
import { MAX_PLOTS, sameColumn, useList } from '../../app/list';
import type { ImportedPlot, ImportResult, Rejection } from '../../import';
import { useI18n } from '../../i18n';
import { splitRusticRef } from '../../lib/refcat';
import { titleCase } from '../panel/titleCase';
import { closeListJob } from './listJob';

function RejectedRowText({ rejection }: { rejection: Rejection }) {
  const { t } = useI18n();
  const { code, text } = rejection;
  switch (code) {
    case 'empty':
    case 'not-found':
    case 'ambiguous':
    case 'service':
      return t(`file.reject.${code}`);
    default:
      return t(`refcat.${code}`, { n: text.replace(/[^0-9A-ZÑ]/gi, '').length });
  }
}

type Picks = Record<string, string>;

const rowKey = (r: Rejection) => `${r.row}-${r.text}`;

interface RejectedProps {
  rejected: Rejection[];
  picks: Picks;
  onPick: (picks: Picks) => void;
}

/** Rows that are left out. Some have a likely reference that the user can accept. */
function RejectedRows({ rejected, picks, onPick }: RejectedProps) {
  const { t } = useI18n();
  const pick = (key: string, ref14: string) => {
    const { [key]: previous, ...others } = picks;
    onPick(previous === ref14 ? others : { ...others, [key]: ref14 });
  };
  const helpful = rejected.some((r) => r.candidates?.length);
  return (
    <details className="file-rejected" open={helpful || rejected.length <= 6}>
      <summary>{t('file.rejected', { n: rejected.length })}</summary>
      <ul>
        {rejected.map((r) => (
          <li key={rowKey(r)}>
            <strong>{t('file.row', { n: r.row })}</strong> {r.text && <code>{r.text.slice(0, 60)}</code>}{' '}
            <RejectedRowText rejection={r} />
            {r.candidates && (
              <div className="file-candidates">
                <span>{t('file.candidates')}</span>
                {r.candidates.map((ref14) => (
                  <button
                    key={ref14}
                    type="button"
                    className="button small"
                    aria-label={t('file.use', { ref: ref14 })}
                    aria-pressed={picks[rowKey(r)] === ref14}
                    onClick={() => pick(rowKey(r), ref14)}
                  >
                    <code>{ref14}</code>
                    {r.places?.[ref14] && <span>{titleCase(r.places[ref14])}</span>}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** References of the file that were wrong and could be corrected with the rest of their row. */
function FixedRows({ plots }: { plots: ImportedPlot[] }) {
  const { t } = useI18n();
  return (
    <details className="file-rejected is-fixed" open={plots.length <= 4}>
      <summary>{t('file.fixed', { n: plots.length })}</summary>
      <ul>
        {plots.map(({ ref14, row, warning }) => (
          <li key={ref14}>
            <strong>{t('file.row', { n: row })}</strong> {t('file.before')} <code>{warning?.original}</code>,{' '}
            {t('file.now')} <code>{ref14}</code>:{' '}
            {warning && warning.code !== 'mismatch' && t(`file.fix.${warning.code}`)}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Valid references of a plot that is not the one in the rest of the row. */
function DoubtfulRows({ plots }: { plots: ImportedPlot[] }) {
  const { t } = useI18n();
  return (
    <details className="file-rejected" open={plots.length <= 6}>
      <summary>{t('file.doubtful', { n: plots.length })}</summary>
      <ul>
        {plots.map(({ ref14, row, warning }) => {
          const parts = splitRusticRef(ref14);
          return (
            <li key={ref14}>
              <strong>{t('file.row', { n: row })}</strong>{' '}
              {t('file.mismatch', {
                ref: ref14,
                plot: parts ? `${Number(parts.polygon)}/${Number(parts.parcel)}` : '',
                row: warning?.original ?? '',
              })}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function Facts({ plots }: { plots: ImportedPlot[] }) {
  const { t } = useI18n();
  const { saved, notes } = useList();
  const columns = [...new Set(plots.flatMap((p) => Object.keys(p.extra)))];
  const count = (test: (plot: ImportedPlot) => unknown) => plots.filter(test).length;
  const named = count((p) => p.userName);
  const noted = count((p) => p.notes);
  const known = count((p) => saved.includes(p.ref14));
  const conflicts = count(({ ref14, userName, notes: text, extra }) => {
    const own = notes[ref14];
    return (
      (userName && own?.name && own.name !== userName) ||
      (text && own?.notes && own.notes !== text) ||
      Object.entries(extra).some(([title, value]) => {
        const old = own?.extra?.[sameColumn(own.extra, title, Object.keys(extra))];
        return old !== undefined && old !== value;
      })
    );
  });
  return (
    <ul className="file-facts">
      {named > 0 && <li>{t('file.names', { n: named })}</li>}
      {noted > 0 && <li>{t('file.notes', { n: noted })}</li>}
      {known > 0 && <li>{t('file.known', { n: known })}</li>}
      {columns.length > 0 && <li>{t('file.columns', { names: columns.join(', ') })}</li>}
      {conflicts > 0 && <li>{t('file.conflicts', { n: conflicts })}</li>}
    </ul>
  );
}

/** What was found in the file, before touching the list. */
export function ListReview({ file, result }: { file: string; result: ImportResult }) {
  const { t } = useI18n();
  const { rejected } = result;
  const [picks, setPicks] = useState<Picks>({});
  const taken = new Set(result.plots.map((p) => p.ref14));
  const accepted = rejected.flatMap((r): ImportedPlot[] => {
    const ref14 = picks[rowKey(r)];
    if (!ref14 || taken.has(ref14)) return [];
    taken.add(ref14);
    const data = r.data ?? { userName: null, notes: null, extra: {} };
    return [{ ref14, ...data, row: r.row, warning: { code: 'repaired', original: r.text } }];
  });
  const plots = [...result.plots, ...accepted];
  const fixed = result.plots.filter((p) => p.warning && p.warning.code !== 'mismatch');
  const doubtful = result.plots.filter((p) => p.warning?.code === 'mismatch');
  const savedCount = useList((s) => s.saved.length);
  const [replace, setReplace] = useState(false);
  const saved = useList((s) => s.saved);
  const refs = plots.map((p) => p.ref14);
  const tooMany = new Set(replace ? refs : [...saved, ...refs]).size > MAX_PLOTS;

  return (
    <form
      className="file-review"
      onSubmit={(e) => {
        e.preventDefault();
        importPlots(plots, replace);
        closeListJob();
      }}
    >
      <p className="file-found">
        {plots.length === 1 ? t('file.foundOne', { file }) : t('file.found', { n: plots.length, file })}
      </p>
      <Facts plots={plots} />
      {fixed.length > 0 && <FixedRows plots={fixed} />}
      {doubtful.length > 0 && <DoubtfulRows plots={doubtful} />}
      {rejected.length > 0 && <RejectedRows rejected={rejected} picks={picks} onPick={setPicks} />}
      {savedCount > 0 && plots.length > 0 && (
        <fieldset className="file-mode">
          <legend>{t('file.mode')}</legend>
          {[false, true].map((value) => (
            <label key={String(value)} className="check-row">
              <input
                type="radio"
                name="file-mode"
                checked={replace === value}
                onChange={() => setReplace(value)}
              />
              <span>
                <strong>{t(value ? 'file.replace' : 'file.add')}</strong>
                <span className="hint">
                  {t(value ? 'file.replaceHint' : 'file.addHint', { n: savedCount })}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {tooMany && (
        <p className="field-error" role="alert">
          {t('list.tooMany', { n: MAX_PLOTS })}
        </p>
      )}
      <div className="button-row">
        <button type="button" className="button" onClick={closeListJob}>
          {t('action.cancel')}
        </button>
        <button
          type="submit"
          className={`button ${replace ? 'danger' : 'primary'}`}
          disabled={plots.length === 0 || tooMany}
        >
          {plots.length === 1 ? t('file.confirmOne') : t('file.confirm', { n: plots.length })}
        </button>
      </div>
    </form>
  );
}
