import type { Stats } from '../lib/api';
import { bucketLabel, bucketName, countAxis } from '../lib/chart';

const SERIES = [
  ['inquiries', 'Zapytania'],
  ['quotes', 'Oferty'],
  ['orders', 'Zamówienia'],
] as const;

/** Inquiries, offers and orders side by side for each week or month. */
export function CountChart({ stats }: { stats: Stats }) {
  const { buckets, unit } = stats;
  const max = Math.max(0, ...buckets.flatMap((b) => SERIES.map(([key]) => b[key])));
  const { top, ticks } = countAxis(max);

  return (
    <section className="card chart" aria-labelledby="chart-title">
      <div className="chart__head">
        <h2 id="chart-title">
          Zapytania, oferty i zamówienia{' '}
          {unit === 'week' ? 'tydzień po tygodniu' : 'miesiąc po miesiącu'}
        </h2>
        <ul className="legend">
          {SERIES.map(([key, label]) => (
            <li key={key}>
              <span className={`swatch swatch--${key}`} aria-hidden />
              {label}
            </li>
          ))}
        </ul>
      </div>
      {max === 0 && <p className="chart__empty">W tym okresie nic jeszcze nie przyszło.</p>}
      <div className="plot" data-testid="chart">
        <div aria-hidden>
          {ticks.map((v) => (
            <div key={v} className="plot__line" style={{ bottom: `${(v / top) * 100}%` }}>
              <span className="num">{v}</span>
            </div>
          ))}
        </div>
        <div className={`plot__groups${buckets.length > 6 ? ' plot__groups--dense' : ''}`}>
          {buckets.map((b, i) => (
            <div
              key={b.start}
              className="group"
              role="img"
              tabIndex={0}
              aria-label={`${bucketName(b.start, unit)}: ${SERIES.map(([key, label]) => `${label.toLowerCase()} ${b[key]}`).join(', ')}`}
            >
              {SERIES.map(([key]) => (
                <span
                  key={key}
                  className={`bar bar--${key}`}
                  style={{ height: `${(b[key] / top) * 100}%` }}
                />
              ))}
              <span className="group__label num">{bucketLabel(b.start, unit)}</span>
              <div className={`tip tip--${i < buckets.length / 2 ? 'start' : 'end'}`}>
                {bucketName(b.start, unit)}
                {SERIES.map(([key, label]) => (
                  <div key={key}>
                    <i className={`swatch--${key}`} />
                    <strong className="num">{b[key]}</strong>
                    {label}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <details>
        <summary>Pokaż w tabeli</summary>
        <table className="chart-table num">
          <thead>
            <tr>
              <th scope="col">{unit === 'week' ? 'Tydzień' : 'Miesiąc'}</th>
              {SERIES.map(([key, label]) => (
                <th key={key} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {buckets.toReversed().map((b) => (
              <tr key={b.start}>
                <th scope="row">{bucketName(b.start, unit)}</th>
                {SERIES.map(([key]) => (
                  <td key={key}>{b[key]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
