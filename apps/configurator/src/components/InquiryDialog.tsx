import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { contactSchema, encodeConfig, type Contact } from '@garage/shared';
import { useStore, useTenant } from '../state/store';
import { useT } from '../lib/i18n';
import { ApiError, sendInquiry } from '../lib/api';
import { shareLink } from '../lib/url';
import { postToParent } from '../lib/embed';
import { captureScreenshot } from '../scene/controls';
import { ICON } from './controls';

type Field = 'name' | 'phone' | 'email' | 'postalCode' | 'message' | 'consent';
type Errors = Partial<Record<Field, string>>;

export function InquiryDialog() {
  const tenant = useTenant();
  const { t, loc, lang } = useT();
  const { setView, setThanks } = useStore.getState();
  const sitePhoto = useStore((s) => s.sitePhoto);
  const [values, setValues] = useState({
    name: '',
    phone: '',
    email: '',
    postalCode: '',
    message: '',
    website: '',
  });
  const [consent, setConsent] = useState(false);
  const [attachPhoto, setAttachPhoto] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setView('configure');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setView]);

  const validate = (): Contact | null => {
    const parsed = contactSchema.safeParse({ ...values, consent });
    if (parsed.success) {
      setErrors({});
      return parsed.data;
    }
    const e: Errors = {};
    for (const issue of parsed.error.issues) {
      const f = issue.path[0] as Field;
      if (e[f]) continue;
      e[f] =
        f === 'email'
          ? t('form.error.email')
          : f === 'phone'
            ? t('form.error.phone')
            : f === 'postalCode'
              ? t('form.error.postalCode')
              : f === 'consent'
                ? t('form.error.consent')
                : t('form.error.required');
    }
    setErrors(e);
    return null;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setFailure(null);
    const contact = validate();
    if (!contact) return;
    setSending(true);
    const { config } = useStore.getState();
    const screenshot = captureScreenshot() ?? undefined;
    try {
      const result = await sendInquiry({
        tenant: tenant.slug,
        lang,
        contact,
        config,
        configCode: encodeConfig(config),
        screenshot,
        sitePhoto: attachPhoto && sitePhoto ? sitePhoto : undefined,
        website: values.website || undefined,
      });
      const link = await shareLink();
      setThanks({ number: result.number, link, screenshot: screenshot ?? null, demo: result.demo });
      setView('thanks');
      postToParent('inquiry_sent', {
        number: result.number,
        width: config.width,
        length: config.length,
      });
    } catch (err) {
      setFailure(
        err instanceof ApiError && err.status === 429 ? t('form.error.rate') : t('form.error.send'),
      );
    } finally {
      setSending(false);
    }
  };

  const field = (
    name: Exclude<Field, 'consent' | 'message'>,
    label: string,
    type: string,
    extra: Record<string, string> = {},
  ) => (
    <div className="field">
      <label htmlFor={`f-${name}`}>{label}</label>
      <input
        ref={name === 'name' ? first : undefined}
        id={`f-${name}`}
        name={name}
        className="input"
        type={type}
        value={values[name]}
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? `e-${name}` : undefined}
        onChange={(e) => setValues({ ...values, [name]: e.target.value })}
        {...extra}
      />
      {errors[name] && (
        <span className="field__error" id={`e-${name}`}>
          {errors[name]}
        </span>
      )}
    </div>
  );

  return (
    <div
      className="dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inq-title"
      onClick={(e) => e.target === e.currentTarget && setView('configure')}
    >
      <form
        className="dialog__box"
        onSubmit={(e) => void submit(e)}
        noValidate
        data-testid="inquiry-form"
      >
        <div className="dialog__head">
          <h2 className="dialog__title" id="inq-title">
            {t('form.title')}
          </h2>
          <button
            type="button"
            className="icon-btn icon-btn--ghost"
            aria-label={t('common.close')}
            onClick={() => setView('configure')}
          >
            <X {...ICON} aria-hidden />
          </button>
        </div>
        <div className="dialog__body">
          <p className="step-lead">{t('form.intro')}</p>
          <div className="form-grid">
            <div className="span-2">
              {field('name', t('form.name'), 'text', { autoComplete: 'name' })}
            </div>
            {field('phone', t('form.phone'), 'tel', { autoComplete: 'tel', inputMode: 'tel' })}
            {field('email', t('form.email'), 'email', { autoComplete: 'email' })}
            {field('postalCode', t('form.postalCode'), 'text', {
              autoComplete: 'postal-code',
              inputMode: 'numeric',
              placeholder: lang === 'de' ? '00000' : '00-000',
            })}
            <div className="field span-2">
              <label htmlFor="f-message">{t('form.message')}</label>
              <textarea
                id="f-message"
                className="textarea"
                value={values.message}
                maxLength={4000}
                onChange={(e) => setValues({ ...values, message: e.target.value })}
              />
            </div>
            <div className="hp" aria-hidden>
              <label htmlFor="f-website">Website</label>
              <input
                id="f-website"
                tabIndex={-1}
                autoComplete="off"
                value={values.website}
                onChange={(e) => setValues({ ...values, website: e.target.value })}
              />
            </div>
            {sitePhoto && (
              <label className="consent span-2 check" style={{ border: 0, padding: 0 }}>
                <input
                  type="checkbox"
                  checked={attachPhoto}
                  onChange={(e) => setAttachPhoto(e.target.checked)}
                />
                <span style={{ color: 'var(--c-text)' }}>{t('form.attachPhoto')}</span>
              </label>
            )}
            <div className="span-2">
              <label className="consent check" style={{ border: 0, padding: 0 }}>
                <input
                  type="checkbox"
                  checked={consent}
                  aria-invalid={!!errors.consent}
                  aria-describedby={errors.consent ? 'e-consent' : undefined}
                  onChange={(e) => setConsent(e.target.checked)}
                  data-testid="consent"
                />
                <span>{loc(tenant.catalog.texts.consent)}</span>
              </label>
              {errors.consent && (
                <span className="field__error" id="e-consent">
                  {errors.consent}
                </span>
              )}
            </div>
          </div>
          {failure && (
            <p className="notice notice--error" role="alert" style={{ display: 'block' }}>
              {failure}
            </p>
          )}
        </div>
        <div className="dialog__foot">
          <button type="button" className="btn" onClick={() => setView('configure')}>
            {t('form.cancel')}
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={sending}
            data-testid="submit-inquiry"
          >
            {sending ? t('form.sending') : t('form.submit')}
          </button>
        </div>
      </form>
    </div>
  );
}
