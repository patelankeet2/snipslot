import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { addBookingToday, book, expect, test } from './fixtures';

// An automatic check against the WCAG 2.1 AA rules on every main screen, with real data
// on it. It cannot catch everything (a person with a screen reader still should), but it
// stops the common mistakes from coming back: missing labels, low contrast, bad roles.
async function expectNoViolations(page: Page, screen: string) {
  await page.waitForLoadState('networkidle');
  // a dialog fading in is see through for a moment, which would read as low contrast
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        // one cut short (eg a dialog closed) is just as done
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const summary = violations.map(
    (v) =>
      `${screen}: ${v.id} (${v.impact}) ${v.help}, ${v.nodes.map((n) => n.target).join(' | ')}`,
  );
  expect(summary).toEqual([]);
}

test('customer screens meet WCAG 2.1 AA', async ({ openAs }) => {
  const page = await openAs('aroha');
  await expectNoViolations(page, 'booking');
  await book(page, '10:00 am');
  await expectNoViolations(page, 'booked');

  await page.goto('/bookings');
  await expect(page.getByRole('heading', { name: 'My bookings' })).toBeVisible();
  await expectNoViolations(page, 'my bookings');

  await page.goto('/profile');
  await expectNoViolations(page, 'profile');

  await page.goto('/shops');
  await expectNoViolations(page, 'shops');
});

test('owner screens meet WCAG 2.1 AA', async ({ openAs, shop }) => {
  const owner = await openAs('owner');
  await addBookingToday(owner, shop);

  await owner.goto('/owner/today');
  await expect(owner.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await expectNoViolations(owner, 'schedule');

  await owner.getByRole('button', { name: /About Aroha/ }).click();
  await expectNoViolations(owner, 'customer card');
  await owner.getByRole('button', { name: 'Close' }).click();

  await owner.getByRole('button', { name: 'Add booking' }).click();
  await expectNoViolations(owner, 'add booking');
  await owner.getByRole('button', { name: 'Close' }).click();

  for (const [path, heading] of [
    ['/owner/dashboard', 'Dashboard'],
    ['/owner/services', 'Services'],
    ['/owner/barbers', 'Barbers and hours'],
    ['/owner/reviews', 'Reviews'],
  ]) {
    await owner.goto(path);
    await expect(owner.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await expectNoViolations(owner, heading);
  }
});
