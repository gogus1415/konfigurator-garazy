import { Phone } from 'lucide-react';
import { useTenant } from '../state/store';
import { useT } from '../lib/i18n';
import { postToParent } from '../lib/embed';
import { ICON } from './controls';

/** Something a phone can dial: digits with an optional leading plus. */
const dial = (phone: string) => `tel:${phone.replace(/[^+0-9]/g, '')}`;

/** Call button in the panel header. Shown only when the producer entered a number. */
export function CallButton() {
  const { phone, hours } = useTenant().contact;
  const { t } = useT();
  if (!phone) return null;
  return (
    <a
      className="call"
      href={dial(phone)}
      aria-label={t('contact.callLabel', { phone })}
      title={hours || undefined}
      onClick={() => postToParent('call_clicked')}
      data-testid="call"
    >
      <Phone {...ICON} aria-hidden />
      <span className="call__number num">{phone}</span>
      <span className="call__short">{t('contact.call')}</span>
    </a>
  );
}

/** One line with the number and opening hours (summary, thank-you screen). */
export function CallNote() {
  const { phone, hours } = useTenant().contact;
  const { t } = useT();
  if (!phone) return null;
  return (
    <div className="notice" data-testid="call-note">
      <Phone {...ICON} aria-hidden />
      <p>
        {t('contact.question')}:{' '}
        <a className="num" href={dial(phone)} onClick={() => postToParent('call_clicked')}>
          {phone}
        </a>
        {hours && ` (${hours})`}
      </p>
    </div>
  );
}
