import {
  decodeConfig,
  encodeConfig,
  garageConfigSchema,
  type GarageConfig,
  type PublicTenant,
} from '@garage/shared';
import { useStore } from '../state/store';
import { loadShortConfig, saveShortConfig } from './api';
import { initialParam } from './env';

/** Build a URL of this configurator with the given params (keeps tenant/embed). */
function urlWith(params: Record<string, string | null>): string {
  const url = new URL(window.location.href);
  url.searchParams.delete('c');
  url.searchParams.delete('k');
  for (const [k, v] of Object.entries(params)) {
    if (v === null) url.searchParams.delete(k);
    else url.searchParams.set(k, v);
  }
  return url.toString();
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Keep the current configuration in the address bar (debounced). */
export function startUrlSync(): () => void {
  return useStore.subscribe((s, prev) => {
    if (s.config === prev.config && s.lang === prev.lang) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const url = urlWith({ c: encodeConfig(s.config), lang: s.lang });
      window.history.replaceState(null, '', url);
    }, 300);
  });
}

/** Shareable link: short server code when the API is available, long code otherwise. */
export async function shareLink(): Promise<string> {
  const { config, tenant, lang } = useStore.getState();
  const short = tenant ? await saveShortConfig(tenant.slug, config) : null;
  const url = new URL(
    short ? urlWith({ k: short, lang }) : urlWith({ c: encodeConfig(config), lang }),
  );
  url.searchParams.delete('embed');
  return url.toString();
}

export async function initialConfig(tenant: PublicTenant): Promise<GarageConfig> {
  const k = initialParam('k');
  if (k) {
    const cfg = await loadShortConfig(k);
    if (cfg && garageConfigSchema.safeParse(cfg).success) return cfg;
  }
  const c = initialParam('c');
  if (c) {
    const cfg = decodeConfig(c);
    if (cfg) return cfg;
  }
  return tenant.defaults;
}
