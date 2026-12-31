import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Phone, Trash2 } from 'lucide-react';
import {
  DAY_PART_LABEL,
  MEETING_LABEL,
  type DayPart,
  type MeetingKind,
  type SiteSettings,
} from '@garage/shared';
import { api, ApiError } from '../lib/api';
import { formatDate } from '../lib/format';

const ICON = { size: 20, strokeWidth: 1.75 } as const;

interface Lead {
  id: string;
  name: string;
  company: string;
  phone: string;
  kind: MeetingKind;
  day: string | null;
  part: DayPart;
  message: string;
  email: string;
  consent: string | null;
  emailConsent: string | null;
  doneAt: string | null;
  createdAt: string;
}

function when(l: Lead): string {
  const part = DAY_PART_LABEL[l.part];
  if (!l.day) return `dowolny dzień, ${part}`;
  const day = new Date(`${l.day}T12:00:00`).toLocaleDateString('pl-PL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return `${day}, ${part}`;
}

/** Platform owner: companies that asked for a call, and settings of the page they came from. */
export function Leads() {
  const [items, setItems] = useState<Lead[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    api<{ items: Lead[] }>('/admin/leads').then(
      (r) => {
        setItems(r.items);
        setError(false);
      },
      () => setError(true),
    );
    window.dispatchEvent(new Event('panel:leads'));
  }, []);
  useEffect(load, [load]);

  const change = (l: Lead, init: RequestInit & { json?: unknown }) =>
    api(`/admin/leads/${l.id}`, init).then(load, () => setError(true));

  return (
    <div className="list">
      <div className="list__head">
        <h1>Zgłoszenia od firm</h1>
        <a className="btn" href="/dla-firm" target="_blank" rel="noreferrer">
          Otwórz stronę dla firm
        </a>
      </div>
      {error && (
        <p className="error" role="alert">
          Nie udało się połączyć z serwerem. Odśwież stronę.
        </p>
      )}
      {items?.length === 0 && (
        <p className="card muted">
          Nie ma jeszcze zgłoszeń. Pojawią się tu, gdy firma wypełni formularz na stronie dla firm.
        </p>
      )}
      {!!items?.length && (
        <ul className="leads card" data-testid="leads">
          {items.map((l) => (
            <li key={l.id} className={l.doneAt ? 'lead lead--done' : 'lead'}>
              <div className="lead__who">
                <strong>{l.company || l.name}</strong>
                {l.company && <span className="muted">{l.name}</span>}
                <span className="muted small num">{formatDate(l.createdAt)}</span>
              </div>
              <div className="lead__what">
                <span>{MEETING_LABEL[l.kind]}</span>
                <span className="muted">{when(l)}</span>
                {l.email && <a href={`mailto:${l.email}`}>{l.email}</a>}
                {l.message && <p className="lead__msg">{l.message}</p>}
                {l.consent && (
                  <span className="muted small" title={l.consent}>
                    Zgoda na późniejsze telefony z ofertą
                  </span>
                )}
                {l.emailConsent && (
                  <span className="muted small" title={l.emailConsent}>
                    Zgoda na ofertę e-mailem z {formatDate(l.createdAt)}
                  </span>
                )}
              </div>
              <div className="lead__actions">
                <a className="btn num" href={`tel:${l.phone.replace(/[^+\d]/g, '')}`}>
                  <Phone {...ICON} aria-hidden />
                  {l.phone}
                </a>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void change(l, { method: 'PATCH', json: { done: !l.doneAt } })}
                >
                  {l.doneAt ? 'Przywróć' : 'Załatwione'}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Usuń zgłoszenie: ${l.company || l.name}`}
                  title="Usuń"
                  onClick={() => {
                    if (window.confirm('Usunąć to zgłoszenie na stałe?'))
                      void change(l, { method: 'DELETE' });
                  }}
                >
                  <Trash2 {...ICON} aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <SiteForm />
      <FilmForm />
    </div>
  );
}

const FILM_MAX_MB = 18;

function FilmForm() {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void api<{ url: string | null }>('/admin/site/film').then(
      (r) => setUrl(r.url),
      () => {},
    );
  }, []);

  const send = async (init: RequestInit) => {
    setBusy(true);
    setError('');
    try {
      setUrl((await api<{ url: string | null }>('/admin/site/film', init)).url);
    } catch {
      setError('Nie udało się zapisać filmu. Sprawdź, czy to plik MP4, i spróbuj ponownie.');
    } finally {
      setBusy(false);
    }
  };
  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > FILM_MAX_MB * 1024 * 1024)
      return setError(`Film ma ponad ${FILM_MAX_MB} MB. Skróć go albo zmniejsz.`);
    void send({ method: 'PUT', body: file, headers: { 'content-type': 'video/mp4' } });
  };

  return (
    <section className="card admin-form admin-new" aria-labelledby="film-h">
      <h2 id="film-h">Film o AR na stronie dla firm</h2>
      <p className="muted">
        {url
          ? 'Film jest na stronie. Nowy plik go zastąpi.'
          : 'Teraz jest tam obrazek. Film go zastąpi, gdy go tu dodasz.'}
      </p>
      {url && <video className="film" src={url} controls muted playsInline preload="metadata" />}
      <div className="field">
        <label htmlFor="film-file">Plik MP4, do {FILM_MAX_MB} MB</label>
        <input
          id="film-file"
          type="file"
          accept="video/mp4"
          disabled={busy}
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {busy && <p role="status">Zapisuję film…</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {url && (
        <div className="form-actions">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              if (window.confirm('Usunąć film ze strony?')) void send({ method: 'DELETE' });
            }}
          >
            Usuń film
          </button>
        </div>
      )}
    </section>
  );
}

const toAmount = (v: string) => (v.trim() === '' ? null : Math.round(Number(v)));

function SiteForm() {
  const [s, setS] = useState<SiteSettings | null>(null);
  const [state, setState] = useState<'idle' | 'saved' | string>('idle');
  useEffect(() => {
    void api<SiteSettings>('/admin/site').then(setS, () => {});
  }, []);
  if (!s) return null;

  const set = (patch: Partial<SiteSettings>) => {
    setS({ ...s, ...patch });
    setState('idle');
  };
  const price = (patch: Partial<SiteSettings['pricing']>) =>
    set({ pricing: { ...s.pricing, ...patch } });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (s.pricing.visible && s.pricing.monthly === null)
      return setState('Wpisz cenę miesięczną albo wyłącz pokazywanie cen.');
    try {
      setS(await api<SiteSettings>('/admin/site', { method: 'PUT', json: s }));
      setState('saved');
    } catch (err) {
      setState(
        err instanceof ApiError && err.issues.some((i) => i.startsWith('phone'))
          ? 'Telefon może zawierać tylko cyfry, spacje, +, - i nawiasy.'
          : 'Nie udało się zapisać. Sprawdź wpisane wartości i spróbuj ponownie.',
      );
    }
  };

  return (
    <form className="card admin-form admin-new" onSubmit={(e) => void save(e)}>
      <h2>Strona dla firm</h2>
      <div className="form-row">
        <div className="field">
          <label htmlFor="s-phone">Telefon (pusty ukrywa przycisk „Zadzwoń”)</label>
          <input
            id="s-phone"
            type="tel"
            value={s.phone}
            onChange={(e) => set({ phone: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="s-hours">Godziny, np. pn.–pt. 8–16</label>
          <input
            id="s-hours"
            maxLength={60}
            value={s.hours}
            onChange={(e) => set({ hours: e.target.value })}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="s-company">Twoja firma (administrator danych z formularza)</label>
        <input
          id="s-company"
          maxLength={300}
          value={s.company}
          onChange={(e) => set({ company: e.target.value })}
        />
      </div>
      <h2>Ceny</h2>
      <label className="check check--inline">
        <input
          type="checkbox"
          checked={s.pricing.visible}
          onChange={(e) => price({ visible: e.target.checked })}
        />
        Pokazuj ceny na stronie
      </label>
      <label className="check check--inline">
        <input
          type="checkbox"
          checked={s.pricing.monthlyFrom}
          onChange={(e) => price({ monthlyFrom: e.target.checked })}
        />
        „od” przed ceną miesięczną
      </label>
      <label className="check check--inline">
        <input
          type="checkbox"
          checked={s.pricing.net}
          onChange={(e) => price({ net: e.target.checked })}
        />
        ceny netto
      </label>
      <div className="form-row">
        <div className="field">
          <label htmlFor="s-setup">Uruchomienie (zł)</label>
          <input
            id="s-setup"
            type="number"
            min={0}
            value={s.pricing.setup ?? ''}
            onChange={(e) => price({ setup: toAmount(e.target.value) })}
          />
        </div>
        <div className="field">
          <label htmlFor="s-monthly">Miesięcznie (zł)</label>
          <input
            id="s-monthly"
            type="number"
            min={0}
            value={s.pricing.monthly ?? ''}
            onChange={(e) => price({ monthly: toAmount(e.target.value) })}
          />
        </div>
        <div className="field">
          <label htmlFor="s-free">Darmowe miesiące na start</label>
          <input
            id="s-free"
            type="number"
            min={0}
            max={12}
            value={s.pricing.freeMonths}
            onChange={(e) => price({ freeMonths: toAmount(e.target.value) ?? 0 })}
          />
        </div>
        <div className="field">
          <label htmlFor="s-free-for">Tylko dla pierwszych firm (puste = dla wszystkich)</label>
          <input
            id="s-free-for"
            type="number"
            min={2}
            value={s.pricing.freeFor ?? ''}
            onChange={(e) => price({ freeFor: toAmount(e.target.value) })}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="s-note">Dopisek pod cenami, np. bez umowy na rok</label>
        <input
          id="s-note"
          maxLength={300}
          value={s.pricing.note}
          onChange={(e) => price({ note: e.target.value })}
        />
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn--primary">
          Zapisz
        </button>
        {state === 'saved' && (
          <span className="saved" role="status">
            Zapisano
          </span>
        )}
        {state !== 'saved' && state !== 'idle' && (
          <span className="error" role="alert">
            {state}
          </span>
        )}
      </div>
    </form>
  );
}
