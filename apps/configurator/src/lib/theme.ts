import { themeToCssVars, type Theme } from '@garage/shared';

const BUNDLED_FONT = 'IBM Plex Sans';

/** Apply tenant design tokens at runtime: no rebuild needed for a new look. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(themeToCssVars(theme))) root.style.setProperty(k, v);

  if (theme.fontFamily !== BUNDLED_FONT && !document.getElementById('tenant-font')) {
    const link = document.createElement('link');
    link.id = 'tenant-font';
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
      theme.fontFamily,
    )}:wght@400;500;600&display=swap`;
    document.head.appendChild(link);
  }

  let style = document.getElementById('tenant-css') as HTMLStyleElement | null;
  if (theme.customCss) {
    if (!style) {
      style = document.createElement('style');
      style.id = 'tenant-css';
      document.head.appendChild(style);
    }
    // Tenant CSS cannot break out of the style element.
    style.textContent = theme.customCss.replace(/<\/style/gi, '');
  } else if (style) {
    style.remove();
  }
  document.title = theme.brandName;
}
