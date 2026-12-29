import { expect, test } from '@playwright/test';

const shots = process.env.SCREENSHOTS === '1';

test('finds a customer by name, shows their orders and starts a new offer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name: string) => {
    if (!shots) return;
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `../../docs/screenshots/panel/${test.info().project.name}-${name}.png`,
    });
  };
  const fits = async () =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);

  await page.goto('/panel/');
  await page.fill('#email', 'pokaz@stalgar-demo.test');
  await page.fill('#password', 'e2e-haslo-demo-12345');
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await page.getByRole('link', { name: 'Klienci', exact: true }).click();
  const rows = page.getByTestId('customer-table').locator('tbody tr');
  await expect(rows).toHaveCount(23);
  await shot('klienci');
  await fits();

  await page.getByLabel('Szukaj').fill('kowalski');
  await expect(rows).toHaveCount(2);
  await page.getByRole('link', { name: 'Jan Kowalski' }).click();
  await expect(page.getByRole('heading', { name: 'Jan Kowalski' })).toBeVisible();
  const orders = page.getByTestId('customer-orders').locator('li');
  await expect(orders).toHaveCount(3);
  await shot('klient');
  await fits();

  await page.getByRole('button', { name: /dodaj notatkę/ }).click();
  await page.getByLabel(/Notatka/).fill('Stały klient, rabat 5%');
  await page.getByRole('button', { name: 'Zapisz' }).click();
  await expect(page.getByText('Stały klient, rabat 5%')).toBeVisible();

  await orders.first().getByRole('link').click();
  await expect(page.getByRole('heading', { name: /^Zamówienie / })).toBeVisible();
  await page.getByRole('link', { name: /Karta klienta/ }).click();
  await page.getByRole('button', { name: 'Nowa oferta' }).click();
  await expect(page.locator('#qc-name')).toHaveValue('Jan Kowalski');
  await expect(page.locator('#qc-phone')).toHaveValue(/^000 000 /);

  // A customer typed into a new offer appears in the base by itself.
  await page.getByRole('link', { name: 'Oferty', exact: true }).click();
  await page.getByRole('button', { name: 'Nowa oferta' }).click();
  await page.fill('#qc-name', 'Helena Nowicka');
  await page.getByRole('link', { name: /Karta klienta/ }).click();
  await expect(page.getByRole('heading', { name: 'Helena Nowicka' })).toBeVisible();
  expect(errors).toEqual([]);
});
