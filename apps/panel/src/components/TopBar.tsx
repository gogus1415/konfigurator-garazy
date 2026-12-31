import { useEffect, useState } from 'react';
import { LogOut, Moon, Sun } from 'lucide-react';
import type { Theme } from '@garage/shared';
import { api, loadTenant, type Me } from '../lib/api';
import { currentTheme, setTheme, type ThemeMode } from '../lib/theme';

const ICON = { size: 20, strokeWidth: 1.75 } as const;

const NAV = [
  ['', 'Start'],
  ['inquiries', 'Zapytania'],
  ['quotes', 'Oferty'],
  ['customers', 'Klienci'],
  ['settings', 'Firma'],
  ['admin', 'Producenci'],
  ['leads', 'Zgłoszenia'],
] as const;
const ADMIN_ONLY: string[] = ['admin', 'leads'];

export function TopBar({
  me,
  tenant,
  section,
  onTenant,
  onLogout,
}: {
  me: Me;
  tenant: string | null;
  /** First part of the current address, e.g. "quotes". */
  section: string;
  onTenant: (slug: string) => void;
  onLogout: () => void;
}) {
  const [mode, setMode] = useState<ThemeMode>(currentTheme);
  const [brand, setBrand] = useState<Theme | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void loadTenant()
        .then((t) => alive && setBrand(t.theme))
        .catch(() => alive && setBrand(null));
    load();
    window.addEventListener('panel:brand', load);
    return () => {
      alive = false;
      window.removeEventListener('panel:brand', load);
    };
  }, [tenant]);
  const isAdmin = me.user.role === 'admin';
  const [openLeads, setOpenLeads] = useState(0);
  useEffect(() => {
    if (!isAdmin) return;
    const load = () =>
      void api<{ open: number }>('/admin/leads/count')
        .then((r) => setOpenLeads(r.open))
        .catch(() => {});
    load();
    window.addEventListener('panel:leads', load);
    return () => window.removeEventListener('panel:leads', load);
  }, [isAdmin, section]);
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
        {brand?.logo ? (
          <img className="topbar__logo" src={brand.logo.url} alt={brand.logo.alt || 'Panel'} />
        ) : (
          <>
            <span>Panel</span>
            {me.tenant && <span className="topbar__tenant">{me.tenant.name}</span>}
          </>
        )}
      </a>
      <nav className="topbar__nav" aria-label="Główna nawigacja">
        {NAV.filter(([id]) => !ADMIN_ONLY.includes(id) || me.user.role === 'admin').map(
          ([id, label]) => (
            <a key={id} href={`#/${id}`} aria-current={section === id ? 'page' : undefined}>
              {label}
              {id === 'leads' && openLeads > 0 && (
                <span className="topbar__count num" aria-label={`do załatwienia: ${openLeads}`}>
                  {openLeads}
                </span>
              )}
            </a>
          ),
        )}
      </nav>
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
