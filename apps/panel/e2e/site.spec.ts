import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const shots = process.env.SCREENSHOTS === '1';

test('company tries the configurator under its own name and enters the demo panel', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const mobile = test.info().project.name === 'mobile';
  await page.goto('/dla-firm');
  await expect(page.locator('#p-setup')).toHaveText('300 zł netto');
  await expect(page.locator('#p-monthly')).toHaveText('od 400 zł netto');
  await expect(page.locator('#p-free')).toContainText('0 zł');
  await expect(page.locator('#p-free')).toContainText('Dla pierwszych 5 firm');
  await expect(page.locator('.contact__phone')).toHaveAttribute('href', 'tel:603197643');

  // On a phone a short film stands in for the configurator; wide screens do not load it.
  if (mobile) await expect(page.locator('#m-demo')).toHaveAttribute('src', /demo.*\.mp4$/);
  else await expect(page.locator('#m-demo')).not.toHaveAttribute('src', /./);
  // Without a film the picture stands in for it.
  await expect(page.locator('#film-video')).toBeHidden();
  await expect(page.locator('#ar-img')).toBeVisible();
  const offer = page.getByRole('link', { name: 'Otwórz przykładową ofertę' });
  const pdf = await page.request.get((await offer.getAttribute('href'))!);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');

  await page.getByRole('button', { name: 'Wiatowisko' }).click();
  if (mobile) await page.getByRole('button', { name: 'Wypróbuj konfigurator' }).click();
  const app = page.frameLocator('iframe[title="Konfigurator garażu 3D"]');
  await expect(app.getByRole('img', { name: 'Wiatowisko' }).first()).toBeVisible();
  await expect(app.getByTestId('summary-bar')).toContainText('6,00 × 5,50 m');
  if (mobile) await page.getByRole('button', { name: 'Zamknij' }).click();

  await page.getByLabel('Nazwa Twojej firmy').fill('Garaże Próbne');
  await expect(page.locator('#m-name')).toHaveText('Garaże Próbne');
  await expect(app.locator('.brand__name')).toHaveText('Garaże Próbne');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  if (shots) {
    for (const img of await page.locator('img[loading="lazy"]').all())
      if (await img.isVisible()) await img.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1500);
    await page.screenshot({
      path: `../../docs/screenshots/site/${test.info().project.name}.png`,
      fullPage: true,
    });
  }

  await page.getByRole('button', { name: 'Otwórz panel demo' }).first().click();
  await expect(page.getByLabel('Konto demo')).toBeVisible();
  await page.getByRole('link', { name: 'Firma', exact: true }).click();
  await expect(page.locator('input[value="Garaże Próbne"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('request for a call reaches the platform owner', async ({ page }) => {
  const name = `Firma ${test.info().project.name}`;
  execFileSync('node', ['../api/dist/cli.js', 'create-admin', 'wlasciciel@example.test'], {
    env: { ...process.env, NEW_PASSWORD: 'e2e-haslo-admin' },
  });
  await page.goto('/dla-firm#kontakt');
  await page.getByRole('button', { name: 'Poproś o rozmowę' }).click();
  await expect(page.locator('#l-error')).toHaveText('Wpisz imię i nazwisko.');
  await page.getByLabel('Imię i nazwisko').fill('Jan Próbny');
  await page.getByLabel('Telefon', { exact: true }).first().fill('600 100 200');
  await page.getByLabel('Firma (opcjonalnie)').fill(name);
  await page.getByRole('radio', { name: 'Online' }).check();
  const emailConsent = page.getByRole('checkbox', { name: /na podany adres e-mail/ });
  await expect(emailConsent).not.toBeChecked();
  await emailConsent.check();
  await page.getByRole('button', { name: 'Poproś o rozmowę' }).click();
  await expect(page.locator('#l-error')).toContainText('Wpisz adres e-mail');
  await page.getByLabel('E-mail (opcjonalnie)').fill('jan@firma.test');
  await page.locator('#l-day').selectOption({ index: 2 });
  await page.getByRole('button', { name: 'Poproś o rozmowę' }).click();
  await expect(page.locator('#l-done')).toContainText('600 100 200');

  await page.goto('/panel/');
  await page.fill('#email', 'wlasciciel@example.test');
  await page.fill('#password', 'e2e-haslo-admin');
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await page.getByRole('link', { name: 'Zgłoszenia' }).click();
  const lead = page.getByTestId('leads').getByRole('listitem').filter({ hasText: name });
  await expect(lead).toContainText('Spotkanie online');
  await expect(lead.getByRole('link', { name: '600 100 200' })).toHaveAttribute(
    'href',
    'tel:600100200',
  );
  await expect(lead).toContainText('jan@firma.test');
  await expect(lead).toContainText('Zgoda na ofertę e-mailem z');
  if (shots)
    await page.screenshot({
      path: `../../docs/screenshots/panel/${test.info().project.name}-zgloszenia.png`,
      fullPage: true,
    });
  await lead.getByRole('button', { name: 'Załatwione' }).click();
  await expect(lead.getByRole('button', { name: 'Przywróć' })).toBeVisible();
});

// A producer's website: another origin with the two lines from docs/OSADZANIE.md.
test("the configurator works on a producer's website from the allowed list only", async ({
  page,
  baseURL,
}) => {
  const html = `<!doctype html><h1>Strona producenta</h1><div id="garage-configurator"></div>
    <script src="${baseURL}/embed.js" data-tenant="demo" async></script>`;
  const server = createServer((_q, r) => r.setHeader('content-type', 'text/html').end(html));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const allow = (list: string) =>
    execFileSync('psql', [
      process.env.DATABASE_URL!,
      '-qc',
      `update tenants set allowed_origins = '{${list}}' where slug = 'demo'`,
    ]);
  try {
    const app = page.frameLocator('iframe');
    allow('');
    await page.goto(origin);
    await expect(page.locator('iframe')).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(app.getByTestId('summary-bar')).toHaveCount(0);
    allow(origin);
    await page.goto(origin);
    await expect(app.getByTestId('summary-bar')).toBeVisible();
  } finally {
    allow('');
    server.close();
  }
});
