import type { Contact, GarageConfig, InquiryStatus, PublicTenant, SpecRow } from '@garage/shared';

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
export function setAdminTenant(slug: string | null) {
  adminTenant = slug;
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
}

export interface ListResult {
  items: ListItem[];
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
  type: 'created' | 'status' | 'note' | 'price' | 'export';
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
  price: Price | null;
}

export type { PublicTenant };
