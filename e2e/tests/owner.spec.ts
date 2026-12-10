import { addBookingToday, book, expect, pickDay, test } from './fixtures';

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
  await expect(row.getByRole('button', { name: /Completed|No-show|Cancel/ })).toHaveCount(0);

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

// the last weekday in the 14 day strip, on the shop's clock (Jordan works Monday to Friday)
function lastWeekdayInStrip() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(
    new Date(),
  );
  for (let i = 13; i >= 0; i--) {
    const day = new Date(`${today}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + i);
    if (day.getUTCDay() >= 1 && day.getUTCDay() <= 5) return day.toISOString().slice(0, 10);
  }
  throw new Error('no weekday');
}

test('a barber on holiday has no times for customers', async ({ openAs }) => {
  const day = lastWeekdayInStrip();
  const owner = await openAs('owner');
  await owner.goto('/s/snipslot/owner/barbers');
  await owner.getByLabel('Who').selectOption({ label: 'Jordan' });
  await owner.getByLabel('First day').fill(day);
  await owner.getByLabel('Last day').fill(day);
  await owner.getByLabel(/Reason/).fill('Holiday');
  await owner.getByRole('button', { name: 'Add time off' }).click();
  await expect(owner.getByText('Time off saved')).toBeVisible();
  await expect(owner.locator('.time-off-list')).toContainText('Jordan');

  const page = await openAs('aroha');
  await page.getByRole('button', { name: /Skin Fade/ }).click();
  await page.getByRole('button', { name: /Jordan/ }).click();
  await pickDay(page);
  await expect(page.getByText(/the barber is away or the shop is closed/)).toBeVisible();

  // taking it away again opens the times up
  await owner.getByRole('button', { name: /Remove time off: Jordan/ }).click();
  await expect(owner.getByText(/those times can be booked again/)).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Skin Fade/ }).click();
  await page.getByRole('button', { name: /Jordan/ }).click();
  await pickDay(page);
  await expect(page.getByRole('radio', { name: '10:00 am', exact: true })).toBeVisible();
});

test('the owner books someone who rang, and the time is gone for everyone else', async ({
  openAs,
  shop,
}) => {
  const day = lastWeekdayInStrip();
  const owner = await openAs('owner');
  await owner.goto('/owner/today');
  await owner.getByLabel('Pick a date').fill(day);
  await owner.getByRole('button', { name: 'Add booking' }).click();

  const form = owner.getByRole('dialog', { name: 'Add a booking' });
  await form.getByLabel('Name').fill('Tama Rang');
  await form.getByLabel('Phone (optional)').fill('021 555 0199');
  await form.getByLabel('Service').selectOption(shop.fadeId);
  await form.getByLabel('Barber').selectOption(shop.jordanId);
  await form.getByRole('radio', { name: '10:00 am', exact: true }).click();
  await form.getByRole('button', { name: 'Add booking' }).click();

  const row = owner.getByRole('listitem').filter({ hasText: 'Tama Rang' });
  await expect(row).toContainText('Phone or walk in');
  await expect(row.getByRole('link', { name: '021 555 0199' })).toBeVisible();

  const page = await openAs('aroha');
  await page.getByRole('button', { name: /Skin Fade/ }).click();
  await page.getByRole('button', { name: /Jordan/ }).click();
  await pickDay(page);
  await expect(page.getByRole('radio', { name: '9:00 am', exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: '10:00 am', exact: true })).toHaveCount(0);

  // they rang back to cancel, so the time opens up again
  await row.getByRole('button', { name: /Cancel booking for Tama Rang/ }).click();
  await owner.getByRole('dialog').getByRole('button', { name: 'Cancel booking' }).click();
  await expect(row.getByText('Cancelled', { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: /Skin Fade/ }).click();
  await page.getByRole('button', { name: /Jordan/ }).click();
  await pickDay(page);
  await expect(page.getByRole('radio', { name: '10:00 am', exact: true })).toBeVisible();
});

test('the owner keeps a private note on a regular and sees it on the day', async ({
  openAs,
  shop,
}) => {
  const owner = await openAs('owner');
  await addBookingToday(owner, shop);
  await owner.goto('/owner/today');

  await owner.getByRole('button', { name: /About Aroha/ }).click();
  const panel = owner.getByRole('dialog', { name: 'Aroha' });
  await expect(panel.getByText('Books online')).toBeVisible();
  await panel.getByLabel(/Private note/).fill('Number 2 fade, short on top');
  await panel.getByRole('button', { name: 'Save note' }).click();
  await expect(panel.getByRole('status')).toHaveText('Note saved');
  await panel.getByRole('button', { name: 'Close' }).click();

  const row = owner.getByRole('listitem').filter({ hasText: 'Aroha' });
  await expect(row).toContainText('Your note: Number 2 fade, short on top');

  // customers never see it
  const aroha = await openAs('aroha');
  await aroha.goto('/bookings');
  await expect(aroha.getByText(/Number 2 fade/)).toHaveCount(0);
});
