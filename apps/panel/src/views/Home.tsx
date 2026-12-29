import { useEffect, useState } from 'react';
import { INQUIRY_STATUSES, QUOTE_STATUSES } from '@garage/shared';
import { CountChart } from '../components/CountChart';
import { QuoteBadge, StatusBadge } from '../components/StatusBadge';
import { api, type Stats, type StatsRange, type StatsTotals } from '../lib/api';
import { formatMoney } from '../lib/format';
import { navigate } from '../lib/router';

/** Range, its name, and the name of the period it is compared with. */
const RANGES: [StatsRange, string, string][] = [
  ['4w', '4 tygodnie', 'poprzednie 4 tygodnie'],
  ['12w', '12 tygodni', 'poprzednie 12 tygodni'],
  ['12m', '12 miesięcy', 'poprzednie 12 miesięcy'],
];
const TILES: [keyof StatsTotals, string][] = [
  ['inquiries', 'Zapytania'],
  ['quotes', 'Oferty'],
  ['orders', 'Zamówienia'],
  ['orderValue', 'Wartość zamówień'],
];

export function Home({ query }: { query: URLSearchParams }) {
  const range = RANGES.find(([id]) => id === query.get('range'))?.[0] ?? '12w';
  const [loaded, setLoaded] = useState<{ range: StatsRange; stats: Stats } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      void api<Stats>(`/stats?range=${range}`)
        .then((stats) => {
          if (!alive) return;
          setLoaded({ range, stats });
          setError(false);
        })
        .catch(() => alive && setError(true));
    load();
    // Coming back to the tab shows what arrived in the meantime.
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [range]);

  const stats = loaded?.stats;
  const before = RANGES.find(([id]) => id === loaded?.range)?.[2];
  const show = (key: keyof StatsTotals, v: number) =>
    key === 'orderValue' ? formatMoney(v, stats!.currency) : v;

  return (
    <div className="home" aria-busy={loaded?.range !== range && !error}>
      <div className="list__head">
        <h1>Start</h1>
      </div>
      <div className="segmented" role="group" aria-label="Okres">
        {RANGES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={range === id}
            onClick={() => navigate('/', new URLSearchParams({ range: id }), true)}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p className="error" role="alert">
          Nie udało się wczytać danych. Odśwież stronę.
        </p>
      )}
      {stats && (
        <>
          <div className="home__data">
            <dl className="tiles" data-testid="tiles">
              {TILES.map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd className="tiles__value">{show(key, stats.totals[key])}</dd>
                  <dd className="muted small">
                    {before}: {show(key, stats.previous[key])}
                  </dd>
                </div>
              ))}
            </dl>
            <CountChart stats={stats} />
          </div>
          <div className="home__now">
            <section className="card">
              <h2>Wszystkie zapytania według statusu</h2>
              <ul className="status-links">
                {INQUIRY_STATUSES.map((s) => (
                  <li key={s}>
                    <a href={`#/inquiries?status=${s}`}>
                      <StatusBadge status={s} />
                      <strong className="num">{stats.inquiryCounts[s] ?? 0}</strong>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
            <section className="card">
              <h2>Wszystkie oferty według statusu</h2>
              <ul className="status-links">
                {QUOTE_STATUSES.map((s) => (
                  <li key={s}>
                    <a href={`#/quotes?status=${s}`}>
                      <QuoteBadge status={s} />
                      <strong className="num">{stats.quoteCounts[s] ?? 0}</strong>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
