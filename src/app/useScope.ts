import { useMemo } from 'react';
import { ALL } from './store';
import { scopeOf, useStore, type Scope } from './store';

export function useScope(): Scope | null {
  const plots = useStore((s) => s.plots);
  const active = useStore((s) => s.active);
  return useMemo(() => {
    // With a long list the combination would change with every plot that arrives, asking again for its data.
    const loading = plots.filter((p) => p.status === 'loading').length;
    return active === ALL && loading > 1 ? null : scopeOf(plots, active);
  }, [plots, active]);
}
