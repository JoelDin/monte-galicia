import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Mounts its content, and so its requests, when it is about to be on screen. */
export function WhenNear({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), {
      root: ref.current.closest('.panel-scroll'),
      rootMargin: '100px 0px',
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near]);
  return (
    <div ref={ref} className="when-near">
      {near && children}
    </div>
  );
}
