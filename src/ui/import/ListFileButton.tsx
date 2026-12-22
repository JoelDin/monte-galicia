import { useRef } from 'react';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { readListFile } from './listJob';

export function ListFileButton({ className = 'button' }: { className?: string }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        <Icon name="upload" size={18} />
        <span>
          {t('file.load')} <span className="file-kinds">{t('file.kinds')}</span>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        aria-label={t('file.load')}
        accept=".xlsx,.csv,.tsv,.txt,text/plain,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void readListFile(file);
        }}
      />
    </>
  );
}
