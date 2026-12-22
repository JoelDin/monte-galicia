import { useList } from '../../app/list';
import { useI18n } from '../../i18n';
import { DataList, DataRow } from '../common/DataList';

/** Columns of the user's own file that the app does not know, as they were. */
export function OwnDataSection({ ref14 }: { ref14: string }) {
  const { t, f } = useI18n();
  const extra = useList((s) => s.notes[ref14]?.extra) ?? {};
  // A year must not read "2.011".
  const show = (n: number) =>
    Number.isInteger(n) ? (Math.abs(n) < 10_000 ? String(n) : f.num(n)) : f.num(n, 2);
  return (
    <>
      <DataList>
        {Object.entries(extra).map(([column, value]) => (
          <DataRow key={column} label={column} value={typeof value === 'number' ? show(value) : value} />
        ))}
      </DataList>
      <p className="hint">{t('own.private')}</p>
    </>
  );
}
