import type { Page } from '@playwright/test';
import { bookingsOf, expect, pickSlot, test } from './fixtures';

// the owner turns deposits on, then Aroha books up to the (fake) payment page
async function bookUpToPayment(openAs: (who: 'aroha' | 'owner') => Promise<Page>) {
  const owner = await openAs('owner');
  await owner.goto('/owner/barbers');
  await owner.getByLabel('Deposit (NZD)').fill('10');
  await owner.getByRole('button', { name: 'Save deposit' }).click();
  await expect(owner.getByText('Deposit set to $10')).toBeVisible();

  const page = await openAs('aroha');
  await pickSlot(page, '10:00 am');
  await expect(page.getByText('$10.00 now, the rest at the shop')).toBeVisible();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByRole('heading', { name: 'Test payment page' })).toBeVisible();
  return { owner, page };
}

test('a deposit is paid, and refunded when cancelled in time', async ({ openAs }) => {
  const { page } = await bookUpToPayment(openAs);
  await page.getByRole('link', { name: 'Pay' }).click();
  await expect(page.getByText('Deposit paid, you are booked in')).toBeVisible();
  await expect(page.getByText('$10.00 deposit paid')).toBeVisible();
  // a reload must not repeat the message
  expect(page.url()).not.toContain('deposit=');

  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Your $10.00 deposit will be refunded')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('tab', { name: 'Past' }).click();
  await expect(page.getByText('$10.00 deposit refunded')).toBeVisible();
});

test('leaving the payment page keeps the time held, to pay later', async ({ openAs }) => {
  const { page } = await bookUpToPayment(openAs);
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByText('Awaiting deposit')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reschedule' })).toHaveCount(0);

  // the time is not offered to anyone else
  const tane = await openAs('tane');
  await tane.getByRole('button', { name: /Skin Fade/ }).click();
  await tane.getByRole('button', { name: /Jordan/ }).click();
  const days = tane.getByRole('radiogroup', { name: 'Choose a day' });
  await days.getByRole('radio', { disabled: false }).last().click();
  await expect(tane.getByRole('radio', { name: '9:15 am', exact: true })).toBeVisible();
  await expect(tane.getByRole('radio', { name: '10:00 am', exact: true })).toHaveCount(0);

  await page.getByRole('link', { name: 'Pay deposit' }).click();
  await page.getByRole('link', { name: 'Pay' }).click();
  await expect(page.getByText('$10.00 deposit paid')).toBeVisible();
  expect(await bookingsOf(page, 'upcoming')).toHaveLength(1);
});
