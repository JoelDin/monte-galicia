import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

type MarkSeen = (ref14: string) => void;
export const SeenContext = createContext<MarkSeen>(() => {});

/** Rows of the list that have been on screen at some time. */
export function useSeen(): [ReadonlySet<string>, MarkSeen] {
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const mark = useCallback((ref14: string) => setSeen((s) => (s.has(ref14) ? s : new Set(s).add(ref14))), []);
  return [seen, mark];
}

export function useSeenRef<T extends Element>(ref14: string) {
  const mark = useContext(SeenContext);
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      mark(ref14);
      observer.disconnect();
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref14, mark]);
  return ref;
}
