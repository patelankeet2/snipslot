import { readFile } from 'node:fs/promises';
import { book, expect, test } from './fixtures';

test('a customer downloads their data, then deletes their account', async ({ openAs }) => {
  const page = await openAs('aroha');
  await book(page, '10:00 am');

  await page.goto('/profile');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: /Download my data/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^snipslot-my-data-\d{4}-\d{2}-\d{2}\.json$/);
  const data = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(data.profile.name).toContain('Aroha');
  expect(data.bookings).toHaveLength(1);

  await page.getByRole('button', { name: 'Delete my account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  const confirm = dialog.getByRole('button', { name: 'Delete my account' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  await confirm.click();

  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText('Your account has been deleted')).toBeVisible();
  // the session is gone with it
  const session = await page.request.get('/api/auth/session');
  expect((await session.json()).user).toBeNull();
});
