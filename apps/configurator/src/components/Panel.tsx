import { useEffect, useRef } from 'react';
import { ArrowRight, Send } from 'lucide-react';
import { formatMoney, formatNumber, hasBlockingIssues, LANGS, loc } from '@garage/shared';
import { STEPS, useStore, useTenant } from '../state/store';
import { useT } from '../lib/i18n';
import { useEstimate, useIssues } from '../lib/hooks';
import { CallButton } from './CallButton';
import { ICON } from './controls';
import { ModelStep } from './steps/ModelStep';
import { DimensionsStep } from './steps/DimensionsStep';
import { RoofStep } from './steps/RoofStep';
import { WallsStep } from './steps/WallsStep';
import { OpeningsStep } from './steps/OpeningsStep';
import { AddonsStep } from './steps/AddonsStep';
import { SummaryStep } from './steps/SummaryStep';

const STEP_VIEWS = {
  model: ModelStep,
  dimensions: DimensionsStep,
  roof: RoofStep,
  walls: WallsStep,
  openings: OpeningsStep,
  addons: AddonsStep,
  summary: SummaryStep,
};

function Header() {
  const tenant = useTenant();
  const lang = useStore((s) => s.lang);
  const setLang = useStore((s) => s.setLang);
  const { t } = useT();
  const langs = LANGS.filter((l) => tenant.catalog.languages.includes(l));
  return (
    <header className="panel-head">
      <div className="brand">
        {tenant.theme.logo ? (
          <img src={tenant.theme.logo.url} alt={tenant.theme.logo.alt || tenant.theme.brandName} />
        ) : (
          <span className="brand__name">{tenant.theme.brandName}</span>
        )}
      </div>
      <CallButton />
      {langs.length > 1 && (
        <div className="lang" role="group" aria-label={t('common.language')}>
          {langs.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={l === lang}
              onClick={() => setLang(l)}
              lang={l}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      )}
    </header>
  );
}

function Steps() {
  const step = useStore((s) => s.step);
  const visited = useStore((s) => s.visited);
  const setStep = useStore((s) => s.setStep);
  const { t } = useT();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  useEffect(() => {
    refs.current[step]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [step]);
  return (
    <nav
      className="steps"
      role="tablist"
      aria-label={t('nav.stepOf', { n: STEPS.indexOf(step) + 1, total: STEPS.length })}
    >
      {STEPS.map((s, i) => (
        <button
          key={s}
          ref={(el) => {
            refs.current[s] = el;
          }}
          type="button"
          role="tab"
          id={`tab-${s}`}
          aria-controls="step-panel"
          aria-selected={s === step}
          className={`step-tab${visited.has(s) && s !== step ? ' step-tab--done' : ''}`}
          onClick={() => setStep(s)}
          title={t(`step.${s}`)}
          data-testid={`tab-${s}`}
        >
          <span className="step-tab__n num">{i + 1}</span>
          <span className="step-tab__label">{t(`step.short.${s}`)}</span>
        </button>
      ))}
    </nav>
  );
}

function SummaryBar() {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const step = useStore((s) => s.step);
  const { nextStep, setView, setStep, showToast } = useStore.getState();
  const { t, lang } = useT();
  const estimate = useEstimate();
  const issues = useIssues();
  const f = (v: number) => formatNumber(lang, v);
  const gates = config.openings.filter((o) => o.type === 'gate').length;
  const wall = tenant.catalog.colors.find((c) => c.id === config.wallColor);
  const sub = [
    t(`roof.${config.roof.type}`),
    wall ? (wall.code ?? loc(wall.name, lang)) : '',
    gates ? `${t('openings.gates').toLowerCase()}: ${gates}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const last = step === 'summary';
  return (
    <footer className="summary-bar" data-testid="summary-bar">
      <div className="summary-bar__info">
        <div className="summary-bar__main num">
          {f(config.width)} × {f(config.length)} m · {f(config.width * config.length)} m²
        </div>
        {estimate ? (
          <div className="summary-bar__price num">
            {t('summary.priceFrom', {
              min: formatMoney(lang, estimate.min, estimate.currency),
              max: formatMoney(lang, estimate.max, estimate.currency),
            })}
          </div>
        ) : (
          <div className="summary-bar__sub">{sub}</div>
        )}
      </div>
      {last ? (
        <button
          type="button"
          className="btn btn--primary"
          data-testid="cta-inquiry"
          onClick={() => {
            if (hasBlockingIssues(issues)) {
              showToast(t('summary.issues'));
              setStep('summary');
              return;
            }
            setView('inquiry');
          }}
        >
          <Send {...ICON} aria-hidden />
          {t('summary.sendInquiry')}
        </button>
      ) : (
        <button
          type="button"
          className="btn btn--primary"
          onClick={nextStep}
          data-testid="cta-next"
        >
          {t('nav.next')}
          <ArrowRight {...ICON} aria-hidden />
        </button>
      )}
    </footer>
  );
}

export function Panel() {
  const step = useStore((s) => s.step);
  const View = STEP_VIEWS[step];
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [step]);
  return (
    <aside className="panel">
      <Header />
      <Steps />
      <div
        className="step-body"
        id="step-panel"
        role="tabpanel"
        aria-labelledby={`tab-${step}`}
        ref={body}
      >
        <View />
      </div>
      <SummaryBar />
    </aside>
  );
}
