import { useEffect } from 'react';
import { useI18n } from '../i18n';
import { Workspace } from '../ui/shell/Workspace';
import { exposeForTests } from './debug';
import { ErrorBoundary } from './ErrorBoundary';
import { startUrlSync } from './url';

function Crash({ reset }: { reset: () => void }) {
  const { t } = useI18n();
  return (
    <div className="crash" role="alert">
      <h1>Monte</h1>
      <p>{t('app.crashed')}</p>
      <button type="button" className="button primary" onClick={reset}>
        {t('action.retry')}
      </button>
    </div>
  );
}

export function App() {
  useEffect(() => {
    exposeForTests();
    return startUrlSync();
  }, []);
  return (
    <ErrorBoundary fallback={(reset) => <Crash reset={reset} />}>
      <Workspace />
    </ErrorBoundary>
  );
}
