import { EMBED } from './env';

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
