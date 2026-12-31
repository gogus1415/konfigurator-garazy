// Records the short silent loop shown in the phone frame on the page for companies:
//   node apps/panel/e2e/server.mjs   (after pnpm build, needs DATABASE_URL; resets that database)
//   node apps/site/demo.mjs
// The page's clock is stepped frame by frame, so the film is smooth however slow the machine is.
// Playwright comes from the panel's dev dependencies; ffmpeg must be on PATH.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(path.join(root, 'apps/panel/package.json'))('@playwright/test');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8790';
const out = path.join(root, 'apps/site/src/img');
const tmp = mkdtempSync(path.join(tmpdir(), 'site-demo-'));
const FPS = 25;
const FADE = 0.5;

const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHROME_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROME_PATH }
    : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 630 },
  deviceScaleFactor: 2,
  isMobile: true,
  locale: 'pl-PL',
});
await page.clock.install();
await page.goto(`${base}/?tenant=demo&embed=1&debug=1`);
await page.getByTestId('summary-bar').waitFor();
await page.getByTestId('tab-dimensions').click();
await page.waitForTimeout(3000);
// The page shows the visitor's own name above the film, so the film carries no brand or accent.
await page.addStyleTag({
  content: `:root { --c-accent: #1e2226 !important; --c-accent-strong: #1e2226 !important; --c-accent-contrast: #fff !important }
    .panel-head, .toolbar, .stage-actions, [data-testid=gate-label] { display: none !important }
    *, *::before, *::after { transition: none !important; animation: none !important }
    #finger { position: fixed; z-index: 99; width: 44px; height: 44px; margin: -22px; border-radius: 50%;
      background: rgb(30 34 38 / 0.28); border: 2px solid rgb(255 255 255 / 0.9); pointer-events: none; opacity: 0 }`,
});
await page.evaluate(() => {
  const el = document.createElement('div');
  el.id = 'finger';
  document.body.append(el);
  // Without the buttons the garage can fill the scene.
  void window.__garage.controlsRef.current.zoomTo(1.22, false);
});
await page.waitForTimeout(500);
await page.clock.pauseAt(new Date(Date.now() + 60_000));

let n = 0;
async function frames(seconds, each) {
  const count = Math.round(seconds * FPS);
  for (let i = 1; i <= count; i++) {
    await each?.(i / count);
    await page.clock.runFor(1000 / FPS);
    const file = path.join(tmp, `${String(n++).padStart(4, '0')}.jpg`);
    writeFileSync(file, await page.screenshot({ type: 'jpeg', quality: 95 }));
  }
}
const finger = (x, y, opacity) =>
  page.evaluate(
    ([x, y, o]) => {
      const s = document.getElementById('finger').style;
      s.left = `${x}px`;
      s.top = `${y}px`;
      s.opacity = o;
    },
    [x, y, opacity],
  );
async function tap(target, after) {
  const b = await target.boundingBox();
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await finger(x, y, 1);
  await frames(0.12);
  await page.mouse.click(x, y);
  await frames(0.12);
  await finger(x, y, 0);
  await frames(after);
}

/* The story: size, colour, a look from every side. */
await frames(1);
const wider = page.getByRole('button', { name: 'Zwiększ: Szerokość' });
for (let i = 0; i < 8; i++) await tap(wider, 0.04);
await frames(0.8);
await tap(page.getByTestId('tab-walls'), 0.2);
const colors = page.getByTestId('swatches-walls');
await colors.evaluate((el) => el.scrollIntoView({ block: 'start' }));
await frames(0.9);
for (const name of ['Antracyt', 'Biały']) await tap(colors.getByRole('radio', { name }), 0.9);
const [y, from, to] = [150, 350, 40];
let turned = 0;
await finger(from, y, 1);
await frames(3.2, async (t) => {
  const eased = t * t * (3 - 2 * t);
  await page.evaluate(
    (a) => {
      const controls = window.__garage.controlsRef.current;
      void controls.rotate(a, 0, false);
      controls.dispatchEvent({ type: 'update' }); // asks for a new picture
    },
    (eased - turned) * 5.4,
  );
  turned = eased;
  await finger(from + (to - from) * eased, y, 1);
});
await finger(to, y, 0);
await frames(1.2);
await browser.close();

/* The end fades into the beginning, so the loop has no jump. */
const length = n / FPS;
const film = path.join(out, 'demo.mp4');
execFileSync('ffmpeg', [
  ...['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(tmp, '%04d.jpg')],
  '-filter_complex',
  `[0]scale=640:-2,format=yuv420p,split[a][b];[a]trim=${FADE},setpts=PTS-STARTPTS[m];` +
    `[b]trim=0:${FADE},setpts=PTS-STARTPTS[s];[m][s]xfade=fade:duration=${FADE}:offset=${length - 2 * FADE}`,
  ...['-c:v', 'libx264', '-preset', 'veryslow', '-crf', '27', '-movflags', '+faststart', film],
]);
execFileSync('ffmpeg', [
  ...['-y', '-loglevel', 'error', '-i', film, '-frames:v', '1', '-quality', '82'],
  path.join(out, 'demo.webp'),
]);
console.log(`${n} frames, ${tmp}`);
