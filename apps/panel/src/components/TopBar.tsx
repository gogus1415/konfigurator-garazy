import { useState } from 'react';
import { LogOut, Moon, Sun } from 'lucide-react';
import { api, type Me } from '../lib/api';
import { currentTheme, setTheme, type ThemeMode } from '../lib/theme';

const ICON = { size: 20, strokeWidth: 1.75 } as const;

export function TopBar({
  me,
  tenant,
  onTenant,
  onLogout,
}: {
  me: Me;
  tenant: string | null;
  onTenant: (slug: string) => void;
  onLogout: () => void;
}) {
  const [mode, setMode] = useState<ThemeMode>(currentTheme);
  const toggle = () => {
    const next = mode === 'dark' ? 'light' : 'dark';
    setTheme(next);
    setMode(next);
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    onLogout();
  };
  return (
    <header className="topbar">
      <a className="topbar__brand" href="#/">
        <span>Panel</span>
        {me.tenant && <span className="topbar__tenant">{me.tenant.name}</span>}
      </a>
      {me.user.role === 'admin' && (
        <a className="topbar__link" href="#/admin">
          Producenci
        </a>
      )}
      {me.user.role === 'admin' && (
        <label className="topbar__select">
          <span className="visually-hidden">Producent</span>
          <select value={tenant ?? ''} onChange={(e) => onTenant(e.target.value)}>
            {me.tenants.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="topbar__actions">
        <span className="topbar__user">{me.user.name || me.user.email}</span>
        <button
          type="button"
          className="icon-btn"
          onClick={toggle}
          aria-label={mode === 'dark' ? 'Tryb jasny' : 'Tryb ciemny'}
          title={mode === 'dark' ? 'Tryb jasny' : 'Tryb ciemny'}
        >
          {mode === 'dark' ? <Sun {...ICON} aria-hidden /> : <Moon {...ICON} aria-hidden />}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void logout()}
          aria-label="Wyloguj"
          title="Wyloguj"
        >
          <LogOut {...ICON} aria-hidden />
        </button>
      </div>
    </header>
  );
}
