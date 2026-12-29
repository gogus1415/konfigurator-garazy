import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Pager } from '../components/Pager';
import { api, type CustomerListResult } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import { navigate } from '../lib/router';

export function CustomerList({ query }: { query: URLSearchParams }) {
  const [data, setData] = useState<CustomerListResult | null>(null);
  const [error, setError] = useState(false);
  const [search, setSearch] = useState(query.get('q') ?? '');
  const ordered = query.get('ordered') === '1';
  const page = Number(query.get('page') ?? '1') || 1;
  const qs = query.toString();

  useEffect(() => {
    let alive = true;
    api<CustomerListResult>(`/customers?${qs}`)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(false);
      })
      .catch(() => alive && setError(true));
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
    navigate('/customers', next, true);
  }

  const counts = data?.counts ?? { all: 0, ordered: 0 };

  return (
    <div className="list">
      <div className="list__head">
        <h1>Klienci</h1>
      </div>
      <div className="filters">
        <div className="segmented" role="tablist" aria-label="Klienci">
          <button
            type="button"
            role="tab"
            aria-selected={!ordered}
            onClick={() => update({ ordered: null, page: null })}
          >
            Wszyscy <span className="count">{counts.all}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={ordered}
            onClick={() => update({ ordered: '1', page: null })}
          >
            Z zamówieniami <span className="count">{counts.ordered}</span>
          </button>
        </div>
        <label className="search">
          <Search size={20} strokeWidth={1.75} aria-hidden />
          <span className="visually-hidden">Szukaj</span>
          <input
            type="search"
            placeholder="Szukaj: nazwisko, telefon, zamówienie"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          Nie udało się wczytać klientów. Odśwież stronę.
        </p>
      )}
      {data && data.items.length === 0 && (
        <div className="empty">
          <p>
            {counts.all === 0
              ? 'Nie ma jeszcze żadnych klientów. Dodają się sami z zapytań i ofert.'
              : 'Nie ma takiego klienta. Spróbuj samego nazwiska albo numeru telefonu.'}
          </p>
        </div>
      )}
      {data && data.items.length > 0 && (
        <table className="table table--customers" data-testid="customer-table">
          <thead>
            <tr>
              <th>Klient</th>
              <th>Adres</th>
              <th>Ostatnie zamówienie</th>
              <th className="table__right">Zamówienia</th>
              <th className="table__right">Wartość</th>
              <th className="table__right">Ostatni kontakt</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((c) => (
              <tr key={c.id} onClick={() => navigate(`/customers/${c.id}`)}>
                <td>
                  <a href={`#/customers/${c.id}`} onClick={(e) => e.stopPropagation()}>
                    {c.name || c.email || c.phone}
                  </a>
                  <div className="muted small num">{c.name ? c.phone || c.email : ''}</div>
                </td>
                <td>{c.address}</td>
                <td>
                  {c.lastOrder ? (
                    <>
                      <div>{c.lastOrder.description}</div>
                      <div className="muted small num">{c.lastOrder.number}</div>
                    </>
                  ) : (
                    <span className="muted">Brak zamówień</span>
                  )}
                </td>
                <td className={`num table__right${c.orders ? '' : ' is-zero'}`}>
                  <span className="table__label">Zamówienia:</span> {c.orders}
                </td>
                <td className="num table__right">
                  {c.orders > 0 && formatMoney(c.orderValue, data.currency)}
                </td>
                <td className="num table__right">{formatDate(c.lastAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pager
        page={page}
        pages={data ? Math.ceil(data.total / data.pageSize) : 1}
        onPage={(p) => update({ page: String(p) })}
      />
    </div>
  );
}
