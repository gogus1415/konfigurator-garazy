import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import type { QuoteStatus } from '@garage/shared';
import { QuoteBadge } from '../components/StatusBadge';
import { api, type QuoteListResult } from '../lib/api';
import { formatAmount, formatDate } from '../lib/format';
import { navigate } from '../lib/router';

const ICON = { size: 20, strokeWidth: 1.75 } as const;
const TABS: [QuoteStatus | '', string][] = [
  ['', 'Wszystkie'],
  ['draft', 'Szkice'],
  ['ready', 'Gotowe do wysłania'],
  ['sent', 'Wysłane'],
  ['ordered', 'Zamówienia'],
  ['rejected', 'Odrzucone'],
];

export function QuoteList({ query }: { query: URLSearchParams }) {
  const [data, setData] = useState<QuoteListResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(query.get('q') ?? '');
  const status = query.get('status') ?? '';
  const page = Number(query.get('page') ?? '1') || 1;
  const qs = query.toString();

  useEffect(() => {
    let alive = true;
    api<QuoteListResult>(`/quotes?${qs}`)
      .then((d) => alive && setData(d))
      .catch(() => alive && setError('Nie udało się wczytać ofert.'));
    return () => {
      alive = false;
    };
  }, [qs]);

  useEffect(() => {
    if (search === (query.get('q') ?? '')) return;
    const id = setTimeout(() => update({ q: search || null, page: null }), 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(query);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    navigate('/quotes', next, true);
  }

  const create = async () => {
    setError(null);
    try {
      const { id } = await api<{ id: string }>('/quotes', { method: 'POST', json: {} });
      navigate(`/quotes/${id}`);
    } catch {
      setError('Nie udało się utworzyć oferty.');
    }
  };

  const counts = data?.counts ?? {};
  const all = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="list">
      <div className="list__head">
        <h1>Oferty i zamówienia</h1>
        <button type="button" className="btn btn--primary" onClick={() => void create()}>
          <Plus {...ICON} aria-hidden />
          Nowa oferta
        </button>
      </div>
      <div className="filters">
        <div className="segmented" role="tablist" aria-label="Status">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={status === id}
              onClick={() => update({ status: id || null, page: null })}
            >
              {label} <span className="count">{id ? (counts[id] ?? 0) : all}</span>
            </button>
          ))}
        </div>
        <label className="search">
          <Search {...ICON} aria-hidden />
          <span className="visually-hidden">Szukaj</span>
          <input
            type="search"
            placeholder="Szukaj: klient, numer"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {data && data.items.length === 0 && (
        <div className="empty">
          <p>
            {all === 0
              ? 'Nie ma jeszcze żadnej oferty. Utwórz ją przyciskiem „Nowa oferta” albo z zapytania klienta.'
              : 'Brak ofert dla wybranych filtrów.'}
          </p>
        </div>
      )}
      {data && data.items.length > 0 && (
        <table className="table table--quotes" data-testid="quote-table">
          <thead>
            <tr>
              <th>Numer</th>
              <th>Data</th>
              <th>Klient</th>
              <th>Kwota</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((q) => (
              <tr key={q.id} onClick={() => navigate(`/quotes/${q.id}`)}>
                <td className="num">
                  <a href={`#/quotes/${q.id}`} onClick={(e) => e.stopPropagation()}>
                    {q.status === 'ordered' ? q.orderNumber : q.number}
                  </a>
                </td>
                <td className="num">{formatDate(q.createdAt)}</td>
                <td>{q.name || <span className="muted">bez nazwy</span>}</td>
                <td className="num">{formatAmount(q.gross, data.currency)}</td>
                <td>
                  <QuoteBadge status={q.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pages > 1 && (
        <nav className="pager" aria-label="Strony">
          <button
            type="button"
            className="icon-btn"
            disabled={page <= 1}
            onClick={() => update({ page: String(page - 1) })}
            aria-label="Poprzednia strona"
          >
            <ChevronLeft {...ICON} aria-hidden />
          </button>
          <span className="num">
            {page} / {pages}
          </span>
          <button
            type="button"
            className="icon-btn"
            disabled={page >= pages}
            onClick={() => update({ page: String(page + 1) })}
            aria-label="Następna strona"
          >
            <ChevronRight {...ICON} aria-hidden />
          </button>
        </nav>
      )}
    </div>
  );
}
