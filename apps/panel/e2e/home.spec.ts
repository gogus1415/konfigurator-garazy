import { expect, test } from '@playwright/test';

const shots = process.env.SCREENSHOTS === '1';

test('home page shows numbers and a chart, and leads to the lists', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/panel/');
  await page.fill('#email', 'pokaz@stalgar-demo.test');
  await page.fill('#password', 'e2e-haslo-demo-12345');
  await page.getByRole('button', { name: 'Zaloguj się' }).click();

  // The demo login starts with two years of samples. How many fall into 12 weeks depends on the weekday.
  const tiles = page.getByTestId('tiles').locator('.tiles__value');
  await expect(tiles).toHaveText([/^[12]\d$/, /^[12]\d$/, /^([89]|1\d)$/, /^[1-9][\d\s]*zł$/]);
  const groups = page.getByTestId('chart').getByRole('img');
  await expect(groups).toHaveCount(12);
  await groups.last().hover();
  await expect(groups.last().locator('.tip')).toBeVisible();
  const shot = async (name: string) => {
    if (!shots) return;
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `../../docs/screenshots/panel/${test.info().project.name}-${name}.png`,
      fullPage: true,
    });
  };
  await shot('start');

  await page.getByRole('button', { name: '12 miesięcy' }).click();
  await expect(page.getByRole('heading', { name: /miesiąc po miesiącu$/ })).toBeVisible();
  await page.getByText('Pokaż w tabeli').click();
  await expect(page.locator('.chart-table tbody tr')).toHaveCount(12);
  await page.getByRole('button', { name: 'Tryb ciemny' }).click();
  await shot('start-ciemny');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  await page.getByRole('link', { name: 'Odpowiedziano 9' }).click();
  await expect(page.getByTestId('inquiry-table').locator('tbody tr')).toHaveCount(9);
  await page.getByRole('tab', { name: 'Do zrobienia 5' }).click();
  const rows = page.getByTestId('inquiry-table').locator('tbody tr');
  await expect(rows).toHaveCount(5);
  await expect(rows.filter({ hasText: 'Szkic' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Gotowa do wysłania' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Brak' })).toHaveCount(3);
  await page.getByRole('tab', { name: 'Wszystkie' }).click();
  // The first of two pages.
  await expect(rows).toHaveCount(50);
  await page.getByRole('button', { name: 'Tryb jasny' }).click();
  await shot('zapytania');
  expect(errors).toEqual([]);
});
