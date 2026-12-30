import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Company, QuoteSettings } from '@garage/shared';
import { LogoField } from '../components/LogoField';
import { NumInput } from '../components/NumInput';
import { SectionToggles, VatFields } from '../components/quote-fields';
import { api, ApiError, brandChanged, type CompanySettings } from '../lib/api';

const ICON = { size: 20, strokeWidth: 1.75 } as const;

const COMPANY: [keyof Company, string, string?][] = [
  ['name', 'Pełna nazwa firmy'],
  ['taxId', 'NIP'],
  ['phone', 'Telefon', 'tel'],
  ['email', 'E-mail', 'email'],
  ['website', 'Strona www'],
  ['bankAccount', 'Numer konta'],
];

export function Settings({ demo }: { demo: boolean }) {
  const [s, setS] = useState<CompanySettings | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error' | 'load-error'>('idle');
  const [issues, setIssues] = useState<string[]>([]);

  useEffect(() => {
    void api<CompanySettings>('/settings')
      .then(setS)
      .catch(() => setState('load-error'));
  }, []);

  if (state === 'load-error')
    return (
      <p className="error" role="alert">
        Nie udało się wczytać ustawień. Odśwież stronę.
      </p>
    );
  if (!s) return <div aria-busy="true" />;

  const change = (next: Partial<CompanySettings>) => {
    setS({ ...s, ...next });
    setState('idle');
  };
  const quote = (next: Partial<QuoteSettings>) => change({ quote: { ...s.quote, ...next } });
  const company = (next: Partial<Company>) => quote({ company: { ...s.quote.company, ...next } });
  const { items } = s.quote;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('saving');
    setIssues([]);
    // Logos set by the administrator as a web address stay as they are.
    const logo =
      s.logo === null ? null : s.logo.url.startsWith('data:image/png') ? s.logo.url : undefined;
    try {
      await api('/settings', {
        method: 'PUT',
        json: {
          accent: s.accent,
          logo,
          quote: { ...s.quote, items: items.filter((i) => i.name.trim()) },
        },
      });
      brandChanged();
      setState('saved');
    } catch (err) {
      setIssues(err instanceof ApiError ? err.issues : []);
      setState('error');
    }
  };

  return (
    <form className="settings" onSubmit={(e) => void submit(e)}>
      <div className="list__head">
        <h1>Firma i oferty</h1>
      </div>

      <section className="card">
        <h2>Logo i kolor</h2>
        <p className="muted small">
          {demo
            ? 'Na koncie demo logo i dane widzisz tylko Ty: w panelu i na dokumentach PDF.'
            : 'Logo pojawi się w konfiguratorze dla klientów, w panelu i na dokumentach PDF.'}
        </p>
        <div className="form-row">
          <LogoField
            url={s.logo?.url ?? null}
            onChange={(url) => change({ logo: url === null ? null : { url, alt: s.brandName } })}
          />
          <div className="field">
            <label htmlFor="s-accent">Kolor firmowy</label>
            <div className="color-field">
              <input
                id="s-accent"
                type="color"
                value={s.accent}
                onChange={(e) => change({ accent: e.target.value.toUpperCase() })}
              />
              <span className="muted small num">{s.accent}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Dane na dokumentach</h2>
        <div className="form-row">
          {COMPANY.map(([k, label, type]) => (
            <div className="field" key={k}>
              <label htmlFor={`c-${k}`}>{label}</label>
              <input
                id={`c-${k}`}
                type={type ?? 'text'}
                value={s.quote.company[k]}
                placeholder={k === 'name' ? s.brandName : undefined}
                onChange={(e) => company({ [k]: e.target.value })}
              />
            </div>
          ))}
        </div>
        <div className="field">
          <label htmlFor="c-address">Adres</label>
          <textarea
            id="c-address"
            rows={2}
            value={s.quote.company.address}
            onChange={(e) => company({ address: e.target.value })}
          />
        </div>
      </section>

      <section className="card">
        <h2>Telefon w konfiguratorze</h2>
        <p className="muted small">
          {demo
            ? 'Na koncie demo numer widzisz tylko w tym formularzu. U producenta pojawia się w konfiguratorze.'
            : 'Klient widzi przycisk „Zadzwoń” przez cały czas konfigurowania. Puste pole ukrywa przycisk.'}
        </p>
        <div className="form-row">
          <div className="field">
            <label htmlFor="s-call">Numer do klientów</label>
            <input
              id="s-call"
              type="tel"
              value={s.quote.contact.phone}
              placeholder="np. +48 000 000 000"
              maxLength={32}
              onChange={(e) => quote({ contact: { ...s.quote.contact, phone: e.target.value } })}
            />
            {!s.quote.contact.phone && s.quote.company.phone && (
              <button
                type="button"
                className="btn btn--small"
                onClick={() =>
                  quote({ contact: { ...s.quote.contact, phone: s.quote.company.phone } })
                }
              >
                Wstaw {s.quote.company.phone}
              </button>
            )}
          </div>
          <div className="field">
            <label htmlFor="s-hours">Godziny (opcjonalnie)</label>
            <input
              id="s-hours"
              value={s.quote.contact.hours}
              placeholder="np. pn.–pt. 8–16"
              maxLength={60}
              onChange={(e) => quote({ contact: { ...s.quote.contact, hours: e.target.value } })}
            />
          </div>
        </div>
      </section>

      <section className="card">
        <h2>Nowa oferta zaczyna się od</h2>
        <p className="muted small">W każdej ofercie możesz to zmienić.</p>
        <div className="form-row">
          <VatFields rate={s.quote.vatRate} incl={s.quote.pricesInclVat} onChange={quote} />
          <div className="field">
            <label htmlFor="s-valid">Ważność oferty (dni)</label>
            <NumInput
              id="s-valid"
              value={s.quote.validityDays}
              min={1}
              max={365}
              onValue={(v) => quote({ validityDays: Math.round(v) })}
            />
          </div>
          <div className="field">
            <label htmlFor="s-deposit">Zaliczka (%)</label>
            <NumInput
              id="s-deposit"
              value={s.quote.depositPct}
              max={100}
              onValue={(depositPct) => quote({ depositPct })}
            />
          </div>
          <div className="field">
            <label htmlFor="s-lead">Termin realizacji</label>
            <input
              id="s-lead"
              value={s.quote.leadTime}
              placeholder="np. 4–6 tygodni"
              onChange={(e) => quote({ leadTime: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="s-detail">Pozycje z zapytania</label>
            <select
              id="s-detail"
              value={s.quote.detailed ? 'detailed' : 'single'}
              onChange={(e) => quote({ detailed: e.target.value === 'detailed' })}
            >
              <option value="single">garaż jedną kwotą i transport</option>
              <option value="detailed">garaż, bramy, dodatki i transport osobno</option>
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="s-terms">Warunki</label>
          <textarea
            id="s-terms"
            rows={4}
            value={s.quote.terms}
            placeholder="np. Cena obejmuje montaż na przygotowanym podłożu."
            onChange={(e) => quote({ terms: e.target.value })}
          />
        </div>
      </section>

      <section className="card">
        <h2>Strony w dokumencie</h2>
        <SectionToggles value={s.quote.sections} onChange={(sections) => quote({ sections })} />
      </section>

      <section className="card">
        <h2>Szybkie pozycje</h2>
        <p className="muted small">Przyciski w ofercie, które dodają gotową linię z ceną.</p>
        <div className="quick-items">
          {items.map((item, i) => {
            const set = (next: Partial<typeof item>) =>
              quote({ items: items.map((x, n) => (n === i ? { ...x, ...next } : x)) });
            return (
              <div className="quick-item" key={i}>
                <input
                  aria-label="Nazwa pozycji"
                  value={item.name}
                  onChange={(e) => set({ name: e.target.value })}
                />
                <NumInput
                  aria-label="Cena"
                  value={item.unitPrice}
                  onValue={(unitPrice) => set({ unitPrice })}
                />
                <input
                  aria-label="Jednostka"
                  value={item.unit}
                  maxLength={12}
                  onChange={(e) => set({ unit: e.target.value })}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Usuń ${item.name || 'pozycję'}`}
                  onClick={() => quote({ items: items.filter((_, n) => n !== i) })}
                >
                  <Trash2 {...ICON} aria-hidden />
                </button>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="btn"
          disabled={items.length >= 20}
          onClick={() => quote({ items: [...items, { name: '', unit: 'szt.', unitPrice: 0 }] })}
        >
          <Plus {...ICON} aria-hidden />
          Dodaj
        </button>
      </section>

      <div className="save-bar">
        <button type="submit" className="btn btn--primary" disabled={state === 'saving'}>
          Zapisz
        </button>
        {state === 'saved' && (
          <span className="saved" role="status">
            Zapisano
          </span>
        )}
        {state === 'error' && (
          <span className="error" role="alert">
            Nie udało się zapisać. {issues.join(', ')}
          </span>
        )}
      </div>
    </form>
  );
}
