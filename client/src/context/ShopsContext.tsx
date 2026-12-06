import { useMemo, type ReactNode } from 'react';
import { shopsApi } from '../api/shops';
import { useLoader } from '../hooks/useLoader';
import { EMPTY_SHOPS, ShopsContext } from './shopsContextValue';

// The shops someone can book at and the ones they run, loaded once after signing in
export function ShopsProvider({ children }: { children: ReactNode }) {
  const { data, loading, reload } = useLoader(() => shopsApi.list());
  const value = useMemo(
    () => ({ ...(data ?? EMPTY_SHOPS), loading: loading && !data, reload }),
    [data, loading, reload],
  );
  return <ShopsContext.Provider value={value}>{children}</ShopsContext.Provider>;
}
