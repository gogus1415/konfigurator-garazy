import { and, count, eq, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app';
import { inquiries, quotes } from '../db/schema';
import { requireUser } from '../lib/auth';
import { tenantScope, visibleInquiries, visibleQuotes } from '../lib/scope';

/** Periods end with the current week or month. The values are constants, safe in raw SQL. */
const RANGES = {
  '4w': { unit: 'week', n: 4 },
  '12w': { unit: 'week', n: 12 },
  '12m': { unit: 'month', n: 12 },
} as const;

const query = z.object({ range: z.enum(['4w', '12w', '12m']).default('12w') });

type DateColumn = typeof inquiries.createdAt | typeof quotes.createdAt | typeof quotes.orderedAt;

/** Numbers for the panel's home page. Session checks come from panelRoutes. */
export async function statsRoutes(app: FastifyInstance, deps: AppDeps) {
  const { db } = deps;

  app.get('/api/panel/stats', { preHandler: requireUser }, async (req, reply) => {
    const t = await tenantScope(db, req, reply);
    if (!t) return;
    const p = query.safeParse(req.query);
    if (!p.success) return reply.code(400).send({ error: 'invalid' });
    const u = req.user!;
    const { unit, n } = RANGES[p.data.range];

    // Weeks and months start at midnight in Poland, not in the server's time zone.
    const local = (v: SQL | DateColumn) => sql`(${v} at time zone 'Europe/Warsaw')`;
    const u1 = sql.raw(`'${unit}'`);
    const span = (k: number) => sql.raw(`interval '${k} ${unit}'`);
    const now = local(sql`now()`);
    const from = sql`(date_trunc(${u1}, ${now}) - ${span(n - 1)})`;

    /** Counts per week or month, and in the same stretch of the period before. */
    async function series(table: typeof inquiries | typeof quotes, at: DateColumn, where: SQL) {
      const cents = table === quotes ? sql`sum(${quotes.grossCents})` : sql`0`;
      const [rows, [before]] = await Promise.all([
        db
          .select({
            start: sql<string>`to_char(date_trunc(${u1}, ${local(at)}), 'YYYY-MM-DD')`,
            n: count(),
            cents: sql<string>`coalesce(${cents}, 0)`,
          })
          .from(table)
          .where(and(where, sql`${local(at)} >= ${from}`))
          .groupBy(sql`1`),
        db
          .select({ n: count(), cents: sql<string>`coalesce(${cents}, 0)` })
          .from(table)
          .where(
            and(
              where,
              sql`${local(at)} >= ${from} - ${span(n)}`,
              sql`${local(at)} <= ${now} - ${span(n)}`,
            ),
          ),
      ]);
      return {
        by: new Map(rows.map((r) => [r.start, r.n])),
        total: rows.reduce((s, r) => s + r.n, 0),
        value: rows.reduce((s, r) => s + Number(r.cents), 0) / 100,
        before: before!.n,
        valueBefore: Number(before!.cents) / 100,
      };
    }

    const mine = visibleQuotes(t.id, u);
    const [starts, asked, offered, ordered, inquiryCounts, quoteCounts] = await Promise.all([
      db.execute<{ start: string }>(
        sql`select to_char(d, 'YYYY-MM-DD') as start from generate_series(${from}, date_trunc(${u1}, ${now}), ${span(1)}) as d order by d`,
      ),
      series(inquiries, inquiries.createdAt, visibleInquiries(t.id, u)),
      series(quotes, quotes.createdAt, mine),
      // A withdrawn order keeps its date, so the status decides.
      series(quotes, quotes.orderedAt, and(mine, eq(quotes.status, 'ordered'))!),
      db
        .select({ status: inquiries.status, n: count() })
        .from(inquiries)
        .where(visibleInquiries(t.id, u))
        .groupBy(inquiries.status),
      db
        .select({ status: quotes.status, n: count() })
        .from(quotes)
        .where(mine)
        .groupBy(quotes.status),
    ]);

    return {
      unit,
      currency: t.catalog.currency,
      buckets: starts.rows.map(({ start }) => ({
        start,
        inquiries: asked.by.get(start) ?? 0,
        quotes: offered.by.get(start) ?? 0,
        orders: ordered.by.get(start) ?? 0,
      })),
      totals: {
        inquiries: asked.total,
        quotes: offered.total,
        orders: ordered.total,
        orderValue: ordered.value,
      },
      previous: {
        inquiries: asked.before,
        quotes: offered.before,
        orders: ordered.before,
        orderValue: ordered.valueBefore,
      },
      /** All time, by current status. */
      inquiryCounts: Object.fromEntries(inquiryCounts.map((c) => [c.status, c.n])),
      quoteCounts: Object.fromEntries(quoteCounts.map((c) => [c.status, c.n])),
    };
  });
}
