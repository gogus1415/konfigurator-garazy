// Regenerates the pictures on the page for companies from the running app:
//   node apps/panel/e2e/server.mjs   (after pnpm build, needs DATABASE_URL; resets that database)
//   node apps/site/images.mjs
// Playwright comes from the panel's dev dependencies, sharp from the API, pdftoppm from poppler.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { yard } from './yard.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(path.join(root, 'apps/panel/package.json'))('@playwright/test');
const sharp = createRequire(path.join(root, 'apps/api/package.json'))('sharp');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8790';
const out = path.join(root, 'apps/site/src/img');
const tmp = mkdtempSync(path.join(tmpdir(), 'site-img-'));

const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHROME_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROME_PATH }
    : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const save = (input, name, width, height, extra = {}) =>
  sharp(input)
    .resize({ width, height, fit: 'cover', position: 'top', ...extra })
    .webp({ quality: 82 })
    .toFile(path.join(out, `${name}.webp`));

/* Configurator: poster of the hero and single models. */
const open = async (viewport, deviceScaleFactor) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor, locale: 'pl-PL' });
  await page.goto(`${base}/?tenant=demo&embed=1`);
  await page.getByTestId('summary-bar').waitFor();
  await page.waitForTimeout(3000);
  return page;
};
const desk = await open({ width: 1280, height: 720 }, 1);
await save(await desk.screenshot(), 'konfigurator', 1280, 720);
await sharp(await desk.screenshot())
  .resize(1200, 630, { fit: 'cover', position: 'left' })
  .jpeg({ quality: 82 })
  .toFile(path.join(root, 'apps/site/public/podglad.jpg'));
await desk.getByRole('button', { name: 'DE', exact: true }).click();
await desk.waitForTimeout(500);
await save(await desk.screenshot(), 'niemiecki', 1280, 720);
await desk.getByRole('button', { name: 'PL', exact: true }).click();
await desk.getByRole('button', { name: 'Wymiary', exact: true }).click();
for (const [tab, preset, name] of [
  ['Garaż', 'modern-plaski', 'm-modern'],
  ['Garaż', 'garaz-wiatka', 'm-wiatka'],
  ['Wiata', 'wiata-podwojna', 'm-wiata'],
  ['Kojec', 'kojec', 'm-kojec'],
]) {
  await desk.getByRole('radio', { name: tab, exact: true }).click();
  await desk.getByTestId(`preset-${preset}`).click();
  await desk.waitForTimeout(3000);
  // The scene without the buttons lying on it.
  await desk.addStyleTag({
    content: '.toolbar, .stage-actions { visibility: hidden }',
  });
  const png = await desk.screenshot({ clip: { x: 0, y: 110, width: 800, height: 525 } });
  await save(png, name, 640, 420);
}
/* A garage placed on a yard with the real photo tool. */
const placed = await open({ width: 1280, height: 900 }, 1);
await placed.getByTestId('open-photo').click();
const plot = path.join(tmp, 'plot.jpg');
await sharp(Buffer.from(yard())).jpeg({ quality: 92 }).toFile(plot);
await placed.getByTestId('photo-input').setInputFiles(plot);
await placed.getByTestId('photo-area').waitFor();
await placed.getByLabel('Obrót').fill('35');
await placed.waitForTimeout(1500);
const [download] = await Promise.all([
  placed.waitForEvent('download'),
  placed.getByText('Pobierz PNG').click(),
]);
await save(await download.path(), 'dzialka', 720, 960);

const PHONE = { width: 390, height: 844 };

/* The same configurator under invented brands; with OUT_DIR also large versions for ads. */
const page = await browser.newPage({
  viewport: { width: 1320, height: 900 },
  deviceScaleFactor: 2,
  locale: 'pl-PL',
});
await page.goto(`${base}/dla-firm`);
await page.locator('.mock__view.is-ready').waitFor();
for (const id of ['modrogar', 'blachotka', 'wiatowisko', 'garaznik']) {
  await page.locator(`[data-sample="${id}"]`).click();
  await page.waitForTimeout(3000);
  const png = await page.locator('#mock').screenshot();
  await sharp(png)
    .resize({ width: 1000 })
    .webp({ quality: 82 })
    .toFile(path.join(out, `marka-${id}.webp`));
  if (process.env.OUT_DIR) writeFileSync(path.join(process.env.OUT_DIR, `${id}.png`), png);
}

const small = await browser.newPage({ viewport: PHONE, deviceScaleFactor: 2, locale: 'pl-PL' });
await small.goto(`${base}/dla-firm`);
await small.addStyleTag({ content: '.mock__close { display: none !important }' });
for (const id of ['modrogar', 'blachotka', 'wiatowisko', 'garaznik']) {
  await small.locator(`[data-sample="${id}"]`).click();
  await small.locator('#m-start').click();
  await small.locator('.mock__view.is-ready').waitFor();
  await small.waitForTimeout(3500);
  await save(await small.screenshot(), `marka-${id}-telefon`, 560, 1212);
  await small.keyboard.press('Escape');
}

/* Panel, with the samples every visitor gets. */
const panel = await browser.newPage({
  viewport: { width: 1200, height: 750 },
  deviceScaleFactor: 1.5,
  locale: 'pl-PL',
});
await panel.goto(`${base}/dla-firm`);
await panel.evaluate(() =>
  fetch('/api/panel/auth/demo', { method: 'POST', headers: { 'x-garage': '1' } }),
);
/** The same view for wide screens and for a phone. */
const shot = async (name, reveal) => {
  await reveal?.();
  await save(await panel.screenshot(), name, 1200, 750);
  await panel.setViewportSize({ width: 390, height: 500 });
  await panel.waitForTimeout(1500);
  await reveal?.();
  await save(await panel.screenshot(), `${name}-telefon`, 780, 1000);
  await panel.setViewportSize({ width: 1200, height: 750 });
  await panel.waitForTimeout(500);
};
const hideNotice = () => panel.addStyleTag({ content: '.demo-notice { display: none }' });
await panel.goto(`${base}/panel/`);
await panel.getByTestId('chart').waitFor();
await hideNotice();
await shot('start');
await panel.getByRole('link', { name: 'Zapytania', exact: true }).click();
await panel.getByTestId('inquiry-table').locator('tbody tr').first().click();
await panel.locator('.viewer canvas').waitFor();
await panel.waitForTimeout(3000);
// On a phone the model is further down.
await shot('zapytanie', () =>
  panel.locator('.viewer').evaluate((el) => {
    if (window.innerWidth < 600)
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 110);
  }),
);
await shot('wycena', () =>
  panel
    .getByRole('heading', { name: 'Wycena wewnętrzna' })
    .first()
    .evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90)),
);

/* A sample offer made in the panel, with 3D pictures: the PDF itself, its first page and drawing. */
await panel.getByTestId('create-quote').click();
await panel.getByRole('button', { name: 'Montaż' }).click();
await panel.getByText('Zapisano', { exact: true }).waitFor();
const [offer] = await Promise.all([
  panel.waitForEvent('download'),
  panel.getByRole('button', { name: 'Pobierz PDF' }).click(),
]);
await offer.saveAs(path.join(tmp, 'o.pdf'));
copyFileSync(path.join(tmp, 'o.pdf'), path.join(root, 'apps/site/src/przykladowa-oferta.pdf'));
execFileSync('pdftoppm', ['-r', '110', '-png', path.join(tmp, 'o.pdf'), path.join(tmp, 'p')]);
const pages = execFileSync('ls', [tmp], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f.endsWith('.png'));
const sheet = (f) =>
  sharp(path.join(tmp, f))
    .resize({ width: 500 })
    .extend({ top: 1, bottom: 1, left: 1, right: 1, background: '#C9CDD2' })
    .png()
    .toBuffer();
const two = await Promise.all([sheet(pages[0]), sheet(pages[2])]);
const h = 750;
const crop = await Promise.all(
  two.map((b) =>
    sharp(b)
      .extract({ left: 0, top: 0, width: 502, height: h - 48 })
      .toBuffer(),
  ),
);
await sharp({ create: { width: 1200, height: h, channels: 3, background: '#EEF0F2' } })
  .composite([
    { input: crop[0], left: 72, top: 48 },
    { input: crop[1], left: 626, top: 48 },
  ])
  .webp({ quality: 84 })
  .toFile(path.join(out, 'oferta.webp'));
await sharp({ create: { width: 780, height: 1000, channels: 3, background: '#EEF0F2' } })
  .composite([
    {
      input: await sharp(path.join(tmp, pages[0]))
        .resize({ width: 700 })
        .extract({ left: 0, top: 0, width: 700, height: 960 })
        .toBuffer(),
      left: 40,
      top: 40,
    },
  ])
  .webp({ quality: 84 })
  .toFile(path.join(out, 'oferta-telefon.webp'));
await browser.close();
