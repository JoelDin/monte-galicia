import { create } from 'zustand';

/** Not in the DOM types: only Chrome, Edge and other Chromium browsers have it. */
interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type System = 'windows' | 'macos' | 'linux' | 'android' | 'ios';

interface InstallState {
  open: boolean;
  /** The browser can install the page as a program, with no download and no warnings. */
  prompt: InstallPrompt | null;
  installed: boolean;
}

export const useInstall = create<InstallState>()(() => ({ open: false, prompt: null, installed: false }));

/** Address that opens the dialog: the one to give to anybody who asks how to install it. */
const HASH = '#instalar';

export function systemOf(userAgent: string, touchPoints = 0): System | null {
  if (/android/i.test(userAgent)) return 'android';
  // iPads say that they are a Mac, but no Mac has a touch screen.
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1)) return 'ios';
  if (/windows/i.test(userAgent)) return 'windows';
  if (/macintosh|mac os x/i.test(userAgent)) return 'macos';
  if (/linux|x11|cros/i.test(userAgent)) return 'linux';
  return null;
}

export const currentSystem = (): System | null => systemOf(navigator.userAgent, navigator.maxTouchPoints);

/** False inside the desktop version and in the page already installed. */
export const isBrowserTab = (): boolean =>
  !window.monteDesktop && !matchMedia('(display-mode: standalone)').matches;

export function openInstall(): void {
  useInstall.setState({ open: true });
}

export function closeInstall(): void {
  useInstall.setState({ open: false });
  if (location.hash === HASH) history.replaceState(null, '', location.pathname + location.search);
}

export async function installNow(): Promise<void> {
  const { prompt } = useInstall.getState();
  if (!prompt) return;
  // It can only be used once; the browser sends another one if the user says no.
  useInstall.setState({ prompt: null });
  const { outcome } = await prompt.prompt();
  if (outcome === 'accepted') useInstall.setState({ installed: true });
}

/** Has to run before anything else: the browser sends its event only once. */
export function watchInstall(): void {
  if (!isBrowserTab()) return;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    useInstall.setState({ prompt: event as InstallPrompt });
  });
  window.addEventListener('appinstalled', () => useInstall.setState({ installed: true, prompt: null }));
  const onHash = () => location.hash === HASH && openInstall();
  window.addEventListener('hashchange', onHash);
  onHash();
}
