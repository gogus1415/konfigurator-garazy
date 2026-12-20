import type { Theme } from './schemas.js';

/** CSS custom properties for a tenant theme. Applied on :root at runtime. */
export function themeToCssVars(theme: Theme): Record<string, string> {
  return {
    '--c-accent': theme.accent,
    '--c-accent-strong': accentForText(theme.accent, theme.accentContrast),
    '--c-accent-contrast': theme.accentContrast,
    '--c-bg': theme.background,
    '--c-surface': theme.surface,
    '--c-text': theme.text,
    '--c-text-muted': theme.textMuted,
    '--c-line': theme.line,
    '--c-scene': theme.sceneBackground,
    '--radius': `${theme.radius}px`,
    '--font': `'${theme.fontFamily}', system-ui, -apple-system, 'Segoe UI', sans-serif`,
  };
}

/** Relative luminance per WCAG 2.1. */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function toHex(rgb: number[]): string {
  return (
    '#' +
    rgb
      .map((v) => Math.round(v).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Accent colour usable as a background behind `textColor` with WCAG AA (4.5:1)
 * contrast. Returns the accent unchanged when it already passes, otherwise
 * darkens it in small steps (keeps hue, so the brand colour stays recognisable).
 */
export function accentForText(accent: string, textColor: string, min = 4.5): string {
  if (contrastRatio(accent, textColor) >= min) return accent.toUpperCase();
  const n = parseInt(accent.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const lighten = luminance(textColor) < 0.5;
  for (let i = 1; i <= 40; i++) {
    const f = lighten ? 1 + i * 0.03 : 1 - i * 0.02;
    const c = toHex(rgb.map((v) => Math.min(255, v * f)));
    if (contrastRatio(c, textColor) >= min) return c;
  }
  return lighten ? '#FFFFFF' : '#000000';
}
