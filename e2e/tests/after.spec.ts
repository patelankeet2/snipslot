import { addBookingToday, expect, fillUp, pickDay, test } from './fixtures';

test('a customer rates a completed visit and the owner reads it', async ({ openAs, shop }) => {
  const owner = await openAs('owner');
  await addBookingToday(owner, shop);
  await owner.goto('/owner/today');
  await owner.getByRole('button', { name: 'Completed' }).click();
  await expect(owner.getByText('marked as completed')).toBeVisible();

  const page = await openAs('aroha');
  await page.goto('/bookings');
  await page.getByRole('tab', { name: 'Past' }).click();
  await page.getByRole('button', { name: 'Rate this visit' }).click();
  await page.getByRole('radio', { name: '5 stars, Excellent' }).check({ force: true });
  await page.getByLabel('Anything to add').fill('Best fade in town');
  await page.getByRole('button', { name: 'Send review' }).click();
  await expect(page.getByLabel('You gave 5 out of 5')).toBeVisible();

  // other customers see the average, not the words
  const tane = await openAs('tane');
  await tane.getByRole('button', { name: /Skin Fade/ }).click();
  await expect(tane.getByLabel('Rated 5 out of 5 by 1 customers')).toBeVisible();
  await expect(tane.getByText('Best fade in town')).toHaveCount(0);

  await owner.goto('/owner/dashboard');
  await expect(owner.getByText('Best fade in town')).toBeVisible();
});

test('a customer joins the waitlist of a full day and leaves it', async ({ openAs, shop }) => {
  const page = await openAs('aroha');
  await fillUp(page, shop);
  await page.getByRole('button', { name: /Skin Fade/ }).click();
  await page.getByRole('button', { name: /Jordan/ }).click();
  await pickDay(page);
  await page.getByRole('button', { name: 'Join the waitlist' }).click();
  await expect(page.getByText('You are on the waitlist')).toBeVisible();

  await page.getByRole('link', { name: 'My bookings' }).first().click();
  await expect(page.getByRole('heading', { name: 'Waitlist' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('heading', { name: 'Waitlist' })).toHaveCount(0);
});
