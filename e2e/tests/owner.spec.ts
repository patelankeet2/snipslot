import { addBookingToday, book, expect, test } from './fixtures';

test('a new service shows up for customers', async ({ openAs }) => {
  const owner = await openAs('owner');
  await owner.goto('/owner/services');
  await owner.getByRole('button', { name: 'Add service' }).first().click();

  const form = owner.getByRole('dialog', { name: 'Add a service' });
  await form.getByLabel('Name').fill('Kids Cut');
  await form.getByLabel('Duration (minutes)').fill('32');
  await form.getByLabel('Price (NZD)').fill('25');
  await form.getByRole('button', { name: 'Add service' }).click();
  // 32 is not a 5 minute step, so nothing is saved yet
  await expect(form.getByLabel('Duration (minutes)')).toHaveAttribute('aria-invalid', 'true');

  await form.getByLabel('Duration (minutes)').fill('30');
  await form.getByRole('button', { name: 'Add service' }).click();
  await expect(owner.getByRole('heading', { name: 'Kids Cut' })).toBeVisible();

  const customer = await openAs('aroha');
  await expect(customer.getByRole('button', { name: /Kids Cut/ })).toContainText('$25');
});

test('a service with bookings is archived, not deleted', async ({ openAs }) => {
  await book(await openAs('aroha'), '10:00 am');

  const owner = await openAs('owner');
  await owner.goto('/owner/services');
  const card = owner.getByRole('listitem').filter({ hasText: 'Skin Fade' });
  await card.getByRole('button', { name: 'Delete' }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(card.getByText('Archived')).toBeVisible();
});

test('the owner marks an appointment as completed', async ({ openAs, shop }) => {
  const owner = await openAs('owner');
  await addBookingToday(owner, shop);
  await owner.goto('/owner/today');

  const row = owner.getByRole('listitem').filter({ hasText: 'Aroha' });
  await expect(row).toContainText('9:00 am');
  await row.getByRole('button', { name: 'Completed' }).click();
  await expect(row.getByText('Completed', { exact: true })).toBeVisible();
  await expect(row.getByRole('button')).toHaveCount(0);

  // and it counts on the dashboard straight away
  await owner.getByRole('link', { name: 'Dashboard' }).click();
  const tile = (name: string) => owner.locator('.stat').filter({ hasText: name });
  await expect(tile('Revenue')).toContainText('$45.00');
  await expect(tile('No-show rate')).toContainText('0%');
  await expect(owner.getByRole('cell', { name: '1', exact: true })).toBeVisible();

  // the chart can be read with the keyboard alone
  await owner.getByRole('group', { name: /Revenue chart/ }).press('ArrowLeft');
  await expect(owner.getByText('1 appointment', { exact: true })).toBeVisible();
});
