/** Static demo (GitHub Pages): no API, inquiries are stored in localStorage. */
export const STATIC_DEMO: boolean = __STATIC_DEMO__;

export const API_URL: string = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

const params = new URLSearchParams(window.location.search);

export const EMBED = params.get('embed') === '1' || window.self !== window.top;

export function tenantSlug(): string {
  const s = params.get('tenant') ?? 'demo';
  return /^[a-z0-9][a-z0-9-]{1,39}$/.test(s) ? s : 'demo';
}

export function initialParam(name: string): string | null {
  return params.get(name);
}

export const REDUCED_MOTION =
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
