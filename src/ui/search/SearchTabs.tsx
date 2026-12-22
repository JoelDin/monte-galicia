import { useId, useState, type KeyboardEvent } from 'react';
import { setTool } from '../../app/actions';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { PolygonParcelForm } from './PolygonParcelForm';
import { RefInput } from './RefInput';

const TABS = ['ref', 'polygon', 'map'] as const;
type Tab = (typeof TABS)[number];

interface Props {
  autoFocus?: boolean;
  onDone?: () => void;
}

export function SearchTabs({ autoFocus, onDone }: Props) {
  const { t } = useI18n();
  const id = useId();
  const picking = useStore((s) => s.tool === 'pick');
  const [tab, setTab] = useState<Tab>('ref');

  const select = (next: Tab) => {
    setTab(next);
    if ((next === 'map') !== picking) setTool(next === 'map' ? 'pick' : null);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
    select(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };

  return (
    <div className="search">
      <div role="tablist" aria-label={t('search.ways')} className="tabs" onKeyDown={onKeyDown}>
        {TABS.map((name) => (
          <button
            key={name}
            id={`${id}-${name}`}
            type="button"
            role="tab"
            aria-selected={tab === name}
            aria-controls={`${id}-panel`}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => select(name)}
          >
            {t(`search.tab.${name}`)}
          </button>
        ))}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} className="search-panel">
        {tab === 'ref' && <RefInput autoFocus={autoFocus} onDone={onDone} />}
        {tab === 'polygon' && <PolygonParcelForm onDone={onDone} />}
        {tab === 'map' && (
          <div className="pick-hint">
            <Icon name="pick" />
            <p>{t('search.pickHint')}</p>
            {!picking && (
              <button type="button" className="button" onClick={() => setTool('pick')}>
                {t('search.pickStart')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
