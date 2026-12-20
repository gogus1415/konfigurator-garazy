import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { navigate } from '../lib/router';

export function Reset({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 12) return setError('Hasło musi mieć co najmniej 12 znaków.');
    if (password !== repeat) return setError('Hasła nie są takie same.');
    try {
      await api('/auth/reset', { method: 'POST', json: { token, password } });
      setDone(true);
    } catch {
      setError('Link wygasł albo został już użyty. Poproś o nowy.');
    }
  };

  return (
    <main className="auth">
      <form className="auth__box" onSubmit={(e) => void submit(e)} noValidate>
        <h1>Nowe hasło</h1>
        {done ? (
          <>
            <p role="status">Hasło zostało zmienione. Zaloguj się nowym hasłem.</p>
            <button
              type="button"
              className="btn btn--primary btn--block"
              onClick={() => navigate('/')}
            >
              Przejdź do logowania
            </button>
          </>
        ) : (
          <>
            <div className="field">
              <label htmlFor="pw">Nowe hasło (min. 12 znaków)</label>
              <input
                id="pw"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pw2">Powtórz hasło</label>
              <input
                id="pw2"
                type="password"
                autoComplete="new-password"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
              />
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn--primary btn--block">
              Ustaw hasło
            </button>
          </>
        )}
      </form>
    </main>
  );
}
