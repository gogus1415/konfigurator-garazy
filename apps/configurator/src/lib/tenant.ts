import { publicTenantSchema, type PublicTenant } from '@garage/shared';
import demo from '@garage/shared/tenants/demo.json';
import { API_URL, STATIC_DEMO } from './env';

export async function loadTenant(slug: string): Promise<PublicTenant> {
  if (STATIC_DEMO) return publicTenantSchema.parse(demo);
  try {
    const res = await fetch(`${API_URL}/api/public/tenants/${encodeURIComponent(slug)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return publicTenantSchema.parse(await res.json());
  } catch (err) {
    // The demo tenant always works, even if the API is unreachable.
    if (slug === 'demo') return publicTenantSchema.parse(demo);
    throw err;
  }
}
