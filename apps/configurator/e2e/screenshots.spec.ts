import { test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import demo from '../../../packages/shared/src/tenants/demo.json' with { type: 'json' };

// Generates docs/screenshots (run with SCREENSHOTS=1 pnpm e2e).
test.skip(!process.env.SCREENSHOTS, 'screenshots only on demand');

const dir = fileURLToPath(new URL('../../../docs/screenshots/', import.meta.url));

const steps = ['model', 'dimensions', 'roof', 'walls', 'openings', 'addons', 'summary'];

test('step screenshots', async ({ page }, info) => {
  mkdirSync(dir, { recursive: true });
  await page.goto('/');
  await page.getByTestId('summary-bar').waitFor();
  await page.waitForTimeout(2500);
  for (const [i, step] of steps.entries()) {
    await page.getByTestId(`tab-${step}`).click();
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${dir}${info.project.name}-${i + 1}-${step}.png` });
  }
  await page.getByRole('button', { name: /Otwórz bramy/ }).click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}${info.project.name}-8-open.png` });
});

test('model screenshots', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one set is enough');
  test.setTimeout(240_000);
  mkdirSync(`${dir}models`, { recursive: true });
  await page.goto('/');
  await page.getByTestId('summary-bar').waitFor();
  const labels: Record<string, string> = {
    garage: 'Garaż',
    carport: 'Wiata',
    kennel: 'Kojec',
    shelter: 'Zadaszenie',
  };
  for (const p of demo.catalog.presets) {
    await page.getByRole('radio', { name: labels[p.product], exact: true }).click();
    await page.getByTestId(`preset-${p.id}`).click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${dir}models/${p.id}.png` });
  }
});
