import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { navigate } from '../lib/router';

/** Shown above the panel for the shared demo login. */
export function DemoNotice({ tenant }: { tenant: string }) {
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);

  const find = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const r = await api<{ id: string }>('/demo/own-inquiry', {
        method: 'POST',
        json: { number, email },
      });
      setOpen(false);
      navigate(`/inquiries/${r.id}`);
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setError(
        status === 404 || status === 400
          ? 'Nie ma zapytania o tym numerze i adresie e-mail.'
          : status === 429
            ? 'Zbyt wiele prób. Spróbuj ponownie za kilka minut.'
            : 'Nie udało się połączyć z serwerem.',
      );
    }
  };

  return (
    <aside className="demo-notice" aria-label="Konto demo">
      <div className="demo-notice__in">
        <p>
          Konto demo z przykładowymi zapytaniami.{' '}
          <a href={`/?tenant=${encodeURIComponent(tenant)}`} target="_blank" rel="noreferrer">
            Wyślij własne z konfiguratora
          </a>
          , a pojawi się na liście. Zobaczysz je tu tylko Ty, a Twoje zmiany znikną po wylogowaniu.
        </p>
        <a className="link-btn demo-notice__link" href="/dla-firm#kontakt">
          Umów rozmowę o konfiguratorze dla firmy
        </a>
        <button
          type="button"
          className="link-btn"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Zapytanie wysłane z innego urządzenia
        </button>
        {open && (
          <form className="inline-form" onSubmit={(e) => void find(e)}>
            <div className="field">
              <label htmlFor="own-number">Numer zapytania</label>
              <input
                id="own-number"
                required
                value={number}
                onChange={(e) => setNumber(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="own-email">E-mail podany w zapytaniu</label>
              <input
                id="own-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <button type="submit" className="btn">
              Pokaż
            </button>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </form>
        )}
      </div>
    </aside>
  );
}
