import { Check } from 'lucide-react';
import type { QuoteStatus } from '@garage/shared';
import type { Quote, QuoteEvent } from '../lib/api';
import { formatAmount, formatDateTime, QUOTE_STATUS_LABEL } from '../lib/format';

const STEPS = ['draft', 'ready', 'sent', 'ordered'] as const satisfies readonly QuoteStatus[];

/** Where the offer is on its way to an order. Any step can be chosen, also an earlier one. */
export function QuoteSteps({
  quote,
  busy,
  onChange,
}: {
  quote: Quote;
  busy: boolean;
  onChange: (status: QuoteStatus) => void;
}) {
  const { status, events } = quote;
  const current = STEPS.findIndex((s) => s === status);
  /** Skipped steps must not look as if they happened. */
  const done = (i: number) => i < current && (i === 0 || events.some((e) => e.action === STEPS[i]));
  const ordered = status === 'ordered';
  const changedAfterSending = status === 'sent' && events.at(-1)?.action === 'edited';
  return (
    <section className="card steps-card">
      <h2>Status oferty</h2>
      <ol className="steps" data-testid="quote-steps">
        {STEPS.map((s, i) => (
          <li key={s} className={done(i) ? 'is-done' : undefined}>
            <button
              type="button"
              aria-current={i === current ? 'step' : undefined}
              disabled={busy || ordered}
              onClick={() => i !== current && onChange(s)}
            >
              <span className="steps__mark num" aria-hidden>
                {done(i) ? <Check size={16} strokeWidth={2} /> : i + 1}
              </span>
              {QUOTE_STATUS_LABEL[s]}
            </button>
          </li>
        ))}
      </ol>
      {changedAfterSending && (
        <p className="steps__note">
          Treść zmieniona po wysłaniu.
          <button type="button" className="btn" disabled={busy} onClick={() => onChange('sent')}>
            Oznacz jako wysłaną ponownie
          </button>
        </p>
      )}
      {status === 'rejected' && (
        <p className="steps__note">Klient odrzucił ofertę. Wybierz krok, żeby do niej wrócić.</p>
      )}
      {(status === 'ready' || status === 'sent') && (
        <button
          type="button"
          className="link-btn"
          disabled={busy}
          onClick={() => onChange('rejected')}
        >
          Klient odrzucił ofertę
        </button>
      )}
    </section>
  );
}

const describe = (action: QuoteEvent['action']) =>
  action === 'created'
    ? 'Utworzona'
    : action === 'edited'
      ? 'Zmieniona treść'
      : QUOTE_STATUS_LABEL[action];

export function QuoteHistory({ quote }: { quote: Quote }) {
  return (
    <section className="card">
      <h2>Historia</h2>
      <ol className="timeline" data-testid="quote-history">
        {[...quote.events].reverse().map((e) => (
          <li key={e.id}>
            <p className="history__row">
              <span>{describe(e.action)}</span>
              {e.gross !== null && (
                <span className="num">{formatAmount(e.gross, quote.currency)}</span>
              )}
            </p>
            <p className="muted small">
              {formatDateTime(e.createdAt)}
              {e.user ? ` · ${e.user}` : ''}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
