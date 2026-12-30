import { z } from 'zod';
import { callPhoneSchema, langSchema } from './schemas.js';

/* ------------------------------------------------------------------ */
/* Company details and defaults for offers (per tenant)               */
/* ------------------------------------------------------------------ */

const text = (max: number) => z.string().trim().max(max).default('');

export const companySchema = z.object({
  /** Legal name printed on documents; empty = brand name. */
  name: text(160),
  address: text(300),
  taxId: text(40),
  phone: text(60),
  email: text(200),
  website: text(200),
  bankAccount: text(80),
});
export type Company = z.infer<typeof companySchema>;

/** Optional parts of the document, switched per offer by the salesperson. */
export const quoteSectionsSchema = z.object({
  /** 3D picture next to the customer's details on the first page. */
  cover: z.boolean().default(true),
  /** Page with 3D pictures from two sides. */
  visual: z.boolean().default(true),
  /** Page with dimensioned elevations and a plan. */
  drawing: z.boolean().default(true),
  /** Materials, colours, gates and extras. */
  spec: z.boolean().default(true),
  /** Garage placed in the photo the customer sent. */
  sitePhoto: z.boolean().default(false),
  /** Confirmation and signature fields. */
  signature: z.boolean().default(true),
});
export type QuoteSections = z.infer<typeof quoteSectionsSchema>;
export type QuoteSection = keyof QuoteSections;

const money = z.number().min(0).max(100_000_000);
const vatRate = z.number().min(0).max(30).nullable();

/** Saved line the salesperson inserts with one tap. */
export const quoteItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  unit: z.string().trim().max(12).default('szt.'),
  unitPrice: money,
});
export type QuoteItem = z.infer<typeof quoteItemSchema>;

export const quoteSettingsSchema = z.object({
  company: companySchema.default(() => companySchema.parse({})),
  /** Shown to customers in the configurator; an empty number hides the call button. */
  contact: z.object({ phone: callPhoneSchema, hours: text(60) }).default({ phone: '', hours: '' }),
  /** Whether typed prices include VAT. */
  pricesInclVat: z.boolean().default(true),
  /** Percent; null = seller exempt from VAT. */
  vatRate: vatRate.default(23),
  validityDays: z.number().int().min(1).max(365).default(14),
  /** Percent of the total due in advance; 0 = none. */
  depositPct: z.number().min(0).max(100).default(0),
  leadTime: text(200),
  terms: text(4000),
  /** One line for the whole building, or gates and extras listed separately. */
  detailed: z.boolean().default(false),
  sections: quoteSectionsSchema.default(() => quoteSectionsSchema.parse({})),
  items: z
    .array(quoteItemSchema)
    .max(20)
    .default(() => [
      { name: 'Transport', unit: 'kpl.', unitPrice: 0 },
      { name: 'Montaż', unit: 'kpl.', unitPrice: 0 },
    ]),
});
export type QuoteSettings = z.infer<typeof quoteSettingsSchema>;

/* ------------------------------------------------------------------ */
/* Offer                                                              */
/* ------------------------------------------------------------------ */

export const QUOTE_STATUSES = ['draft', 'ready', 'sent', 'ordered', 'rejected'] as const;
export const quoteStatusSchema = z.enum(QUOTE_STATUSES);
export type QuoteStatus = z.infer<typeof quoteStatusSchema>;

export const quoteLineSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().max(200),
  description: text(600),
  quantity: z.number().min(0).max(100_000),
  unit: z.string().trim().max(12),
  unitPrice: money,
});
export type QuoteLine = z.infer<typeof quoteLineSchema>;

export const quoteDiscountSchema = z.object({
  kind: z.enum(['percent', 'amount']),
  value: money,
});
export type QuoteDiscount = z.infer<typeof quoteDiscountSchema>;

export const quoteDataSchema = z
  .object({
    lang: langSchema,
    customer: z.object({
      name: text(160),
      address: text(300),
      phone: text(60),
      email: text(200),
      taxId: text(40),
    }),
    issueDate: z.iso.date(),
    validUntil: z.iso.date().nullable(),
    lines: z.array(quoteLineSchema).max(60),
    discount: quoteDiscountSchema,
    pricesInclVat: z.boolean(),
    vatRate,
    depositPct: z.number().min(0).max(100),
    leadTime: text(200),
    terms: text(4000),
    sections: quoteSectionsSchema,
  })
  .refine((d) => d.discount.kind === 'amount' || d.discount.value <= 100, {
    path: ['discount', 'value'],
    message: 'Rabat musi być w zakresie 0–100%',
  });
export type QuoteData = z.infer<typeof quoteDataSchema>;

export interface QuoteTotals {
  /** Amount of each line, in the order of `lines`. */
  lines: number[];
  subtotal: number;
  discount: number;
  net: number;
  vat: number;
  gross: number;
  deposit: number;
}

/** Rounds to 0.01 without binary artefacts (1.005 → 1.01). */
export const roundMoney = (v: number) => Math.round(Number((v * 100).toFixed(4))) / 100;

type Priced = Pick<QuoteData, 'lines' | 'discount' | 'pricesInclVat' | 'vatRate' | 'depositPct'>;

export function quoteTotals(q: Priced): QuoteTotals {
  const lines = q.lines.map((l) => roundMoney(l.quantity * l.unitPrice));
  const subtotal = roundMoney(lines.reduce((s, v) => s + v, 0));
  const wanted =
    q.discount.kind === 'percent' ? (subtotal * q.discount.value) / 100 : q.discount.value;
  const discount = Math.min(subtotal, roundMoney(wanted));
  const after = roundMoney(subtotal - discount);
  const rate = (q.vatRate ?? 0) / 100;
  const net = q.pricesInclVat ? roundMoney(after / (1 + rate)) : after;
  const gross = q.pricesInclVat ? after : roundMoney(after * (1 + rate));
  return {
    lines,
    subtotal,
    discount,
    net,
    vat: roundMoney(gross - net),
    gross,
    deposit: roundMoney((gross * q.depositPct) / 100),
  };
}

/**
 * The salesperson types the agreed final price. A lower price becomes a discount; a higher
 * one is added to the first single-quantity line. Null when there is no line to raise.
 * `price` is in the same mode (with or without VAT) as the line prices.
 */
export function withFinalPrice<T extends Priced>(q: T, price: number): T | null {
  const { subtotal } = quoteTotals(q);
  const final = roundMoney(Math.max(0, price));
  if (final <= subtotal)
    return { ...q, discount: { kind: 'amount', value: roundMoney(subtotal - final) } };
  const i = q.lines.findIndex((l) => l.quantity === 1);
  if (i < 0) return null;
  const lines = q.lines.map((l, n) =>
    n === i ? { ...l, unitPrice: roundMoney(l.unitPrice + final - subtotal) } : l,
  );
  return { ...q, lines, discount: { kind: 'amount', value: 0 } };
}
