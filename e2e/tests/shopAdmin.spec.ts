import { expect, test } from './fixtures';

const CONTROL = 'http://localhost:4101';

test('the admin hands a shop to someone else and takes it back', async ({
  shop,
  openWith,
  request,
}) => {
  await request.post(`${CONTROL}/second-shop`);
  const { token } = await (await request.post(`${CONTROL}/admin`)).json();
  const admin = await openWith(token);
  await admin.goto('/admin');

  const row = admin
    .getByRole('listitem')
    .filter({ has: admin.getByRole('heading', { name: 'North Cuts' }) });
  const owners = row.getByRole('list', { name: 'Owners of North Cuts' });
  await expect(owners).toContainText('Nina');
  // the only owner cannot be removed, the shop would have nobody
  await expect(row.getByRole('button', { name: /^Remove/ })).toHaveCount(0);

  await row.getByLabel('Email of a new owner for North Cuts').fill(shop.tane.email);
  await row.getByRole('button', { name: 'Add owner' }).click();
  await expect(owners).toContainText('Tane');

  await row.getByRole('button', { name: 'Remove Tane from North Cuts' }).click();
  await admin.getByRole('button', { name: 'Remove owner' }).click();
  await expect(owners).not.toContainText('Tane');
  await expect(owners).toContainText('Nina');
});

test('the owner moves the shop to another time zone', async ({ openAs }) => {
  const owner = await openAs('owner');
  await owner.goto('/s/snipslot/owner/barbers');
  const zone = owner.getByLabel('Shop time zone');
  await expect(zone).toHaveValue('Pacific/Auckland');
  await zone.selectOption('Australia/Perth');
  await owner.getByRole('button', { name: 'Save time zone' }).click();
  await expect(owner.getByText('Time zone saved')).toBeVisible();

  await owner.reload();
  await expect(owner.getByLabel('Shop time zone')).toHaveValue('Australia/Perth');
});

test('a customer of a suspended shop can still cancel, and do nothing else', async ({
  shop,
  openAs,
  request,
}) => {
  await request.post(`${CONTROL}/second-shop`);
  await request.post(`${CONTROL}/suspend-north`, { data: { customerId: shop.aroha.id } });

  const aroha = await openAs('aroha');
  await aroha.goto('/bookings');
  const card = aroha.getByRole('listitem').filter({ hasText: 'This shop is closed for now' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: /Reschedule/ })).toHaveCount(0);

  await card.getByRole('button', { name: 'Cancel', exact: true }).click();
  await aroha.getByRole('button', { name: 'Cancel booking' }).click();
  await expect(aroha.getByText('This shop is closed for now')).toHaveCount(0);
});
