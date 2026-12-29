import type { InquiryStatus, QuoteStatus } from '@garage/shared';

export const STATUS_LABEL: Record<InquiryStatus, string> = {
  new: 'Nowe',
  contacted: 'W trakcie',
  quoted: 'Odpowiedziano',
  ordered: 'Zamówione',
  rejected: 'Odrzucone',
};

export const QUOTE_STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: 'Szkic',
  ready: 'Gotowa do wysłania',
  sent: 'Wysłana',
  ordered: 'Zamówienie',
  rejected: 'Odrzucona',
};

const dateFmt = new Intl.DateTimeFormat('pl-PL', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const timeFmt = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' });

export function formatDate(iso: string) {
  return dateFmt.format(new Date(iso));
}

export function formatDateTime(iso: string) {
  const d = new Date(iso);
  return `${dateFmt.format(d)}, ${timeFmt.format(d)}`;
}

export function formatMoney(v: number, currency: 'PLN' | 'EUR') {
  return new Intl.NumberFormat('pl-PL', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(v);
}

/** With grosze, for amounts that end up on documents. */
export function formatAmount(v: number, currency: 'PLN' | 'EUR') {
  return new Intl.NumberFormat('pl-PL', { style: 'currency', currency }).format(v);
}

/** "1 234,5" → 1234.5; null when it is not a number. */
export function parseNum(s: string): number | null {
  const clean = s.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^-?\d*\.?\d+$|^-?\d+\.$/.test(clean) ? Number(clean) : null;
}

export function formatNum(v: number, digits = 2) {
  return new Intl.NumberFormat('pl-PL', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v);
}
