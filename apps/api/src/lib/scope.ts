import { and, eq, isNull, type SQL } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client';
import { customers, inquiries, quotes } from '../db/schema';
import type { SessionUser } from './auth';
import { findTenantById, findTenantBySlug, type TenantRecord } from './tenants';

/** Tenant the request acts on: the user's own; an admin picks one with ?tenant=. */
export async function tenantScope(
  db: Db,
  req: FastifyRequest,
  reply: FastifyReply,
): Promise<TenantRecord | null> {
  const u = req.user!;
  if (u.role === 'admin') {
    const slug = (req.query as { tenant?: string }).tenant;
    const t = slug ? await findTenantBySlug(db, slug) : null;
    if (!t) void reply.code(400).send({ error: 'tenant_required' });
    return t;
  }
  const t = u.tenantId ? await findTenantById(db, u.tenantId) : null;
  if (!t) void reply.code(403).send({ error: 'forbidden' });
  return t;
}

/** Rows the user may see. Every panel query on customers, inquiries or offers must go through one of these. */
function visibleIn(
  table: typeof inquiries | typeof quotes | typeof customers,
  tenantId: string,
  u: SessionUser,
): SQL {
  return and(
    eq(table.tenantId, tenantId),
    u.role === 'demo' ? eq(table.demoSession, u.sessionId) : isNull(table.demoSession),
  )!;
}
export const visibleInquiries = (tenantId: string, u: SessionUser) =>
  visibleIn(inquiries, tenantId, u);
export const visibleCustomers = (tenantId: string, u: SessionUser) =>
  visibleIn(customers, tenantId, u);
export const visibleQuotes = (tenantId: string, u: SessionUser) => visibleIn(quotes, tenantId, u);
