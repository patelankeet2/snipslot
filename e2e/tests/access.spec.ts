import { expect, test } from './fixtures';

test('signed out visitors are sent to the login page', async ({ page }) => {
  await page.goto('/bookings');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'SnipSlot' })).toBeVisible();
});

test('customers cannot use owner screens or the owner API', async ({ openAs }) => {
  const page = await openAs('aroha');
  await page.goto('/s/snipslot/owner/services');
  await expect(page.getByText('No access')).toBeVisible();
  // the old address takes customers to booking instead
  await page.goto('/owner/services');
  await expect(page).toHaveURL(/book/);

  const res = await page.request.post('/api/services', {
    data: { name: 'Free Cut', durationMin: 30, price: 0 },
  });
  expect(res.status()).toBe(403);
});

test('customers cannot open or cancel a booking that is not theirs', async ({ openAs, shop }) => {
  const aroha = await openAs('aroha');
  const slots = await aroha.request.get(
    `/api/slots?serviceId=${shop.fadeId}&barberId=${shop.jordanId}&date=2030-01-08`,
  );
  const { start } = (await slots.json()).slots[0];
  const created = await aroha.request.post('/api/bookings', {
    data: { serviceId: shop.fadeId, barberId: shop.jordanId, start },
  });
  const { id } = (await created.json()).booking;

  const tane = await openAs('tane');
  expect((await tane.request.get(`/api/bookings/${id}`)).status()).toBe(403);
  expect((await tane.request.delete(`/api/bookings/${id}`)).status()).toBe(403);
});

test('signing out ends the session and removes the saved profile', async ({ openAs }) => {
  const page = await openAs('aroha');
  await page.goto('/profile');
  await page.getByRole('button', { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('snipslot:user'))).toBeNull();
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
});
