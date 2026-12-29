import { and, asc, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { buildingName } from '@garage/pricing';
import type { GarageConfig, QuoteData } from '@garage/shared';
import type { AppDeps } from '../app';
import { customers, inquiries, quotes } from '../db/schema';
import { requireUser } from '../lib/auth';
import { phoneKey, removeUnused, type CustomerRow } from '../lib/customers';
import { tenantScope, visibleCustomers } from '../lib/scope';
import type { TenantRecord } from '../lib/tenants';
import { deleteWithCopies } from './panel';
import { deleteQuotes } from './quotes';

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  /** Only customers who have ordered something. */
  ordered: z.literal('1').optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});
const saveBody = z.object({
  name: z.string().trim().min(1, 'Wpisz nazwę klienta').max(160),
  email: z.union([z.literal(''), z.email('Nieprawidłowy adres e-mail').max(200)]),
  phone: z.string().trim().max(60),
  address: z.string().trim().max(300),
  taxId: z.string().trim().max(40),
  note: z.string().trim().max(5000),
});

const FROM = 'ąćęłńóśźżäöü';
const TO = 'acelnoszzaou';
const plain = (v: SQL) => sql`translate(lower(${v}), ${FROM}, ${TO})`;

/** Every word must be found somewhere, in any order, with or without Polish letters. */
function search(q: string): SQL {
  const own = plain(
    sql`concat_ws(' ', ${customers.name}, ${customers.email}, ${customers.phone}, ${customers.address}, ${customers.taxId})`,
  );
  const digits = q.replace(/[\s()+-]/g, '');
  const words = q.split(/\s+/).map((word) => {
    const like = plain(sql`${`%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}::text`);
    return sql`(${own} like ${like}
      or exists (select 1 from ${inquiries} where ${inquiries.customerId} = ${customers.id}
        and lower(${inquiries.number}) like ${like})
      or exists (select 1 from ${quotes} where ${quotes.customerId} = ${customers.id}
        and lower(concat_ws(' ', ${quotes.number}, ${quotes.orderNumber})) like ${like}))`;
  });
  const all = sql`(${sql.join(words, sql` and `)})`;
  if (!/^\d{5,}$/.test(digits)) return all;
  // A phone number, perhaps with other spaces than in the base. Its groups of digits must not be
  // looked up one by one: "202" is also a part of every document number from 2026.
  const phone = sql`regexp_replace(${customers.phone}, '\\D', '', 'g') like ${`%${digits}%`}`;
  return /\s/.test(q) ? phone : sql`(${all} or ${phone})`;
}

/** What it was about: the first line of the offer, or the building from the inquiry. */
const describe = (t: TenantRecord, config: GarageConfig | null, data?: QuoteData) =>
  data?.lines.find((l) => l.name)?.name ??
  (config ? buildingName(config, t.catalog.defaultLanguage) : '');

/** The client base. Session and CSRF checks come from panelRoutes. */
export async function customerRoutes(app: FastifyInstance, deps: AppDeps) {
  const { db } = deps;
  const opts = { preHandler: requireUser };

  async function load(
    req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<{ t: TenantRecord; c: CustomerRow } | null> {
    const t = await tenantScope(db, req, reply);
    if (!t) return null;
    const id = z.uuid().safeParse((req.params as { id: string }).id);
    const [c] = id.success
      ? await db
          .select()
          .from(customers)
          .where(and(eq(customers.id, id.data), visibleCustomers(t.id, req.user!)))
          .limit(1)
      : [];
    if (!c) {
      void reply.code(404).send({ error: 'not_found' });
      return null;
    }
    return { t, c };
  }

  app.get('/api/panel/customers', opts, async (req, reply) => {
    const t = await tenantScope(db, req, reply);
    if (!t) return;
    const p = listQuery.safeParse(req.query);
    if (!p.success) return reply.code(400).send({ error: 'invalid' });
    const mine = visibleCustomers(t.id, req.user!);
    // Written out in full: drizzle drops table names from columns in the select list, and a
    // subquery would then compare its own table with itself.
    const isOrder = sql.raw(`q.customer_id = customers.id and q.status = 'ordered'`);
    const hasOrder = sql`exists (select 1 from quotes q where ${isOrder})`;
    const where = and(
      mine,
      p.data.ordered ? hasOrder : undefined,
      p.data.q ? search(p.data.q) : undefined,
    );
    const lastAt = sql.raw(`greatest(customers.created_at,
      (select max(i.created_at) from inquiries i where i.customer_id = customers.id),
      (select max(greatest(q.created_at, q.ordered_at)) from quotes q where q.customer_id = customers.id))`);
    const [rows, [found], [all]] = await Promise.all([
      db
        .select({
          id: customers.id,
          name: customers.name,
          email: customers.email,
          phone: customers.phone,
          address: customers.address,
          lastAt: sql<string>`to_char(${lastAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`,
          inquiries: sql<number>`(select count(*)::int from inquiries i where i.customer_id = customers.id)`,
          quotes: sql<number>`(select count(*)::int from quotes q where q.customer_id = customers.id)`,
          orders: sql<number>`(select count(*)::int from quotes q where ${isOrder})`,
          orderCents: sql<string>`(select coalesce(sum(q.gross_cents), 0) from quotes q where ${isOrder})`,
          lastOrder: sql<{
            id: string;
            number: string;
            config: GarageConfig | null;
            data: QuoteData;
          } | null>`(select json_build_object('id', q.id, 'number', q.order_number,
            'config', q.config, 'data', q.data)
            from quotes q where ${isOrder} order by q.ordered_at desc limit 1)`,
        })
        .from(customers)
        .where(where)
        .orderBy(desc(lastAt), asc(customers.id))
        .limit(p.data.pageSize)
        .offset((p.data.page - 1) * p.data.pageSize),
      db.select({ n: count() }).from(customers).where(where),
      db
        .select({ all: count(), ordered: sql<number>`(count(*) filter (where ${hasOrder}))::int` })
        .from(customers)
        .where(mine),
    ]);
    return {
      items: rows.map(({ orderCents, lastOrder, ...r }) => ({
        ...r,
        orderValue: Number(orderCents) / 100,
        lastOrder: lastOrder && {
          id: lastOrder.id,
          number: lastOrder.number,
          description: describe(t, lastOrder.config, lastOrder.data),
        },
      })),
      currency: t.catalog.currency,
      total: found?.n ?? 0,
      page: p.data.page,
      pageSize: p.data.pageSize,
      counts: { all: all?.all ?? 0, ordered: all?.ordered ?? 0 },
    };
  });

  const documents = (id: string) =>
    Promise.all([
      db
        .select()
        .from(inquiries)
        .where(eq(inquiries.customerId, id))
        .orderBy(desc(inquiries.createdAt)),
      db.select().from(quotes).where(eq(quotes.customerId, id)).orderBy(desc(quotes.createdAt)),
    ]);

  app.get('/api/panel/customers/:id', opts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    const { t, c } = r;
    const [asked, offered] = await documents(c.id);
    const { id, name, email, phone, address, taxId, note, createdAt } = c;
    return {
      customer: { id, name, email, phone, address, taxId, note, createdAt },
      currency: t.catalog.currency,
      inquiries: asked.map((i) => ({
        id: i.id,
        number: i.number,
        status: i.status,
        createdAt: i.createdAt,
        description: describe(t, i.config),
      })),
      quotes: offered.map((q) => ({
        id: q.id,
        number: q.number,
        orderNumber: q.orderNumber,
        status: q.status,
        createdAt: q.createdAt,
        orderedAt: q.orderedAt,
        gross: q.grossCents / 100,
        description: describe(t, q.config, q.data),
      })),
    };
  });

  app.put('/api/panel/customers/:id', opts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    const body = saveBody.safeParse(req.body);
    if (!body.success)
      return reply
        .code(400)
        .send({ error: 'invalid', issues: body.error.issues.map((i) => i.message) });
    await db
      .update(customers)
      .set({ ...body.data, phoneKey: phoneKey(body.data.phone), updatedAt: new Date() })
      .where(eq(customers.id, r.c.id));
    return { ok: true };
  });

  /** RODO: everything stored about the customer. */
  app.get('/api/panel/customers/:id/export', opts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    const [asked, offered] = await documents(r.c.id);
    const { name, email, phone, address, taxId, note, createdAt } = r.c;
    void reply.header(
      'content-disposition',
      `attachment; filename="dane-klienta-${r.c.id.slice(0, 8)}.json"`,
    );
    return {
      exportedAt: new Date().toISOString(),
      controller: r.t.name,
      customer: { name, email, phone, address, taxId, note, createdAt },
      inquiries: asked.map((i) => ({
        number: i.number,
        createdAt: i.createdAt,
        status: i.status,
        contact: i.contact,
        config: i.config,
      })),
      offers: offered.map((q) => ({
        number: q.number,
        orderNumber: q.orderNumber,
        status: q.status,
        createdAt: q.createdAt,
        orderedAt: q.orderedAt,
        content: q.data,
      })),
    };
  });

  /** RODO: the customer with all inquiries, offers, orders and pictures. */
  app.delete('/api/panel/customers/:id', opts, async (req, reply) => {
    const r = await load(req, reply);
    if (!r) return;
    const [asked] = await documents(r.c.id);
    await deleteWithCopies(deps, asked);
    await deleteQuotes(deps, eq(quotes.customerId, r.c.id));
    await removeUnused(db, [r.c.id]);
    req.log.info({ tenant: r.t.slug }, 'customer deleted');
    return { ok: true };
  });
}
