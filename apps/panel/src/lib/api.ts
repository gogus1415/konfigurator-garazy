import type {
  Contact,
  GarageConfig,
  InquiryStatus,
  PublicTenant,
  QuoteData,
  QuoteItem,
  QuoteSettings,
  QuoteStatus,
  SpecRow,
  Theme,
} from '@garage/shared';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public issues: string[] = [],
  ) {
    super(code);
  }
}

let adminTenant: string | null = null;
let tenantCache: Promise<PublicTenant> | null = null;
export function setAdminTenant(slug: string | null) {
  if (slug !== adminTenant) tenantCache = null;
  adminTenant = slug;
}

/** Catalog and look of the current producer, loaded once. */
export function loadTenant(): Promise<PublicTenant> {
  const request = (tenantCache ??= api<PublicTenant>('/tenant'));
  request.catch(() => {
    if (tenantCache === request) tenantCache = null;
  });
  return request;
}

/** Call after changing the logo or colours: the top bar and open views load them again. */
export function brandChanged() {
  tenantCache = null;
  window.dispatchEvent(new Event('panel:brand'));
}

function withTenant(path: string) {
  if (!adminTenant) return path;
  return `${path}${path.includes('?') ? '&' : '?'}tenant=${encodeURIComponent(adminTenant)}`;
}

export async function api<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(withTenant(`/api/panel${path}`), {
    credentials: 'same-origin',
    ...rest,
    headers: {
      'x-garage': '1',
      ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(rest.headers ?? {}),
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; issues?: string[] };
    if (res.status === 401 && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('panel:logout'));
    throw new ApiError(res.status, body.error ?? 'error', body.issues ?? []);
  }
  return (await res.json()) as T;
}

export function fileUrl(inquiryId: string, fileId: string) {
  return withTenant(`/api/panel/inquiries/${inquiryId}/files/${fileId}`);
}

export function csvUrl(params: URLSearchParams) {
  return withTenant(`/api/panel/inquiries.csv?${params.toString()}`);
}

export function exportUrl(inquiryId: string) {
  return withTenant(`/api/panel/inquiries/${inquiryId}/export`);
}

export function customerExportUrl(customerId: string) {
  return withTenant(`/api/panel/customers/${customerId}/export`);
}

export function pdfUrl(quoteId: string, download = false) {
  return withTenant(`/api/panel/quotes/${quoteId}/pdf${download ? '?download=1' : ''}`);
}

export interface Me {
  user: { email: string; name: string; role: 'producer' | 'admin' | 'demo' };
  tenant: { slug: string; name: string } | null;
  tenants: { slug: string; name: string }[];
}

export interface ListItem {
  id: string;
  number: string;
  createdAt: string;
  status: InquiryStatus;
  name: string;
  phone: string;
  email: string;
  postalCode: string;
  width: number;
  length: number;
  /** The order or the newest offer in play; null = nobody has prepared one yet. */
  quote: { status: QuoteStatus; gross: number; count: number } | null;
}

export interface ListResult {
  items: ListItem[];
  currency: 'PLN' | 'EUR';
  total: number;
  page: number;
  pageSize: number;
  counts: Partial<Record<InquiryStatus, number>>;
}

export interface PriceLine {
  key: string;
  category: string;
  label: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  amount: number;
}

export interface Adjustment {
  correction: number;
  discountPct: number;
  distanceKm: number | null;
}

export interface Price {
  currency: 'PLN' | 'EUR';
  lines: PriceLine[];
  materials: number;
  markup: number;
  transport: number;
  distanceKm: number | null;
  total: number;
  final: number;
  adjustment: Adjustment;
  bom: { key: string; label: string; quantity: number; unit: string }[];
}

export interface InquiryEvent {
  id: number;
  type: 'created' | 'status' | 'note' | 'price' | 'export' | 'quote';
  data: Record<string, unknown>;
  createdAt: string;
  user: string | null;
  userEmail: string | null;
}

export interface Detail {
  inquiry: {
    id: string;
    number: string;
    status: InquiryStatus;
    lang: 'pl' | 'de';
    createdAt: string;
    contact: Contact;
    config: GarageConfig;
    configCode: string;
    customerId: string | null;
  };
  spec: SpecRow[];
  events: InquiryEvent[];
  files: {
    id: string;
    kind: 'screenshot' | 'site_photo';
    mime: string;
    width: number;
    height: number;
  }[];
  quotes: QuoteListItem[];
  price: Price | null;
}

export interface QuoteListItem {
  id: string;
  number: string;
  orderNumber: string | null;
  status: QuoteStatus;
  gross: number;
  createdAt: string;
}

export interface QuoteListResult {
  items: (QuoteListItem & { name: string })[];
  currency: 'PLN' | 'EUR';
  total: number;
  page: number;
  pageSize: number;
  counts: Partial<Record<QuoteStatus, number>>;
}

export interface QuoteEvent {
  id: number;
  action: 'created' | 'edited' | QuoteStatus;
  /** Amount due at that moment; unknown for the oldest entries. */
  gross: number | null;
  createdAt: string;
  user: string | null;
}

export type StatsRange = '4w' | '12w' | '12m';
export interface Stats {
  unit: 'week' | 'month';
  currency: 'PLN' | 'EUR';
  /** One entry per week or month, oldest first; `start` is its first day. */
  buckets: { start: string; inquiries: number; quotes: number; orders: number }[];
  totals: StatsTotals;
  /** The same stretch of the period before. */
  previous: StatsTotals;
  inquiryCounts: Partial<Record<InquiryStatus, number>>;
  quoteCounts: Partial<Record<QuoteStatus, number>>;
}
export interface StatsTotals {
  inquiries: number;
  quotes: number;
  orders: number;
  orderValue: number;
}

export interface Quote {
  id: string;
  number: string;
  orderNumber: string | null;
  status: QuoteStatus;
  data: QuoteData;
  config: GarageConfig | null;
  currency: 'PLN' | 'EUR';
  inquiry: { id: string; number: string } | null;
  customerId: string | null;
  hasRenders: boolean;
  hasSitePhoto: boolean;
  /** Saved lines from the settings. */
  items: QuoteItem[];
  /** Oldest first. */
  events: QuoteEvent[];
}

export interface CustomerListItem {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  /** Latest inquiry, offer or order. */
  lastAt: string;
  inquiries: number;
  quotes: number;
  orders: number;
  orderValue: number;
  lastOrder: { id: string; number: string; description: string } | null;
}

export interface CustomerListResult {
  items: CustomerListItem[];
  currency: 'PLN' | 'EUR';
  total: number;
  page: number;
  pageSize: number;
  counts: { all: number; ordered: number };
}

export interface CustomerFields {
  name: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  note: string;
}

export interface Customer {
  customer: CustomerFields & { id: string; createdAt: string };
  currency: 'PLN' | 'EUR';
  /** Newest first, like the offers. */
  inquiries: {
    id: string;
    number: string;
    status: InquiryStatus;
    createdAt: string;
    description: string;
  }[];
  quotes: (QuoteListItem & { orderedAt: string | null; description: string })[];
}

export interface CompanySettings {
  brandName: string;
  accent: string;
  logo: Theme['logo'];
  quote: QuoteSettings;
  slug: string;
}

export type { PublicTenant };
