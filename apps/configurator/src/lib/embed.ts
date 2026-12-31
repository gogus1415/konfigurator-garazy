import { themeSchema } from '@garage/shared';
import { useStore } from '../state/store';
import { EMBED } from './env';
import { applyTheme } from './theme';

/**
 * Messages to the host page (embed.js). Payloads never contain personal data,
 * so they can be posted to any origin; embed.js checks the source window.
 */
export function postToParent(type: string, data: Record<string, unknown> = {}): void {
  if (!EMBED || window.parent === window) return;
  window.parent.postMessage({ source: 'garage-configurator', type, ...data }, '*');
}

export function startHeightReporting(): void {
  if (!EMBED) return;
  let last = 0;
  const report = () => {
    // The app fills the iframe; only report a height when content overflows it,
    // otherwise the host keeps its own size (0 = no extra need).
    const el = document.documentElement;
    const h = el.scrollHeight > el.clientHeight + 1 ? Math.ceil(el.scrollHeight) : 0;
    if (h !== last) {
      last = h;
      postToParent('resize', { height: h });
    }
  };
  new ResizeObserver(report).observe(document.documentElement);
  report();
  postToParent('ready');
}

const previewSchema = themeSchema
  .pick({ brandName: true, accent: true, logo: true })
  .refine((b) => !b.logo || /^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(b.logo.url));

/**
 * The page for companies shows the configurator under the visitor's own name, colour and logo.
 * Accepted only from the page around us on the same origin, never from a producer's website or
 * a link, so nobody can present the configurator under a borrowed name.
 */
export function startBrandPreview(): void {
  if (!EMBED || window.parent === window) return;
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.origin !== window.location.origin) return;
    const msg = e.data as {
      source?: unknown;
      type?: unknown;
      brand?: unknown;
      preset?: unknown;
    } | null;
    if (msg?.source !== 'garage-site' || msg.type !== 'brand') return;
    const brand = previewSchema.safeParse(msg.brand);
    const { tenant } = useStore.getState();
    if (!brand.success || !tenant) return;
    const theme = { ...tenant.theme, ...brand.data };
    applyTheme(theme);
    useStore.setState({ tenant: { ...tenant, theme } });
    if (typeof msg.preset === 'string' && msg.preset) useStore.getState().applyPreset(msg.preset);
  });
}
