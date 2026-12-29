import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { INQUIRY_STATUSES, TODO_STATUSES, type InquiryStatus } from '@garage/shared';
import { api, csvUrl, type ListResult } from '../lib/api';
import { formatDate, formatMoney, formatNum, STATUS_LABEL } from '../lib/format';
import { navigate } from '../lib/router';
import { QuoteBadge, StatusBadge } from '../components/StatusBadge';

const ICON = { size: 20, strokeWidth: 1.75 } as const;

export function InquiryList({ query }: { query: URLSearchParams }) {
  const [data, setData] = useState<ListResult | null>(null);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState(query.get('q') ?? '');
  const status = (query.get('status') ?? '') as InquiryStatus | 'todo' | '';
  const page = Number(query.get('page') ?? '1') || 1;
  const from = query.get('from') ?? '';
  const to = query.get('to') ?? '';
  const qs = query.toString();

  useEffect(() => {
    let alive = true;
    const load = () => {
      setError(false);
      api<ListResult>(`/inquiries?${qs}`)
        .then((d) => alive && setData(d))
        .catch(() => alive && setError(true));
    };
    load();
    // Coming back to the tab shows inquiries sent in the meantime.
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [qs]);

  // Debounced search input → URL.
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
    navigate('/inquiries', next, true);
  }

  const totalAll = data ? Object.values(data.counts).reduce((s, n) => s + (n ?? 0), 0) : 0;
  const todo = TODO_STATUSES.reduce((s, x) => s + (data?.counts[x] ?? 0), 0);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const csvParams = new URLSearchParams(query);
  csvParams.delete('page');

  return (
    <div className="list">
      <div className="list__head">
        <h1>Zapytania</h1>
        <a className="btn" href={csvUrl(csvParams)} download>
          <Download {...ICON} aria-hidden />
          Eksport CSV
        </a>
      </div>

      <div className="filters">
        <div className="segmented" role="tablist" aria-label="Status">
          <button
            type="button"
            role="tab"
            aria-selected={status === ''}
            onClick={() => update({ status: null, page: null })}
          >
            Wszystkie <span className="count">{totalAll}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={status === 'todo'}
            onClick={() => update({ status: 'todo', page: null })}
          >
            Do zrobienia <span className="count">{todo}</span>
          </button>
          {INQUIRY_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={status === s}
              onClick={() => update({ status: s, page: null })}
            >
              {STATUS_LABEL[s]} <span className="count">{data?.counts[s] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="filters__row">
          <label className="search">
            <Search {...ICON} aria-hidden />
            <span className="visually-hidden">Szukaj</span>
            <input
              type="search"
              placeholder="Szukaj: klient, telefon, e-mail, kod, numer"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label className="date">
            <span>Od</span>
            <input
              type="date"
              value={from}
              onChange={(e) => update({ from: e.target.value || null, page: null })}
            />
          </label>
          <label className="date">
            <span>Do</span>
            <input
              type="date"
              value={to}
              onChange={(e) => update({ to: e.target.value || null, page: null })}
            />
          </label>
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          Nie udało się wczytać zapytań. Odśwież stronę.
        </p>
      )}

      {data && data.items.length === 0 && (
        <div className="empty">
          <p>
            {totalAll === 0
              ? 'Nie ma jeszcze żadnych zapytań.'
              : 'Brak zapytań dla wybranych filtrów.'}
          </p>
          {totalAll === 0 && (
            <p className="muted">
              Zapytania wysłane z konfiguratora pojawią się tutaj, a powiadomienie przyjdzie
              e-mailem.
            </p>
          )}
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <table className="table" data-testid="inquiry-table">
            <thead>
              <tr>
                <th>Numer</th>
                <th>Data</th>
                <th>Klient</th>
                <th>Wymiary</th>
                <th>Kod pocztowy</th>
                <th>Status</th>
                <th>Oferta</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.id} onClick={() => navigate(`/inquiries/${i.id}`)}>
                  <td>
                    <a
                      href={`#/inquiries/${i.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="num"
                    >
                      {i.number}
                    </a>
                  </td>
                  <td className="num">{formatDate(i.createdAt)}</td>
                  <td>
                    <div>{i.name}</div>
                    <div className="muted small num">{i.phone}</div>
                  </td>
                  <td className="num">
                    {formatNum(i.width)} × {formatNum(i.length)} m
                  </td>
                  <td className="num">{i.postalCode}</td>
                  <td>
                    <StatusBadge status={i.status} />
                  </td>
                  <td>
                    <span className="table__label">Oferta:</span>
                    {i.quote ? (
                      <>
                        <QuoteBadge status={i.quote.status} />
                        <div className="muted small num">
                          {formatMoney(i.quote.gross, data.currency)}
                          {i.quote.count > 1 && ` · ofert: ${i.quote.count}`}
                        </div>
                      </>
                    ) : (
                      <span className="muted">Brak</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
        </>
      )}
    </div>
  );
}
