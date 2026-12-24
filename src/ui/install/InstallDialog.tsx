import { useEffect, useRef } from 'react';
import { closeInstall, currentSystem, installNow, useInstall, type System } from '../../app/install';
import { useI18n, type MessageKey } from '../../i18n';
import { Icon } from '../common/Icon';

const LATEST = 'https://github.com/JoelDin/monte-galicia/releases/latest/download/';

type Computer = Exclude<System, 'android' | 'ios'>;
interface Download {
  file: string;
  name: MessageKey;
}

/** The first one of each system is the one for most people. */
const DOWNLOADS: Record<Computer, Download[]> = {
  windows: [
    { file: 'Monte-windows-setup.exe', name: 'install.file.windows' },
    { file: 'Monte-windows-portable.exe', name: 'install.file.portable' },
  ],
  macos: [
    { file: 'Monte-macos-arm64.dmg', name: 'install.file.macArm' },
    { file: 'Monte-macos-x64.dmg', name: 'install.file.macIntel' },
  ],
  linux: [
    { file: 'Monte-linux-x64.deb', name: 'install.file.deb' },
    { file: 'Monte-linux-x64.AppImage', name: 'install.file.appImage' },
  ],
};
const COMPUTERS = Object.keys(DOWNLOADS) as Computer[];

function OneClick() {
  const { t } = useI18n();
  const { prompt, installed } = useInstall();
  if (installed)
    return (
      <p className="install-done" role="status">
        <Icon name="check" size={20} /> {t('install.done')}
      </p>
    );
  if (!prompt) return null;
  return (
    <section className="install-way">
      <button type="button" className="button primary" onClick={() => void installNow()}>
        <Icon name="download" size={20} />
        {t('install.oneClick')}
      </button>
      <p className="hint">{t('install.oneClickHint')}</p>
    </section>
  );
}

function Program({ system, main }: { system: Computer; main: boolean }) {
  const { t } = useI18n();
  const [first, ...others] = DOWNLOADS[system];
  // Browsers do not tell which processor a Mac has: both are offered at the same level.
  const equal = system === 'macos';
  return (
    <section className="install-way">
      <div className="button-row">
        {(equal ? [first, ...others] : [first]).map(({ file, name }) => (
          <a key={file} className={`button ${main ? 'primary' : ''}`} href={LATEST + file}>
            <Icon name="download" size={20} />
            {t(name)}
          </a>
        ))}
      </div>
      <p className="hint">{t(`install.steps.${system}`)}</p>
      {!equal &&
        others.map(({ file, name }) => (
          <a key={file} className="install-other" href={LATEST + file}>
            {t(name)}
          </a>
        ))}
    </section>
  );
}

function Ways() {
  const { t } = useI18n();
  const canPrompt = useInstall((s) => s.prompt !== null || s.installed);
  const system = currentSystem();
  const phone = system === 'android' || system === 'ios';
  const computer = system && !phone ? (system as Computer) : null;
  return (
    <div className="install-ways">
      <OneClick />
      {phone && <p>{t('install.onPhone')}</p>}
      {computer && canPrompt && <h3>{t('install.orDownload')}</h3>}
      {computer && <Program system={computer} main={!canPrompt} />}
      <details>
        <summary>{t(computer ? 'install.otherSystems' : 'install.allSystems')}</summary>
        <ul>
          {COMPUTERS.filter((c) => c !== computer).flatMap((c) =>
            DOWNLOADS[c].map(({ file, name }) => (
              <li key={file}>
                <a href={LATEST + file}>{t(name)}</a>
              </li>
            )),
          )}
        </ul>
      </details>
      <p className="hint">{t('install.listNote')}</p>
    </div>
  );
}

export function InstallDialog() {
  const { t } = useI18n();
  const open = useInstall((s) => s.open);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open) ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} className="file-dialog" aria-labelledby="install-title" onClose={closeInstall}>
      {open && (
        <>
          <header className="image-head">
            <h2 id="install-title">{t('install.title')}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label={t('action.close')}
              onClick={closeInstall}
            >
              <Icon name="close" />
            </button>
          </header>
          <Ways />
        </>
      )}
    </dialog>
  );
}
