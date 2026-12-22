import { parseRefcatList } from '../lib/refcat';
import { isLang, type Lang } from '../i18n/lang';
import { setPlots } from './actions';
import { MAX_PLOTS, saveToList, useList, watchList } from './list';
import { useStore, type AppState, type ViewMode } from './store';

const LANG_KEY = 'monte.lang';
const VIEWS: ViewMode[] = ['2d', '3d', 'list'];

/** Longer addresses break in some browsers and messaging apps. */
const MAX_URL_REFS = 40;

export interface UrlState {
  refs: string[];
  /** A view but no references: it is the saved list, too long for the address. */
  savedList: boolean;
  view: ViewMode;
  lang: Lang | null;
}

export function readUrl(search: string): UrlState {
  const params = new URLSearchParams(search);
  const lang = params.get('l');
  return {
    refs: parseRefcatList(params.get('rc') ?? '')
      .flatMap((r) => (r.ok ? [r.ref14] : []))
      .slice(0, MAX_PLOTS),
    savedList: !params.get('rc') && params.has('v'),
    view: VIEWS.find((v) => v === params.get('v')) ?? '2d',
    lang: isLang(lang) ? lang : null,
  };
}

export function writeUrl(
  search: string,
  state: Pick<AppState, 'plots' | 'view' | 'lang' | 'linked'>,
): string {
  const params = new URLSearchParams(search);
  const refs = state.plots.map((p) => p.ref14);
  // The plots of a link are not saved anywhere else.
  if (refs.length > 0 && (state.linked || refs.length <= MAX_URL_REFS)) params.set('rc', refs.join(','));
  else params.delete('rc');
  if (refs.length > 0) params.set('v', state.view);
  else params.delete('v');
  params.set('l', state.lang);
  return `?${params.toString().replace(/%2C/g, ',')}`;
}

function storedLang(): Lang | null {
  try {
    const value = localStorage.getItem(LANG_KEY);
    return isLang(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * A link never replaces the saved list: when its plots are others, they are only shown and the app offers to
 * keep them. With nothing saved there is nothing to lose, so they become the list.
 */
function applyUrl(opening: boolean): void {
  const url = readUrl(location.search);
  const { saved } = useList.getState();
  if (url.savedList || (opening && url.refs.length === 0)) url.refs = saved;
  const same = url.refs.length === saved.length && url.refs.every((r) => saved.includes(r));
  // Going back to an address never writes: the user may have just removed those plots.
  const linked = url.refs.length > 0 && !same && (saved.length > 0 || !opening);
  if (!linked) saveToList(url.refs);
  const lang = url.lang ?? useStore.getState().lang;
  setPlots(url.refs);
  useStore.setState({
    view: url.refs.length > 0 ? url.view : '2d',
    lang,
    linked,
    returned: linked && !opening,
  });
}

/** Keeps the address bar and the store in step. Plots and view create history entries; language does not. */
export function startUrlSync(): () => void {
  useStore.setState({ lang: storedLang() ?? 'gl' });
  applyUrl(true);
  if (location.search !== writeUrl(location.search, useStore.getState()))
    history.replaceState(null, '', writeUrl(location.search, useStore.getState()));
  document.documentElement.lang = useStore.getState().lang;

  let applying = false;
  const onPop = () => {
    applying = true;
    applyUrl(false);
    applying = false;
  };
  window.addEventListener('popstate', onPop);

  const stopWatching = watchList(() => {
    const { plots, linked } = useStore.getState();
    const { saved } = useList.getState();
    // A name or a note written in the other tab must not interrupt what is being done in this one.
    if (!linked && plots.length > 0 && plots.map((p) => p.ref14).join() !== saved.join()) setPlots(saved);
  });

  const unsubscribe = useStore.subscribe((state, previous) => {
    if (state.lang !== previous.lang) {
      document.documentElement.lang = state.lang;
      try {
        localStorage.setItem(LANG_KEY, state.lang);
      } catch {
        // Storage blocked: the language still travels in the URL.
      }
    }
    if (applying) return;
    const refs = (s: AppState) => s.plots.map((p) => p.ref14).join();
    const navigates = refs(state) !== refs(previous) || state.view !== previous.view;
    if (!navigates && state.lang === previous.lang) return;
    const next = writeUrl(location.search, state);
    if (next === location.search) return;
    if (navigates) history.pushState(null, '', next);
    else history.replaceState(null, '', next);
  });

  return () => {
    window.removeEventListener('popstate', onPop);
    unsubscribe();
    stopWatching();
  };
}
