export interface GarageMessage {
  type: string;
  data: Record<string, unknown>;
}

const ALLOWED = new Set([
  'ready',
  'resize',
  'fullscreen',
  'inquiry_sent',
  'call_clicked',
  'step',
  'ar_open',
]);

/** Accepts only messages sent by the configurator, with a known type. */
export function parseMessage(raw: unknown): GarageMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const { source, type, ...data } = raw as Record<string, unknown>;
  if (source !== 'garage-configurator' || typeof type !== 'string' || !ALLOWED.has(type))
    return null;
  return { type, data };
}

export const MOBILE_MAX = 720;

export function isMobile(viewportWidth: number): boolean {
  return viewportWidth < MOBILE_MAX;
}

/**
 * Height of the inline iframe. The configurator fills whatever it gets, so the height
 * comes from the available width (landscape stage + panel), capped by the viewport;
 * content that needs more (reported via `resize`) wins.
 */
export function iframeHeight(width: number, viewportHeight: number, contentHeight = 0): number {
  const base = isMobile(width)
    ? Math.min(Math.max(520, viewportHeight * 0.8), 760)
    : Math.min(Math.max(560, width * 0.6), Math.max(560, viewportHeight - 40), 900);
  return Math.round(Math.max(base, Math.min(contentHeight, 2000)));
}
