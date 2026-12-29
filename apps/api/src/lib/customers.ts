import { and, asc, eq, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { QuoteData } from '@garage/shared';
import type { Db } from '../db/client';
import { customers, inquiries, quotes } from '../db/schema';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type CustomerRow = typeof customers.$inferSelect;
export type CustomerContact = QuoteData['customer'];
interface Scope {
  tenantId: string;
  demoSession: string | null;
}

const FIELDS = ['name', 'email', 'phone', 'address', 'taxId'] as const;

/** The same number is written with and without a country code, so only the end counts. */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : '';
}
const emailKey = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? email.trim().toLowerCase() : '';

const inScope = (s: Scope): SQL =>
  and(
    eq(customers.tenantId, s.tenantId),
    s.demoSession ? eq(customers.demoSession, s.demoSession) : isNull(customers.demoSession),
  )!;

/** Two saves at once must not create the same customer twice. */
const lock = (tx: Tx, s: Scope) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`customers:${s.tenantId}`}))`);

/** Name alone never matches: there are many people called Jan Kowalski. */
const matches = (row: CustomerRow, c: CustomerContact) =>
  (emailKey(c.email) !== '' && emailKey(row.email) === emailKey(c.email)) ||
  (phoneKey(c.phone) !== '' && row.phoneKey === phoneKey(c.phone));

async function find(tx: Tx, s: Scope, c: CustomerContact, except?: string) {
  const email = emailKey(c.email);
  const phone = phoneKey(c.phone);
  const same = [
    ...(email ? [eq(sql`lower(${customers.email})`, email)] : []),
    ...(phone ? [eq(customers.phoneKey, phone)] : []),
  ];
  if (!same.length) return null;
  const rows = await tx
    .select()
    .from(customers)
    .where(and(inScope(s), or(...same), except ? ne(customers.id, except) : undefined))
    .orderBy(asc(customers.createdAt), asc(customers.id));
  return rows.find((r) => email && emailKey(r.email) === email) ?? rows[0] ?? null;
}

async function create(tx: Tx, s: Scope, c: CustomerContact, createdAt = new Date()) {
  const [row] = await tx
    .insert(customers)
    .values({ ...s, ...c, phoneKey: phoneKey(c.phone), createdAt, updatedAt: createdAt })
    .returning({ id: customers.id });
  return row!.id;
}

/**
 * Takes over what the document knows and the base does not. A field the producer corrected in
 * the base stays; `before` = the previous content of the document that is the field's only source.
 */
async function enrich(tx: Tx, row: CustomerRow, c: CustomerContact, before?: CustomerContact) {
  const next: Partial<CustomerContact> = {};
  for (const f of FIELDS) {
    if (c[f] === row[f]) continue;
    const fromHere = before && row[f] === before[f];
    // An inquiry only gives a postal code; an offer usually has the full address.
    const onlyCode = f === 'address' && /^[\d -]{4,7}$/.test(row.address);
    if (fromHere || (c[f] && (!row[f] || onlyCode))) next[f] = c[f];
  }
  if (!Object.keys(next).length) return;
  await tx
    .update(customers)
    .set({
      ...next,
      ...(next.phone === undefined ? {} : { phoneKey: phoneKey(next.phone) }),
      updatedAt: new Date(),
    })
    .where(eq(customers.id, row.id));
}

/** Known customer with this e-mail or phone, otherwise a new one. null = nothing to go by. */
export async function customerFor(
  tx: Tx,
  s: Scope,
  c: CustomerContact,
  createdAt?: Date,
): Promise<string | null> {
  if (!c.name && !c.email && !c.phone) return null;
  await lock(tx, s);
  const known = await find(tx, s, c);
  if (!known) return create(tx, s, c, createdAt);
  await enrich(tx, known, c);
  return known.id;
}

/** Keeps the customer of an offer in step with what the salesperson types into it. */
export async function syncQuoteCustomer(
  tx: Tx,
  q: Pick<typeof quotes.$inferSelect, 'id' | 'tenantId' | 'demoSession' | 'inquiryId' | 'data'>,
  c: CustomerContact,
): Promise<void> {
  const s: Scope = { tenantId: q.tenantId, demoSession: q.demoSession };
  await lock(tx, s);
  const [now] = await tx
    .select({ customer: customers })
    .from(quotes)
    .leftJoin(customers, eq(customers.id, quotes.customerId))
    .where(eq(quotes.id, q.id));
  const current = now?.customer ?? null;
  // The inquiry says whose offer it is, also when the contact details in the offer differ.
  if (q.inquiryId) {
    if (current) await enrich(tx, current, c);
    return;
  }
  const link = async (id: string | null) => {
    await tx.update(quotes).set({ customerId: id }).where(eq(quotes.id, q.id));
    if (current) await removeUnused(tx, [current.id]);
  };
  if (!c.name && !c.email && !c.phone) return current ? link(null) : undefined;

  const [others] = current
    ? await tx
        .execute<{ shared: boolean }>(
          sql`select exists (select 1 from quotes where customer_id = ${current.id} and id <> ${q.id})
              or exists (select 1 from inquiries where customer_id = ${current.id}) as shared`,
        )
        .then((r) => r.rows)
    : [];
  if (current && matches(current, c) && others?.shared) return enrich(tx, current, c);
  const known = await find(tx, s, c, current?.id);
  if (known && !(current && matches(current, c))) {
    await enrich(tx, known, c);
    return link(known.id);
  }
  if (current && !others?.shared) return enrich(tx, current, c, q.data.customer);
  const anonymous = !emailKey(c.email) && !phoneKey(c.phone);
  if (current && c.name.toLowerCase() === current.name.toLowerCase()) {
    if (anonymous || (!emailKey(current.email) && !current.phoneKey)) return enrich(tx, current, c);
  }
  return link(await create(tx, s, c));
}

/** A customer without any inquiry or offer left is personal data without a purpose. */
export async function removeUnused(db: Db | Tx, ids: (string | null)[]) {
  const list = [...new Set(ids.filter((id) => id !== null))];
  if (!list.length) return;
  await db
    .delete(customers)
    .where(
      and(
        inArray(customers.id, list),
        sql`not exists (select 1 from ${inquiries} where ${inquiries.customerId} = ${customers.id})`,
        sql`not exists (select 1 from ${quotes} where ${quotes.customerId} = ${customers.id})`,
      ),
    );
}
