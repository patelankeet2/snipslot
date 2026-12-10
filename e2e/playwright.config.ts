import { defineConfig, devices } from '@playwright/test';

const APP_URL = 'http://localhost:4273';
const API_URL = 'http://localhost:4100';

export default defineConfig({
  testDir: './tests',
  // every test resets the same database, so they run one at a time
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // in CI, failures also show as annotations on the run summary
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: APP_URL,
    locale: 'en-NZ',
    // on purpose far from the shop, since times must always show in shop time
    timezoneId: 'Europe/London',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // the booking flow is mostly used on a phone
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /booking\.spec/ },
  ],
  webServer: [
    {
      command: 'npm run e2e:server',
      cwd: '../server',
      url: `${API_URL}/api/health`,
      // the payment page sends people back to this address
      env: { CLIENT_ORIGIN: APP_URL },
      timeout: 180_000,
      reuseExistingServer: false,
    },
    {
      // the real production build, because the service worker is part of what we test
      command: 'npm run build && npx vite preview --port 4273 --strictPort',
      cwd: '../client',
      url: APP_URL,
      timeout: 180_000,
      reuseExistingServer: false,
      env: { API_PROXY_TARGET: API_URL, VITE_API_BASE: '', VITE_GOOGLE_CLIENT_ID: 'e2e-client-id' },
    },
  ],
});
