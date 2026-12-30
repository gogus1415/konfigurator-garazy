import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Basics                                                              */
/* ------------------------------------------------------------------ */

export const LANGS = ['pl', 'de'] as const;
export const langSchema = z.enum(LANGS);
export type Lang = z.infer<typeof langSchema>;

/** Text with a required Polish version and optional translations. */
export const localizedSchema = z.object({
  pl: z.string().min(1),
  de: z.string().optional(),
});
export type Localized = z.infer<typeof localizedSchema>;

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Kolor w formacie #RRGGBB');
const id = z
  .string()
  .min(1)
  .max(48)
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'Identyfikator: małe litery, cyfry, myślniki');

const rangeSchema = z
  .object({
    min: z.number().positive(),
    max: z.number().positive(),
    step: z.number().positive(),
    default: z.number().positive(),
  })
  .refine((r) => r.min <= r.default && r.default <= r.max, 'Wartość domyślna poza zakresem');
export type Range = z.infer<typeof rangeSchema>;

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */

export const WALLS = ['front', 'back', 'left', 'right'] as const;
export const wallSchema = z.enum(WALLS);
export type Wall = z.infer<typeof wallSchema>;

/** `flat`: modern style – low mono slope hidden behind a parapet (attic). */
export const ROOF_TYPES = ['gable', 'mono', 'flat'] as const;
export const roofTypeSchema = z.enum(ROOF_TYPES);
export type RoofType = z.infer<typeof roofTypeSchema>;

/** Direction the mono-pitch roof drains towards. */
export const MONO_SLOPES = ['back', 'front', 'left', 'right'] as const;
export const monoSlopeSchema = z.enum(MONO_SLOPES);
export type MonoSlope = z.infer<typeof monoSlopeSchema>;

/** What the structure is; drives defaults, labels and the steps shown. */
export const PRODUCT_TYPES = ['garage', 'carport', 'kennel', 'shelter'] as const;
export const productTypeSchema = z.enum(PRODUCT_TYPES);
export type ProductType = z.infer<typeof productTypeSchema>;

/** How a wall is filled: sheet cladding, left open (posts only) or horizontal slats with gaps. */
export const WALL_INFILLS = ['clad', 'open', 'slats'] as const;
export const wallInfillSchema = z.enum(WALL_INFILLS);
export type WallInfill = z.infer<typeof wallInfillSchema>;

export const colorSchema = z.object({
  id,
  name: localizedSchema,
  /** RAL code shown next to the swatch, e.g. "RAL 7016". Null for non-RAL finishes. */
  code: z.string().nullable(),
  hex: hexColor,
  finish: z.enum(['solid', 'galvanized', 'wood']),
  /** Grain colour for wood-like finishes. */
  grainHex: hexColor.optional(),
});
export type CatalogColor = z.infer<typeof colorSchema>;

export const claddingSchema = z.object({
  id,
  name: localizedSchema,
  surface: z.enum(['wall', 'roof']),
  /** `seam`: standing seam, `sandwich`: insulated wall panel, `ribs`: insulated roof panel. */
  profile: z.enum(['trapezoid', 'softline', 'tile', 'seam', 'sandwich', 'ribs']),
  orientation: z.enum(['horizontal', 'vertical']),
});
export type Cladding = z.infer<typeof claddingSchema>;

const sizeSchema = z.object({ width: z.number().positive(), height: z.number().positive() });
export type Size = z.infer<typeof sizeSchema>;

export const GATE_KINDS = ['upAndOver', 'doubleWing', 'sectional'] as const;
export const gateKindSchema = z.enum(GATE_KINDS);
export type GateKind = z.infer<typeof gateKindSchema>;

export const OPENING_TYPES = ['gate', 'door', 'window'] as const;
export const openingTypeSchema = z.enum(OPENING_TYPES);
export type OpeningType = z.infer<typeof openingTypeSchema>;

export const openingModelSchema = z.object({
  id,
  type: openingTypeSchema,
  /** Only for gates. */
  gateKind: gateKindSchema.optional(),
  name: localizedSchema,
  sizes: z.array(sizeSchema).min(1),
  /** Bottom edge above ground; 0 for gates and doors. */
  sill: z.number().min(0).default(0),
});
export type OpeningModel = z.infer<typeof openingModelSchema>;

export const ADDON_KINDS = [
  'gutters',
  'felt',
  'anchoring',
  'skylights',
  'reinforced',
  'gateMotor',
  'floor',
] as const;
export const addonKindSchema = z.enum(ADDON_KINDS);
export type AddonKind = z.infer<typeof addonKindSchema>;

export const addonSchema = z.object({
  id,
  kind: addonKindSchema,
  name: localizedSchema,
  description: localizedSchema.optional(),
});
export type Addon = z.infer<typeof addonSchema>;

export const ruleSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('minWallHeightForGate'),
    gateKind: gateKindSchema,
    minHeight: z.number().positive(),
    severity: z.enum(['error', 'warning']).default('error'),
    message: localizedSchema,
  }),
  z.object({
    kind: z.literal('addonRequiresGate'),
    addonKind: addonKindSchema,
    gateKinds: z.array(gateKindSchema).min(1),
    severity: z.enum(['error', 'warning']).default('error'),
    message: localizedSchema,
  }),
  z.object({
    /** An addon that makes no sense with some sheets (felt under insulated panels). */
    kind: z.literal('addonExcludedByCladding'),
    addonKind: addonKindSchema,
    claddings: z.array(id).min(1),
    severity: z.enum(['error', 'warning']).default('error'),
    message: localizedSchema,
  }),
  z.object({
    kind: z.literal('areaNotice'),
    /** Footprint area in m² above which the notice is shown. */
    maxArea: z.number().positive(),
    severity: z.enum(['error', 'warning', 'info']).default('info'),
    message: localizedSchema,
  }),
]);
export type CatalogRule = z.infer<typeof ruleSchema>;

/** Steel section of the frame offered to the customer, in millimetres. */
export const frameProfileSchema = z.object({
  id,
  name: localizedSchema,
  width: z.number().min(15).max(200),
  height: z.number().min(15).max(200),
});
export type FrameProfile = z.infer<typeof frameProfileSchema>;

export const catalogSchema = z.object({
  currency: z.enum(['PLN', 'EUR']),
  languages: z.array(langSchema).min(1),
  defaultLanguage: langSchema,
  dimensions: z.object({
    width: rangeSchema,
    length: rangeSchema,
    height: rangeSchema,
  }),
  roof: z.object({
    types: z.array(roofTypeSchema).min(1),
    monoSlopes: z.array(monoSlopeSchema).min(1),
    /** Target pitch; resulting rise is clamped to [minRise, maxRise]. */
    gablePitchDeg: z.number().min(3).max(45),
    monoPitchDeg: z.number().min(2).max(30),
    minRise: z.number().min(0.05),
    maxRise: z.number().min(0.1),
    /** Flat roof (modern style): drainage pitch and parapet height above the high side. */
    flatPitchDeg: z.number().min(1).max(10).default(3),
    parapet: z.number().min(0.05).max(0.6).default(0.2),
    /** Pitches the customer can choose, in degrees; empty = only the automatic pitch. */
    pitches: z
      .object({
        gable: z.array(z.number().min(3).max(45)).default([]),
        mono: z.array(z.number().min(2).max(30)).default([]),
      })
      .default({ gable: [], mono: [] }),
    /** Highest rise allowed for a pitch chosen by the customer. */
    maxPitchRise: z.number().min(0.1).max(8).default(2.5),
    /** Front roof overhangs offered, in metres; empty = not offered. */
    frontOverhangs: z.array(z.number().positive().max(3)).default([]),
  }),
  claddings: z.array(claddingSchema).min(2),
  colors: z.array(colorSchema).min(1),
  openings: z.array(openingModelSchema).min(1),
  openingLimits: z.object({
    maxGates: z.number().int().min(1).max(8),
    maxOpenings: z.number().int().min(1).max(30),
    /** Minimal distance between an opening and a wall corner. */
    cornerGap: z.number().min(0),
    /** Minimal distance between two openings. */
    openingGap: z.number().min(0),
    /** Minimal distance between an opening top and the eave. */
    topGap: z.number().min(0),
  }),
  addons: z.array(addonSchema),
  /** Side canopy (wiatka) next to a garage: width range and how many may be added. */
  annex: z
    .object({ width: rangeSchema, maxCount: z.number().int().min(1).max(4).default(1) })
    .optional(),
  /** Corner recesses under the roof (an L-shaped garage): size range of both sides. */
  recess: z.object({ size: rangeSchema }).optional(),
  /** Steel sections of the frame; the first one is the default. Empty = not offered. */
  frameProfiles: z.array(frameProfileSchema).default([]),
  /** Ready-made models shown in the first step ("Model"). */
  presets: z.array(z.lazy(() => presetSchema)).default([]),
  rules: z.array(ruleSchema),
  texts: z.object({
    permitInfo: localizedSchema,
    consent: localizedSchema,
    thankYou: localizedSchema,
    priceDisclaimer: localizedSchema,
  }),
  priceRange: z.object({
    /** Show the "from X to Y" range to end customers (computed server-side). */
    enabled: z.boolean(),
  }),
});
export type Catalog = z.infer<typeof catalogSchema>;

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

export const FONT_CHOICES = [
  'IBM Plex Sans',
  'Inter',
  'Source Sans 3',
  'Roboto',
  'Open Sans',
  'Lato',
  'Work Sans',
] as const;

export const themeSchema = z.object({
  brandName: z.string().min(1).max(80),
  accent: hexColor,
  accentContrast: hexColor,
  background: hexColor,
  surface: hexColor,
  text: hexColor,
  textMuted: hexColor,
  line: hexColor,
  sceneBackground: hexColor,
  radius: z.number().min(0).max(16),
  fontFamily: z.enum(FONT_CHOICES),
  logo: z
    .object({
      /** Absolute URL or data: URL of an SVG/PNG logo. */
      url: z.string().min(1),
      alt: z.string(),
    })
    .nullable(),
  customCss: z.string().max(20000).default(''),
});
export type Theme = z.infer<typeof themeSchema>;

/* ------------------------------------------------------------------ */
/* Garage configuration                                               */
/* ------------------------------------------------------------------ */

export const openingSchema = z.object({
  id: z.string().min(1).max(16),
  type: openingTypeSchema,
  model: id,
  wall: wallSchema,
  /** Centre of the opening relative to the wall centre, metres; positive = right as seen from outside. */
  x: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});
export type Opening = z.infer<typeof openingSchema>;

const ALL_CLAD = { front: 'clad', back: 'clad', left: 'clad', right: 'clad' } as const;

export const annexSchema = z.object({
  /** Garage side the canopy is added to; the roof on that side is extended over it. */
  side: wallSchema,
  /** How far the canopy reaches out from the garage wall. */
  width: z.number().positive(),
  /**
   * Infill of the canopy's three outer sides (open carport, slats for a kennel, clad woodshed).
   * For a canopy at the front or back wall, `front` is its left end and `back` its right end.
   */
  front: wallInfillSchema.default('open'),
  back: wallInfillSchema.default('open'),
  outer: wallInfillSchema.default('open'),
});
export type Annex = z.infer<typeof annexSchema>;

/** Corners as seen from above with the front wall at the bottom. */
export const CORNERS = ['frontLeft', 'frontRight', 'backLeft', 'backRight'] as const;
export const cornerSchema = z.enum(CORNERS);
export type Corner = z.infer<typeof cornerSchema>;

/** Corner cut out of the garage body; the roof stays above it, carried by a post. */
export const recessSchema = z.object({
  corner: cornerSchema,
  /** Along the front or back wall. */
  width: z.number().positive(),
  /** Along the side wall. */
  depth: z.number().positive(),
});
export type Recess = z.infer<typeof recessSchema>;

export const garageConfigSchema = z.object({
  product: productTypeSchema.default('garage'),
  width: z.number().positive(),
  length: z.number().positive(),
  height: z.number().positive(),
  roof: z.object({
    type: roofTypeSchema,
    slope: monoSlopeSchema,
    /** Pitch chosen by the customer, degrees; missing = automatic. */
    pitch: z.number().min(2).max(45).optional(),
    /** Extra roof in front of the front wall, metres. */
    frontOverhang: z.number().min(0).max(3).optional(),
  }),
  wallCladding: id,
  roofCladding: id,
  wallColor: id,
  roofColor: id,
  trimColor: id,
  /** Gates and doors in a contrasting colour (null = same as walls). */
  openingColor: id.nullable().default(null),
  /** Slats (lamellas) in their own colour (null = same as walls). */
  slatColor: id.nullable().default(null),
  openings: z.array(openingSchema).max(30),
  addons: z.array(id),
  walls: z
    .object({
      front: wallInfillSchema,
      back: wallInfillSchema,
      left: wallInfillSchema,
      right: wallInfillSchema,
    })
    .default(ALL_CLAD),
  annex: annexSchema.nullable().default(null),
  /** Canopies on further sides; read all of them with `annexesOf`. */
  moreAnnexes: z.array(annexSchema).max(3).optional(),
  recesses: z.array(recessSchema).max(4).optional(),
  /** Catalog id of the steel section; missing = the first one in the catalog. */
  frameProfile: id.optional(),
  /** Side standing against the customer's house (carport attached to a house wall). */
  house: wallSchema.nullable().default(null),
});
export type GarageConfig = z.infer<typeof garageConfigSchema>;

export const presetSchema = z.object({
  id,
  product: productTypeSchema,
  name: localizedSchema,
  description: localizedSchema.optional(),
  config: garageConfigSchema,
});
export type Preset = z.infer<typeof presetSchema>;

/* ------------------------------------------------------------------ */
/* Tenant                                                              */
/* ------------------------------------------------------------------ */

/** Phone number shown to customers: empty, or something a phone can dial. */
export const callPhoneSchema = z
  .string()
  .trim()
  .max(32)
  .regex(/^(\+?[0-9][0-9 ()-]{5,})?$/, 'Numer telefonu: cyfry, spacje i ewentualnie + na początku')
  .default('');

export const tenantSlugSchema = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*$/);

/** Everything the public configurator needs to render a tenant. */
export const publicTenantSchema = z.object({
  slug: tenantSlugSchema,
  /** Phone customers can call while configuring; empty = no call button. */
  contact: z
    .object({ phone: callPhoneSchema, hours: z.string().trim().max(60).default('') })
    .default({ phone: '', hours: '' }),
  theme: themeSchema,
  catalog: catalogSchema,
  defaults: garageConfigSchema,
});
export type PublicTenant = z.infer<typeof publicTenantSchema>;

/* ------------------------------------------------------------------ */
/* Inquiry                                                             */
/* ------------------------------------------------------------------ */

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .min(6)
    .max(32)
    .regex(/^[+0-9 ()-]+$/),
  email: z.email().max(200),
  postalCode: z
    .string()
    .trim()
    .regex(/^(\d{2}-\d{3}|\d{5})$/),
  message: z.string().trim().max(4000).default(''),
  consent: z.literal(true),
});
export type Contact = z.infer<typeof contactSchema>;

const dataUrlPng = z
  .string()
  .max(8_000_000)
  .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/);

export const inquiryInputSchema = z.object({
  tenant: tenantSlugSchema,
  lang: langSchema,
  contact: contactSchema,
  config: garageConfigSchema,
  configCode: z.string().max(2000),
  screenshot: dataUrlPng.optional(),
  sitePhoto: dataUrlPng.optional(),
  /** Honeypot field: must stay empty. */
  website: z.string().max(0).optional(),
});
export type InquiryInput = z.infer<typeof inquiryInputSchema>;

export const INQUIRY_STATUSES = ['new', 'contacted', 'quoted', 'ordered', 'rejected'] as const;
export const inquiryStatusSchema = z.enum(INQUIRY_STATUSES);
/** Statuses in which the customer is still waiting for an answer. */
export const TODO_STATUSES = ['new', 'contacted'] as const satisfies readonly InquiryStatus[];
export type InquiryStatus = z.infer<typeof inquiryStatusSchema>;

/* ------------------------------------------------------------------ */
/* Price list (internal, never sent to the public configurator)       */
/* ------------------------------------------------------------------ */

export const priceListSchema = z.object({
  currency: z.enum(['PLN', 'EUR']),
  /** Price per m² of wall cladding, by cladding id. */
  wallPerM2: z.record(z.string(), z.number().min(0)),
  /** Price per m² of roof cladding, by cladding id. */
  roofPerM2: z.record(z.string(), z.number().min(0)),
  /** Surcharge per m² for colour finishes (by finish). */
  finishPerM2: z.object({
    galvanized: z.number().min(0),
    solid: z.number().min(0),
    wood: z.number().min(0),
  }),
  /** Steel frame price per m² of footprint. */
  framePerM2: z.number().min(0),
  /** Surcharge per m² of footprint for a steel section, by frame profile id. */
  frameProfilePerM2: z.record(z.string(), z.number().min(0)).default({}),
  /** One corner recess: extra corner, flashings and fitting. */
  recessEach: z.number().min(0).default(350),
  /** Price of one opening by opening model id (base size). */
  openings: z.record(z.string(), z.number().min(0)),
  /** Extra per m² of opening area above the smallest size of that model. */
  openingExtraPerM2: z.number().min(0),
  /** Slat (lamella) infill per m², before the colour finish surcharge. */
  slatsPerM2: z.number().min(0).default(85),
  /** One free-standing post (open walls, side canopy), with foot plate. */
  postEach: z.number().min(0).default(180),
  /** Side canopy structure per m² of its footprint (roof sheets priced separately). */
  annexFramePerM2: z.number().min(0).default(55),
  /** Flat roof: parapet and coping per running metre. */
  parapetPerMetre: z.number().min(0).default(70),
  /** Addons: fixed price and/or per m² of footprint or per running metre of eaves. */
  addons: z.record(
    z.string(),
    z.object({
      fixed: z.number().min(0).default(0),
      perM2: z.number().min(0).default(0),
      perMetre: z.number().min(0).default(0),
      perGate: z.number().min(0).default(0),
    }),
  ),
  /** Margin applied on the subtotal, e.g. 0.15 = 15 %. */
  markup: z.number().min(0).max(3),
  transport: z.object({
    /** Workshop location used for distance (postal code). */
    basePostalCode: z.string(),
    freeKm: z.number().min(0),
    perKm: z.number().min(0),
    /** Round trip counted (km × 2). */
    roundTrip: z.boolean(),
  }),
  /** Final total is rounded to this step, e.g. 10. */
  rounding: z.number().min(1),
  /** Half-width of the range shown when price ranges are enabled. */
  rangeSpread: z.number().min(0).max(1),
});
export type PriceList = z.infer<typeof priceListSchema>;
