import { expect, test } from './fixtures';

const CONTROL = 'http://localhost:4101';

test('someone opens a shop, sets it up, and customers see it once an admin approves', async ({
  openAs,
  openWith,
  request,
}) => {
  // Aroha asks to open a shop from the shop list
  const aroha = await openAs('aroha');
  await aroha.goto('/shops');
  await aroha.getByLabel('Shop name').fill('Aroha Cuts');
  await expect(aroha.getByText('snipslot.vercel.app/s/aroha-cuts')).toBeVisible();
  await aroha.getByRole('button', { name: 'Set up my shop' }).click();

  // she runs it at once, but it is not open to customers yet
  await expect(aroha).toHaveURL(/\/s\/aroha-cuts\/owner\/services$/);
  await expect(aroha.getByText('Your shop is waiting for approval')).toBeVisible();
  await aroha.getByRole('button', { name: 'Add service' }).first().click();
  const form = aroha.getByRole('dialog', { name: 'Add a service' });
  await form.getByLabel('Name').fill('Aroha Fade');
  await form.getByLabel('Price (NZD)').fill('30');
  await form.getByRole('button', { name: 'Add service' }).click();
  await expect(aroha.getByRole('heading', { name: 'Aroha Fade' })).toBeVisible();

  const tane = await openAs('tane');
  await tane.goto('/shops');
  await expect(tane.getByRole('link', { name: /SnipSlot Barbers/ })).toBeVisible();
  await expect(tane.getByText('Aroha Cuts')).toHaveCount(0);

  // the admin approves it from the admin page
  const { token } = await (await request.post(`${CONTROL}/admin`)).json();
  const admin = await openWith(token);
  await admin.goto('/profile');
  await admin.getByRole('link', { name: /Admin/ }).click();
  const row = admin.getByRole('listitem').filter({ hasText: 'Aroha Cuts' });
  await expect(row).toContainText('Waiting for approval');
  await row.getByRole('button', { name: 'Approve' }).click();
  await expect(row).toContainText('Open');

  // now customers can find it
  await tane.reload();
  await tane.getByRole('link', { name: /Aroha Cuts/ }).click();
  await expect(tane).toHaveURL(/\/s\/aroha-cuts\/book$/);
  // no barbers yet, so the shop says so instead of offering times
  await expect(tane.getByText('Booking opens soon')).toBeVisible();
});

test('the admin page is only for admins', async ({ openAs }) => {
  const owner = await openAs('owner');
  await owner.goto('/admin');
  await expect(owner.getByText('This page is only for platform admins.')).toBeVisible();
  expect((await owner.request.get('/api/admin/shops')).status()).toBe(403);
});
