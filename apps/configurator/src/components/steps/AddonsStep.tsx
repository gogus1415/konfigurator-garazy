import { AlertCircle } from 'lucide-react';
import { useStore, useTenant } from '../../state/store';
import { useT } from '../../lib/i18n';
import { useIssues } from '../../lib/hooks';
import { ICON } from '../controls';

export function AddonsStep() {
  const tenant = useTenant();
  const addons = useStore((s) => s.config.addons);
  const toggleAddon = useStore((s) => s.toggleAddon);
  const { t, loc } = useT();
  const issues = useIssues().filter((i) => i.code.startsWith('rule.addonRequiresGate'));
  return (
    <>
      <h2 className="step-title">{t('step.addons')}</h2>
      <div role="group" aria-label={t('addons.title')}>
        {tenant.catalog.addons.map((a) => (
          <label key={a.id} className="check" data-testid={`addon-${a.id}`}>
            <input
              type="checkbox"
              checked={addons.includes(a.id)}
              onChange={() => toggleAddon(a.id)}
            />
            <span>
              <span className="check__title">{loc(a.name)}</span>
              {a.description && (
                <span className="check__desc">
                  <br />
                  {loc(a.description)}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      {issues.map((i) => (
        <div key={i.code} className="notice notice--error" role="alert">
          <AlertCircle {...ICON} aria-hidden />
          <p>{i.message}</p>
        </div>
      ))}
    </>
  );
}
