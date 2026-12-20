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
    const h = Math.ceil(document.documentElement.scrollHeight);
    if (h !== last) {
      last = h;
      postToParent('resize', { height: h });
    }
  };
  new ResizeObserver(report).observe(document.documentElement);
  report();
  postToParent('ready');
}
