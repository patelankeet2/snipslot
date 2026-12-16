import { addBookingToday, expect, test } from './fixtures';

test('a barber signs in to see and finish their own day, and add time off', async ({
  openAs,
  shop,
}) => {
  // the owner lets Tane sign in as Jordan
  const owner = await openAs('owner');
  await owner.goto('/s/snipslot/owner/barbers');
  await owner.getByLabel('Google email for Jordan').fill(shop.tane.email);
  await owner.getByRole('button', { name: 'Invite' }).first().click();
  await expect(owner.getByText(`${shop.tane.email} · Signs in`)).toBeVisible();
  await addBookingToday(owner, shop);

  const barber = await openAs('tane');
  await barber.goto('/');
  await expect(barber).toHaveURL(/\/s\/snipslot\/staff\/today$/);
  await expect(barber.getByRole('heading', { name: 'My day' })).toBeVisible();
  // their day, without the owner's tools
  await expect(barber.getByRole('button', { name: 'Add booking' })).toHaveCount(0);
  const row = barber.getByRole('listitem').filter({ hasText: 'Aroha' });
  await row.getByRole('button', { name: 'Completed' }).click();
  await expect(row.getByText('Completed', { exact: true })).toBeVisible();

  await barber.getByRole('link', { name: 'Time off' }).first().click();
  await expect(barber.getByRole('heading', { name: 'Your time off' })).toBeVisible();
  await expect(barber.getByLabel('Who')).toHaveCount(0);
  await barber.getByLabel(/Reason/).fill('Dentist');
  await barber.getByRole('button', { name: 'Add time off' }).click();
  await expect(barber.locator('.time-off-list')).toContainText('Jordan');

  // an owner page, eg from a notification, leads back to their own day
  await barber.goto('/s/snipslot/owner/dashboard');
  await expect(barber.getByRole('heading', { name: 'My day' })).toBeVisible();
});
