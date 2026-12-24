import { currentSystem, isBrowserTab, openInstall, useInstall } from '../../app/install';
import { useI18n } from '../../i18n';
import { Icon } from '../common/Icon';

/** Absent in the installed versions, and on phones whose browser cannot install pages. */
export function InstallButton({ className = 'button' }: { className?: string }) {
  const { t } = useI18n();
  const canPrompt = useInstall((s) => s.prompt !== null);
  const system = currentSystem();
  const phone = system === 'android' || system === 'ios';
  if (!isBrowserTab() || (phone && !canPrompt)) return null;
  return (
    <button type="button" className={className} onClick={openInstall}>
      <Icon name="download" size={18} />
      {t(phone ? 'install.phone' : 'install.computer')}
    </button>
  );
}
