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

  // other customers see the rating and can read the words, with a first name
  const tane = await openAs('tane');
  await tane.goto('/s/snipslot/book');
  await tane.getByRole('button', { name: /5\.0 from 1 review/ }).click();
  const dialog = tane.getByRole('dialog', { name: /Reviews of/ });
  await expect(dialog.getByText('Best fade in town')).toBeVisible();
  await expect(dialog.getByText(/^Aroha · /)).toBeVisible();
  await dialog.getByRole('button', { name: /Close/ }).click();
  await tane.getByRole('button', { name: /Skin Fade/ }).click();
  await expect(tane.getByLabel('Rated 5 out of 5 by 1 customers')).toBeVisible();

  await owner.goto('/owner/dashboard');
  await expect(owner.getByText('Best fade in town')).toBeVisible();

  // the owner answers in public, then hides it
  await owner.getByRole('link', { name: 'All reviews' }).click();
  await owner.getByRole('button', { name: 'Reply' }).click();
  await owner.getByLabel('Your reply').fill('Thanks Aroha, see you next time');
  await owner.getByRole('button', { name: 'Save reply' }).click();
  await expect(owner.getByText('Thanks Aroha, see you next time')).toBeVisible();

  await tane.goto('/s/snipslot/book');
  await tane.getByRole('button', { name: /Read reviews/ }).click();
  await expect(tane.getByText('Thanks Aroha, see you next time')).toBeVisible();

  await owner.getByRole('button', { name: 'Hide' }).click();
  await expect(owner.getByText('Hidden', { exact: true })).toBeVisible();
  await tane.goto('/s/snipslot/book');
  await expect(tane.getByRole('button', { name: /Read reviews/ })).toHaveCount(0);

  // Aroha changes her mind within the week
  await page.getByRole('button', { name: 'Edit review' }).click();
  await page.getByRole('radio', { name: '4 stars, Very good' }).check({ force: true });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByLabel('You gave 4 out of 5')).toBeVisible();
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

test('a customer books a past visit again with the same barber', async ({ openAs, shop }) => {
  const owner = await openAs('owner');
  await addBookingToday(owner, shop);
  await owner.goto('/owner/today');
  await owner.getByRole('button', { name: 'Completed' }).click();
  await expect(owner.getByText('marked as completed')).toBeVisible();

  const page = await openAs('aroha');
  await page.goto('/bookings');
  await page.getByRole('tab', { name: 'Past' }).click();
  await page.getByRole('link', { name: 'Book again' }).click();
  // straight to picking a time, the service and barber are already chosen
  await expect(page.getByRole('heading', { name: 'Choose a day' })).toBeVisible();
  await pickDay(page);
  await page.getByRole('radio', { name: '10:00 am', exact: true }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const summary = page.locator('.summary-list');
  await expect(summary).toContainText('Skin Fade');
  await expect(summary).toContainText('Jordan');
});
