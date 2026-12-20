import type { InquiryStatus } from '@garage/shared';

export const STATUS_LABEL: Record<InquiryStatus, string> = {
  new: 'Nowe',
  contacted: 'W kontakcie',
  quoted: 'Wycenione',
  ordered: 'Zamówione',
  rejected: 'Odrzucone',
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

export function formatNum(v: number, digits = 2) {
  return new Intl.NumberFormat('pl-PL', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v);
}
