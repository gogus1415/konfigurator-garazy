import type { InquiryStatus, QuoteStatus } from '@garage/shared';
import { QUOTE_STATUS_LABEL, STATUS_LABEL } from '../lib/format';

export function StatusBadge({ status }: { status: InquiryStatus }) {
  return (
    <span className={`badge badge--${status}`}>
      <span className="badge__dot" aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function QuoteBadge({ status }: { status: QuoteStatus }) {
  return (
    <span className={`badge badge--q-${status}`}>
      <span className="badge__dot" aria-hidden />
      {QUOTE_STATUS_LABEL[status]}
    </span>
  );
}
