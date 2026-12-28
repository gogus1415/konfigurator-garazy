import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import {
  accentForText,
  describeConfig,
  drawnWalls,
  elevation,
  garageMetrics,
  planView,
  quoteTotals,
  type Catalog,
  type Company,
  type Drawing,
  type GarageConfig,
  type Lang,
  type QuoteData,
  type Wall,
} from '@garage/shared';

export interface QuotePdfInput {
  number: string;
  /** Set once the offer was saved as an order: the document then becomes an order. */
  orderNumber: string | null;
  orderedAt: Date | null;
  data: QuoteData;
  config: GarageConfig | null;
  catalog: Catalog;
  company: Company;
  brandName: string;
  accent: string;
  logo: Buffer | null;
  /** JPEG or PNG bytes. */
  renders: { front: Buffer | null; back: Buffer | null };
  sitePhoto: Buffer | null;
}

const WORDS = {
  pl: {
    offer: 'Oferta',
    order: 'Zamówienie',
    toOffer: 'do oferty',
    issued: 'Data wystawienia',
    ordered: 'Data zamówienia',
    valid: 'Ważna do',
    lead: 'Termin realizacji',
    customer: 'Dla',
    taxId: 'NIP',
    phone: 'tel.',
    no: 'Lp.',
    name: 'Nazwa',
    qty: 'Ilość',
    priceIncl: 'Cena brutto',
    priceExcl: 'Cena netto',
    price: 'Cena',
    amount: 'Wartość',
    subtotal: 'Suma',
    discount: 'Rabat',
    net: 'Netto',
    vat: 'VAT',
    total: 'Do zapłaty',
    deposit: 'Zaliczka',
    rest: 'Pozostało do zapłaty',
    account: 'Nr konta',
    terms: 'Warunki',
    visual: 'Wizualizacja',
    front: 'Widok od przodu',
    back: 'Widok od tyłu',
    sitePhoto: 'Wizualizacja na działce',
    drawing: 'Rysunek z wymiarami',
    metres: 'Wymiary w metrach.',
    walls: { front: 'Przód', back: 'Tył', left: 'Lewy bok', right: 'Prawy bok' },
    plan: 'Rzut z góry',
    house: 'Dom',
    frontMark: 'przód',
    width: 'Szerokość',
    length: 'Długość',
    height: 'Wysokość ściany',
    ridge: 'Wysokość całkowita',
    area: 'Powierzchnia',
    colors: {
      wall: 'Ściany',
      roof: 'Dach',
      trim: 'Obróbki',
      opening: 'Bramy i drzwi',
      slat: 'Lamele',
    },
    spec: 'Specyfikacja',
    confirmDesign:
      'Potwierdzam zakres, cenę, wygląd, wymiary i kolory przedstawione w tym dokumencie.',
    confirm: 'Potwierdzam zakres i cenę przedstawione w tym dokumencie.',
    signCustomer: 'Data i podpis zamawiającego',
    signSeller: 'Data i podpis sprzedawcy',
    page: 'Strona',
  },
  de: {
    offer: 'Angebot',
    order: 'Auftrag',
    toOffer: 'zum Angebot',
    issued: 'Datum',
    ordered: 'Auftragsdatum',
    valid: 'Gültig bis',
    lead: 'Lieferzeit',
    customer: 'Für',
    taxId: 'USt-IdNr.',
    phone: 'Tel.',
    no: 'Pos.',
    name: 'Bezeichnung',
    qty: 'Menge',
    priceIncl: 'Preis brutto',
    priceExcl: 'Preis netto',
    price: 'Preis',
    amount: 'Betrag',
    subtotal: 'Summe',
    discount: 'Rabatt',
    net: 'Netto',
    vat: 'MwSt.',
    total: 'Gesamtbetrag',
    deposit: 'Anzahlung',
    rest: 'Restbetrag',
    account: 'Konto',
    terms: 'Bedingungen',
    visual: 'Visualisierung',
    front: 'Ansicht von vorne',
    back: 'Ansicht von hinten',
    sitePhoto: 'Visualisierung auf dem Grundstück',
    drawing: 'Maßzeichnung',
    metres: 'Maße in Metern.',
    walls: { front: 'Vorne', back: 'Hinten', left: 'Linke Seite', right: 'Rechte Seite' },
    plan: 'Grundriss',
    house: 'Haus',
    frontMark: 'vorne',
    width: 'Breite',
    length: 'Länge',
    height: 'Wandhöhe',
    ridge: 'Gesamthöhe',
    area: 'Fläche',
    colors: {
      wall: 'Wände',
      roof: 'Dach',
      trim: 'Kantteile',
      opening: 'Tore und Türen',
      slat: 'Lamellen',
    },
    spec: 'Spezifikation',
    confirmDesign:
      'Ich bestätige Umfang, Preis, Aussehen, Maße und Farben wie in diesem Dokument dargestellt.',
    confirm: 'Ich bestätige Umfang und Preis wie in diesem Dokument dargestellt.',
    signCustomer: 'Datum und Unterschrift Auftraggeber',
    signSeller: 'Datum und Unterschrift Verkäufer',
    page: 'Seite',
  },
} as const;

const FONT_DIR = [
  new URL('./fonts/', import.meta.url), // dist/ (build.mjs copies them)
  new URL('../../assets/fonts/', import.meta.url), // running from source
]
  .map((u) => fileURLToPath(u))
  .find((d) => existsSync(d));

const TEXT = '#1E2226';
const MUTED = '#5B636B';
const LINE = '#D5D9DD';
const M = 48;
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const W = PAGE_W - 2 * M;
const BOTTOM = PAGE_H - 62;

type Doc = PDFKit.PDFDocument;
type Box = { x: number; y: number; w: number; h: number };

/** Formats numbers the same way for both languages: "12 345,60" / "12.345,60". */
function formatter(lang: Lang, currency: 'PLN' | 'EUR') {
  const locale = lang === 'de' ? 'de-DE' : 'pl-PL';
  const plain = (v: string) => v.replace(/[\u202f\u00a0]/g, '\u00a0');
  const num = (v: number, min = 2, max = 2) =>
    plain(
      new Intl.NumberFormat(locale, {
        minimumFractionDigits: min,
        maximumFractionDigits: max,
        useGrouping: 'always',
      }).format(v),
    );
  return {
    num,
    money: (v: number) => `${num(v)}\u00a0${currency === 'EUR' ? '€' : 'zł'}`,
    date: (iso: string) => {
      const [y, m, d] = iso.slice(0, 10).split('-');
      return `${d}.${m}.${y}`;
    },
  };
}

export async function renderQuotePdf(input: QuotePdfInput): Promise<Buffer> {
  if (!FONT_DIR) throw new Error('Brak czcionek do PDF');
  const { data, config, catalog, company } = input;
  const w = WORDS[data.lang];
  const f = formatter(data.lang, catalog.currency);
  const accent = accentForText(input.accent, '#FFFFFF');
  const isOrder = input.orderNumber !== null;
  const title = isOrder ? w.order : w.offer;
  const docNumber = input.orderNumber ?? input.number;
  const seller = company.name || input.brandName;

  const doc: Doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    bufferPages: true,
    font: `${FONT_DIR}IBMPlexSans-Regular.woff`,
    lang: data.lang,
    info: { Title: `${title} ${docNumber}`, Author: seller },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc.registerFont('r', `${FONT_DIR}IBMPlexSans-Regular.woff`);
  doc.registerFont('b', `${FONT_DIR}IBMPlexSans-SemiBold.woff`);

  /** Draws text and returns the y below it. */
  const put = (
    s: string,
    x: number,
    y: number,
    o: {
      size?: number;
      bold?: boolean;
      color?: string;
      width?: number;
      align?: 'left' | 'right' | 'center';
      gap?: number;
    } = {},
  ): number => {
    if (!s) return y;
    const opt = { width: o.width ?? W, align: o.align ?? 'left', lineGap: o.gap ?? 1.5 } as const;
    doc
      .font(o.bold ? 'b' : 'r')
      .fontSize(o.size ?? 9.5)
      .fillColor(o.color ?? TEXT);
    const h = doc.heightOfString(s, opt);
    doc.text(s, x, y, opt);
    return y + h;
  };
  const measure = (s: string, width: number, size = 9.5, bold = false) =>
    s
      ? doc
          .font(bold ? 'b' : 'r')
          .fontSize(size)
          .heightOfString(s, { width, lineGap: 1.5 })
      : 0;
  const rule = (y: number, color: string = LINE, width = 0.6, x0 = M, x1 = M + W) =>
    doc.moveTo(x0, y).lineTo(x1, y).lineWidth(width).strokeColor(color).stroke();

  let y = M;

  const newPage = (heading?: string) => {
    doc.addPage();
    if (input.logo) doc.image(input.logo, M, 34, { fit: [120, 24], valign: 'center' });
    else put(input.brandName, M, 38, { bold: true, size: 11, width: W / 2 });
    put(`${title} ${docNumber}`, M + W / 2, 40, {
      width: W / 2,
      align: 'right',
      color: MUTED,
      size: 9,
    });
    rule(66);
    y = 84;
    if (heading) y = put(heading, M, y, { size: 16, bold: true }) + 8;
  };
  const ensure = (h: number) => {
    if (y + h > BOTTOM + 0.5) newPage();
  };

  /* ------------------------------------------------ first page: header */

  if (input.logo) doc.image(input.logo, M, 40, { fit: [210, 62] });
  else put(input.brandName, M, 44, { size: 20, bold: true, width: 260 });
  const cx = M + W - 220;
  let hy = put(seller, cx, 40, { bold: true, width: 220, align: 'right' });
  for (const s of [
    company.address,
    company.taxId && `${w.taxId} ${company.taxId}`,
    [company.phone && `${w.phone} ${company.phone}`, company.email].filter(Boolean).join('  ·  '),
    company.website,
  ])
    hy = put(s, cx, hy, { size: 8.5, color: MUTED, width: 220, align: 'right' });
  y = Math.max(hy, 104) + 12;
  rule(y, accent, 1.5);
  y += 20;

  /* ------------------------------------------------ title and customer */

  const cover = config && data.sections.cover ? input.renders.front : null;
  const colW = cover ? 236 : W;
  const top = y;
  y = put(title, M, y, { size: 24, bold: true, width: colW, gap: 0 });
  y = put(docNumber, M, y + 1, { size: 12, color: MUTED, width: colW }) + 10;

  const meta: [string, string][] = [
    isOrder && input.orderedAt
      ? [w.ordered, f.date(warsawDate(input.orderedAt))]
      : [w.issued, f.date(data.issueDate)],
    ...(isOrder
      ? ([[w.offer, input.number]] as [string, string][])
      : data.validUntil
        ? ([[w.valid, f.date(data.validUntil)]] as [string, string][])
        : []),
    ...(data.leadTime ? ([[w.lead, data.leadTime]] as [string, string][]) : []),
  ];
  for (const [k, v] of meta) {
    put(k, M, y, { size: 9, color: MUTED, width: 94 });
    y = put(v, M + 98, y, { size: 9, width: colW - 98 }) + 2;
  }
  y += 10;
  const c = data.customer;
  y = put(w.customer, M, y, { size: 9, color: MUTED });
  y = put(c.name || '–', M, y + 1, { size: 11, bold: true, width: colW });
  for (const s of [c.address, c.taxId && `${w.taxId} ${c.taxId}`, c.phone, c.email])
    y = put(s, M, y, { size: 9, width: colW });
  if (cover) {
    const box = { x: M + W - 246, y: top, w: 246, h: 152 };
    doc.image(cover, box.x, box.y, { fit: [box.w, box.h], align: 'center', valign: 'center' });
    y = Math.max(y, box.y + box.h);
  }
  y += 18;

  /* ------------------------------------------------ lines */

  const totals = quoteTotals(data);
  const col = { no: 24, qty: 62, price: 84, amount: 88 };
  const nameW = W - col.no - col.qty - col.price - col.amount - 8;
  const xs = {
    no: M,
    name: M + col.no,
    qty: M + col.no + nameW + 8,
    price: M + col.no + nameW + 8 + col.qty,
    amount: M + W - col.amount,
  };
  const priceLabel =
    data.vatRate === null ? w.price : data.pricesInclVat ? w.priceIncl : w.priceExcl;
  const tableHead = () => {
    const o = { size: 8.5, color: MUTED } as const;
    put(w.no, xs.no, y, { ...o, width: col.no });
    put(w.name, xs.name, y, { ...o, width: nameW });
    put(w.qty, xs.qty, y, { ...o, width: col.qty, align: 'right' });
    put(priceLabel, xs.price, y, { ...o, width: col.price, align: 'right' });
    put(w.amount, xs.amount, y, { ...o, width: col.amount, align: 'right' });
    y += 16;
    rule(y, TEXT, 0.8);
    y += 8;
  };
  tableHead();
  data.lines.forEach((l, i) => {
    const h = measure(l.name, nameW, 10, true) + measure(l.description, nameW, 8.5) + 16;
    if (y + h > BOTTOM) {
      newPage();
      tableHead();
    }
    const y0 = y;
    put(String(i + 1), xs.no, y0, { size: 9.5, color: MUTED, width: col.no });
    y = put(l.name || '–', xs.name, y0, { size: 10, bold: true, width: nameW });
    y = put(l.description, xs.name, y + 1, { size: 8.5, color: MUTED, width: nameW });
    const qty = `${f.num(l.quantity, 0, 2)} ${l.unit}`.trim();
    put(qty, xs.qty, y0, { width: col.qty, align: 'right' });
    put(f.money(l.unitPrice), xs.price, y0, { width: col.price, align: 'right' });
    put(f.money(totals.lines[i]!), xs.amount, y0, { width: col.amount, align: 'right' });
    y += 7;
    rule(y);
    y += 8;
  });

  /* ------------------------------------------------ totals */

  const sums: [string, string][] = [];
  if (totals.discount > 0) {
    const pct = data.discount.kind === 'percent' ? ` ${f.num(data.discount.value, 0, 2)}%` : '';
    sums.push([w.subtotal, f.money(totals.subtotal)]);
    sums.push([`${w.discount}${pct}`, `−${f.money(totals.discount)}`]);
  }
  if (data.vatRate !== null) {
    sums.push([w.net, f.money(totals.net)]);
    sums.push([`${w.vat} ${f.num(data.vatRate, 0, 2)}%`, f.money(totals.vat)]);
  }
  const sumW = 236;
  const sx = M + W - sumW;
  ensure(sums.length * 16 + 34 + (totals.deposit > 0 ? 38 : 6) + 6);
  y += 2;
  const sumTop = y;
  for (const [k, v] of sums) {
    put(k, sx + 12, y, { color: MUTED, width: 110 });
    put(v, sx, y, { width: sumW - 12, align: 'right' });
    y += 16;
  }
  y += 4;
  doc.rect(sx, y, sumW, 32).fill(accent);
  put(w.total, sx + 12, y + 9, { bold: true, color: '#FFFFFF', size: 10.5, width: 110 });
  put(f.money(totals.gross), sx, y + 6.5, {
    bold: true,
    color: '#FFFFFF',
    size: 14,
    width: sumW - 12,
    align: 'right',
  });
  y += 40;
  if (totals.deposit > 0) {
    const rest = totals.gross - totals.deposit;
    for (const [k, v] of [
      [`${w.deposit} ${f.num(data.depositPct, 0, 2)}%`, totals.deposit],
      [w.rest, rest],
    ] as const) {
      put(k, sx + 12, y, { size: 9, color: MUTED, width: 130 });
      put(f.money(v), sx, y, { size: 9, width: sumW - 12, align: 'right' });
      y += 14;
    }
  }
  if (company.bankAccount) {
    let by = put(w.account, M, sumTop, { size: 9, color: MUTED, width: W - sumW - 20 });
    by = put(company.bankAccount, M, by, { size: 9.5, width: W - sumW - 20 });
    y = Math.max(y, by);
  }
  y += 12;

  if (data.terms) {
    ensure(40);
    y = put(w.terms, M, y, { bold: true, size: 10 }) + 2;
    // Paragraph by paragraph, so that long terms can continue on the next page.
    for (const p of data.terms.split('\n')) {
      if (!p.trim()) {
        y += 5;
        continue;
      }
      ensure(measure(p, W, 9));
      y = put(p, M, y, { size: 9 });
    }
    y += 14;
  }

  /* ------------------------------------------------ optional pages */

  const SIGN_H = 124;
  /** Space kept free on the last picture page, so that the signature does not get a page alone. */
  const signRoom = (isLast: boolean) => (data.sections.signature && isLast ? SIGN_H : 0);
  const hasPhoto = data.sections.sitePhoto && input.sitePhoto !== null;
  const hasSpec = config !== null && data.sections.spec;
  const hasDrawing = config !== null && data.sections.drawing;

  if (config && data.sections.visual && (input.renders.front || input.renders.back)) {
    newPage(w.visual);
    const h = 300 - signRoom(!hasPhoto && !hasDrawing && !hasSpec) / 2;
    for (const [img, caption] of [
      [input.renders.front, w.front],
      [input.renders.back, w.back],
    ] as const) {
      if (!img) continue;
      doc.image(img, M, y, { fit: [W, h], align: 'center' });
      y = put(caption, M, y + h + 6, { size: 9, color: MUTED, align: 'center' }) + 12;
    }
  }
  if (hasPhoto) {
    newPage(w.sitePhoto);
    const h = 600 - signRoom(!hasDrawing && !hasSpec);
    doc.image(input.sitePhoto!, M, y, { fit: [W, h], align: 'center' });
    y += h + 6;
  }
  if (config && hasDrawing) {
    newPage(w.drawing);
    y = put(w.metres, M, y - 6, { size: 9, color: MUTED }) + 8;
    drawingPage(config);
  }
  if (config && hasSpec) {
    const rows = describeConfig(config, catalog, data.lang);
    const valueW = W - 130;
    const rowH = (r: (typeof rows)[number]) =>
      measure(r.value, valueW) +
      (r.items ?? []).reduce((s, i) => s + measure(i, valueW, 8.5), 0) +
      13;
    newPage(w.spec);
    for (const r of rows) {
      ensure(rowH(r));
      put(r.label, M, y, { color: MUTED, width: 120 });
      y = put(r.value, M + 130, y, { width: valueW });
      for (const i of r.items ?? [])
        y = put(i, M + 130, y, { size: 8.5, color: MUTED, width: valueW });
      y += 6;
      rule(y);
      y += 7;
    }
    y += 8;
  }

  if (data.sections.signature) {
    ensure(SIGN_H);
    const design = config && (data.sections.visual || data.sections.drawing || data.sections.spec);
    y = put(design ? w.confirmDesign : w.confirm, M, y + 6, { size: 9.5 }) + 58;
    const half = (W - 40) / 2;
    [w.signCustomer, w.signSeller].forEach((s, i) => {
      const x = M + i * (half + 40);
      rule(y, TEXT, 0.6, x, x + half);
      put(s, x, y + 5, { size: 8.5, color: MUTED, width: half });
    });
  }

  /* ------------------------------------------------ footers */

  const pages = doc.bufferedPageRange();
  const contact = [seller, company.phone, company.email, company.website]
    .filter(Boolean)
    .join('  ·  ');
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(pages.start + i);
    rule(PAGE_H - 46);
    put(contact, M, PAGE_H - 38, { size: 8, color: MUTED, width: W - 80 });
    put(`${w.page} ${i + 1}/${pages.count}`, M + W - 80, PAGE_H - 38, {
      size: 8,
      color: MUTED,
      width: 80,
      align: 'right',
    });
  }
  doc.end();
  return done;

  /* ------------------------------------------------ drawings */

  function drawingPage(cfg: GarageConfig) {
    const gapX = 18;
    const cellW = (W - gapX) / 2;
    const bottom = BOTTOM - signRoom(!hasSpec);
    const cellH = (bottom - y) / 3;
    const cell = (i: number): Box => ({
      x: M + (i % 2) * (cellW + gapX),
      y: y + Math.floor(i / 2) * cellH,
      w: cellW,
      h: cellH - 10,
    });
    const views = drawnWalls(cfg).map((wall: Wall) => ({
      caption: w.walls[wall],
      d: elevation(cfg, catalog, wall),
    }));
    // One scale for all sides, so that they can be compared with each other.
    const scale = Math.min(...views.map((v) => fitScale(v.d, cell(0))));
    views.forEach((v, i) => drawView(v.d, cell(i), v.caption, scale));
    const plan = planView(cfg);
    const planCell = cell(views.length);
    drawView(plan, planCell, w.plan, Math.min(scale, fitScale(plan, planCell)));
    legend(cfg, cell(views.length + 1));
    y = bottom;
  }

  function fitScale(d: Drawing, b: Box) {
    const { minX, maxX, minY, maxY } = d.bounds;
    return Math.min((b.w - 46) / (maxX - minX), (b.h - 56) / (maxY - minY));
  }

  function drawView(d: Drawing, b: Box, caption: string, scale: number) {
    put(caption, b.x, b.y, { bold: true, size: 9.5, width: b.w });
    const { minX, maxX, minY, maxY } = d.bounds;
    const x0 = b.x + 38 + (b.w - 46 - (maxX - minX) * scale) / 2;
    const yBase = b.y + 18 + (maxY - minY) * scale;
    const X = (v: number) => x0 + (v - minX) * scale;
    const Y = (v: number) => yBase - (v - minY) * scale;

    doc.save().lineJoin('miter');
    for (const s of d.shapes) {
      if (s.kind === 'poly') {
        s.points.forEach(([px, py], i) =>
          i ? doc.lineTo(X(px), Y(py)) : doc.moveTo(X(px), Y(py)),
        );
        doc.closePath();
        const stroke = s.stroke ?? 'outline';
        doc.lineWidth(stroke === 'thin' ? 0.3 : 0.6);
        if (s.fill && stroke !== 'none') doc.fillAndStroke(s.fill, TEXT);
        else if (s.fill) doc.fill(s.fill);
        else doc.strokeColor(TEXT).stroke();
      } else {
        doc.moveTo(X(s.from[0]), Y(s.from[1])).lineTo(X(s.to[0]), Y(s.to[1]));
        if (s.stroke === 'dashed') doc.dash(3, { space: 2 });
        doc
          .lineWidth(s.stroke === 'outline' ? 0.7 : 0.3)
          .strokeColor(TEXT)
          .strokeOpacity(s.stroke === 'thin' ? 0.35 : 1)
          .stroke()
          .strokeOpacity(1)
          .undash();
      }
    }
    doc.restore();

    const size = 6.5;
    for (const l of d.labels) {
      const lines =
        l.text === 'opening'
          ? [`${f.num(l.width!)} × ${f.num(l.height!)}`]
          : [l.text === 'house' ? w.house : w.frontMark];
      doc.font('r').fontSize(size);
      if (l.text === 'opening' && doc.widthOfString(lines[0]!) + 4 > l.width! * scale)
        lines.splice(0, 1, `${f.num(l.width!)} ×`, f.num(l.height!));
      const lw = Math.max(...lines.map((s) => doc.widthOfString(s))) + 4;
      const lh = lines.length * 8 + 1;
      const lx = X(l.at[0]) - lw / 2;
      const ly = Y(l.at[1]) - lh / 2;
      if (l.text === 'opening') doc.rect(lx, ly, lw, lh).fill('#FFFFFF');
      lines.forEach((s, i) =>
        put(s, lx - 10, ly + 0.5 + i * 8, { size, width: lw + 20, align: 'center', gap: 0 }),
      );
    }

    const tick = (px: number, py: number) => doc.moveTo(px - 2, py + 2).lineTo(px + 2, py - 2);
    for (const dim of d.dims) {
      const value = f.num(dim.to - dim.from);
      const tw = doc.font('r').fontSize(size).widthOfString(value);
      if (dim.axis === 'h') {
        const py = yBase + 11 + (dim.level - 1) * 17;
        const [a, z] = [X(dim.from), X(dim.to)];
        doc.moveTo(a, py).lineTo(z, py);
        doc
          .moveTo(a, yBase + 3)
          .lineTo(a, py + 3)
          .moveTo(z, yBase + 3)
          .lineTo(z, py + 3);
        tick(a, py);
        tick(z, py);
        doc.lineWidth(0.4).strokeColor(MUTED).stroke();
        const mid = (a + z) / 2;
        if (tw + 2 <= z - a) {
          put(value, mid - 30, py + 2, { size, width: 60, align: 'center', gap: 0 });
        } else {
          // Too narrow: the number is turned and stands under the dimension line.
          doc.save().rotate(-90, { origin: [mid, py] });
          put(value, mid - tw - 3, py - 4, { size, width: tw + 4, gap: 0 });
          doc.restore();
        }
      } else {
        const px = x0 - 9 - (dim.level - 1) * 13;
        const [a, z] = [Y(dim.from), Y(dim.to)];
        doc.moveTo(px, a).lineTo(px, z);
        doc
          .moveTo(x0 - 2, z)
          .lineTo(px - 3, z)
          .moveTo(x0 - 2, a)
          .lineTo(px - 3, a);
        tick(px, a);
        tick(px, z);
        doc.lineWidth(0.4).strokeColor(MUTED).stroke();
        const mid = (a + z) / 2;
        doc.save().rotate(-90, { origin: [px, mid] });
        put(value, px - 30, mid - 10, { size, width: 60, align: 'center', gap: 0 });
        doc.restore();
      }
    }
  }

  function legend(cfg: GarageConfig, b: Box) {
    const m = garageMetrics(cfg, catalog.roof);
    const parapet = cfg.roof.type === 'flat' ? catalog.roof.parapet : 0;
    let ly = b.y;
    const rows: [string, string][] = [
      [w.width, `${f.num(cfg.width)} m`],
      [w.length, `${f.num(cfg.length)} m`],
      [w.height, `${f.num(cfg.height)} m`],
      [w.ridge, `${f.num(m.ridgeHeight + parapet)} m`],
      [w.area, `${f.num(m.footprint + m.annexFootprint)} m²`],
    ];
    for (const [k, v] of rows) {
      put(k, b.x, ly, { size: 9, color: MUTED, width: b.w * 0.6 });
      put(v, b.x, ly, { size: 9, width: b.w, align: 'right' });
      ly += 15;
    }
    ly += 6;
    const used: [string, string | null][] = [
      ...(Object.values(cfg.walls).includes('clad')
        ? ([[w.colors.wall, cfg.wallColor]] as [string, string][])
        : []),
      [w.colors.roof, cfg.roofColor],
      [w.colors.trim, cfg.trimColor],
      ...(cfg.openings.some((o) => o.type !== 'window')
        ? ([[w.colors.opening, cfg.openingColor ?? cfg.wallColor]] as [string, string][])
        : []),
      ...(m.slatsArea > 0
        ? ([[w.colors.slat, cfg.slatColor ?? cfg.wallColor]] as [string, string][])
        : []),
    ];
    for (const [k, id] of used) {
      const color = catalog.colors.find((x) => x.id === id);
      doc
        .rect(b.x, ly, 16, 11)
        .lineWidth(0.4)
        .fillAndStroke(color?.hex ?? '#FFFFFF', MUTED);
      const label = color
        ? `${color.code ? `${color.code} ` : ''}${color.name[data.lang] ?? color.name.pl}`
        : (id ?? '');
      put(k, b.x + 24, ly - 0.5, { size: 9, color: MUTED, width: 90 });
      put(label, b.x + 24, ly - 0.5, { size: 9, width: b.w - 24, align: 'right' });
      ly += 16;
    }
  }
}

/** Calendar date in Poland, whatever time zone the server runs in. */
export function warsawDate(d: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(d);
}
