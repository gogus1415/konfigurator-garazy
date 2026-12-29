import { randomUUID } from 'node:crypto';
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  encodeConfig,
  hasBlockingIssues,
  validateConfig,
  type GarageConfig,
  type InquiryStatus,
} from '@garage/shared';
import type { AppDeps } from '../app';
import type { Db } from '../db/client';
import {
  files,
  inquiries,
  inquiryEvents,
  quoteEvents,
  quotes,
  users,
  type PriceAdjustment,
} from '../db/schema';
import { SESSION_COOKIE, sessionUser } from './auth';
import { DEMO_SETTINGS } from './brand';
import { warsawDate } from './quote-pdf';
import { derived, quoteFromInquiry } from './quotes';
import type { TenantRecord } from './tenants';

interface Sample {
  hoursAgo: number;
  preset: string;
  change?: Partial<GarageConfig>;
  name: string;
  email: string;
  postalCode: string;
  message?: string;
  lang?: 'de';
  /** Statuses after "new", oldest first. */
  statuses?: InquiryStatus[];
  notes?: string[];
  adjustment?: PriceAdjustment;
}

/** Fictional customers: example.com addresses and phone numbers no operator can assign. */
const SAMPLES: Sample[] = [
  {
    hoursAgo: 1055,
    preset: 'klasyczny',
    name: 'Marek Przykładowy',
    email: 'marek@example.com',
    postalCode: '34-600',
    message: 'Kiedy najbliższy wolny termin montażu?',
    statuses: ['contacted', 'quoted', 'ordered'],
    notes: ['Klient ma gotową wylewkę 3,6 × 5,6 m.', 'Zaliczka wpłacona, montaż za 3 tygodnie.'],
    adjustment: { correction: 0, discountPct: 3, distanceKm: null },
  },
  {
    hoursAgo: 890,
    preset: 'kojec',
    name: 'Beata Testowa',
    email: 'beata@example.com',
    postalCode: '32-700',
    message: 'Kojec dla owczarka, podłoga z desek.',
    statuses: ['contacted', 'rejected'],
    notes: ['Rezygnacja, klientka kupiła kojec używany.'],
  },
  {
    hoursAgo: 742,
    preset: 'modern-dwuspadowy',
    name: 'Tomasz Demonstracyjny',
    email: 'tomasz@example.com',
    postalCode: '30-001',
    message: 'Dwa auta osobowe. Proszę o wycenę z montażem.',
    statuses: ['contacted', 'quoted', 'ordered'],
    notes: ['Ustalony kolor bram: grafit.'],
    adjustment: { correction: 400, discountPct: 0, distanceKm: 75 },
  },
  {
    hoursAgo: 505,
    preset: 'wiata-przy-domu',
    name: 'Katarzyna Wzorcowa',
    email: 'katarzyna@example.com',
    postalCode: '33-300',
    message: 'Ściana domu jest ocieplona, 15 cm styropianu. Czy to problem?',
    statuses: ['contacted', 'quoted'],
    notes: ['Potrzebne dłuższe kotwy do ocieplenia.'],
    adjustment: { correction: 250, discountPct: 0, distanceKm: null },
  },
  {
    hoursAgo: 340,
    preset: 'garaz-wiatka',
    name: 'Stefan Muster',
    email: 'stefan@example.com',
    postalCode: '02826',
    message: 'Bitte um ein Angebot mit Lieferung und Montage.',
    lang: 'de',
    statuses: ['contacted', 'quoted'],
  },
  {
    hoursAgo: 218,
    preset: 'wiata-podwojna',
    name: 'Piotr Przykładowy',
    email: 'piotr@example.com',
    postalCode: '34-400',
    message: 'Dużo śniegu zimą, proszę uwzględnić wzmocnioną konstrukcję.',
    statuses: ['contacted'],
    notes: ['Oddzwonić w sprawie obciążenia śniegiem.'],
  },
  {
    hoursAgo: 121,
    preset: 'garaz-kojec',
    name: 'Agnieszka Próbna',
    email: 'agnieszka@example.com',
    postalCode: '32-400',
    statuses: ['contacted'],
  },
  {
    hoursAgo: 52,
    preset: 'wiata-drewno',
    name: 'Jan Wzorcowy',
    email: 'jan@example.com',
    postalCode: '34-700',
    message: 'Czy można dostawić do istniejącego ogrodzenia?',
  },
  {
    hoursAgo: 20,
    preset: 'klasyczny',
    change: { wallColor: 'ral-7016', roofColor: 'ral-9006', length: 6 },
    name: 'Paweł Testowy',
    email: 'pawel@example.com',
    postalCode: '38-300',
    message: 'Garaż na SUV-a, zależy mi na wjeździe min. 2 m wysokości.',
  },
  {
    hoursAgo: 2,
    preset: 'modern-plaski',
    name: 'Monika Demonstracyjna',
    email: 'monika@example.com',
    postalCode: '31-000',
    message: 'Proszę o kontakt po 16:00.',
  },
];

function sampleConfig(s: Sample, t: TenantRecord): GarageConfig {
  const base = t.catalog.presets.find((p) => p.id === s.preset)?.config ?? t.defaults;
  const changed = { ...base, ...s.change };
  // The catalog is editable: skip the variation when it no longer fits.
  return hasBlockingIssues(validateConfig(changed, t.catalog, 'pl')) ? base : changed;
}

/** Fills a new demo login with its own copy of the sample inquiries. */
export async function seedDemoSession(
  db: Db,
  t: TenantRecord,
  userId: string,
  sessionId: string,
): Promise<void> {
  const now = Date.now();
  await db.transaction(async (tx) => {
    const rows = SAMPLES.map((s, i) => {
      const config = sampleConfig(s, t);
      const createdAt = new Date(now - s.hoursAgo * 3600_000);
      const contact = {
        name: s.name,
        email: s.email,
        phone: `000 000 ${String(101 + i)}`,
        postalCode: s.postalCode,
        message: s.message ?? '',
        consent: true as const,
      };
      return {
        tenantId: t.id,
        demoSession: sessionId,
        seq: i + 1,
        // Cannot be confused with a number the visitor got for their own inquiry.
        number: `${t.inquiryPrefix}-DEMO-${String(i + 1).padStart(2, '0')}`,
        status: s.statuses?.at(-1) ?? ('new' as const),
        lang: s.lang ?? ('pl' as const),
        contact,
        name: contact.name,
        email: contact.email,
        phone: contact.phone,
        postalCode: contact.postalCode,
        config,
        configCode: encodeConfig(config),
        width: Math.round(config.width * 100),
        length: Math.round(config.length * 100),
        adjustment: s.adjustment ?? null,
        createdAt,
        updatedAt: createdAt,
      };
    });
    const ids = await tx.insert(inquiries).values(rows).returning();

    const events = ids.flatMap(({ id, seq }) => {
      const s = SAMPLES[seq - 1]!;
      const steps: Pick<typeof inquiryEvents.$inferInsert, 'type' | 'data'>[] = [];
      let from: InquiryStatus = 'new';
      const notes = [...(s.notes ?? [])];
      for (const to of s.statuses ?? []) {
        steps.push({ type: 'status', data: { from, to } });
        from = to;
        if (to === 'quoted' && s.adjustment)
          steps.push({ type: 'price', data: { ...s.adjustment } });
        const note = notes.shift();
        if (note) steps.push({ type: 'note', data: { text: note } });
      }
      const start = now - s.hoursAgo * 3600_000;
      // History spread over the first half of the time since the inquiry arrived.
      const step = (s.hoursAgo * 3600_000) / (2 * (steps.length + 1));
      return [
        { inquiryId: id, type: 'created' as const, data: {}, createdAt: new Date(start) },
        ...steps.map((e, i) => ({
          ...e,
          inquiryId: id,
          userId,
          createdAt: new Date(start + step * (i + 1)),
        })),
      ];
    });
    await tx.insert(inquiryEvents).values(events);

    // Offers for every inquiry that was priced, and unfinished ones for those in progress, so the home page and the offers have content.
    const offers = await Promise.all(
      ids
        .filter((r) => ['contacted', 'quoted', 'ordered'].includes(r.status))
        .map(async (r) => {
          const age = now - r.createdAt.getTime();
          const createdAt = new Date(now - age * 0.8);
          const orderedAt = r.status === 'ordered' ? new Date(now - age * 0.5) : null;
          const issueDate = warsawDate(createdAt);
          const validUntil = warsawDate(
            new Date(createdAt.getTime() + DEMO_SETTINGS.validityDays * 86_400_000),
          );
          const data = {
            ...(await quoteFromInquiry(db, t, DEMO_SETTINGS, r)),
            issueDate,
            validUntil,
          };
          const suffix = `DEMO-${String(r.seq).padStart(2, '0')}`;
          return {
            tenantId: t.id,
            inquiryId: r.id,
            demoSession: sessionId,
            number: `${t.inquiryPrefix}-O-${suffix}`,
            // Zero, so that the visitor's own first offer and order get number 0001.
            seq: 0,
            ...(orderedAt
              ? { orderNumber: `${t.inquiryPrefix}-Z-${suffix}`, orderSeq: 0, orderedAt }
              : {}),
            status: orderedAt
              ? ('ordered' as const)
              : r.status === 'quoted'
                ? ('sent' as const)
                : r.seq % 2
                  ? ('draft' as const)
                  : ('ready' as const),
            data,
            ...derived(data),
            config: r.config,
            createdAt,
            updatedAt: orderedAt ?? createdAt,
          };
        }),
    );
    const saved = await tx.insert(quotes).values(offers).returning();
    await tx.insert(quoteEvents).values(
      saved.flatMap((q) => {
        const from = q.createdAt.getTime();
        const sentAt = new Date(from + ((q.orderedAt?.getTime() ?? now) - from) / 4);
        const e = { quoteId: q.id, userId, grossCents: q.grossCents };
        return [
          { ...e, action: 'created' as const, createdAt: q.createdAt },
          ...(q.status === 'draft'
            ? []
            : [
                {
                  ...e,
                  action: q.status === 'ready' ? ('ready' as const) : ('sent' as const),
                  createdAt: sentAt,
                },
              ]),
          ...(q.orderedAt ? [{ ...e, action: 'ordered' as const, createdAt: q.orderedAt }] : []),
        ];
      }),
    );
  });
}

/* ---------------------------------------------------------------- */
/* The visitor's own inquiry, sent from the configurator            */
/* ---------------------------------------------------------------- */

const OWN_COOKIE = 'gdemo';
const OWN_MAX = 5;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Ids of inquiries sent from this browser. They are random and never shown publicly. */
export function ownInquiryIds(req: FastifyRequest): string[] {
  return (req.cookies[OWN_COOKIE] ?? '')
    .split('.')
    .filter((id) => UUID.test(id))
    .slice(0, OWN_MAX);
}

/**
 * Lets the sender of an inquiry see it on the demo account: at once when they are logged in,
 * otherwise after logging in from the same browser. Only for producers with a demo account.
 */
export async function rememberForDemo(
  deps: AppDeps,
  req: FastifyRequest,
  reply: FastifyReply,
  tenantId: string,
  inquiryId: string,
): Promise<void> {
  const [demo] = await deps.db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.tenantId, tenantId), eq(users.role, 'demo')))
    .limit(1);
  if (!demo) return;
  void reply.setCookie(OWN_COOKIE, [inquiryId, ...ownInquiryIds(req)].slice(0, OWN_MAX).join('.'), {
    httpOnly: true,
    secure: deps.env.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/api/',
    maxAge: 14 * 86_400,
  });
  const u = await sessionUser(deps.db, req.cookies[SESSION_COOKIE]);
  if (u?.role === 'demo' && u.tenantId === tenantId)
    await copyToDemoSession(deps, tenantId, inquiryId, u.sessionId);
}

/** Inquiry number + the e-mail given in it, for a visitor who sent it from another device. */
export async function findOwnInquiry(
  db: Db,
  tenantId: string,
  number: string,
  email: string,
): Promise<string | null> {
  const [r] = await db
    .select({ id: inquiries.id })
    .from(inquiries)
    .where(
      and(
        eq(inquiries.tenantId, tenantId),
        isNull(inquiries.demoSession),
        eq(inquiries.number, number.toUpperCase()),
        eq(sql`lower(${inquiries.email})`, email.toLowerCase()),
      ),
    )
    .limit(1);
  return r?.id ?? null;
}

/** Copies the inquiry as the customer sent it, without the producer's notes, price or status. */
export async function copyToDemoSession(
  deps: AppDeps,
  tenantId: string,
  inquiryId: string,
  sessionId: string,
): Promise<string | null> {
  const { db } = deps;
  const [src] = await db
    .select()
    .from(inquiries)
    .where(
      and(
        eq(inquiries.id, inquiryId),
        eq(inquiries.tenantId, tenantId),
        isNull(inquiries.demoSession),
      ),
    )
    .limit(1);
  if (!src) return null;
  const images = await db.select().from(files).where(eq(files.inquiryId, src.id));

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${sessionId}))`);
    const [known] = await tx
      .select({ id: inquiries.id })
      .from(inquiries)
      .where(and(eq(inquiries.demoSession, sessionId), eq(inquiries.number, src.number)))
      .limit(1);
    if (known) return known.id;
    const [last] = await tx
      .select({ seq: sql<number>`coalesce(max(${inquiries.seq}), 0)` })
      .from(inquiries)
      .where(eq(inquiries.demoSession, sessionId));
    const [row] = await tx
      .insert(inquiries)
      .values({
        ...src,
        id: undefined,
        demoSession: sessionId,
        seq: Number(last?.seq ?? 0) + 1,
        status: 'new',
        adjustment: null,
        updatedAt: src.createdAt,
      })
      .returning({ id: inquiries.id });
    const id = row!.id;
    await tx
      .insert(inquiryEvents)
      .values({ inquiryId: id, type: 'created', data: {}, createdAt: src.createdAt });
    for (const f of images) {
      const copy = path.join(path.dirname(f.path), `${randomUUID()}${path.extname(f.path)}`);
      await copyFile(path.join(deps.env.UPLOAD_DIR, f.path), path.join(deps.env.UPLOAD_DIR, copy));
      await tx.insert(files).values({ ...f, id: undefined, inquiryId: id, path: copy });
    }
    return id;
  });
}
