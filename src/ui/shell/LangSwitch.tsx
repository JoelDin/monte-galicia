import { useStore } from '../../app/store';
import { Icon } from '../common/Icon';
import { LANGS, isLang, useI18n, type Lang } from '../../i18n';

const NAMES: Record<Lang, string> = { gl: 'Galego', es: 'Español', en: 'English' };

/** Three buttons, or a menu where there is no room for them. */
export function LangSwitch({ compact = false }: { compact?: boolean }) {
  const { t, lang } = useI18n();
  if (compact) {
    return (
      <span className="lang-select">
        <span aria-hidden="true">{lang}</span>
        <Icon name="chevron" size={14} />
        <select
          aria-label={t('lang.label')}
          value={lang}
          onChange={(e) => isLang(e.target.value) && useStore.setState({ lang: e.target.value })}
        >
          {LANGS.map((code) => (
            <option key={code} value={code} lang={code}>
              {NAMES[code]}
            </option>
          ))}
        </select>
      </span>
    );
  }
  return (
    <div role="group" aria-label={t('lang.label')} className="lang-switch">
      {LANGS.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-label={NAMES[code]}
          aria-pressed={lang === code}
          onClick={() => useStore.setState({ lang: code })}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
