import { expect, test } from '@playwright/test';

// Definition of done: a customer configures a garage on the phone and sends an inquiry;
// the producer sees it in the panel, with the 3D preview, and works on it.
test('inquiry from the configurator appears in the producer panel', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/?tenant=demo');
  await expect(page.getByTestId('summary-bar')).toBeVisible();
  await page.getByTestId('tab-dimensions').click();
  await page.getByRole('button', { name: 'Zwiększ: Szerokość' }).click();
  await expect(page.getByTestId('summary-bar')).toContainText('3,75 × 5,50 m');
  await page.getByTestId('tab-summary').click();
  await page.getByTestId('cta-inquiry').click();
  await page.fill('#f-name', 'Klient Testowy');
  await page.fill('#f-phone', '600 700 800');
  await page.fill('#f-email', 'klient@example.test');
  await page.fill('#f-postalCode', '31-000');
  await page.getByTestId('consent').check();
  await page.getByTestId('submit-inquiry').click();
  const number = (await page.getByTestId('inquiry-number').textContent())?.trim() ?? '';
  expect(number).toMatch(/^SD-\d{4}-0001$/);

  await page.goto('/panel/');
  await page.fill('#email', 'panel@stalgar-demo.test');
  await page.fill('#password', 'e2e-haslo-panelu-123');
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await page.getByRole('link', { name: 'Zapytania', exact: true }).click();
  const row = page.getByTestId('inquiry-table').getByText(number);
  await expect(row).toBeVisible();
  await row.click();

  await expect(page.getByRole('heading', { name: number })).toBeVisible();
  await expect(page.getByText('Klient Testowy')).toBeVisible();
  await expect(page.getByText('3,75 × 5,50 m', { exact: false }).first()).toBeVisible();
  await expect(page.locator('.viewer canvas')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Zrzut konfiguracji' })).toBeVisible();

  await page.getByTestId('status-select').selectOption('contacted');
  await expect(page.getByTestId('timeline')).toContainText('Nowe → W kontakcie');
  await page.getByPlaceholder('Notatka wewnętrzna (klient jej nie widzi)').fill('Oddzwonić jutro');
  await page.getByRole('button', { name: 'Dodaj notatkę' }).click();
  await expect(page.getByTestId('timeline')).toContainText('Oddzwonić jutro');

  expect(errors).toEqual([]);
});

// A prospect tries the product: own order in the configurator, then the shared demo login.
test('visitor finds their own order on the demo account', async ({ page }) => {
  await page.goto('/?tenant=demo');
  // The picture for the inquiry comes from the 3D scene, which loads after the page.
  await expect(page.locator('canvas[data-engine]')).toBeVisible();
  await page.getByTestId('tab-summary').click();
  await page.getByTestId('cta-inquiry').click();
  await page.fill('#f-name', 'Moje Zamówienie');
  await page.fill('#f-phone', '600 700 800');
  await page.fill('#f-email', 'moje@example.test');
  await page.fill('#f-postalCode', '34-600');
  await page.getByTestId('consent').check();
  await page.getByTestId('submit-inquiry').click();
  const number = (await page.getByTestId('inquiry-number').textContent())?.trim() ?? '';

  await page.goto('/panel/');
  await page.fill('#email', 'pokaz@stalgar-demo.test');
  await page.fill('#password', 'e2e-haslo-demo-12345');
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await expect(page.getByLabel('Konto demo')).toBeVisible();
  await page.getByRole('link', { name: 'Zapytania', exact: true }).click();
  const table = page.getByTestId('inquiry-table');
  await expect(table).toContainText('SD-DEMO-01');
  // Real inquiries (the one from the first test) stay hidden.
  await expect(table).not.toContainText('Klient Testowy');
  await table.getByText(number).click();
  await expect(page.getByText('Moje Zamówienie')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Zrzut konfiguracji' })).toBeVisible();
});

// Android without WebXR: Scene Viewer downloads the model itself, so it needs a public URL.
test('AR on Android opens Scene Viewer with a downloadable model', async ({ page, request }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'xr', { value: undefined });
    // Capture the intent:// link instead of leaving the page.
    HTMLAnchorElement.prototype.click = function () {
      document.documentElement.dataset.arIntent = this.href;
    };
  });
  await page.goto('/?tenant=demo&ar=1');
  await page.getByTestId('ar-start').click({ timeout: 40_000 });
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-ar-intent', /^intent:\/\/arvr\.google\.com/);
  const intent = (await html.getAttribute('data-ar-intent'))!;
  const params = new URLSearchParams(intent.slice(intent.indexOf('?') + 1, intent.indexOf('#')));
  expect(params.get('resizable')).toBe('false');
  const file = params.get('file')!;
  expect(file).toMatch(/\/api\/public\/ar-models\/[a-f0-9]{32}\.glb$/);
  const res = await request.get(file);
  expect(res.headers()['content-type']).toBe('model/gltf-binary');
  const body = await res.body();
  expect(body.toString('latin1', 0, 4)).toBe('glTF');
  // The phone downloads it over mobile data (about 240 KB for the default garage).
  expect(body.length).toBeLessThan(2 * 1024 * 1024);
});
