import type { ReactNode } from 'react';
import { useI18n } from '../../i18n';

/** Label and value rows, set like the marginal data of a map sheet. */
export function DataList({ children }: { children: ReactNode }) {
  return <dl className="data-list">{children}</dl>;
}

interface RowProps {
  label: string;
  /** null or undefined is shown as "Non dispoñible", never hidden. */
  value: ReactNode;
  note?: ReactNode;
}

export function DataRow({ label, value, note }: RowProps) {
  const { t } = useI18n();
  const missing = value === null || value === undefined || value === '';
  return (
    <div className="data-row">
      <dt>{label}</dt>
      <dd>
        {missing ? <span className="missing">{t('status.missing')}</span> : value}
        {note && <span className="data-note">{note}</span>}
      </dd>
    </div>
  );
}
