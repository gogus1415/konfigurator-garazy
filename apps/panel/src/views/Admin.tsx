import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { FONT_CHOICES, type Theme } from '@garage/shared';
import { api, ApiError } from '../lib/api';
import { formatDate } from '../lib/format';
import { navigate } from '../lib/router';

const ICON = { size: 20, strokeWidth: 1.75 } as const;

interface TenantRow {
  slug: string;
  name: string;
  active: boolean;
  createdAt: string;
  inquiries: number;
}

interface Settings {
  name: string;
  theme: Theme;
  defaults: unknown;
  allowedOrigins: string[];
  notifyEmails: string[];
  inquiryPrefix: string;
  retentionMonths: number;
  active: boolean;
}

interface TenantDetail {
  slug: string;
  settings: Settings;
  catalog: unknown;
  priceList: unknown;
  users: {
    id: string;
    email: string;
    name: string;
    role: 'producer' | 'demo';
    createdAt: string;
  }[];
}

/** Error body of a failed admin request → list of readable lines. */
async function issuesOf(err: unknown): Promise<string[]> {
  if (err instanceof ApiError && err.issues?.length) return err.issues;
  if (err instanceof ApiError && err.status === 409) return ['Taki wpis już istnieje.'];
  return ['Nie udało się zapisać. Sprawdź połączenie i spróbuj ponownie.'];
}

const FIELD_LABEL: Record<string, string> = {
  name: 'Nazwa',
  inquiryPrefix: 'Prefiks numerów',
  retentionMonths: 'Przechowywanie zapytań',
  allowedOrigins: 'Domeny',
  notifyEmails: 'E-maile do powiadomień',
  theme: 'Wygląd',
  defaults: 'Domyślna konfiguracja',
};

/** "allowedOrigins.0: msg" → "Domeny, pozycja 1: msg" for the settings form. */
function friendly(issue: string): string {
  const m = /^([a-zA-Z]+)(?:\.(\d+))?(?:\.([\w.]+))?: (.*)$/.exec(issue);
  if (!m || !FIELD_LABEL[m[1]!]) return issue;
  const parts = [FIELD_LABEL[m[1]!]];
  if (m[2] !== undefined) parts.push(`pozycja ${Number(m[2]) + 1}`);
  if (m[3]) parts.push(m[3]);
  return `${parts.join(', ')}: ${m[4]}`;
}

function Issues({ list }: { list: string[] }) {
  if (!list.length) return null;
  return (
    <ul className="issues" role="alert">
      {list.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </ul>
  );
}

export function AdminTenants() {
  const [rows, setRows] = useState<TenantRow[] | null>(null);
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  const load = useCallback(() => {
    void api<{ items: TenantRow[] }>('/admin/tenants').then((r) => setRows(r.items));
  }, []);
  useEffect(load, [load]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setErrors([]);
    try {
      await api('/admin/tenants', { method: 'POST', json: { slug, name } });
      navigate(`/admin/${slug}`);
    } catch (err) {
      setErrors(await issuesOf(err));
    }
  };

  return (
    <div className="list">
      <div className="list__head">
        <h1>Producenci</h1>
      </div>
      {rows && (
        <table className="table table--plain">
          <thead>
            <tr>
              <th>Nazwa</th>
              <th>Adres (slug)</th>
              <th>Zapytania</th>
              <th>Od</th>
              <th>Stan</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.slug} onClick={() => navigate(`/admin/${r.slug}`)}>
                <td>
                  <a href={`#/admin/${r.slug}`} onClick={(e) => e.stopPropagation()}>
                    {r.name}
                  </a>
                </td>
                <td className="num">{r.slug}</td>
                <td className="num">{r.inquiries}</td>
                <td className="num">{formatDate(r.createdAt)}</td>
                <td>{r.active ? 'aktywny' : 'wyłączony'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <section className="card admin-new">
        <h2>Nowy producent</h2>
        <p className="muted small">
          Startuje z katalogiem, cennikiem i wyglądem demo – po utworzeniu ustaw kolory, logo,
          katalog i dodaj konto.
        </p>
        <form className="inline-form" onSubmit={(e) => void create(e)}>
          <div className="field">
            <label htmlFor="new-name">Nazwa firmy</label>
            <input id="new-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="new-slug">Adres (np. blachy-nowak)</label>
            <input
              id="new-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              pattern="[a-z0-9][a-z0-9-]{1,39}"
            />
          </div>
          <button type="submit" className="btn btn--primary">
            <Plus {...ICON} aria-hidden />
            Utwórz
          </button>
        </form>
        <Issues list={errors} />
      </section>
    </div>
  );
}

const TABS = [
  ['settings', 'Ustawienia i wygląd'],
  ['catalog', 'Katalog'],
  ['prices', 'Cennik'],
  ['users', 'Konta'],
] as const;
type Tab = (typeof TABS)[number][0];

export function AdminTenant({ slug }: { slug: string }) {
  const [d, setD] = useState<TenantDetail | null>(null);
  const [tab, setTab] = useState<Tab>('settings');
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    try {
      setD(await api<TenantDetail>(`/admin/tenants/${slug}`));
    } catch {
      setMissing(true);
    }
  }, [slug]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="detail">
      <a className="back" href="#/admin">
        <ArrowLeft {...ICON} aria-hidden />
        Producenci
      </a>
      {missing && <p className="error">Nie ma takiego producenta.</p>}
      {d && (
        <>
          <div className="detail__head">
            <div>
              <h1>{d.settings.name}</h1>
              <p className="muted">
                Konfigurator: <span className="num">/?tenant={d.slug}</span>
              </p>
            </div>
          </div>
          <div className="segmented" role="tablist">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="admin-body">
            {tab === 'settings' && <SettingsForm slug={slug} initial={d.settings} onSaved={load} />}
            {tab === 'catalog' && (
              <JsonEditor
                key="catalog"
                value={d.catalog}
                help="Opcje konfiguratora: wymiary, dachy, blachy, kolory, bramy, dodatki, reguły i teksty. Sprawdzane schematem przed zapisem."
                save={(v) =>
                  api(`/admin/tenants/${slug}/catalog`, { method: 'PUT', json: { catalog: v } })
                }
                onSaved={load}
              />
            )}
            {tab === 'prices' && (
              <JsonEditor
                key="prices"
                value={d.priceList}
                help="Ceny za m², bramy i drzwi za sztukę, dodatki, narzut, transport. Nigdy nie trafia do przeglądarki klienta."
                save={(v) =>
                  api(`/admin/tenants/${slug}/prices`, { method: 'PUT', json: { priceList: v } })
                }
                onSaved={load}
              />
            )}
            {tab === 'users' && <Users slug={slug} users={d.users} onChanged={load} />}
          </div>
        </>
      )}
    </div>
  );
}

function Saved({ at }: { at: number | null }) {
  return at ? (
    <span className="saved" role="status">
      Zapisano
    </span>
  ) : null;
}

function Row({ children }: { children: ReactNode }) {
  return <div className="form-row">{children}</div>;
}

const COLOR_FIELDS: [keyof Theme, string][] = [
  ['accent', 'Akcent (przyciski)'],
  ['accentContrast', 'Tekst na akcencie'],
  ['background', 'Tło'],
  ['surface', 'Tło paneli'],
  ['text', 'Tekst'],
  ['textMuted', 'Tekst pomocniczy'],
  ['line', 'Linie'],
  ['sceneBackground', 'Tło sceny 3D'],
];

function SettingsForm({
  slug,
  initial,
  onSaved,
}: {
  slug: string;
  initial: Settings;
  onSaved: () => Promise<void>;
}) {
  const [s, setS] = useState(initial);
  const [origins, setOrigins] = useState(initial.allowedOrigins.join('\n'));
  const [emails, setEmails] = useState(initial.notifyEmails.join('\n'));
  const [defaults, setDefaults] = useState(JSON.stringify(initial.defaults, null, 2));
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState<number | null>(null);
  const theme = (k: keyof Theme, v: unknown) => setS({ ...s, theme: { ...s.theme, [k]: v } });
  const lines = (v: string) =>
    v
      .split(/[\n,]/)
      .map((x) => x.trim())
      .filter(Boolean);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErrors([]);
    setSaved(null);
    let parsedDefaults: unknown;
    try {
      parsedDefaults = JSON.parse(defaults);
    } catch {
      return setErrors(['Domyślna konfiguracja: niepoprawny JSON.']);
    }
    try {
      await api(`/admin/tenants/${slug}`, {
        method: 'PUT',
        json: {
          ...s,
          allowedOrigins: lines(origins),
          notifyEmails: lines(emails),
          defaults: parsedDefaults,
        },
      });
      setSaved(Date.now());
      await onSaved();
    } catch (err) {
      setErrors((await issuesOf(err)).map(friendly));
    }
  };

  return (
    <form className="card admin-form" onSubmit={(e) => void submit(e)}>
      <h2>Firma</h2>
      <Row>
        <div className="field">
          <label htmlFor="s-name">Nazwa</label>
          <input
            id="s-name"
            value={s.name}
            onChange={(e) => setS({ ...s, name: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="s-prefix">Prefiks numerów zapytań</label>
          <input
            id="s-prefix"
            value={s.inquiryPrefix}
            onChange={(e) => setS({ ...s, inquiryPrefix: e.target.value.toUpperCase() })}
          />
        </div>
        <div className="field">
          <label htmlFor="s-ret">Przechowywanie zapytań (mies.)</label>
          <input
            id="s-ret"
            type="number"
            min={1}
            max={120}
            value={s.retentionMonths}
            onChange={(e) => setS({ ...s, retentionMonths: Number(e.target.value) })}
          />
        </div>
      </Row>
      <label className="check">
        <input
          type="checkbox"
          checked={s.active}
          onChange={(e) => setS({ ...s, active: e.target.checked })}
        />
        Konfigurator aktywny
      </label>
      <Row>
        <div className="field">
          <label htmlFor="s-emails">E-maile do powiadomień (jeden w linii)</label>
          <textarea
            id="s-emails"
            rows={3}
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="s-origins">
            Domeny z osadzonym konfiguratorem (np. https://www.firma.pl)
          </label>
          <textarea
            id="s-origins"
            rows={3}
            value={origins}
            onChange={(e) => setOrigins(e.target.value)}
          />
        </div>
      </Row>

      <h2>Wygląd</h2>
      <Row>
        <div className="field">
          <label htmlFor="t-brand">Nazwa marki w konfiguratorze</label>
          <input
            id="t-brand"
            value={s.theme.brandName}
            onChange={(e) => theme('brandName', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="t-font">Krój pisma</label>
          <select
            id="t-font"
            value={s.theme.fontFamily}
            onChange={(e) => theme('fontFamily', e.target.value)}
          >
            {FONT_CHOICES.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="t-radius">Zaokrąglenie narożników (px)</label>
          <input
            id="t-radius"
            type="number"
            min={0}
            max={16}
            value={s.theme.radius}
            onChange={(e) => theme('radius', Number(e.target.value))}
          />
        </div>
      </Row>
      <div className="colors">
        {COLOR_FIELDS.map(([k, label]) => (
          <label key={k} className="color-field">
            <input
              type="color"
              value={String(s.theme[k])}
              onChange={(e) => theme(k, e.target.value.toUpperCase())}
            />
            <span>
              {label}
              <span className="muted small num"> {String(s.theme[k])}</span>
            </span>
          </label>
        ))}
      </div>
      <Row>
        <div className="field">
          <label htmlFor="t-logo">Logo (adres https:// lub data:image/svg+xml…)</label>
          <input
            id="t-logo"
            value={s.theme.logo?.url ?? ''}
            onChange={(e) =>
              theme(
                'logo',
                e.target.value
                  ? { url: e.target.value, alt: s.theme.logo?.alt ?? s.theme.brandName }
                  : null,
              )
            }
          />
        </div>
        <div className="field">
          <label htmlFor="t-logo-alt">Opis logo</label>
          <input
            id="t-logo-alt"
            value={s.theme.logo?.alt ?? ''}
            disabled={!s.theme.logo}
            onChange={(e) =>
              s.theme.logo && theme('logo', { ...s.theme.logo, alt: e.target.value })
            }
          />
        </div>
      </Row>
      <div className="field">
        <label htmlFor="t-css">Własny CSS (opcjonalnie)</label>
        <textarea
          id="t-css"
          rows={4}
          className="mono"
          value={s.theme.customCss}
          onChange={(e) => theme('customCss', e.target.value)}
        />
      </div>

      <details>
        <summary>Domyślna konfiguracja garażu (JSON)</summary>
        <textarea
          rows={14}
          className="mono"
          value={defaults}
          onChange={(e) => setDefaults(e.target.value)}
          aria-label="Domyślna konfiguracja (JSON)"
        />
      </details>

      <Issues list={errors} />
      <div className="form-actions">
        <button type="submit" className="btn btn--primary">
          Zapisz
        </button>
        <Saved at={saved} />
      </div>
    </form>
  );
}

function JsonEditor({
  value,
  help,
  save,
  onSaved,
}: {
  value: unknown;
  help: string;
  save: (v: unknown) => Promise<unknown>;
  onSaved: () => Promise<void>;
}) {
  const [text, setText] = useState(() => JSON.stringify(value, null, 2));
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState<number | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErrors([]);
    setSaved(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      return setErrors([`Niepoprawny JSON: ${(err as Error).message}`]);
    }
    try {
      await save(parsed);
      setSaved(Date.now());
      await onSaved();
    } catch (err) {
      setErrors(await issuesOf(err));
    }
  };
  return (
    <form className="card admin-form" onSubmit={(e) => void submit(e)}>
      <p className="muted small">{help}</p>
      <textarea
        className="mono json"
        rows={28}
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="JSON"
      />
      <Issues list={errors} />
      <div className="form-actions">
        <button type="submit" className="btn btn--primary">
          Sprawdź i zapisz
        </button>
        <Saved at={saved} />
      </div>
    </form>
  );
}

function Users({
  slug,
  users,
  onChanged,
}: {
  slug: string;
  users: TenantDetail['users'];
  onChanged: () => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [demo, setDemo] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setErrors([]);
    try {
      await api(`/admin/tenants/${slug}/users`, {
        method: 'POST',
        json: { email, name, password, demo },
      });
      setEmail('');
      setName('');
      setPassword('');
      setDemo(false);
      await onChanged();
    } catch (err) {
      setErrors(await issuesOf(err));
    }
  };
  const remove = async (id: string, mail: string) => {
    if (!window.confirm(`Usunąć konto ${mail}?`)) return;
    await api(`/admin/users/${id}`, { method: 'DELETE' });
    await onChanged();
  };

  return (
    <div className="card admin-form">
      <h2>Konta producenta</h2>
      {users.length === 0 ? (
        <p className="muted">Brak kont – dodaj pierwsze poniżej.</p>
      ) : (
        <ul className="users">
          {users.map((u) => (
            <li key={u.id}>
              <span>
                {u.name ? `${u.name} · ` : ''}
                {u.email}
                {u.role === 'demo' && <span className="muted"> · konto demo</span>}
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Usuń ${u.email}`}
                onClick={() => void remove(u.id, u.email)}
              >
                <Trash2 {...ICON} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="inline-form" onSubmit={(e) => void add(e)}>
        <div className="field">
          <label htmlFor="u-email">E-mail</label>
          <input
            id="u-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="u-name">Imię i nazwisko</label>
          <input id="u-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="u-pass">Hasło startowe (min. 12 znaków)</label>
          <input
            id="u-pass"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <label className="check">
          <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
          <span>Konto demo: tylko przykładowe zapytania, bez dostępu do prawdziwych</span>
        </label>
        <button type="submit" className="btn btn--primary">
          Dodaj konto
        </button>
      </form>
      <Issues list={errors} />
      <p className="muted small">
        Przekaż hasło startowe osobnym kanałem; producent może je zmienić przez „Nie pamiętam
        hasła”.
      </p>
    </div>
  );
}
