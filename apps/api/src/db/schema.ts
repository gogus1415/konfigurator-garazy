import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  date,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  Catalog,
  Contact,
  GarageConfig,
  InquiryStatus,
  Lang,
  PriceList,
  QuoteData,
  QuoteSettings,
  QuoteStatus,
  Theme,
  DayPart,
  MeetingKind,
  SiteSettings,
} from '@garage/shared';

const created = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  theme: jsonb('theme').$type<Theme>().notNull(),
  defaults: jsonb('defaults').$type<GarageConfig>().notNull(),
  /** Origins allowed to embed the configurator (CSP frame-ancestors). */
  allowedOrigins: text('allowed_origins')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** Addresses notified about new inquiries. */
  notifyEmails: text('notify_emails')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** Inquiry number prefix, e.g. "ST" → ST-2026-0001. */
  inquiryPrefix: text('inquiry_prefix').notNull().default('Z'),
  retentionMonths: integer('retention_months').notNull().default(24),
  /** Company details and defaults for offers; null = never edited. */
  quoteSettings: jsonb('quote_settings').$type<QuoteSettings>(),
  active: boolean('active').notNull().default(true),
  createdAt: created(),
});

export const catalogs = pgTable('catalogs', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  data: jsonb('data').$type<Catalog>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const priceLists = pgTable('price_lists', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  data: jsonb('data').$type<PriceList>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** `demo` = shared login for prospects: sees only its own session's sample inquiries. */
export type UserRole = 'producer' | 'admin' | 'demo';

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** null = platform admin. */
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    name: text('name').notNull().default(''),
    passwordHash: text('password_hash').notNull(),
    role: text('role').$type<UserRole>().notNull().default('producer'),
    createdAt: created(),
  },
  (t) => [uniqueIndex('users_email_idx').on(sql`lower(${t.email})`)],
);

/** Branding a demo visitor tries out; the producer's own settings stay untouched. */
export interface SessionBrand {
  logo: Theme['logo'];
  accent: string;
  quoteSettings: QuoteSettings;
}

export const sessions = pgTable('sessions', {
  /** sha256 of the cookie token. */
  id: text('id').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  /** Only for demo logins. */
  brand: jsonb('brand').$type<SessionBrand>(),
  createdAt: created(),
});

export const passwordResets = pgTable('password_resets', {
  id: text('id').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
});

export const shortConfigs = pgTable('short_configs', {
  code: text('code').primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  config: jsonb('config').$type<GarageConfig>().notNull(),
  createdAt: created(),
});

export interface PriceAdjustment {
  /** Manual correction added to the total (may be negative). */
  correction: number;
  /** Discount in percent, applied after the correction. */
  discountPct: number;
  /** Overrides the estimated distance. */
  distanceKm: number | null;
}

/** Client base of a producer. Rows appear by themselves from inquiries and offers (lib/customers.ts). */
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    demoSession: text('demo_session').references(() => sessions.id, { onDelete: 'cascade' }),
    name: text('name').notNull().default(''),
    email: text('email').notNull().default(''),
    phone: text('phone').notNull().default(''),
    /** Last 9 digits of the phone, '' when it is too short to recognise anybody by it. */
    phoneKey: text('phone_key').notNull().default(''),
    address: text('address').notNull().default(''),
    taxId: text('tax_id').notNull().default(''),
    /** Internal, never on documents. */
    note: text('note').notNull().default(''),
    createdAt: created(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('customers_email_idx').on(t.tenantId, sql`lower(${t.email})`),
    index('customers_phone_idx').on(t.tenantId, t.phoneKey),
    index('customers_demo_idx').on(t.demoSession),
  ],
);

export const inquiries = pgTable(
  'inquiries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    number: text('number').notNull(),
    seq: integer('seq').notNull(),
    status: text('status').$type<InquiryStatus>().notNull().default('new'),
    lang: text('lang').$type<Lang>().notNull(),
    contact: jsonb('contact').$type<Contact>().notNull(),
    /** Denormalised for search and filters. */
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    postalCode: text('postal_code').notNull(),
    config: jsonb('config').$type<GarageConfig>().notNull(),
    configCode: text('config_code').notNull(),
    width: integer('width_cm').notNull(),
    length: integer('length_cm').notNull(),
    adjustment: jsonb('adjustment').$type<PriceAdjustment>(),
    /** Set = sample data of one demo login, invisible to everyone else and removed with it. */
    demoSession: text('demo_session').references(() => sessions.id, { onDelete: 'cascade' }),
    createdAt: created(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('inquiries_tenant_seq_idx')
      .on(t.tenantId, t.seq)
      .where(sql`${t.demoSession} is null`),
    uniqueIndex('inquiries_demo_seq_idx')
      .on(t.demoSession, t.seq)
      .where(sql`${t.demoSession} is not null`),
    index('inquiries_tenant_created_idx').on(t.tenantId, t.createdAt),
    index('inquiries_customer_idx').on(t.customerId),
  ],
);

export type InquiryEventType = 'created' | 'status' | 'note' | 'price' | 'export' | 'quote';

export const inquiryEvents = pgTable(
  'inquiry_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    inquiryId: uuid('inquiry_id')
      .notNull()
      .references(() => inquiries.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    type: text('type').$type<InquiryEventType>().notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: created(),
  },
  (t) => [index('inquiry_events_inquiry_idx').on(t.inquiryId)],
);

export const quotes = pgTable(
  'quotes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    /** null = offer written for a customer who did not use the configurator. */
    inquiryId: uuid('inquiry_id').references(() => inquiries.id, { onDelete: 'cascade' }),
    /** null = nothing about the customer has been written yet. */
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    demoSession: text('demo_session').references(() => sessions.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    seq: integer('seq').notNull(),
    /** Given when the offer is first saved as an order, and kept afterwards. */
    orderNumber: text('order_number'),
    orderSeq: integer('order_seq'),
    orderedAt: timestamp('ordered_at', { withTimezone: true }),
    status: text('status').$type<QuoteStatus>().notNull().default('draft'),
    data: jsonb('data').$type<QuoteData>().notNull(),
    /** The design shown on the optional pages. */
    config: jsonb('config').$type<GarageConfig>(),
    /** Denormalised for the list: customer name and amount due in 1/100. */
    name: text('name').notNull().default(''),
    grossCents: bigint('gross_cents', { mode: 'number' }).notNull().default(0),
    createdAt: created(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('quotes_tenant_seq_idx')
      .on(t.tenantId, t.seq)
      .where(sql`${t.demoSession} is null`),
    uniqueIndex('quotes_tenant_order_seq_idx')
      .on(t.tenantId, t.orderSeq)
      .where(sql`${t.demoSession} is null`),
    index('quotes_tenant_created_idx').on(t.tenantId, t.createdAt),
    index('quotes_inquiry_idx').on(t.inquiryId),
    index('quotes_customer_idx').on(t.customerId),
    index('quotes_demo_idx').on(t.demoSession),
  ],
);

/** `edited` = content changed after the offer had left the draft stage. */
export type QuoteEventAction = 'created' | 'edited' | QuoteStatus;

export const quoteEvents = pgTable(
  'quote_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    quoteId: uuid('quote_id')
      .notNull()
      .references(() => quotes.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').$type<QuoteEventAction>().notNull(),
    /** Amount due at that moment; null for events from before this table existed. */
    grossCents: bigint('gross_cents', { mode: 'number' }),
    createdAt: created(),
  },
  (t) => [index('quote_events_quote_idx').on(t.quoteId)],
);

export type FileKind = 'screenshot' | 'site_photo' | 'quote_front' | 'quote_back';

export const files = pgTable(
  'files',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    inquiryId: uuid('inquiry_id').references(() => inquiries.id, { onDelete: 'cascade' }),
    /** Pictures of the design rendered for an offer. */
    quoteId: uuid('quote_id').references(() => quotes.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<FileKind>().notNull(),
    /** Path relative to UPLOAD_DIR. */
    path: text('path').notNull(),
    mime: text('mime').notNull(),
    size: integer('size').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    createdAt: created(),
  },
  (t) => [index('files_inquiry_idx').on(t.inquiryId), index('files_quote_idx').on(t.quoteId)],
);

/** Settings of the page for companies; always one row (id 1). */
export const siteSettings = pgTable('site_settings', {
  id: integer('id').primaryKey(),
  data: jsonb('data').$type<SiteSettings>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** Companies asking for a call or a meeting on the page for companies. */
export const leads = pgTable(
  'leads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    company: text('company').notNull().default(''),
    phone: text('phone').notNull(),
    email: text('email').notNull().default(''),
    kind: text('kind').$type<MeetingKind>().notNull(),
    day: date('day'),
    part: text('part').$type<DayPart>().notNull(),
    message: text('message').notNull().default(''),
    /** Wording of the consent to later sales calls, given at `createdAt`; null = not given. */
    consent: text('consent'),
    /** Same for the offer sent by e-mail. */
    emailConsent: text('email_consent'),
    /** Set once the owner has got back to them. */
    doneAt: timestamp('done_at', { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index('leads_created_idx').on(t.createdAt)],
);
