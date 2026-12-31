import { defineConfig, devices } from '@playwright/test';

/** These need the production build: its service worker, and the headers it is served with. */
const PRODUCTION = ['**/offline.spec.ts', '**/production-headers.spec.ts'];

export default defineConfig({
  testDir: './tests/browser',
  timeout: 30000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://127.0.0.1:5173', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: [
    {
      command: 'npm run dev -- --port 5173 --strictPort',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run preview -- --port 4173 --strictPort',
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: !process.env.CI,
    },
  ],
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: PRODUCTION },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: PRODUCTION },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testIgnore: PRODUCTION },
    // Language cases set their own phone size; running them again under mobile emulation adds nothing.
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 7'] },
      testIgnore: [...PRODUCTION, '**/language.spec.ts'],
    },
    {
      name: 'mobile-webkit-sky-export',
      use: { ...devices['iPhone 13'] },
      testMatch: ['**/sky-artwork-export.spec.ts', '**/sky-artwork-creator.spec.ts'],
    },
    {
      name: 'offline-chromium',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:4173' },
      testMatch: PRODUCTION,
    },
  ],
});
