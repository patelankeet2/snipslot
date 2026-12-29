import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// npx playwright test -c screenshots.config.ts
// Photographs the main screens of the sample shop for the README. Not part of the test run.
export default defineConfig({
  ...base,
  testDir: './screenshots',
  retries: 0,
  reporter: 'list',
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'], timezoneId: 'Pacific/Auckland' } }],
});
