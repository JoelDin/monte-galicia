import { addPlots, openSavedList } from '../../app/actions';
import { useList } from '../../app/list';
import { clearRecents, useRecents } from '../../app/recents';
import { useStore } from '../../app/store';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';
import { InstallButton } from '../install/InstallButton';
import { LangSwitch } from '../shell/LangSwitch';
import { SearchTabs } from './SearchTabs';

/** Public plots of Xove that show the range of cases. */
const EXAMPLES = [
  { ref14: '27025A05600002', name: 'start.example.large' },
  { ref14: '27025A02900001', name: 'start.example.irregular' },
  { ref14: '27025A00400386', name: 'start.example.small' },
] as const;

export function StartScreen() {
  const { t } = useI18n();
  const saved = useList((s) => s.saved);
  const recents = useRecents((s) => s.items).filter((r) => !saved.includes(r.ref14));
  const picking = useStore((s) => s.tool === 'pick');

  return (
    <main className={`start ${picking ? 'is-picking' : ''}`}>
      <div className="start-sheet">
        <header>
          <h1>Monte</h1>
          <LangSwitch />
        </header>
        <p className="start-lead">{t('start.lead')}</p>
        <SearchTabs />
        <div className="start-more">
          <InstallButton />
          <details className="start-help">
            <summary>
              {t('start.whatIsRef')} <Icon name="chevron" size={18} />
            </summary>
            <p>{t('start.refExplained')}</p>
            <a href="https://www1.sedecatastro.gob.es/" target="_blank" rel="noreferrer">
              {t('start.sede')} <Icon name="external" size={14} />
            </a>
          </details>
          {saved.length > 0 && (
            <section className="start-saved">
              <p>{saved.length === 1 ? t('list.savedOne') : t('list.savedCount', { n: saved.length })}</p>
              <button type="button" className="button" onClick={openSavedList}>
                <Icon name="table" size={18} />
                {t('list.open')}
              </button>
            </section>
          )}
          {recents.length > 0 && (
            <section aria-labelledby="recents-title">
              <div className="start-list-head">
                <h2 id="recents-title">{t('start.recents')}</h2>
                <button type="button" className="link-button" onClick={clearRecents}>
                  {t('start.clearRecents')}
                </button>
              </div>
              <ul className="ref-list">
                {recents.slice(0, 5).map((r) => (
                  <li key={r.ref14}>
                    <button type="button" onClick={() => addPlots([r.ref14])}>
                      <span>{r.label ?? t('start.noLabel')}</span>
                      <code>{r.ref14}</code>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-labelledby="examples-title">
            <h2 id="examples-title">{t('start.examples')}</h2>
            <ul className="ref-list">
              {EXAMPLES.map((e) => (
                <li key={e.ref14}>
                  <button type="button" onClick={() => addPlots([e.ref14])}>
                    <span>{t(e.name)}</span>
                    <code>{e.ref14}</code>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <p className="hint">{t('start.privacy')}</p>
        </div>
      </div>
    </main>
  );
}
