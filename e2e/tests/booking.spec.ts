import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { book, bookingsOf, expect, pickDayAndTime, pickSlot, test } from './fixtures';

test('a customer books a cut and sees it in shop time', async ({ openAs }) => {
  const page = await openAs('aroha');
  await pickSlot(page, '10:00 am');
  await page.getByLabel('Notes for your barber').fill('Number 2 on the sides');
  await page.getByRole('button', { name: 'Confirm booking' }).click();

  await expect(page.getByRole('heading', { name: 'You are booked in' })).toBeVisible();
  await page.getByRole('link', { name: 'View my bookings' }).click();

  const card = page.getByRole('listitem').filter({ hasText: 'Skin Fade' });
  await expect(card).toContainText('10:00 am to 10:45 am');
  await expect(card).toContainText('with Jordan');
  await expect(card).toContainText('Number 2 on the sides');
});

test('a taken time and the ones it overlaps are no longer offered', async ({ openAs }) => {
  const aroha = await openAs('aroha');
  await book(aroha, '10:00 am');

  const tane = await openAs('tane');
  await tane.getByRole('button', { name: /Skin Fade/ }).click();
  await tane.getByRole('button', { name: /Jordan/ }).click();
  await pickDayAndTime(tane, '9:15 am'); // ends exactly when the other booking starts

  for (const time of ['9:30 am', '10:00 am', '10:30 am']) {
    await expect(tane.getByRole('radio', { name: time, exact: true })).toHaveCount(0);
  }
  await expect(tane.getByRole('radio', { name: '10:45 am', exact: true })).toBeVisible();
});

test('two people confirm overlapping times: one wins, the other is asked to pick again', async ({
  openAs,
}) => {
  const aroha = await openAs('aroha');
  const tane = await openAs('tane');
  await pickSlot(aroha, '10:00 am');
  await pickSlot(tane, '10:15 am');

  await Promise.all([
    aroha.getByRole('button', { name: 'Confirm booking' }).click(),
    tane.getByRole('button', { name: 'Confirm booking' }).click(),
  ]);

  const won = (p: Page) => p.getByRole('heading', { name: 'You are booked in' });
  const lost = (p: Page) => p.getByText(/Please pick another/);
  for (const p of [aroha, tane]) await expect(won(p).or(lost(p))).toBeVisible();

  const outcomes = [await won(aroha).isVisible(), await won(tane).isVisible()];
  expect(outcomes.filter(Boolean)).toHaveLength(1);
  const saved = [...(await bookingsOf(aroha, 'upcoming')), ...(await bookingsOf(tane, 'upcoming'))];
  expect(saved).toHaveLength(1);
});

test('a booking can be saved to a calendar', async ({ openAs }) => {
  const page = await openAs('aroha');
  await book(page, '10:00 am');
  await page.getByRole('link', { name: 'View my bookings' }).click();
  // wait for My bookings: the confirmation screen has calendar links of its own
  await expect(page.getByRole('heading', { name: 'My bookings' })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Calendar', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('snipslot-booking.ics');
  expect(await readFile(await file.path(), 'utf8')).toContain('SUMMARY:Skin Fade with Jordan');
});

test('a customer moves a booking', async ({ openAs }) => {
  const page = await openAs('aroha');
  await book(page, '10:00 am');
  const [before] = await bookingsOf(page, 'upcoming');

  await page.getByRole('link', { name: 'View my bookings' }).click();
  await page.getByRole('button', { name: 'Reschedule' }).click();
  await pickDayAndTime(page, '2:00 pm');
  await page.getByRole('button', { name: 'Move to 2:00 pm' }).click();

  await expect(page.getByText('2:00 pm to 2:45 pm')).toBeVisible();
  const [after] = await bookingsOf(page, 'upcoming');
  expect(after.id).toBe(before.id);
  expect(Date.parse(after.start) - Date.parse(before.start)).toBe(4 * 60 * 60 * 1000);
});

test('a customer cancels a booking and the time is free again', async ({ openAs }) => {
  const page = await openAs('aroha');
  await book(page, '10:00 am');
  await page.getByRole('link', { name: 'View my bookings' }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel booking' }).click();

  await expect(page.getByText('No upcoming bookings')).toBeVisible();
  await page.getByRole('tab', { name: 'Past' }).click();
  await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();

  await book(await openAs('tane'), '10:00 am');
});

test('a customer books the same time again for the next weeks', async ({ openAs }) => {
  const page = await openAs('aroha');
  await book(page, '10:00 am');
  await expect(page.getByRole('link', { name: 'Add to Google Calendar' })).toHaveAttribute(
    'href',
    /calendar\.google\.com/,
  );

  await page.getByRole('button', { name: 'Book the same time every few weeks' }).click();
  await page.getByLabel('Every').selectOption('1');
  await page.getByLabel('How many more visits').selectOption('2');
  await page.getByRole('button', { name: 'Book these visits' }).click();
  await expect(page.getByText('Booked 2 more visits:')).toBeVisible();

  const saved = await bookingsOf(page, 'upcoming');
  expect(saved).toHaveLength(3);
});
