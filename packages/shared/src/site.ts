import { z } from 'zod';

/** The page for companies (/dla-firm): settings edited by the platform owner and its contact form. */

const phone = z
  .string()
  .trim()
  .max(32)
  .regex(/^[+0-9 ()-]*$/);
const amount = z.number().int().min(0).max(100_000).nullable();

export const siteSettingsSchema = z.object({
  /** Empty = no call button on the page. */
  phone: phone.default(''),
  hours: z.string().trim().max(60).default(''),
  /** Who runs the platform; named as the data controller under the form. */
  company: z.string().trim().max(300).default('Softberry Dawid Janus'),
  pricing: z
    .object({
      /** Nothing about money is on the page (or in its source) until this is on. */
      visible: z.boolean().default(false),
      setup: amount.default(null),
      monthly: amount.default(null),
      /** "od 400 zł" instead of "400 zł". */
      monthlyFrom: z.boolean().default(true),
      /** Amounts are shown as net of VAT. */
      net: z.boolean().default(true),
      freeMonths: z.number().int().min(0).max(12).default(0),
      /** Free months only for the first N companies, for a review and a reference; null = for everyone. */
      freeFor: z.number().int().min(2).max(1000).nullable().default(null),
      note: z.string().trim().max(300).default(''),
    })
    .default({
      visible: false,
      setup: null,
      monthly: null,
      monthlyFrom: true,
      net: true,
      freeMonths: 0,
      freeFor: null,
      note: '',
    }),
});
export type SiteSettings = z.infer<typeof siteSettingsSchema>;

export const MEETING_KINDS = ['phone', 'online', 'visit'] as const;
export type MeetingKind = (typeof MEETING_KINDS)[number];
export const MEETING_LABEL: Record<MeetingKind, string> = {
  phone: 'Rozmowa telefoniczna',
  online: 'Spotkanie online',
  visit: 'Spotkanie w firmie',
};

export const DAY_PARTS = ['any', 'morning', 'afternoon', 'evening'] as const;
export type DayPart = (typeof DAY_PARTS)[number];
export const DAY_PART_LABEL: Record<DayPart, string> = {
  any: 'dowolna pora',
  morning: 'przed południem',
  afternoon: 'po południu',
  evening: 'wieczorem',
};

/** Optional and separate from the request itself; the exact wording is stored with the lead. */
export const callConsentText = (company: string) =>
  `Zgadzam się, aby ${company} zadzwonił do mnie z ofertą konfiguratora także później. Zgodę mogę wycofać w każdej chwili.`;

/** Same rules, for sending the offer by e-mail (needs an address). */
export const EMAIL_CONSENT_TEXT =
  'Zgadzam się na przesłanie oferty konfiguratora na podany adres e-mail. Zgodę mogę wycofać w każdej chwili.';

export const leadInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    company: z.string().trim().max(160).default(''),
    phone: z
      .string()
      .trim()
      .max(32)
      .regex(/^[+0-9 ()-]+$/)
      .refine((v) => v.replace(/\D/g, '').length >= 9),
    email: z.union([z.email().max(200), z.literal('')]).default(''),
    kind: z.enum(MEETING_KINDS),
    /** Preferred day; empty = any. */
    day: z.union([z.iso.date(), z.literal('')]).default(''),
    part: z.enum(DAY_PARTS).default('any'),
    message: z.string().trim().max(2000).default(''),
    consent: z.boolean().default(false),
    emailConsent: z.boolean().default(false),
  })
  .refine((v) => !v.emailConsent || v.email !== '', { path: ['email'] });
export type LeadInput = z.infer<typeof leadInputSchema>;
