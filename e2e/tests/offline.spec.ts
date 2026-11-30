import type { Page } from '@playwright/test';
import { book, bookingsOf, expect, test, waitForServiceWorker } from './fixtures';

// book, open the list so it is saved on the device, then lose the connection
async function goOfflineWithBooking(page: Page) {
  await book(page, '10:00 am');
  await page.getByRole('link', { name: 'View my bookings' }).click();
  await expect(page.getByText('10:00 am to 10:45 am')).toBeVisible();
  await waitForServiceWorker(page);
  await page.context().setOffline(true);
  await expect(page.getByText('You are offline. Showing saved data')).toBeVisible();
}

async function cancelOnScreen(page: Page) {
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await expect(page.getByText('Waiting to sync: cancellation')).toBeVisible();
}

test('the app opens offline and still shows the bookings', async ({ openAs }) => {
  const page = await openAs('aroha');
  await goOfflineWithBooking(page);
  await page.reload();
  await expect(page.getByText('10:00 am to 10:45 am')).toBeVisible();
});

test('a cancellation made offline survives a reload and is sent on reconnect', async ({
  openAs,
}) => {
  const page = await openAs('aroha');
  await goOfflineWithBooking(page);
  await cancelOnScreen(page);

  await page.reload();
  await expect(page.getByText('Waiting to sync: cancellation')).toBeVisible();

  await page.context().setOffline(false);
  await expect(page.getByText('No upcoming bookings')).toBeVisible({ timeout: 20_000 });
  const [booking] = await bookingsOf(page, 'past');
  expect(booking.status).toBe('cancelled');
});

test('a change the server refuses is dropped and explained', async ({ openAs }) => {
  const page = await openAs('aroha');
  await goOfflineWithBooking(page);
  await cancelOnScreen(page);

  // meanwhile the owner cancels the same booking
  const owner = await openAs('owner');
  const today = new Date();
  const days = Array.from({ length: 16 }, (_, i) =>
    new Date(today.getTime() + i * 86_400_000).toISOString().slice(0, 10),
  );
  for (const date of days) {
    const { bookings } = await (
      await owner.request.get(`/api/bookings/schedule?date=${date}`)
    ).json();
    for (const b of bookings) {
      expect((await owner.request.delete(`/api/bookings/${b.id}`)).ok()).toBe(true);
    }
  }

  await page.context().setOffline(false);
  await expect(page.getByText(/could not be saved: This booking is already cancelled/)).toBeVisible(
    { timeout: 20_000 },
  );
  await expect(page.getByText('Waiting to sync')).toHaveCount(0);
});

test('a short API outage does not sign people out or lose queued changes', async ({ openAs }) => {
  const page = await openAs('aroha');
  await goOfflineWithBooking(page);
  await cancelOnScreen(page);

  // the network is back, but the API is still waking up and answers 503
  await page
    .context()
    .route('**/api/**', (route) =>
      route.fulfill({ status: 503, json: { error: { code: 'DOWN', message: 'Waking up' } } }),
    );
  await page.context().setOffline(false);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'My bookings' })).toBeVisible();

  await page.context().unroute('**/api/**');
  await page.reload();
  await expect(page.getByText('No upcoming bookings')).toBeVisible({ timeout: 20_000 });
  const [booking] = await bookingsOf(page, 'past');
  expect(booking.status).toBe('cancelled');
});
