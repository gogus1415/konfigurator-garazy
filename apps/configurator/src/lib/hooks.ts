import { useEffect, useMemo, useState } from 'react';
import { garageMetrics, validateConfig, type Issue } from '@garage/shared';
import { useStore, useTenant } from '../state/store';
import { fetchEstimate, type Estimate } from './api';

export function useIssues(): Issue[] {
  const config = useStore((s) => s.config);
  const lang = useStore((s) => s.lang);
  const tenant = useTenant();
  return useMemo(() => validateConfig(config, tenant.catalog, lang), [config, tenant, lang]);
}

export function useMetrics() {
  const config = useStore((s) => s.config);
  const tenant = useTenant();
  return useMemo(() => garageMetrics(config, tenant.catalog.roof), [config, tenant]);
}

/** Public price range, debounced; null when ranges are disabled or unavailable. */
export function useEstimate(): Estimate | null {
  const config = useStore((s) => s.config);
  const tenant = useTenant();
  const enabled = tenant.catalog.priceRange.enabled;
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const timer = setTimeout(() => {
      void fetchEstimate(tenant.slug, config).then((e) => {
        if (alive) setEstimate(e);
      });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [config, enabled, tenant.slug]);
  return enabled ? estimate : null;
}
