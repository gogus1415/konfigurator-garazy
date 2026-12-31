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
  await expect(page.getByText('Breite', { exact: true })).toBeVisible();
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
  const canopies = page.getByTestId('annex-sides');
  await canopies.getByRole('button', { name: 'Z lewej' }).click();
  await canopies.getByRole('button', { name: 'Z przodu' }).click();
  await expect(page.getByText(/Prześwit pod wiatą: \d/)).toHaveCount(2);
  await page.getByTestId('tab-summary').click();
  await expect(page.getByTestId('spec')).toContainText('wiata');
  expect(errors).toEqual([]);
});

test('recess, pitch, overhang, section and new sheets reach the summary and the link', async ({
  page,
}) => {
  const errors = await ready(page);
  await page.getByTestId('preset-ocieplany-wneka').click();
  await page.getByTestId('tab-dimensions').click();
  const corners = page.getByTestId('recess-corners');
  await expect(corners.getByRole('button', { name: 'Przód, prawy' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // The gate fills the other front corner: a clear message instead of a broken wall.
  await corners.getByRole('button', { name: 'Przód, lewy' }).click();
  await expect(page.getByText('Wnęka nie zmieści się obok bramy')).toBeVisible();
  await page.getByTestId('tab-roof').click();
  await page.getByTestId('roof-pitch').getByRole('radio', { name: '10°' }).click();
  await page.getByTestId('roof-overhang').getByRole('radio', { name: '1,00 m' }).click();
  await page.getByTestId('tab-walls').click();
  await page.getByTestId('cladding-rabek').click();
  await page.getByTestId('tab-addons').click();
  await page.getByTestId('frame-profiles').getByRole('radio', { name: '40×60 mm' }).click();
  await page.getByTestId('tab-summary').click();
  const check = async () => {
    const spec = page.getByTestId('spec');
    await expect(spec).toContainText('wnęka: przód, prawy, 2,00 × 2,00 m');
    await expect(spec).toContainText('10,0°');
    await expect(spec).toContainText('Wysunięcie dachu z przodu: 1,00 m');
    await expect(spec).toContainText('Blacha na rąbek');
    await expect(spec).toContainText('40×60 mm');
  };
  await check();
  await page.waitForTimeout(600);
  await page.reload();
  await page.getByTestId('tab-summary').click();
  await check();
  expect(errors).toEqual([]);
});

test('dimensions, step names and the call button are there from the start', async ({
  page,
}, info) => {
  await ready(page);
  await expect(page.getByTestId('gate-label')).toHaveText(/^(Wjazd )?3,00 × 2,00 m$/);
  for (const name of ['Model', 'Wymiary', 'Dach', 'Ściany', 'Bramy', 'Dodatki', 'Zapytanie'])
    await expect(page.locator('.step-tab__label', { hasText: name })).toBeInViewport({ ratio: 1 });
  const call = page.getByTestId('call');
  await expect(call).toHaveAttribute('href', 'tel:000000100');
  await expect(call).toContainText(info.project.name === 'mobile' ? 'Zadzwoń' : '000 000 100');
  expect((await call.boundingBox())!.height).toBeGreaterThanOrEqual(44);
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
