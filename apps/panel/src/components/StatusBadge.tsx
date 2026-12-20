import type { InquiryStatus } from '@garage/shared';
import { STATUS_LABEL } from '../lib/format';

export function StatusBadge({ status }: { status: InquiryStatus }) {
  return (
    <span className={`badge badge--${status}`}>
      <span className="badge__dot" aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}
