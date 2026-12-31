import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-ext-400.css';
import '@fontsource/ibm-plex-sans/latin-ext-500.css';
import '@fontsource/ibm-plex-sans/latin-ext-600.css';
import './styles/app.css';
import { langSchema } from '@garage/shared';
import { App } from './App';
import { useStore } from './state/store';
import { initialParam, tenantSlug } from './lib/env';
import { loadTenant } from './lib/tenant';
import { applyTheme } from './lib/theme';
import { initialConfig, startUrlSync } from './lib/url';
import { startBrandPreview, startHeightReporting } from './lib/embed';

async function boot() {
  const root = createRoot(document.getElementById('root')!);
  try {
    const tenant = await loadTenant(tenantSlug());
    applyTheme(tenant.theme);
    const requested = langSchema.safeParse(initialParam('lang') ?? navigator.language.slice(0, 2));
    const lang =
      requested.success && tenant.catalog.languages.includes(requested.data)
        ? requested.data
        : tenant.catalog.defaultLanguage;
    const config = await initialConfig(tenant);
    useStore.getState().init(tenant, config, lang);
    document.documentElement.lang = lang;
    // Link from the QR code on desktop: open the AR view right away.
    if (initialParam('ar') === '1') useStore.getState().setAr(true);
    startUrlSync();
    if (import.meta.env.DEV || initialParam('debug') === '1') {
      const { controlsRef, rendererRef } = await import('./scene/controls');
      (window as unknown as Record<string, unknown>).__garage = {
        store: useStore,
        controlsRef,
        rendererRef,
      };
    }
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    startBrandPreview();
    startHeightReporting();
  } catch (err) {
    console.error(err);
    root.render(
      <p style={{ padding: 24, fontFamily: 'system-ui' }}>
        Nie udało się wczytać konfiguratora. Odśwież stronę.
      </p>,
    );
  }
}

void boot();
