import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';

export function Login({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (resetMode) {
        await api('/auth/reset-request', { method: 'POST', json: { email } });
        setResetSent(true);
      } else {
        await api('/auth/login', { method: 'POST', json: { email, password } });
        onLoggedIn();
      }
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Nieprawidłowy e-mail lub hasło.'
          : err instanceof ApiError && err.status === 429
            ? 'Zbyt wiele prób. Spróbuj ponownie za kilka minut.'
            : 'Nie udało się połączyć z serwerem.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth">
      <form className="auth__box" onSubmit={(e) => void submit(e)} noValidate>
        <h1>{resetMode ? 'Reset hasła' : 'Panel producenta'}</h1>
        {resetSent ? (
          <p className="muted" role="status">
            Jeśli konto o tym adresie istnieje, wysłaliśmy link do ustawienia nowego hasła. Link
            jest ważny 60 minut.
          </p>
        ) : (
          <>
            <div className="field">
              <label htmlFor="email">E-mail</label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            {!resetMode && (
              <div className="field">
                <label htmlFor="password">Hasło</label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
              {resetMode ? 'Wyślij link' : 'Zaloguj się'}
            </button>
          </>
        )}
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setResetMode(!resetMode);
            setResetSent(false);
            setError(null);
          }}
        >
          {resetMode ? 'Wróć do logowania' : 'Nie pamiętam hasła'}
        </button>
      </form>
    </main>
  );
}
