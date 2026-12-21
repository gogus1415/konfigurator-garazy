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
