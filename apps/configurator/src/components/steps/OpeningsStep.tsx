import { AlertCircle, Info, Plus, Trash2 } from 'lucide-react';
import {
  formatNumber,
  openingLabel,
  wallLength,
  WALLS,
  wallAccepts,
  type Opening,
  type OpeningType,
} from '@garage/shared';
import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { useIssues } from '../../lib/hooks';
import { ICON, Segmented } from '../controls';

function OpeningCard({ opening }: { opening: Opening }) {
  const tenant = useTenant();
  const config = useStore((s) => s.config);
  const selected = useStore((s) => s.selectedOpening === opening.id);
  const { updateOpening, moveOpening, removeOpening, selectOpening, requestCamera } =
    useStore.getState();
  const { t, loc, lang } = useT();
  const issues = useIssues().filter((i) => i.openingId === opening.id);
  const { catalog } = tenant;
  const models = catalog.openings.filter((m) => m.type === opening.type);
  const model = models.find((m) => m.id === opening.model);
  const len = wallLength(config, opening.wall);
  const gap = catalog.openingLimits.cornerGap;
  const lo = -len / 2 + gap + opening.width / 2;
  const hi = len / 2 - gap - opening.width / 2;
  const fromLeft = opening.x - opening.width / 2 + len / 2;
  const label = openingLabel(config, opening, lang);
  const sizeKey = `${opening.width}x${opening.height}`;
  const fmt = (v: number) => formatNumber(lang, v);
  const posId = `pos-${opening.id}`;

  return (
    <div
      className={`opening${selected ? ' opening--selected' : ''}${issues.length ? ' opening--invalid' : ''}`}
      data-testid={`opening-${opening.id}`}
      onFocusCapture={() => {
        if (!selected) {
          selectOpening(opening.id);
          requestCamera('front', opening.wall);
        }
      }}
      onPointerDown={() => {
        if (!selected) {
          selectOpening(opening.id);
          requestCamera('front', opening.wall);
        }
      }}
    >
      <div className="opening__head">
        <span className="opening__title">
          {label}
          <span className="muted" style={{ fontWeight: 400 }}>
            {' '}
            · {loc(model?.name)}
          </span>
        </span>
        <button
          type="button"
          className="icon-btn icon-btn--ghost"
          aria-label={`${t('openings.remove')}: ${label}`}
          onClick={(e) => {
            e.stopPropagation();
            removeOpening(opening.id);
          }}
        >
          <Trash2 {...ICON} aria-hidden />
        </button>
      </div>
      <div className="opening__grid">
        {models.length > 1 && (
          <div className="field">
            <label htmlFor={`model-${opening.id}`}>{t('openings.model')}</label>
            <select
              id={`model-${opening.id}`}
              className="select"
              value={opening.model}
              onChange={(e) => updateOpening(opening.id, { model: e.target.value })}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {loc(m.name)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field" style={models.length > 1 ? undefined : { gridColumn: 'span 2' }}>
          <label htmlFor={`size-${opening.id}`}>{t('openings.size')}</label>
          <select
            id={`size-${opening.id}`}
            className="select num"
            value={sizeKey}
            onChange={(e) => {
              const [w, h] = e.target.value.split('x').map(Number);
              updateOpening(opening.id, { width: w!, height: h! });
            }}
          >
            {model?.sizes.map((s) => (
              <option key={`${s.width}x${s.height}`} value={`${s.width}x${s.height}`}>
                {fmt(s.width)} × {fmt(s.height)} m
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field" style={{ marginTop: 10 }}>
        <span className="label" id={`wall-${opening.id}`}>
          {t('openings.wall')}
        </span>
        <Segmented
          label={t('openings.wall')}
          value={opening.wall}
          options={WALLS.filter(
            (w) => w === opening.wall || wallAccepts(config, w, opening.type),
          ).map((w) => ({ value: w, label: t(`wall.${w}`) }))}
          onChange={(wall) => updateOpening(opening.id, { wall })}
        />
      </div>
      {hi > lo && (
        <div className="opening__pos">
          <div className="opening__pos-head">
            <label htmlFor={posId}>{t('openings.position')}</label>
            <span className="num muted">{t('openings.fromLeft', { value: fmt(fromLeft) })}</span>
          </div>
          <input
            id={posId}
            type="range"
            className="range"
            min={lo}
            max={hi}
            step={0.05}
            value={Math.min(hi, Math.max(lo, opening.x))}
            style={{ ['--fill' as string]: `${((opening.x - lo) / (hi - lo)) * 100}%` }}
            aria-valuetext={`${fmt(fromLeft)} m`}
            onChange={(e) => moveOpening(opening.id, Number(e.target.value))}
          />
        </div>
      )}
      {issues.map((i) => (
        <div key={i.code} className="notice notice--error" role="alert">
          <AlertCircle {...ICON} aria-hidden />
          <p>{i.message}</p>
        </div>
      ))}
    </div>
  );
}

export function OpeningsStep() {
  const tenant = useTenant();
  const openings = useStore((s) => s.config.openings);
  const addOpening = useStore((s) => s.addOpening);
  const showToast = useStore((s) => s.showToast);
  const { t } = useT();
  const { catalog } = tenant;
  const gates = openings.filter((o) => o.type === 'gate');
  const others = openings.filter((o) => o.type !== 'gate');
  const issues = useIssues().filter(
    (i) => i.code.startsWith('rule.') && !i.openingId && i.code !== 'rule.areaNotice',
  );

  const add = (type: OpeningType) => {
    if (!addOpening(type)) showToast(t('openings.noRoom'));
  };
  const config = useStore((s) => s.config);
  const hasType = (type: OpeningType) =>
    catalog.openings.some((m) => m.type === type) &&
    WALLS.some((w) => wallAccepts(config, w, type));
  const none = !hasType('gate') && !hasType('door') && !hasType('window');

  return (
    <>
      <h2 className="step-title">{t('step.openings')}</h2>
      <p className="step-lead">{t('openings.dragHint')}</p>

      {none && openings.length === 0 && (
        <div className="notice">
          <Info {...ICON} aria-hidden />
          <p>{t('openings.noWalls')}</p>
        </div>
      )}
      {(hasType('gate') || gates.length > 0) && (
        <section className="section">
          <h3 className="section-title">
            {t('openings.gates')}
            <small>{t('openings.limitGates', { max: catalog.openingLimits.maxGates })}</small>
          </h3>
          {gates.map((o) => (
            <OpeningCard key={o.id} opening={o} />
          ))}
          <button
            type="button"
            className="btn btn--small"
            onClick={() => add('gate')}
            disabled={gates.length >= catalog.openingLimits.maxGates}
          >
            <Plus {...ICON} aria-hidden />
            {t('openings.addGate')}
          </button>
        </section>
      )}

      {(hasType('door') || hasType('window') || others.length > 0) && (
        <section className="section">
          <h3 className="section-title">{t('openings.doorsWindows')}</h3>
          {others.length === 0 && (
            <p className="hint" style={{ marginTop: 0, marginBottom: 12 }}>
              {t('openings.empty')}
            </p>
          )}
          {others.map((o) => (
            <OpeningCard key={o.id} opening={o} />
          ))}
          <div className="btn-row">
            {hasType('door') && (
              <button type="button" className="btn btn--small" onClick={() => add('door')}>
                <Plus {...ICON} aria-hidden />
                {t('openings.addDoor')}
              </button>
            )}
            {hasType('window') && (
              <button type="button" className="btn btn--small" onClick={() => add('window')}>
                <Plus {...ICON} aria-hidden />
                {t('openings.addWindow')}
              </button>
            )}
          </div>
        </section>
      )}
      {issues.map((i) => (
        <div key={i.code} className="notice notice--error" role="alert">
          <AlertCircle {...ICON} aria-hidden />
          <p>{i.message}</p>
        </div>
      ))}
    </>
  );
}
