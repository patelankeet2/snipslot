import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';

const CONTROL = 'http://localhost:4101';

interface Person {
  id: string;
  email: string;
  token: string;
}

interface Shop {
  aroha: Person;
  tane: Person;
  owner: Person;
  fadeId: string;
  jordanId: string;
}

interface Fixtures {
  shop: Shop;
  // opens the app in a separate browser profile, already signed in
  openAs: (who: 'aroha' | 'tane' | 'owner') => Promise<Page>;
  // the same with any session token, eg the owner of a second shop
  openWith: (token: string) => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  shop: async ({ request }, use) => {
    const res = await request.post(`${CONTROL}/reset`);
    expect(res.ok()).toBe(true);
    await use(await res.json());
  },

  openWith: async ({ browser, contextOptions, shop: _reset }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async (token) => {
      const context = await browser.newContext(contextOptions);
      contexts.push(context);
      // never depend on Google being reachable
      await context.route(/google(apis)?\.com|gstatic\.com/, (route) => route.abort());
      await context.addCookies([
        {
          name: 'snipslot_session',
          value: token,
          domain: 'localhost',
          path: '/',
          httpOnly: true,
          sameSite: 'Lax',
        },
      ]);
      const page = await context.newPage();
      await page.goto('/');
      return page;
    });
    for (const context of contexts) await context.close();
  },

  openAs: async ({ openWith, shop }, use) => {
    await use((who) => openWith(shop[who].token));
  },
});

export { expect };

// Booking steps 1 to 3 for a 45 minute fade with Jordan
export async function pickSlot(page: Page, time: string) {
  await page.getByRole('button', { name: /Skin Fade/ }).click();
  await page.getByRole('button', { name: /Jordan/ }).click();
  await pickDayAndTime(page, time);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Check your booking' })).toBeVisible();
}

// Uses the last open day in the strip, so every time on it is still ahead
// whatever time of day the tests run
export async function pickDay(page: Page) {
  const days = page.getByRole('radiogroup', { name: 'Choose a day' });
  await days.getByRole('radio', { disabled: false }).last().click();
}

export async function pickDayAndTime(page: Page, time: string) {
  await pickDay(page);
  await page.getByRole('radio', { name: time, exact: true }).click();
}

export async function book(page: Page, time: string) {
  await pickSlot(page, time);
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByRole('heading', { name: 'You are booked in' })).toBeVisible();
}

// The bookings as the API sees them, to check more than what is on the screen
export async function bookingsOf(page: Page, scope: 'upcoming' | 'past') {
  const res = await page.request.get(`/api/bookings/mine?scope=${scope}`);
  expect(res.ok()).toBe(true);
  return (await res.json()).bookings as { id: string; status: string; start: string }[];
}

export const addBookingToday = (page: Page, shop: Shop) =>
  control(page, shop, 'booking-today', shop.aroha);
// Aroha has had a few completed visits with Jordan lately
export const pastVisits = (page: Page, shop: Shop) =>
  control(page, shop, 'past-visits', shop.aroha);
// Jordan is booked out by Tane for two weeks
export const fillUp = (page: Page, shop: Shop) => control(page, shop, 'fill-up', shop.tane);

async function control(page: Page, { fadeId, jordanId }: Shop, path: string, who: Person) {
  const res = await page.request.post(`${CONTROL}/${path}`, {
    data: { customerId: who.id, fadeId, jordanId },
  });
  expect(res.ok()).toBe(true);
}

// offline only works once the service worker is in charge of the page
export async function waitForServiceWorker(page: Page) {
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
}
