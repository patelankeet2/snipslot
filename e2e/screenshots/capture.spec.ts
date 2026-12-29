import type { Page } from '@playwright/test';
import { expect, test } from '../tests/fixtures';

const CONTROL = 'http://localhost:4101';
const OUT = '../docs/screenshots';

// let fonts, images and animations settle so every picture is complete
async function snap(page: Page, name: string) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

test('screens of the sample shop', async ({ openAs, shop, request }) => {
  test.setTimeout(180_000);
  const res = await request.post(`${CONTROL}/demo-shop`, {
    data: {
      ownerId: shop.owner.id,
      barberId: shop.tane.id,
      barberEmail: shop.tane.email,
      customerId: shop.aroha.id,
    },
  });
  expect(res.ok()).toBe(true);

  const customer = await openAs('aroha');
  await customer.goto('/s/demo/book');
  await expect(customer.getByRole('heading', { name: 'Book an appointment' })).toBeVisible();
  await snap(customer, 'customer-book');
  await customer.goto('/bookings');
  await expect(customer.getByRole('heading', { name: 'My bookings' })).toBeVisible();
  await snap(customer, 'customer-bookings');

  const owner = await openAs('owner');
  await owner.goto('/s/demo/owner/today');
  await owner.getByRole('button', { name: 'Next day' }).click();
  await expect(owner.getByRole('heading', { name: 'Schedule' })).toBeVisible();
  await snap(owner, 'owner-schedule');
  await owner.goto('/s/demo/owner/dashboard');
  await expect(owner.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await snap(owner, 'owner-dashboard');

  const barber = await openAs('tane');
  await barber.goto('/s/demo/staff/today');
  await barber.getByRole('button', { name: 'Next day' }).click();
  await expect(barber.getByRole('heading', { name: 'My day' })).toBeVisible();
  await snap(barber, 'barber-day');
});
