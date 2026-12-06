import { expect, test } from './fixtures';

const CONTROL = 'http://localhost:4101';

test('a customer books at two shops, and each owner only sees their own', async ({
  page: _page,
  openAs,
  openWith,
  request,
}) => {
  const north = await (await request.post(`${CONTROL}/second-shop`)).json();

  // with two shops and no choice yet, the app asks where to book
  const aroha = await openAs('aroha');
  await expect(aroha).toHaveURL(/\/shops$/);
  await aroha.getByRole('link', { name: /North Cuts/ }).click();
  await expect(aroha).toHaveURL(/\/s\/north\/book$/);
  await expect(aroha.getByText('At North Cuts.')).toBeVisible();

  await aroha.getByRole('button', { name: /Skin Fade/ }).click();
  await aroha.getByRole('button', { name: /Jordan/ }).click();
  await aroha
    .getByRole('radiogroup', { name: 'Choose a day' })
    .getByRole('radio', { disabled: false })
    .last()
    .click();
  await aroha.getByRole('radio', { name: '10:00 am', exact: true }).click();
  await aroha.getByRole('button', { name: 'Continue' }).click();
  await aroha.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(aroha.getByRole('heading', { name: 'You are booked in' })).toBeVisible();

  // "Book" now goes back to the shop chosen last time
  await aroha.getByRole('link', { name: 'Book' }).first().click();
  await expect(aroha).toHaveURL(/\/s\/north\/book$/);

  // and a booking at the first shop too
  await aroha.goto('/s/snipslot/book');
  await aroha.getByRole('button', { name: /Skin Fade/ }).click();
  await aroha.getByRole('button', { name: /Jordan/ }).click();
  await aroha
    .getByRole('radiogroup', { name: 'Choose a day' })
    .getByRole('radio', { disabled: false })
    .last()
    .click();
  await aroha.getByRole('radio', { name: '11:00 am', exact: true }).click();
  await aroha.getByRole('button', { name: 'Continue' }).click();
  await aroha.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(aroha.getByRole('heading', { name: 'You are booked in' })).toBeVisible();

  // one list, each booking with its shop, and each can be cancelled in its own shop
  await aroha.goto('/bookings');
  await expect(aroha.getByText('at North Cuts')).toBeVisible();
  await expect(aroha.getByText('at SnipSlot Barbers')).toBeVisible();
  const northCard = aroha.getByRole('listitem').filter({ hasText: 'at North Cuts' });
  await northCard.getByRole('button', { name: 'Cancel', exact: true }).click();
  await aroha.getByRole('button', { name: 'Cancel booking' }).click();
  await expect(aroha.getByText('at North Cuts')).toHaveCount(0);
  await expect(aroha.getByText('at SnipSlot Barbers')).toBeVisible();

  // the north owner lands in their shop and sees nothing of the first one
  const nina = await openWith(north.ownerToken);
  await expect(nina).toHaveURL(/\/s\/north\/owner\/today$/);
  await nina.getByRole('link', { name: 'Services' }).first().click();
  await expect(nina).toHaveURL(/\/s\/north\/owner\/services$/);
  await expect(nina.getByRole('heading', { name: 'Skin Fade' })).toBeVisible();

  // the old address and another shop's owner screens
  const marcus = await openAs('owner');
  await marcus.goto('/owner/services');
  await expect(marcus).toHaveURL(/\/s\/snipslot\/owner\/services$/);
  const res = await marcus.request.get('/api/shops/north/stats');
  expect(res.status()).toBe(403);
});

test('an address for a shop that does not exist says so', async ({ openAs }) => {
  const page = await openAs('aroha');
  await page.goto('/s/nowhere/book');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
