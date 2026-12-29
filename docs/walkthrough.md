# SnipSlot walkthrough

A guided tour of the app in about 20 minutes, as a customer, a shop owner and a barber. Every step works on the live app with the sample shop, so nothing needs installing.

**Live app:** https://snipslot.vercel.app
**Sample shop:** https://snipslot.vercel.app/s/demo/book (two months of made up visits, reviews and a loyalty card)

> The API runs on a free hosting plan that sleeps when nobody has used it for 15 minutes. The first page after a quiet spell can take up to a minute, or show an error once. Reload and it will be awake.

## Before you start

1. Open the live app and sign in with any Google account. You are now a customer.
2. To see the owner and barber screens as well, send your Google email to the project author. They add you as an owner of the sample shop on the Admin page (or with `npm run seed:demo -- --owner you@example.com`). Sign out and in again afterwards.

A phone works best for the customer part. On a computer, narrow the window to see the phone layout.

## 1. As a customer (8 minutes)

| Step | Do this | What to notice |
| --- | --- | --- |
| 1 | Open the sample shop's booking page | Shop rating and reviews at the top, first names only |
| 2 | Pick **Skin Fade**, then **Jordan** | Each barber shows their own reviews |
| 3 | Pick a day and a time | Times are in the shop's time zone. Sam's day off next week shows as closed, with no waitlist |
| 4 | Pick a day that is fully booked, if there is one | A waitlist appears instead of times |
| 5 | Confirm the booking | Google and Outlook calendar links, and an option to book the same time every few weeks |
| 6 | Open **My bookings** | Move or cancel the booking. Your loyalty card appears here once you have a completed visit |
| 7 | Turn on airplane mode, then cancel a booking | The change is saved on the phone and sent when you are back online. My bookings still opens offline |
| 8 | Open **Profile** | Push notifications, email settings, install the app, **Download my data** and **Delete my account** |

## 2. As the shop owner (8 minutes)

| Step | Do this | What to notice |
| --- | --- | --- |
| 1 | Open **Schedule** | The day across all barbers. A phone booking, "Hemi (rang in)", has its own badge |
| 2 | Tap a customer's name | Their visits, no shows and spend, and a private note ("Number 2 fade...") |
| 3 | Press **Add booking** and book someone who rang | No account needed. The time disappears for customers at once |
| 4 | Cancel an upcoming booking | The customer is told, and any deposit is refunded |
| 5 | Open **Dashboard** | Revenue, no show rate, busiest hours and top services, compared with the period before. The chart works with the keyboard |
| 6 | Open **Barbers** | Barbers, time off and closed days, opening hours, time zone, deposit and the **Loyalty card** setting |
| 7 | In **Barber sign in**, invite a second Google account of yours as one of the barbers | They can sign in straight away |
| 8 | Open **Reviews** | Reply in public, or hide an abusive review |

## 3. As a barber (3 minutes)

Sign in with the account you invited in step 2.7, for example in a private window.

| Step | Do this | What to notice |
| --- | --- | --- |
| 1 | Open the app | It starts on **My day**, with only that barber's appointments |
| 2 | Mark a visit from today completed | No add, cancel or customer history: those stay with the owner |
| 3 | Open **Time off** and add a day | Only their own. The shop's closed days show but cannot be changed |
| 4 | Try an owner address, eg `/s/demo/owner/dashboard` | They are taken back to My day, and the API refuses the data anyway |

## Running it on your own computer

You need Node.js 20 or newer and a MongoDB database (a free Atlas cluster works).

```bash
cd server && cp .env.example .env    # fill in MONGODB_URI and the rest
npm install && npm run seed && npm run dev
cd ../client && npm install && npm run dev
```

Then build the sample shop in your own development database:

```bash
cd server && npm run seed:demo -- --db snipslot_dev --owner you@example.com
```

## Running the tests

```bash
cd server && npm test          # API: unit and integration tests on an in-memory MongoDB
cd client && npm test          # React components and helpers
cd e2e && npx playwright test  # the whole app in a real browser, including accessibility scans
```

CI runs all three on every push, and the API is only deployed when they pass.
