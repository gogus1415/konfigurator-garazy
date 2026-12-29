import { expect, test, type Page } from '@playwright/test';

async function ready(page: Page, url = '/') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await expect(page.getByTestId('summary-bar')).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible();
  return errors;
}

test('loads the demo with the default garage', async ({ page }) => {
  const errors = await ready(page);
  await expect(page.getByTestId('summary-bar')).toContainText('3,50 × 5,50 m');
  await expect(page.getByTestId('summary-bar')).toContainText('19,25 m²');
  await expect(page.getByRole('heading', { name: 'Wybierz model', level: 2 })).toBeVisible();
  expect(errors).toEqual([]);
});

test('changing a dimension updates summary and URL, and survives reload', async ({ page }) => {
  await ready(page);
  await page.getByTestId('tab-dimensions').click();
  await page.getByRole('button', { name: 'Zwiększ: Szerokość' }).click();
  await expect(page.getByTestId('summary-bar')).toContainText('3,75 × 5,50 m');
  await expect.poll(() => new URL(page.url()).searchParams.get('c')).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('summary-bar')).toContainText('3,75 × 5,50 m');
});

test('walks through all steps with the Next button', async ({ page }) => {
  await ready(page);
  for (const title of [
    'Wymiary',
    'Dach',
    'Ściany i kolory',
    'Bramy i drzwi',
    'Dodatki',
    'Podsumowanie',
  ]) {
    await page.getByTestId('cta-next').click();
    await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
  }
  await expect(page.getByTestId('cta-inquiry')).toBeVisible();
  await expect(page.getByTestId('spec')).toContainText('Brama uchylna');
});

test('explains catalog rules instead of silently blocking', async ({ page }) => {
  await ready(page);
  await page.getByTestId('tab-openings').click();
  await page.getByLabel('Rodzaj').first().selectOption('brama-segmentowa');
  await expect(page.getByRole('alert').first()).toContainText('co najmniej 2,40 m');
  await page.getByTestId('tab-summary').click();
  await expect(page.getByText('Do poprawienia przed wysłaniem')).toBeVisible();
});

test('adds a window and a second gate', async ({ page }) => {
  await ready(page);
  await page.getByTestId('tab-openings').click();
  await page.getByRole('button', { name: 'Dodaj okno' }).click();
  await expect(page.getByText('Okno 1')).toBeVisible();
  await page.getByTestId('tab-dimensions').click();
  for (let i = 0; i < 12; i++)
    await page.getByRole('button', { name: 'Zwiększ: Szerokość' }).click();
  await page.getByTestId('tab-openings').click();
  await page.getByRole('button', { name: 'Dodaj bramę' }).click();
  await expect(page.getByText('Brama 2')).toBeVisible();
});

test('switches language to German', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'DE' }).click();
  await expect(page.getByRole('heading', { name: 'Modell wählen' })).toBeVisible();
  await page.getByTestId('tab-dimensions').click();
  await expect(page.getByRole('heading', { name: 'Maße' })).toBeVisible();
  await expect(page.getByText('Breite')).toBeVisible();
});

test('sends an inquiry and shows the thank-you screen', async ({ page }) => {
  await ready(page);
  await page.getByTestId('tab-summary').click();
  await page.getByTestId('cta-inquiry').click();
  await page.getByTestId('submit-inquiry').click();
  await expect(page.getByText('Uzupełnij to pole.')).toBeVisible();
  await page.fill('#f-name', 'Jan Testowy');
  await page.fill('#f-phone', '600 100 200');
  await page.fill('#f-email', 'jan@example.com');
  await page.fill('#f-postalCode', '34-600');
  await page.getByTestId('consent').check();
  await page.getByTestId('submit-inquiry').click();
  await expect(page.getByTestId('thanks')).toBeVisible();
  await expect(page.getByTestId('inquiry-number')).toHaveText(/DEMO-\d{4}/);
  await expect(page.locator('#thanks-link')).toHaveValue(/[?&]c=1/);
  // Closing returns to the same project.
  await page.getByTestId('thanks-close').click();
  await expect(page.getByTestId('thanks')).toBeHidden();
  await expect(page.getByTestId('summary-bar')).toContainText('3,50 × 5,50 m');
});

test('AR view loads the model and offers a QR code on desktop', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'QR fallback is shown on desktop only');
  const errors = await ready(page);
  await page.getByTestId('open-ar').click();
  await expect(page.getByTestId('ar-dialog')).toBeVisible();
  await expect(page.getByTestId('ar-qr').locator('svg, img').first()).toBeVisible({
    timeout: 20_000,
  });
  expect(errors).toEqual([]);
});

test('places the garage on a site photo and attaches it to the summary', async ({ page }) => {
  const errors = await ready(page);
  await page.getByTestId('open-photo').click();
  await expect(page.getByTestId('photo-dialog')).toBeVisible();
  await page
    .getByTestId('photo-input')
    .setInputFiles(new URL('./fixtures/dzialka.jpg', import.meta.url).pathname);
  const area = page.getByTestId('photo-area');
  await expect(area).toBeVisible();
  // The photo (4:3) is never stretched.
  const box = (await area.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(4 / 3, 1);

  // Dragging anywhere moves the garage; the turning handle follows it.
  const turn = page.getByTestId('photo-turn');
  const before = (await turn.boundingBox())!;
  const [x, y] = [box.x + box.width * 0.5, box.y + box.height * 0.5];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + box.width * 0.15, y - box.height * 0.05, { steps: 4 });
  await page.mouse.up();
  const after = (await turn.boundingBox())!;
  expect(after.x - before.x).toBeGreaterThan(box.width * 0.08);

  // The handle turns the garage without moving it.
  const angle = page.getByLabel('Obrót');
  const start = Number(await angle.inputValue());
  await page.mouse.move(after.x + 22, after.y + 22);
  await page.mouse.down();
  await page.mouse.move(after.x + 72, after.y + 22, { steps: 4 });
  await page.mouse.up();
  expect(Number(await angle.inputValue())).toBe(start + 30);

  await page.getByTestId('photo-perspective').click();
  await page.getByTestId('horizon-both').press('ArrowUp');
  await expect(page.getByTestId('horizon-left')).toBeVisible();
  await page.getByTestId('photo-save').click();
  await expect(page.getByTestId('photo-dialog')).toBeHidden({ timeout: 20_000 });
  await page.getByTestId('tab-summary').click();
  await expect(page.getByRole('img', { name: 'Zdjęcie dołączone do zapytania' })).toBeVisible();
  // Opening the dialog again keeps the photo and the position.
  await page.getByRole('button', { name: 'Zdjęcie dołączone do zapytania' }).click();
  await expect(area).toBeVisible();
  expect(Number(await angle.inputValue())).toBe(start + 30);
  expect(errors).toEqual([]);
});

test('picks a carport attached to the house and moves the house side', async ({ page }) => {
  const errors = await ready(page);
  await page.getByRole('radio', { name: 'Wiata', exact: true }).click();
  await page.getByTestId('preset-wiata-przy-domu').click();
  await expect(page.getByTestId('preset-wiata-przy-domu')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Przy ścianie domu' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page
    .getByRole('radiogroup', { name: 'Strona domu' })
    .getByRole('radio', { name: 'Prawa' })
    .click();
  await page.getByTestId('tab-openings').click();
  await expect(page.getByText('nie ma ścian z blachy')).toBeVisible();
  await page.getByTestId('tab-summary').click();
  await expect(page.getByTestId('spec')).toContainText('Wiata');
  await expect(page.getByTestId('spec')).toContainText('przy ścianie domu');
  expect(errors).toEqual([]);
});

test('builds a kennel and a garage with a side canopy', async ({ page }) => {
  const errors = await ready(page);
  await page.getByRole('radio', { name: 'Kojec', exact: true }).click();
  await page.getByTestId('preset-kojec').click();
  await expect(page.getByTestId('summary-bar')).toContainText('3,00 × 2,00 m');
  await page.getByTestId('tab-walls').click();
  await expect(
    page.getByRole('radiogroup', { name: 'Ściany: Przód' }).getByRole('radio', { name: 'Lamele' }),
  ).toHaveAttribute('aria-checked', 'true');

  await page.getByTestId('tab-model').click();
  await page.getByRole('radio', { name: 'Garaż', exact: true }).click();
  await page.getByTestId('preset-klasyczny').click();
  await page.getByTestId('tab-dimensions').click();
  await page
    .getByRole('radiogroup', { name: 'Wiata przy garażu' })
    .getByRole('radio', { name: 'Z lewej' })
    .click();
  await expect(page.getByText(/Prześwit pod wiatą: \d/)).toBeVisible();
  await page.getByTestId('tab-summary').click();
  await expect(page.getByTestId('spec')).toContainText('wiata');
  expect(errors).toEqual([]);
});

for (const [name, size] of Object.entries({
  'narrow phone': { width: 320, height: 568 },
  'phone held sideways': { width: 844, height: 390 },
})) {
  test(`layout fits a ${name}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'phone layouts only');
    await page.setViewportSize(size);
    await ready(page);
    for (const step of ['openings', 'summary']) {
      await page.getByTestId(`tab-${step}`).click();
      await expect(page.getByTestId(`tab-${step}`)).toHaveAttribute('aria-selected', 'true');
      // The step tabs scroll inside their own strip; the page itself must not move sideways.
      const app = await page
        .locator('.app')
        .evaluate((e) => ({ inner: e.scrollWidth, outer: e.clientWidth, left: e.scrollLeft }));
      expect(app.inner).toBeLessThanOrEqual(app.outer);
      expect(app.left).toBe(0);
    }
    await expect(page.getByTestId('cta-inquiry')).toBeInViewport({ ratio: 1 });
  });
}
