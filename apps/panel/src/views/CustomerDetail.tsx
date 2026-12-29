import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, FileDown, Mail, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { QuoteBadge, StatusBadge } from '../components/StatusBadge';
import { api, ApiError, customerExportUrl, type Customer, type CustomerFields } from '../lib/api';
import { formatAmount, formatDate, formatMoney } from '../lib/format';
import { navigate } from '../lib/router';

const ICON = { size: 20, strokeWidth: 1.75 } as const;

export function CustomerDetail({ id }: { id: string }) {
  const [d, setD] = useState<Customer | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setD(await api<Customer>(`/customers/${id}`));
    } catch {
      setMissing(true);
    }
  }, [id]);
  useEffect(() => {
    void reload();
  }, [reload]);

  if (missing)
    return (
      <div className="detail">
        <BackLink />
        <p className="error" role="alert">
          Nie znaleziono klienta albo nie masz do niego dostępu.
        </p>
      </div>
    );
  if (!d) return <div className="detail" aria-busy="true" />;

  const { customer: c, currency } = d;
  const title = c.name || c.email || c.phone;
  const orders = d.quotes.filter((q) => q.status === 'ordered');
  const offers = d.quotes.filter((q) => q.status !== 'ordered');
  const value = orders.reduce((s, q) => s + q.gross, 0);

  const act = async (work: () => Promise<void>, failure: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch {
      setError(failure);
      setBusy(false);
    }
  };
  const create = () =>
    act(async () => {
      const q = await api<{ id: string }>('/quotes', { method: 'POST', json: { customerId: id } });
      navigate(`/quotes/${q.id}`);
    }, 'Nie udało się utworzyć oferty.');
  const remove = () => {
    const lost = `zapytania: ${d.inquiries.length}, oferty: ${offers.length}, zamówienia: ${orders.length}`;
    if (
      !window.confirm(
        `Usunąć klienta ${title} razem ze wszystkim, co go dotyczy (${lost})? Tej operacji nie można cofnąć.`,
      )
    )
      return;
    void act(async () => {
      await api(`/customers/${id}`, { method: 'DELETE' });
      navigate('/customers');
    }, 'Nie udało się usunąć klienta.');
  };

  return (
    <div className="detail">
      <BackLink />
      <div className="detail__head">
        <div>
          <h1>{title}</h1>
          <p className="muted">Klient od {formatDate(c.createdAt)}</p>
        </div>
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy}
          onClick={() => void create()}
        >
          <Plus {...ICON} aria-hidden />
          Nowa oferta
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <div className="detail__grid customer__grid">
        <div className="detail__main">
          <Documents
            title="Zamówienia"
            summary={
              orders.length > 0 ? `${orders.length} · ${formatMoney(value, currency)}` : undefined
            }
            empty="Ten klient nic jeszcze nie zamówił."
            testid="customer-orders"
          >
            {orders.map((q) => (
              <Document
                key={q.id}
                href={`#/quotes/${q.id}`}
                title={q.description}
                number={q.orderNumber ?? q.number}
                date={q.orderedAt ?? q.createdAt}
                end={<span className="num">{formatAmount(q.gross, currency)}</span>}
              />
            ))}
          </Documents>
          {offers.length > 0 && (
            <Documents title="Oferty bez zamówienia" testid="customer-offers">
              {offers.map((q) => (
                <Document
                  key={q.id}
                  href={`#/quotes/${q.id}`}
                  title={q.description}
                  number={q.number}
                  date={q.createdAt}
                  end={
                    <>
                      <span className="num">{formatAmount(q.gross, currency)}</span>
                      <QuoteBadge status={q.status} />
                    </>
                  }
                />
              ))}
            </Documents>
          )}
          {d.inquiries.length > 0 && (
            <Documents title="Zapytania" testid="customer-inquiries">
              {d.inquiries.map((i) => (
                <Document
                  key={i.id}
                  href={`#/inquiries/${i.id}`}
                  title={i.description}
                  number={i.number}
                  date={i.createdAt}
                  end={<StatusBadge status={i.status} />}
                />
              ))}
            </Documents>
          )}
        </div>

        <aside className="detail__side">
          <Contact customer={c} onSaved={reload} />
          <section className="card">
            <h2>Dane klienta (RODO)</h2>
            <div className="btn-col">
              <a className="btn" href={customerExportUrl(id)} download>
                <FileDown {...ICON} aria-hidden />
                Eksportuj dane
              </a>
              <button
                type="button"
                className="btn btn--danger"
                disabled={busy}
                onClick={() => remove()}
              >
                <Trash2 {...ICON} aria-hidden />
                Usuń klienta
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <a className="back" href="#/customers">
      <ArrowLeft {...ICON} aria-hidden />
      Klienci
    </a>
  );
}

function Documents({
  title,
  summary,
  empty,
  testid,
  children,
}: {
  title: string;
  summary?: string;
  empty?: string;
  testid: string;
  children: ReactNode[];
}) {
  return (
    <section className="card">
      <div className="docs__head">
        <h2>{title}</h2>
        {summary && <span className="num">{summary}</span>}
      </div>
      {children.length ? (
        <ul className="docs" data-testid={testid}>
          {children}
        </ul>
      ) : (
        <p className="muted">{empty}</p>
      )}
    </section>
  );
}

function Document({
  href,
  title,
  number,
  date,
  end,
}: {
  href: string;
  title: string;
  number: string;
  date: string;
  end: ReactNode;
}) {
  return (
    <li>
      <a href={href}>
        <span>
          <span className="docs__title">{title || 'Bez nazwy'}</span>
          <span className="muted small num">
            {formatDate(date)} · {number}
          </span>
        </span>
        <span className="docs__end">{end}</span>
      </a>
    </li>
  );
}

function Contact({
  customer: c,
  onSaved,
}: {
  customer: Customer['customer'];
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState<CustomerFields | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!form)
    return (
      <section className="card">
        <h2>Kontakt</h2>
        {c.phone && (
          <p>
            <a className="contact__link" href={`tel:${c.phone.replace(/\s/g, '')}`}>
              <Phone {...ICON} aria-hidden />
              <span className="num">{c.phone}</span>
            </a>
          </p>
        )}
        {c.email && (
          <p>
            <a className="contact__link" href={`mailto:${c.email}`}>
              <Mail {...ICON} aria-hidden />
              {c.email}
            </a>
          </p>
        )}
        {c.address && <p className="contact__address">{c.address}</p>}
        {c.taxId && <p className="num">NIP {c.taxId}</p>}
        {c.note && <blockquote className="message">{c.note}</blockquote>}
        <button
          type="button"
          className="btn btn--block contact__edit"
          onClick={() => {
            const { name, email, phone, address, taxId, note } = c;
            setForm({ name, email, phone, address, taxId, note });
          }}
        >
          <Pencil {...ICON} aria-hidden />
          {c.note ? 'Edytuj dane i notatkę' : 'Edytuj dane lub dodaj notatkę'}
        </button>
      </section>
    );

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api(`/customers/${c.id}`, { method: 'PUT', json: form });
      await onSaved();
      setForm(null);
    } catch (err) {
      setError(
        err instanceof ApiError && err.issues.length
          ? err.issues.join('. ')
          : 'Nie udało się zapisać.',
      );
    } finally {
      setSaving(false);
    }
  };
  const input = (key: keyof CustomerFields, label: string, type = 'text', max = 160) => (
    <div className="field">
      <label htmlFor={`cu-${key}`}>{label}</label>
      <input
        id={`cu-${key}`}
        type={type}
        maxLength={max}
        required={key === 'name'}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );
  const area = (key: 'address' | 'note', label: string, rows: number, max: number) => (
    <div className="field">
      <label htmlFor={`cu-${key}`}>{label}</label>
      <textarea
        id={`cu-${key}`}
        rows={rows}
        maxLength={max}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </div>
  );
  return (
    <form className="card" onSubmit={(e) => void save(e)}>
      <h2>Kontakt</h2>
      {input('name', 'Imię i nazwisko lub firma')}
      {input('phone', 'Telefon', 'tel', 60)}
      {input('email', 'E-mail', 'email', 200)}
      {area('address', 'Adres', 2, 300)}
      {input('taxId', 'NIP (dla firm)', 'text', 40)}
      {area('note', 'Notatka wewnętrzna (klient jej nie widzi)', 4, 5000)}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="contact__buttons">
        <button type="submit" className="btn btn--primary" disabled={saving}>
          Zapisz
        </button>
        <button type="button" className="btn" disabled={saving} onClick={() => setForm(null)}>
          Anuluj
        </button>
      </div>
    </form>
  );
}
