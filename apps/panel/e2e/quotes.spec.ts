import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="120"><rect x="10" y="20" width="80" height="80" fill="#1D5FA8"/><path d="M24 62 50 38l26 24v26H24z" fill="#fff"/><text x="108" y="78" font-family="sans-serif" font-weight="bold" font-size="54" fill="#1E2226">Twoja Firma</text></svg>`;
const shots = process.env.SCREENSHOTS === '1';

async function shot(page: Page, name: string) {
  if (shots)
    await page.screenshot({
      path: `../../docs/screenshots/panel/${test.info().project.name}-${name}.png`,
    });
}

// The salesperson's path: logo → offer from an inquiry → own price → PDF → order.
test('logo, offer with a final price, PDF and order', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/panel/');
  await page.fill('#email', 'pokaz@twoja-firma.test');
  await page.fill('#password', 'e2e-haslo-demo-12345');
  await page.getByRole('button', { name: 'Zaloguj się' }).click();

  await page.getByRole('link', { name: 'Firma', exact: true }).click();
  await page
    .getByLabel('Logo', { exact: true })
    .setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(LOGO) });
  await expect(page.getByAltText('Podgląd logo')).toBeVisible();
  await page.fill('#s-accent', '#1d5fa8');
  await page.fill('#s-call', '+48 000 000 200');
  await page.getByRole('button', { name: 'Zapisz' }).click();
  await expect(page.getByText('Zapisano')).toBeVisible();
  await expect(page.locator('.topbar__logo')).toBeVisible();
  await shot(page, 'settings');

  await page.getByRole('link', { name: 'Zapytania', exact: true }).click();
  await page.getByText('SD-DEMO-56').click();
  await page.getByTestId('create-quote').click();
  await expect(page.getByRole('heading', { name: /^Oferta SD-O-/ })).toBeVisible();
  await expect(page.locator('#qc-name')).toHaveValue('Monika Demonstracyjna');

  await page.getByRole('button', { name: 'Montaż' }).click();
  await expect(page.getByTestId('quote-lines').locator('li')).toHaveCount(3);
  await page.fill('#q-final', '24000');
  await page.locator('#q-final').press('Enter');
  await expect(page.getByTestId('quote-total')).toHaveText(/^24\s?000,00/);
  await expect(page.getByText('Zapisano', { exact: true })).toBeVisible();
  await shot(page, 'offer');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Pobierz PDF' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^Oferta-SD-O-\d{4}-0001\.pdf$/);
  const pdf = await readFile((await download.path())!);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  // First page, 3D pictures, drawing, specification – with the pictures embedded.
  expect(pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g)!.length).toBe(4);
  expect(pdf.toString('latin1').match(/\/Filter \/DCTDecode/g)!.length).toBeGreaterThanOrEqual(2);
  if (process.env.PDF_OUT) await download.saveAs(process.env.PDF_OUT);

  // Downloading changes nothing; every step is a separate, recorded decision.
  const steps = page.getByTestId('quote-steps');
  const history = page.getByTestId('quote-history').locator('li');
  const current = steps.locator('[aria-current=step]');
  const bar = page.locator('.quote__actions');
  await expect(current).toHaveText(/Szkic/);
  await bar.getByRole('button', { name: 'Gotowa do wysłania' }).click();
  await expect(current).toHaveText(/Gotowa do wysłania/);
  await bar.getByRole('button', { name: 'Oznacz jako wysłaną' }).click();
  await expect(current).toHaveText(/Wysłana/);
  await page.fill('#q-final', '23500');
  await page.locator('#q-final').press('Enter');
  await expect(history.first()).toContainText(/Zmieniona treść.*23\s?500,00/);
  await steps.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await shot(page, 'offer-sent');
  await page.getByRole('button', { name: 'Oznacz jako wysłaną ponownie' }).click();
  await expect(history).toHaveCount(5);

  await page.getByRole('button', { name: 'Zapisz jako zamówienie' }).click();
  await expect(page.getByRole('heading', { name: /^Zamówienie SD-Z-/ })).toBeVisible();
  await expect(page.locator('#q-final')).toBeDisabled();
  await shot(page, 'order');

  await page.getByRole('link', { name: 'Oferty', exact: true }).click();
  await expect(page.getByTestId('quote-table')).toContainText(/SD-Z-\d{4}-0001/);
  await shot(page, 'offers');

  // Nothing may stick out of the screen sideways.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('offer without an inquiry takes the design from a configurator link', async ({ page }) => {
  await page.goto('/?tenant=demo');
  await page.getByTestId('tab-dimensions').click();
  await page.getByRole('button', { name: 'Zwiększ: Szerokość' }).click();
  await expect(page).toHaveURL(/[?&]c=/);
  const link = page.url();

  await page.goto('/panel/');
  await page.fill('#email', 'pokaz@twoja-firma.test');
  await page.fill('#password', 'e2e-haslo-demo-12345');
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await page.getByRole('link', { name: 'Oferty', exact: true }).click();
  await page.getByRole('button', { name: 'Nowa oferta' }).click();
  await page.fill('#qc-name', 'Klient z telefonu');
  await page.getByLabel('Link z konfiguratora').fill(link);
  await page.getByRole('button', { name: 'Dodaj', exact: true }).click();
  const name = page.getByTestId('quote-lines').getByLabel('Nazwa').first();
  await expect(name).toHaveValue('Garaż 3,75 × 5,50 m');
  await expect(page.locator('#qc-name')).toHaveValue('Klient z telefonu');
  await expect(page.getByTestId('quote-total')).not.toHaveText(/^350,00/);

  // The last change is kept even when leaving at once.
  await name.fill('Garaż na wymiar');
  await page.getByRole('link', { name: 'Oferty', exact: true }).click();
  await page.getByTestId('quote-table').getByText('Klient z telefonu').click();
  await expect(name).toHaveValue('Garaż na wymiar');
});
