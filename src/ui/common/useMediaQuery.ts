import { useCallback, useSyncExternalStore } from 'react';

/** Bottom sheet instead of side panel. A phone on its side has no height for the sheet. Same query as in the styles. */
export const MOBILE = '(max-width: 860px) and (orientation: portrait), (max-width: 620px)';

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
