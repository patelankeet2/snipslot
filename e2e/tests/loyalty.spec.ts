import { bookingsOf, expect, pastVisits, pickSlot, test } from './fixtures';

test('a regular gets their 5th visit free with the loyalty card', async ({ openAs, shop }) => {
  const owner = await openAs('owner');
  await owner.goto('/s/snipslot/owner/barbers');
  await owner.getByLabel(/Give a free visit/).check();
  await owner.getByLabel('Which visit is free').fill('5');
  await owner.getByRole('button', { name: 'Save loyalty card' }).click();
  await expect(owner.getByText('Every 5th visit is now free')).toBeVisible();
  await pastVisits(owner, shop);

  const page = await openAs('aroha');
  await expect(page.getByText('Your next visit is free.')).toBeVisible();
  await pickSlot(page, '10:00 am');
  await expect(page.getByText('with your loyalty card')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByRole('heading', { name: 'You are booked in' })).toBeVisible();

  const [booking] = await bookingsOf(page, 'upcoming');
  expect(booking).toMatchObject({ priceAtBooking: 0, loyaltyFree: true });

  await page.goto('/bookings');
  await expect(page.getByText(/Your free visit is booked for/)).toBeVisible();
  await expect(page.getByText('Free with your loyalty card')).toBeVisible();
});
