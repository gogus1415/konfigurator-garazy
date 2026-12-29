import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, FileDown, FileText, Mail, Phone, Trash2 } from 'lucide-react';
import {
  INQUIRY_STATUSES,
  type InquiryStatus,
  type PublicTenant,
  type QuoteStatus,
} from '@garage/shared';
import {
  api,
  exportUrl,
  fileUrl,
  loadTenant,
  type Detail,
  type InquiryEvent,
  type Price,
} from '../lib/api';
import {
  formatAmount,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNum,
  QUOTE_STATUS_LABEL,
  STATUS_LABEL,
} from '../lib/format';
import { navigate } from '../lib/router';
import { QuoteBadge } from '../components/StatusBadge';
import { Viewer3D } from '../components/Viewer3D';

const ICON = { size: 20, strokeWidth: 1.75 } as const;

export function InquiryDetail({ id }: { id: string }) {
  const [d, setD] = useState<Detail | null>(null);
  const [tenant, setTenant] = useState<PublicTenant | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [detail, t] = await Promise.all([api<Detail>(`/inquiries/${id}`), loadTenant()]);
      setD(detail);
      setTenant(t);
    } catch {
      setError('Nie znaleziono zapytania albo nie masz do niego dostępu.');
    }
  }, [id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (error)
    return (
      <div className="detail">
        <BackLink />
        <p className="error" role="alert">
          {error}
        </p>
      </div>
    );
  if (!d || !tenant) return <div className="detail" aria-busy="true" />;

  const { inquiry, spec } = d;
  const c = inquiry.contact;

  const setStatus = async (status: InquiryStatus) => {
    await api(`/inquiries/${id}/status`, { method: 'PATCH', json: { status } });
    await reload();
  };

  const remove = async () => {
    if (
      !window.confirm(
        `Usunąć zapytanie ${inquiry.number} wraz z danymi klienta, zdjęciami, historią${d.quotes.length ? ' oraz ofertami i zamówieniami' : ''}? Tej operacji nie można cofnąć.`,
      )
    )
      return;
    await api(`/inquiries/${id}`, { method: 'DELETE' });
    navigate('/inquiries');
  };

  return (
    <div className="detail">
      <BackLink />
      <div className="detail__head">
        <div>
          <h1 className="num">{inquiry.number}</h1>
          <p className="muted">
            {formatDateTime(inquiry.createdAt)} · język klienta: {inquiry.lang.toUpperCase()}
          </p>
        </div>
        <div className="detail__actions">
          <label className="status-select">
            <span>Status</span>
            <select
              value={inquiry.status}
              onChange={(e) => void setStatus(e.target.value as InquiryStatus)}
              data-testid="status-select"
            >
              {INQUIRY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="detail__grid">
        <div className="detail__main">
          <section className="card card--flush">
            <Viewer3D config={inquiry.config} catalog={tenant.catalog} />
          </section>

          {d.files.length > 0 && (
            <section className="card">
              <h2>Zdjęcia</h2>
              <div className="images">
                {d.files.map((f) => (
                  <figure key={f.id}>
                    <a href={fileUrl(id, f.id)} target="_blank" rel="noreferrer">
                      <img
                        src={fileUrl(id, f.id)}
                        alt={
                          f.kind === 'site_photo'
                            ? 'Garaż na zdjęciu działki'
                            : 'Zrzut konfiguracji'
                        }
                        loading="lazy"
                        width={f.width}
                        height={f.height}
                      />
                    </a>
                    <figcaption>
                      {f.kind === 'site_photo' ? 'Działka klienta' : 'Konfiguracja'}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}

          <section className="card">
            <h2>Specyfikacja</h2>
            <dl className="spec">
              {spec.map((r) => (
                <div key={r.key}>
                  <dt>{r.label}</dt>
                  <dd>
                    {r.value}
                    {r.items && r.items.length > 0 && (
                      <ul>
                        {r.items.map((i) => (
                          <li key={i}>{i}</li>
                        ))}
                      </ul>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {d.price && <PriceCard id={id} price={d.price} onSaved={reload} />}
        </div>

        <aside className="detail__side">
          <Offers inquiryId={id} quotes={d.quotes} currency={tenant.catalog.currency} />

          <section className="card">
            <h2>Klient</h2>
            <p className="contact__name">{c.name}</p>
            <p>
              <a className="contact__link" href={`tel:${c.phone.replace(/\s/g, '')}`}>
                <Phone {...ICON} aria-hidden />
                <span className="num">{c.phone}</span>
              </a>
            </p>
            <p>
              <a
                className="contact__link"
                href={`mailto:${c.email}?subject=${encodeURIComponent(`Zapytanie ${inquiry.number}`)}`}
              >
                <Mail {...ICON} aria-hidden />
                {c.email}
              </a>
            </p>
            <p className="muted">Kod pocztowy: {c.postalCode}</p>
            {inquiry.customerId && (
              <a className="card-link" href={`#/customers/${inquiry.customerId}`}>
                Karta klienta i historia zamówień
              </a>
            )}
            {c.message && <blockquote className="message">{c.message}</blockquote>}
          </section>

          <Notes id={id} events={d.events} onAdded={reload} />

          <section className="card">
            <h2>Dane klienta (RODO)</h2>
            <div className="btn-col">
              <a className="btn" href={exportUrl(id)} download>
                <FileDown {...ICON} aria-hidden />
                Eksportuj dane
              </a>
              <button type="button" className="btn btn--danger" onClick={() => void remove()}>
                <Trash2 {...ICON} aria-hidden />
                Usuń zapytanie
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Offers({
  inquiryId,
  quotes,
  currency,
}: {
  inquiryId: string;
  quotes: Detail['quotes'];
  currency: 'PLN' | 'EUR';
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const create = async () => {
    setBusy(true);
    setError(false);
    try {
      const { id } = await api<{ id: string }>('/quotes', { method: 'POST', json: { inquiryId } });
      navigate(`/quotes/${id}`);
    } catch {
      setError(true);
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <h2>Oferty dla klienta</h2>
      {quotes.length > 0 && (
        <ul className="offers">
          {quotes.map((q) => (
            <li key={q.id}>
              <a href={`#/quotes/${q.id}`}>
                <span className="num">{q.orderNumber ?? q.number}</span>
                <span className="num">{formatAmount(q.gross, currency)}</span>
              </a>
              <span className="offers__meta">
                <QuoteBadge status={q.status} />
                <span className="muted small num">{formatDate(q.createdAt)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className={`btn btn--block${quotes.length ? '' : ' btn--primary'}`}
        disabled={busy}
        onClick={() => void create()}
        data-testid="create-quote"
      >
        <FileText {...ICON} aria-hidden />
        {quotes.length ? 'Kolejna oferta' : 'Przygotuj ofertę'}
      </button>
      {error && (
        <p className="error" role="alert">
          Nie udało się utworzyć oferty.
        </p>
      )}
    </section>
  );
}

function BackLink() {
  return (
    <a className="back" href="#/inquiries">
      <ArrowLeft {...ICON} aria-hidden />
      Zapytania
    </a>
  );
}

const CATEGORY_LABEL: Record<string, string> = {
  frame: 'Konstrukcja',
  cladding: 'Blacha',
  openings: 'Bramy i drzwi',
  addons: 'Dodatki',
  transport: 'Transport',
};

function PriceCard({
  id,
  price,
  onSaved,
}: {
  id: string;
  price: Price;
  onSaved: () => Promise<void>;
}) {
  const [correction, setCorrection] = useState(String(price.adjustment.correction));
  const [discount, setDiscount] = useState(String(price.adjustment.discountPct));
  const [km, setKm] = useState(
    price.adjustment.distanceKm == null ? '' : String(price.adjustment.distanceKm),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const money = (v: number) => formatMoney(v, price.currency);
  const num = (s: string) => Number(s.replace(',', '.').replace(/\s/g, ''));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const body = {
      correction: num(correction || '0'),
      discountPct: num(discount || '0'),
      distanceKm: km === '' ? null : num(km),
    };
    if (
      ![body.correction, body.discountPct].every(Number.isFinite) ||
      (body.distanceKm != null && !Number.isFinite(body.distanceKm))
    )
      return setError('Wpisz liczby.');
    if (body.discountPct < 0 || body.discountPct > 100)
      return setError('Rabat musi być w zakresie 0–100%.');
    setSaving(true);
    setError(null);
    try {
      await api(`/inquiries/${id}/adjustment`, { method: 'PUT', json: body });
      await onSaved();
    } catch {
      setError('Nie udało się zapisać.');
    } finally {
      setSaving(false);
    }
  };

  const groups = new Map<string, Price['lines']>();
  for (const l of price.lines) groups.set(l.category, [...(groups.get(l.category) ?? []), l]);

  return (
    <section className="card" data-testid="price-card">
      <h2>Wycena wewnętrzna</h2>
      <p className="muted small">Widoczna tylko w panelu. Ilości materiałów są szacunkowe.</p>
      <table className="price">
        <tbody>
          {[...groups.entries()].map(([cat, lines]) => (
            <PriceGroup key={cat} label={CATEGORY_LABEL[cat] ?? cat} lines={lines} money={money} />
          ))}
          <tr className="price__sum">
            <th scope="row">Narzut</th>
            <td className="num">{money(price.markup)}</td>
          </tr>
          <tr className="price__sum">
            <th scope="row">
              Transport{price.distanceKm != null && ` (${formatNum(price.distanceKm, 0)} km)`}
            </th>
            <td className="num">{money(price.transport)}</td>
          </tr>
          <tr className="price__total">
            <th scope="row">Razem wg cennika</th>
            <td className="num">{money(price.total)}</td>
          </tr>
          <tr className="price__final">
            <th scope="row">Cena po korekcie</th>
            <td className="num" data-testid="price-final">
              {money(price.final)}
            </td>
          </tr>
        </tbody>
      </table>

      <form className="adjust" onSubmit={(e) => void save(e)}>
        <div className="field">
          <label htmlFor="adj-correction">Korekta ({price.currency})</label>
          <input
            id="adj-correction"
            inputMode="decimal"
            value={correction}
            onChange={(e) => setCorrection(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="adj-discount">Rabat (%)</label>
          <input
            id="adj-discount"
            inputMode="decimal"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="adj-km">Dojazd (km)</label>
          <input
            id="adj-km"
            inputMode="numeric"
            placeholder={
              price.distanceKm != null ? `auto: ${Math.round(price.distanceKm)}` : 'auto'
            }
            value={km}
            onChange={(e) => setKm(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn--primary" disabled={saving}>
          Przelicz i zapisz
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>

      <details className="bom">
        <summary>Lista materiałów (szacunek)</summary>
        <table className="price">
          <tbody>
            {price.bom.map((b) => (
              <tr key={b.key}>
                <th scope="row">{b.label}</th>
                <td className="num">
                  {formatNum(b.quantity, b.unit === 'szt.' ? 0 : 1)} {b.unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function PriceGroup({
  label,
  lines,
  money,
}: {
  label: string;
  lines: Price['lines'];
  money: (v: number) => string;
}) {
  return (
    <>
      <tr className="price__group">
        <th colSpan={2} scope="rowgroup">
          {label}
        </th>
      </tr>
      {lines.map((l) => (
        <tr key={l.key}>
          <th scope="row">
            {l.label}
            <span className="muted small num">
              {' '}
              {formatNum(l.quantity, l.unit === 'szt.' || l.unit === 'kpl.' ? 0 : 2)} {l.unit} ×{' '}
              {money(l.unitPrice)}
            </span>
          </th>
          <td className="num">{money(l.amount)}</td>
        </tr>
      ))}
    </>
  );
}

function describeEvent(e: InquiryEvent): string {
  switch (e.type) {
    case 'created':
      return 'Zapytanie wysłane z konfiguratora';
    case 'status':
      return `Status: ${STATUS_LABEL[e.data.from as InquiryStatus] ?? e.data.from} → ${STATUS_LABEL[e.data.to as InquiryStatus] ?? e.data.to}`;
    case 'note':
      return String(e.data.text ?? '');
    case 'price': {
      const parts = [
        `korekta ${String(e.data.correction)}`,
        `rabat ${String(e.data.discountPct)}%`,
        e.data.distanceKm != null ? `dojazd ${String(e.data.distanceKm)} km` : 'dojazd auto',
      ];
      return `Zmiana wyceny: ${parts.join(', ')}`;
    }
    case 'export':
      return 'Eksport danych klienta';
    case 'quote': {
      const number = String(e.data.number);
      if (e.data.action === 'created') return `Nowa oferta ${number}`;
      if (e.data.action === 'ordered')
        return `Oferta ${number} zapisana jako zamówienie ${String(e.data.orderNumber)}`;
      return `Oferta ${number}: ${(QUOTE_STATUS_LABEL[e.data.action as QuoteStatus] ?? '').toLowerCase()}`;
    }
  }
}

function Notes({
  id,
  events,
  onAdded,
}: {
  id: string;
  events: InquiryEvent[];
  onAdded: () => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api(`/inquiries/${id}/notes`, { method: 'POST', json: { text } });
      setText('');
      await onAdded();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <h2>Notatki i historia</h2>
      <form onSubmit={(e) => void add(e)} className="note-form">
        <label htmlFor="note" className="visually-hidden">
          Notatka wewnętrzna
        </label>
        <textarea
          id="note"
          rows={3}
          placeholder="Notatka wewnętrzna (klient jej nie widzi)"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn" disabled={busy || !text.trim()}>
          Dodaj notatkę
        </button>
      </form>
      <ol className="timeline" data-testid="timeline">
        {[...events].reverse().map((e) => (
          <li key={e.id} className={e.type === 'note' ? 'timeline__note' : undefined}>
            <p>{describeEvent(e)}</p>
            <p className="muted small">
              {formatDateTime(e.createdAt)}
              {e.user || e.userEmail ? ` · ${e.user || e.userEmail}` : ''}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
