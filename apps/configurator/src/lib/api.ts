import type { GarageConfig, InquiryInput } from '@garage/shared';
import { API_URL, STATIC_DEMO } from './env';

export interface Estimate {
  min: number;
  max: number;
  currency: 'PLN' | 'EUR';
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new ApiError(res.status, await res.text().catch(() => ''));
  return (await res.json()) as T;
}

export async function fetchEstimate(
  tenant: string,
  config: GarageConfig,
): Promise<Estimate | null> {
  if (STATIC_DEMO) {
    const [{ publicRange }, prices, demo, shared] = await Promise.all([
      import('@garage/pricing'),
      import('@garage/shared/tenants/demo-prices.json'),
      import('@garage/shared/tenants/demo.json'),
      import('@garage/shared'),
    ]);
    const catalog = shared.publicTenantSchema.parse(demo.default).catalog;
    return publicRange(config, shared.priceListSchema.parse(prices.default), catalog);
  }
  try {
    return await json<Estimate>(`/api/public/tenants/${tenant}/estimate`, {
      method: 'POST',
      body: JSON.stringify({ config }),
    });
  } catch {
    return null;
  }
}

/** Store the configuration server-side and return a short code (null in the static demo). */
export async function saveShortConfig(
  tenant: string,
  config: GarageConfig,
): Promise<string | null> {
  if (STATIC_DEMO) return null;
  try {
    const r = await json<{ code: string }>(`/api/public/tenants/${tenant}/configs`, {
      method: 'POST',
      body: JSON.stringify({ config }),
    });
    return r.code;
  } catch {
    return null;
  }
}

export async function loadShortConfig(code: string): Promise<GarageConfig | null> {
  if (STATIC_DEMO || !/^[A-Za-z0-9]{4,16}$/.test(code)) return null;
  try {
    const r = await json<{ config: GarageConfig }>(`/api/public/configs/${code}`);
    return r.config;
  } catch {
    return null;
  }
}

/**
 * Upload the exported model for Android Scene Viewer, which cannot read `blob:` URLs.
 * Returns a temporary public URL, or null when it is not available (static demo, no https).
 */
export async function uploadArModel(tenant: string, glb: Blob): Promise<string | null> {
  if (STATIC_DEMO || !window.isSecureContext) return null;
  try {
    const r = await json<{ path: string }>(`/api/public/tenants/${tenant}/ar-models`, {
      method: 'POST',
      headers: { 'content-type': 'model/gltf-binary' },
      body: glb,
      signal: AbortSignal.timeout(20_000),
    });
    return new URL(`${API_URL}${r.path}`, window.location.origin).toString();
  } catch {
    return null;
  }
}

export interface InquiryResult {
  number: string;
  demo: boolean;
}

const LOCAL_KEY = 'garage-demo-inquiries';

export async function sendInquiry(input: InquiryInput): Promise<InquiryResult> {
  if (STATIC_DEMO) {
    const list = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as unknown[];
    const number = `DEMO-${String(list.length + 1).padStart(4, '0')}`;
    // Images are large; the demo keeps only the data needed for the thank-you screen.
    const { screenshot: _s, sitePhoto: _p, ...rest } = input;
    list.push({ ...rest, number, createdAt: new Date().toISOString() });
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(-20)));
    } catch {
      /* storage full or disabled: the thank-you screen still works */
    }
    await new Promise((r) => setTimeout(r, 400));
    return { number, demo: true };
  }
  const r = await json<{ number: string }>('/api/public/inquiries', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return { number: r.number, demo: false };
}
