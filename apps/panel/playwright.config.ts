import { defineConfig, devices } from '@playwright/test';

// Full-stack test: configurator → API → panel, on the production build.
// Needs: pnpm build, DATABASE_URL (schema is reset), psql on PATH.
const chromePath = process.env.PLAYWRIGHT_CHROME_PATH;
const launchOptions = {
  ...(chromePath ? { executablePath: chromePath } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
};

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: 'http://127.0.0.1:8790', trace: 'retain-on-failure', launchOptions },
  projects: [
    {
      name: 'mobile',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        launchOptions,
      },
    },
    {
      name: 'desktop',
      testMatch: ['quotes.spec.ts', 'home.spec.ts', 'customers.spec.ts', 'site.spec.ts'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, launchOptions },
    },
  ],
  webServer: {
    command: 'node e2e/server.mjs',
    url: 'http://127.0.0.1:8790/api/health',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
