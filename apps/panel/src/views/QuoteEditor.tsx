import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  Pencil,
  Plus,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  decodeConfig,
  garageConfigSchema,
  quoteTotals,
  shortDescription,
  withFinalPrice,
  type GarageConfig,
  type QuoteData,
  type QuoteItem,
  type QuoteLine,
  type QuoteSection,
  type QuoteStatus,
} from '@garage/shared';
import { NumInput } from '../components/NumInput';
import { SectionToggles, VatFields } from '../components/quote-fields';
import { QuoteHistory, QuoteSteps } from '../components/QuoteStatus';
import { QuoteBadge } from '../components/StatusBadge';
import { api, ApiError, loadTenant, pdfUrl, type Quote } from '../lib/api';
import { formatAmount } from '../lib/format';
import { navigate } from '../lib/router';

const ICON = { size: 20, strokeWidth: 1.75 } as const;
const AUTOSAVE_MS = 700;

const canShareFiles = (() => {
  try {
    const f = new File([''], 'x.pdf', { type: 'application/pdf' });
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
})();

const newId = () => Math.random().toString(36).slice(2, 12);

/** Design from a configurator link (?c= long code, ?k= short server code). */
async function configFromLink(link: string): Promise<GarageConfig | null> {
  let params: URLSearchParams;
  try {
    params = new URL(link.trim()).searchParams;
  } catch {
    return null;
  }
  const long = params.get('c');
  if (long) return decodeConfig(long);
  const short = params.get('k');
  if (!short) return null;
  const res = await fetch(`/api/public/configs/${encodeURIComponent(short)}`);
  if (!res.ok) return null;
  const parsed = garageConfigSchema.safeParse(((await res.json()) as { config: unknown }).config);
  return parsed.success ? parsed.data : null;
}

export function QuoteEditor({ id }: { id: string }) {
  const [q, setQ] = useState<Quote | null>(null);
  const [data, setData] = useState<QuoteData | null>(null);
  const [slug, setSlug] = useState('');
  const [save, setSave] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);

  /** Content not yet accepted by the server; null = everything is saved. */
  const pending = useRef<QuoteData | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Requests go one after another, so an older version never overwrites a newer one. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const rendered = useRef(false);
  const status = useRef<QuoteStatus>('draft');

  const load = useCallback(async () => {
    try {
      const [quote, tenant] = await Promise.all([api<Quote>(`/quotes/${id}`), loadTenant()]);
      rendered.current = quote.hasRenders;
      status.current = quote.status;
      setQ(quote);
      setData(quote.data);
      setSlug(tenant.slug);
    } catch {
      setMissing(true);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    const run = queue.current.then(async () => {
      const body = pending.current;
      if (!body) return;
      setSave('saving');
      try {
        const saved = await api<{ customerId: string | null }>(`/quotes/${id}`, {
          method: 'PUT',
          json: { data: body },
          // Lets the request finish after the page is closed; browsers limit its size to 64 KB.
          keepalive: JSON.stringify(body).length < 20_000,
        });
        setQ((old) => old && { ...old, customerId: saved.customerId });
        if (pending.current === body) {
          pending.current = null;
          setSave('saved');
          // An edit after the draft stage adds to the history. The form keeps its own content.
          if (status.current !== 'draft') {
            const { events } = await api<Quote>(`/quotes/${id}`);
            setQ((old) => old && { ...old, events });
          }
        }
      } catch (e) {
        setSave('error');
        throw e;
      }
    });
    queue.current = run.catch(() => {});
    return run;
  }, [id]);

  const update = useCallback(
    (next: QuoteData) => {
      setData(next);
      setSave('dirty');
      setMessage(null);
      pending.current = next;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush().catch(() => {}), AUTOSAVE_MS);
    },
    [flush],
  );

  // Leaving the view or switching apps on a phone must not lose the last change.
  useEffect(() => {
    const now = () => {
      if (pending.current) void flush().catch(() => {});
    };
    const hidden = () => document.visibilityState === 'hidden' && now();
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      now();
    };
  }, [flush]);

  /** Everything the PDF needs is on the server: the content and the 3D pictures. */
  const prepare = async () => {
    await flush();
    if (!q?.config || !data || rendered.current) return;
    if (!data.sections.cover && !data.sections.visual) return;
    const [{ renderViews }, tenant] = await Promise.all([import('../lib/stage'), loadTenant()]);
    const views = renderViews(q.config, tenant.catalog);
    if (views) await api(`/quotes/${id}/renders`, { method: 'PUT', json: views });
    rendered.current = true;
  };

  /** Runs an action with the buttons disabled and a readable message on failure. */
  const act = async (work: () => Promise<void>, failure: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch (e) {
      setMessage(e instanceof ApiError && e.issues.length ? e.issues.join(' ') : failure);
    } finally {
      setBusy(false);
    }
  };

  if (missing)
    return (
      <div className="detail">
        <Back />
        <p className="error" role="alert">
          Nie znaleziono oferty albo nie masz do niej dostępu.
        </p>
      </div>
    );
  if (!q || !data) return <div className="detail" aria-busy="true" />;

  const ordered = q.status === 'ordered';
  const totals = quoteTotals(data);
  const money = (v: number) => formatAmount(v, q.currency);
  const set = (next: Partial<QuoteData>) => update({ ...data, ...next });
  const mode = data.vatRate === null ? '' : data.pricesInclVat ? ' brutto' : ' netto';

  const setStatus = async (next: QuoteStatus) => {
    await flush();
    await api(`/quotes/${id}/status`, { method: 'PATCH', json: { status: next } });
    await load();
  };

  const preview = () => {
    // Opened at once: browsers block windows opened after waiting for the server.
    const tab = window.open('', '_blank');
    void act(async () => {
      try {
        await prepare();
      } catch (e) {
        tab?.close();
        throw e;
      }
      if (tab) tab.location.href = pdfUrl(id);
      else window.location.href = pdfUrl(id);
    }, 'Nie udało się przygotować PDF.');
  };

  const download = () =>
    act(async () => {
      await prepare();
      const a = document.createElement('a');
      a.href = pdfUrl(id, true);
      a.download = '';
      a.click();
    }, 'Nie udało się przygotować PDF.');

  const share = () =>
    act(async () => {
      await prepare();
      const res = await fetch(pdfUrl(id), { credentials: 'same-origin' });
      if (!res.ok) throw new Error('pdf');
      const name = ordered ? `Zamowienie-${q.orderNumber}` : `Oferta-${q.number}`;
      const file = new File([await res.blob()], `${name}.pdf`, { type: 'application/pdf' });
      try {
        await navigator.share({ files: [file], title: name });
      } catch (e) {
        const reason = (e as DOMException).name;
        if (reason === 'AbortError') return;
        // The browser allows sharing only shortly after a tap; the second tap is fast enough.
        if (reason === 'NotAllowedError') {
          setMessage('PDF jest gotowy. Naciśnij „Wyślij PDF” jeszcze raz.');
          return;
        }
        throw e;
      }
    }, 'Nie udało się udostępnić PDF.');

  const changeStatus = (next: QuoteStatus) =>
    void act(() => setStatus(next), 'Nie udało się zmienić statusu oferty.');
  const next = {
    draft: { to: 'ready', label: 'Gotowa do wysłania', Icon: Check },
    ready: { to: 'sent', label: 'Oznacz jako wysłaną', Icon: Send },
    sent: { to: 'ordered', label: 'Zapisz jako zamówienie', Icon: ClipboardCheck },
    ordered: null,
    rejected: null,
  } as const;
  const step = next[q.status];
  const copy = () =>
    act(async () => {
      await flush();
      const r = await api<{ id: string }>(`/quotes/${id}/copy`, { method: 'POST' });
      navigate(`/quotes/${r.id}`);
    }, 'Nie udało się skopiować oferty.');
  const remove = () => {
    if (!window.confirm(`Usunąć ofertę ${q.number}? Tej operacji nie można cofnąć.`)) return;
    void act(async () => {
      pending.current = null;
      await api(`/quotes/${id}`, { method: 'DELETE' });
      navigate(q.inquiry ? `/inquiries/${q.inquiry.id}` : '/quotes');
    }, 'Nie udało się usunąć oferty.');
  };

  const addDesign = async (link: string) => {
    const config = await configFromLink(link).catch(() => null);
    if (!config) return setMessage('To nie jest link z konfiguratora. Skopiuj go z paska adresu.');
    await act(async () => {
      await flush();
      await api(`/quotes/${id}`, { method: 'PUT', json: { data, config } });
      await load();
    }, 'Nie udało się dodać projektu.');
  };

  const noDesign = q.config ? undefined : 'Najpierw dodaj projekt z konfiguratora.';
  const unavailable: Partial<Record<QuoteSection, string>> = {
    ...(noDesign ? { cover: noDesign, visual: noDesign, drawing: noDesign, spec: noDesign } : {}),
    ...(q.hasSitePhoto ? {} : { sitePhoto: 'Klient nie dołączył zdjęcia działki.' }),
  };

  return (
    <div className="detail quote">
      <Back inquiry={q.inquiry} />
      <div className="detail__head">
        <div>
          <h1 className="num">{ordered ? `Zamówienie ${q.orderNumber}` : `Oferta ${q.number}`}</h1>
          <p className="muted quote__state">
            <QuoteBadge status={q.status} />
            {ordered && <span className="num">do oferty {q.number}</span>}
            {!ordered && (
              <span role="status">
                {save === 'error'
                  ? 'Nie zapisano. Sprawdź pola i połączenie.'
                  : save === 'saved'
                    ? 'Zapisano'
                    : 'Zapisywanie…'}
              </span>
            )}
          </p>
        </div>
        <div className="quote__more">
          {ordered && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => changeStatus('sent')}
            >
              <Pencil {...ICON} aria-hidden />
              Cofnij zamówienie i edytuj
            </button>
          )}
          <button type="button" className="btn" disabled={busy} onClick={() => void copy()}>
            <Copy {...ICON} aria-hidden />
            Kopiuj
          </button>
          {!ordered && (
            <button
              type="button"
              className="icon-btn"
              aria-label="Usuń ofertę"
              title="Usuń ofertę"
              disabled={busy}
              onClick={remove}
            >
              <Trash2 {...ICON} aria-hidden />
            </button>
          )}
        </div>
      </div>

      <QuoteSteps quote={q} busy={busy} onChange={changeStatus} />

      <fieldset className="quote__form" disabled={ordered}>
        <legend className="visually-hidden">Treść oferty</legend>
        <div className="detail__grid quote__grid">
          <div className="detail__main">
            <Lines data={data} items={q.items} money={money} mode={mode} onChange={set} />

            <section className="card">
              <h2>Rabat i cena</h2>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="q-discount">Rabat</label>
                  <div className="with-unit">
                    <NumInput
                      id="q-discount"
                      value={data.discount.value}
                      max={data.discount.kind === 'percent' ? 100 : undefined}
                      onValue={(value) => set({ discount: { ...data.discount, value } })}
                    />
                    <select
                      aria-label="Rodzaj rabatu"
                      value={data.discount.kind}
                      onChange={(e) =>
                        set({
                          discount:
                            e.target.value === 'percent'
                              ? { kind: 'percent', value: Math.min(100, data.discount.value) }
                              : { kind: 'amount', value: data.discount.value },
                        })
                      }
                    >
                      <option value="percent">%</option>
                      <option value="amount">{q.currency === 'EUR' ? '€' : 'zł'}</option>
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="q-final">Cena końcowa{mode} (wpisz, a rabat się policzy)</label>
                  <NumInput
                    id="q-final"
                    commitOnBlur
                    value={data.pricesInclVat ? totals.gross : totals.net}
                    onValue={(v) => {
                      const next = withFinalPrice(data, v);
                      if (next) update(next);
                      else setMessage('Cena jest wyższa niż suma pozycji. Podnieś cenę pozycji.');
                    }}
                  />
                </div>
                <VatFields rate={data.vatRate} incl={data.pricesInclVat} onChange={set} />
              </div>
              <dl className="sums">
                {totals.discount > 0 && (
                  <>
                    <Sum label="Suma pozycji" value={money(totals.subtotal)} />
                    <Sum label="Rabat" value={`−${money(totals.discount)}`} />
                  </>
                )}
                {data.vatRate !== null && (
                  <>
                    <Sum label="Netto" value={money(totals.net)} />
                    <Sum label={`VAT ${data.vatRate}%`} value={money(totals.vat)} />
                  </>
                )}
                {totals.deposit > 0 && (
                  <Sum label={`Zaliczka ${data.depositPct}%`} value={money(totals.deposit)} />
                )}
              </dl>
            </section>

            <section className="card">
              <h2>Warunki</h2>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="q-issue">Data wystawienia</label>
                  <input
                    id="q-issue"
                    type="date"
                    required
                    value={data.issueDate}
                    onChange={(e) => e.target.value && set({ issueDate: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="q-valid">Ważna do</label>
                  <input
                    id="q-valid"
                    type="date"
                    value={data.validUntil ?? ''}
                    onChange={(e) => set({ validUntil: e.target.value || null })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="q-lead">Termin realizacji</label>
                  <input
                    id="q-lead"
                    maxLength={200}
                    value={data.leadTime}
                    placeholder="np. 4–6 tygodni"
                    onChange={(e) => set({ leadTime: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="q-deposit">Zaliczka (%)</label>
                  <NumInput
                    id="q-deposit"
                    value={data.depositPct}
                    max={100}
                    onValue={(depositPct) => set({ depositPct })}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="q-terms">Tekst pod ceną</label>
                <textarea
                  id="q-terms"
                  rows={4}
                  maxLength={4000}
                  value={data.terms}
                  onChange={(e) => set({ terms: e.target.value })}
                />
              </div>
            </section>
          </div>

          <div className="detail__side">
            <Customer data={data} customerId={q.customerId} onChange={set} />
            <section className="card">
              <h2>Strony w dokumencie</h2>
              {q.config ? (
                <p className="muted small">
                  Projekt: <span className="num">{shortDescription(q.config, 'pl')}</span>
                </p>
              ) : (
                <DesignLink slug={slug} onAdd={addDesign} />
              )}
              <SectionToggles
                value={data.sections}
                unavailable={unavailable}
                onChange={(sections) => set({ sections })}
              />
            </section>
            <QuoteHistory quote={q} />
          </div>
        </div>
      </fieldset>

      <div className="save-bar quote__bar">
        <div className="quote__total">
          <span className="muted small">Do zapłaty</span>
          <strong className="num" data-testid="quote-total">
            {money(totals.gross)}
          </strong>
        </div>
        {message && (
          <p className="error" role="alert">
            {message}
          </p>
        )}
        <div className={`quote__actions${canShareFiles ? ' quote__actions--share' : ''}`}>
          <button type="button" className="btn" disabled={busy} onClick={preview}>
            <Eye {...ICON} aria-hidden />
            Podgląd
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => void download()}>
            <Download {...ICON} aria-hidden />
            Pobierz PDF
          </button>
          {canShareFiles && (
            <button type="button" className="btn" disabled={busy} onClick={() => void share()}>
              <Share2 {...ICON} aria-hidden />
              Wyślij PDF
            </button>
          )}
          {step && (
            <button
              type="button"
              className="btn btn--primary"
              disabled={busy}
              onClick={() => changeStatus(step.to)}
            >
              <step.Icon {...ICON} aria-hidden />
              {step.label}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Back({ inquiry }: { inquiry?: Quote['inquiry'] }) {
  return (
    <a className="back" href={inquiry ? `#/inquiries/${inquiry.id}` : '#/quotes'}>
      <ArrowLeft {...ICON} aria-hidden />
      {inquiry ? `Zapytanie ${inquiry.number}` : 'Oferty i zamówienia'}
    </a>
  );
}

function Sum({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="num">{value}</dd>
    </div>
  );
}

type Change = (next: Partial<QuoteData>) => void;

function Lines({
  data,
  items,
  money,
  mode,
  onChange,
}: {
  data: QuoteData;
  items: QuoteItem[];
  money: (v: number) => string;
  mode: string;
  onChange: Change;
}) {
  const { lines } = data;
  const amounts = quoteTotals(data).lines;
  const [described, setDescribed] = useState<ReadonlySet<string>>(new Set());
  const change = (id: string, next: Partial<QuoteLine>) =>
    onChange({ lines: lines.map((l) => (l.id === id ? { ...l, ...next } : l)) });
  const add = (item: QuoteItem) =>
    onChange({ lines: [...lines, { id: newId(), description: '', quantity: 1, ...item }] });
  const up = (i: number) =>
    onChange({
      lines: [...lines.slice(0, i - 1), lines[i]!, lines[i - 1]!, ...lines.slice(i + 1)],
    });
  const full = lines.length >= 60;

  return (
    <section className="card">
      <h2>Pozycje</h2>
      <ol className="lines" data-testid="quote-lines">
        {lines.map((l, i) => (
          <li key={l.id} className="line">
            <div className="line__name">
              <input
                aria-label="Nazwa"
                placeholder="Nazwa pozycji"
                maxLength={200}
                value={l.name}
                onChange={(e) => change(l.id, { name: e.target.value })}
              />
              {l.description || described.has(l.id) ? (
                <textarea
                  aria-label="Opis"
                  rows={Math.min(5, Math.max(2, l.description.split('\n').length + 1))}
                  maxLength={600}
                  placeholder="Opis (opcjonalnie)"
                  value={l.description}
                  onChange={(e) => change(l.id, { description: e.target.value })}
                />
              ) : (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setDescribed(new Set([...described, l.id]))}
                >
                  Dodaj opis
                </button>
              )}
            </div>
            <label className="line__qty">
              <span>Ilość</span>
              <NumInput
                value={l.quantity}
                max={100_000}
                onValue={(quantity) => change(l.id, { quantity })}
              />
            </label>
            <label className="line__unit">
              <span>J.m.</span>
              <input
                value={l.unit}
                maxLength={12}
                onChange={(e) => change(l.id, { unit: e.target.value })}
              />
            </label>
            <label className="line__price">
              <span>Cena{mode}</span>
              <NumInput value={l.unitPrice} onValue={(unitPrice) => change(l.id, { unitPrice })} />
            </label>
            <div className="line__end">
              <span className="num">{money(amounts[i]!)}</span>
              <span className="line__tools">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={i === 0}
                  aria-label={`Przesuń wyżej: ${l.name || 'pozycja'}`}
                  onClick={() => up(i)}
                >
                  <ArrowUp {...ICON} aria-hidden />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Usuń: ${l.name || 'pozycja'}`}
                  onClick={() => onChange({ lines: lines.filter((x) => x.id !== l.id) })}
                >
                  <Trash2 {...ICON} aria-hidden />
                </button>
              </span>
            </div>
          </li>
        ))}
      </ol>
      <div className="chips">
        <button
          type="button"
          className="btn"
          disabled={full}
          onClick={() => add({ name: '', unit: 'szt.', unitPrice: 0 })}
        >
          <Plus {...ICON} aria-hidden />
          Nowa pozycja
        </button>
        {items.map((item) => (
          <button
            key={item.name}
            type="button"
            className="btn"
            disabled={full}
            onClick={() => add(item)}
          >
            <Plus {...ICON} aria-hidden />
            {item.name}
          </button>
        ))}
      </div>
    </section>
  );
}

function Customer({
  data,
  customerId,
  onChange,
}: {
  data: QuoteData;
  customerId: string | null;
  onChange: Change;
}) {
  const c = data.customer;
  const field = (key: keyof typeof c, label: string, type = 'text', max = 160) => (
    <div className="field">
      <label htmlFor={`qc-${key}`}>{label}</label>
      <input
        id={`qc-${key}`}
        type={type}
        maxLength={max}
        value={c[key]}
        onChange={(e) => onChange({ customer: { ...c, [key]: e.target.value } })}
      />
    </div>
  );
  return (
    <section className="card">
      <h2>Klient</h2>
      {field('name', 'Imię i nazwisko lub firma')}
      <div className="field">
        <label htmlFor="qc-address">Adres</label>
        <textarea
          id="qc-address"
          rows={2}
          maxLength={300}
          value={c.address}
          onChange={(e) => onChange({ customer: { ...c, address: e.target.value } })}
        />
      </div>
      <div className="form-row">
        {field('phone', 'Telefon', 'tel', 60)}
        {field('email', 'E-mail', 'email', 200)}
        {field('taxId', 'NIP (dla firm)', 'text', 40)}
        <div className="field">
          <label htmlFor="q-lang">Język dokumentu</label>
          <select
            id="q-lang"
            value={data.lang}
            onChange={(e) => onChange({ lang: e.target.value as QuoteData['lang'] })}
          >
            <option value="pl">polski</option>
            <option value="de">niemiecki</option>
          </select>
        </div>
      </div>
      {customerId && (
        <a className="card-link" href={`#/customers/${customerId}`}>
          Karta klienta i historia zamówień
        </a>
      )}
    </section>
  );
}

function DesignLink({ slug, onAdd }: { slug: string; onAdd: (link: string) => Promise<void> }) {
  const [link, setLink] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void onAdd(link);
  };
  return (
    <form className="design-link" onSubmit={submit}>
      <p className="muted small">
        Zdjęcia i rysunek powstają z projektu.{' '}
        <a href={`/?tenant=${encodeURIComponent(slug)}`} target="_blank" rel="noreferrer">
          Ustaw garaż w konfiguratorze
        </a>{' '}
        i wklej tu link z paska adresu. Jeśli garaż ma cenę 0, wstawimy cenę z cennika.
      </p>
      <div className="with-unit">
        <input
          type="url"
          required
          aria-label="Link z konfiguratora"
          placeholder="https://…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <button type="submit" className="btn">
          Dodaj
        </button>
      </div>
    </form>
  );
}
