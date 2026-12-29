# SnipSlot

[![CI](https://github.com/patelankeet2/snipslot/actions/workflows/ci.yml/badge.svg)](https://github.com/patelankeet2/snipslot/actions/workflows/ci.yml)

SnipSlot is a barber and salon booking Progressive Web App for several shops. Customers sign in with Google, pick a service, a barber and a free time, and manage their bookings from their phone, even on a patchy connection. Each shop's owner runs services, barbers, hours, time off and the daily schedule from the same app, and hears about every change by push notification.

## Features

**Customers**
- Book a service with a barber at a free time, in the shop's own time zone, with an optional deposit by card.
- Move or cancel, also offline: the change is sent once the connection is back.
- Book the same time again, or every 1 to 8 weeks, and add visits to Google, Outlook or any calendar.
- Reminders by push or email, a waitlist for full days, and reviews after a visit.
- A loyalty card: every Nth visit free, with the stamps on My bookings.
- Download all their data, or delete their account.

**Shop owners and barbers**
- A day schedule with phone and walk in bookings, cancelling, and marking visits completed or no show.
- Each customer's visits, no shows and spend, with a private note that shows on their bookings.
- Services, barbers with photos, opening hours, time off and closed days, deposits and the time zone.
- A dashboard of revenue, no shows, busy hours and top services, and replies to reviews.
- Barbers sign in to their own day and time off, without the owner's takings or settings.

**Running it**
- Installable PWA with an offline copy of upcoming bookings.
- Daily database backups to S3, an uptime check every 30 minutes, and crash reports from the app.

## Screenshots

From the sample shop on a phone. `docs/walkthrough.md` is a 20 minute guided tour of the live app, and `docs/report.md` explains how it was built and why.

| Booking, with the loyalty card | My bookings | Owner's schedule | Owner's dashboard | Barber's own day |
| --- | --- | --- | --- | --- |
| <img src="docs/screenshots/customer-book.png" width="180" alt="Booking page of the sample shop, with reviews and a loyalty card on 4 of 5 stamps"> | <img src="docs/screenshots/customer-bookings.png" width="180" alt="My bookings with the loyalty card and an upcoming visit"> | <img src="docs/screenshots/owner-schedule.png" width="180" alt="The owner's schedule for a day, with an add booking button"> | <img src="docs/screenshots/owner-dashboard.png" width="180" alt="Dashboard with revenue, completed visits, no show rate and a revenue chart"> | <img src="docs/screenshots/barber-day.png" width="180" alt="A barber's own day with one appointment"> |

The pictures are taken by `npx playwright test -c screenshots.config.ts` in `e2e/`, from the same sample data as the live demo.

## Sample shop

`npm run seed:demo` (in `server/`) builds a made up shop at `/s/demo`: three barbers, two months of visits with reviews and replies, free loyalty visits, the coming week's appointments, a phone booking, a customer note and a day off. It backs up the database first, only ever touches that shop and its sample customers (all at `@example.com`), and can be run again to refresh the dates.

```bash
npm run seed:demo -- --db snipslot_dev --owner you@example.com   # build it, and let you run it
npm run seed:demo -- --db snipslot_dev --remove                  # take it away
```

A database that does not end in `_dev` also needs `--live`.

## Architecture

```mermaid
flowchart LR
  subgraph Phone or computer
    PWA[React PWA<br/>service worker, IndexedDB]
  end
  PWA -- HTTPS /api --> Vercel[Vercel<br/>static app and /api proxy]
  Vercel --> API[Express API on Render<br/>routes, services, repositories]
  API --> Mongo[(MongoDB Atlas<br/>Sydney)]
  API --> S3[(AWS S3<br/>photos)]
  API --> Stripe[Stripe<br/>deposits]
  API --> Brevo[Brevo<br/>email]
  API --> Push[Web Push<br/>browser push services]
  PWA -- sign in --> Google[Google Identity]
  GH[GitHub Actions<br/>CI, reminders, backups, uptime] --> API
  GH --> Backups[(S3 backup bucket<br/>kept 30 days)]
```

Inside the API a request goes route, then validation (Zod), then a service that holds the rules, then a repository that talks to MongoDB. Services announce what happened on an event bus (`booking.created`, `booking.cancelled` and so on), and listeners send the push notifications, emails and waitlist offers, so the booking code never knows about them.

## Tech stack

| Layer | Tools |
| --- | --- |
| Client | React, TypeScript, Vite, React Router |
| PWA | vite-plugin-pwa (Workbox), IndexedDB |
| API | Node.js, Express, TypeScript, Zod, Luxon |
| Database | MongoDB Atlas (AWS, Sydney) with Mongoose |
| Auth | Google Sign-In, JWT in an httpOnly cookie |
| Push and email | Web Push with VAPID keys, Brevo |
| Payments | Stripe Checkout (test mode) |
| Files | AWS S3 |
| Tests | Vitest, Testing Library, Supertest, Playwright, axe |
| Hosting | Vercel (client), Render (API), GitHub Actions |

## Project structure

```
snipslot/
  client/    React PWA
  server/    Express REST API
  e2e/       Playwright browser tests
  docs/      backup and restore guide
  .github/   CI, reminder, backup and uptime workflows
```

## Quality

Checked in December 2026, before hand in:

- **Lighthouse** on a production build: performance 96, accessibility 100, best practices 96, SEO 100. Each page's code loads when it is first opened, and the fonts are served from the app, so the first screen no longer waits on Google Fonts.
- **Accessibility:** every main customer and owner screen, with real data and open dialogs, is scanned against WCAG 2.1 AA by axe in the browser tests, so a missing label or low contrast fails CI.
- **Dependencies:** `npm audit` finds nothing in the API or the browser tests. The client has one moderate advisory in `glob`, used by the PWA plugin only while building to list the app's own files; it never ships to users and the only fix is a downgrade of the plugin.
- **Security review:** a person can have at most 10 visits coming up in one shop, so nobody can fill a barber's calendar by repeating bookings without a deposit.

## Running locally

You need Node.js 20 or newer.

### API

```bash
cd server
cp .env.example .env    # then fill in the values
npm install
npm run dev
```

The API runs on http://localhost:4000. Check http://localhost:4000/api/health

To load the starter services, barbers and opening hours (only fills empty collections):

```bash
npm run seed
```

### Client

```bash
cd client
cp .env.example .env.local
npm install
npm run dev
```

The app runs on http://localhost:5173 and forwards `/api` calls to the API.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start in watch mode |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check without emitting |
| `npm test` | Run the tests |

## API overview

All routes are under `/api`. Signed in requests use the `snipslot_session` httpOnly cookie, or the same token as `Authorization: Bearer <token>` (handy for Postman).

| Method | Route | Who |
| --- | --- | --- |
| GET | `/health` | anyone |
| POST | `/client-errors` | anyone (crash reports from the app, rate limited) |
| POST | `/auth/google` | anyone (Google ID token in, session cookie out) |
| GET | `/auth/session` | anyone (returns `user: null` when signed out) |
| GET | `/auth/me` | signed in |
| POST | `/auth/logout` | anyone |
| GET | `/auth/me/export` | signed in (a JSON file of everything held about them) |
| DELETE | `/auth/me` `{ confirm: "DELETE" }` | signed in, not running a shop |
| GET | `/services`, `/services/:id` | signed in |
| POST, PUT, DELETE | `/services`, `/services/:id` | owner |
| GET | `/barbers`, `/barbers/:id` | signed in |
| POST, PUT, DELETE | `/barbers`, `/barbers/:id` | owner |
| GET | `/settings` | signed in |
| PUT | `/settings/hours`, `/settings/deposit`, `/settings/timezone`, `/settings/loyalty` `{ every }` | owner |
| GET | `/loyalty`, `/me/loyalty` | signed in (their own loyalty card here, or all of them) |
| GET | `/bookings/schedule?date=YYYY-MM-DD` | owner, or a barber for their own chair |
| PATCH | `/bookings/:id/status` | owner, or a barber for their own appointments |
| POST | `/bookings/guest` `{ serviceId, barberId, start, name, phone?, email?, notes? }` | owner (someone who rang or walked in) |
| DELETE | `/bookings/:id` | the customer who made it, or the owner |
| GET | `/customers/by-booking/:id` | owner (visits, no shows, spend and note of the person behind a booking) |
| PUT | `/customers/by-booking/:id/note` `{ text }` | owner (an empty text removes the note) |
| GET, POST | `/time-off` | owner, or a barber for their own |
| DELETE | `/time-off/:id` | owner, or a barber for their own |
| GET | `/barbers/logins` | owner (which barbers can sign in) |
| PUT, DELETE | `/barbers/:id/login` `{ email }` | owner (invite a barber by their Google email, or take it away) |
| POST | `/bookings/:id/repeat` `{ everyWeeks, times }` | the customer who made the booking |

## Postman

Import both files from the `postman` folder. Sign in on the web app, copy the `snipslot_session` cookie value from DevTools (Application > Cookies) and paste it into `ownerToken` or `customerToken` in the environment. The collection has tests on every request, so it can be run with the Collection Runner.

## Offline mode

- The app shell (HTML, JS, CSS, icons) is precached by the service worker, so the app opens with no connection.
- API reads use a network first strategy with a cached fallback (`api-data` cache). Profile photos and fonts are cache first.
- Upcoming bookings are also saved in IndexedDB (`snipslot` database, `bookings` store).
- Cancelling or rescheduling while offline puts the change in an IndexedDB outbox. It is replayed by Background Sync in Chrome and Edge, or when the browser comes back online in Safari and Firefox.
- Signing out clears the cached API data, photos and IndexedDB.

To try it, use the production build, because the dev server does not cache the app's JavaScript:

```bash
cd client
npm run build
npm run preview   # http://localhost:4173, /api is proxied to the server
```

Then in Chrome DevTools > Network choose "Offline" and reload.

## Push notifications

- VAPID keys are generated with `npx web-push generate-vapid-keys` and kept in `server/.env`. Only the public key is ever sent to the browser.
- The owner gets a push when a customer books, moves or cancels. Customers get a reminder before their appointment (60 minutes by default).
- Booking changes are published as events (`booking.created`, `booking.rescheduled`, `booking.cancelled`, `booking.reminder`). A listener turns them into notifications, so the booking code does not know about push at all.
- Subscriptions that the browser has dropped (404 or 410 from the push service) are deleted automatically.
- Locally the reminder job runs every 5 minutes inside the server (`ENABLE_CRON=true`). Production uses the same timer. Because the free Render plan sleeps when idle, an uptime monitor calls `/api/health` every 10 minutes to keep it running. `lastReminderRun` in the health response shows when the job last ran.
- Turn notifications on from the Profile page. On iPhone, push only works after the app has been added to the home screen.

## Owner dashboard

`GET /api/stats?days=7|28|84` (owner only) gives revenue, completed appointments, no-show rate, cancellations, busiest hours, and the most booked services and barbers, all in shop time. MongoDB works it out in one aggregation. Only completed appointments count as revenue, and each period is compared with the same weekdays before it, up to the same time of day. The dashboard says so when past appointments have not been marked yet.

## Reviews and waitlist

- A customer can rate a completed visit once, and change or delete the review for 7 days (`PUT` and `DELETE /bookings/:id/review`).
- When the owner marks a visit completed, the customer is asked once for a review: a push, or an email when no push arrives. The link opens the form straight away.
- The booking page shows the shop rating and its reviews (`GET /reviews`, first names only), and each barber's reviews. The shop list shows each shop's rating.
- The owner sees every review on the Reviews page (`GET /reviews/manage`, filter by barber and stars), can reply once in public (`PUT /reviews/:id/reply`) and can hide an abusive review (`PATCH /reviews/:id`). Hidden reviews stay for the owner but are not shown to customers or counted in any average.
- When a day is fully booked, customers can join its waitlist. If a booking is cancelled or moved, everyone waiting whose service fits the gap is told at once (push, or email when no push arrives) and the first to book gets it. Entries disappear when the day is over.

## Deposits (Stripe, test mode)

- The owner sets a deposit on the Barbers page. Customers pay it on Stripe's own page, so card details never reach this app.
- While a customer pays, the time is held for 35 minutes with payment status `pending`. It only becomes a real booking, with messages to the owner and customer, once it is paid.
- Payment is confirmed by a signed webhook (`POST /api/payments/webhook`) and again when the customer returns, so a sleeping API does not lose a payment. Every step only works from one state, so repeated messages change nothing.
- Before an unpaid time is given back, its payment page is closed. A payment that still arrives late is refunded.
- Cancelling at least 24 hours before refunds the deposit, and the shop cancelling always does. Moving a booking at the last moment does not bring the refund back.
- A refund is recorded before it is sent and uses an idempotency key. The timer finishes refunds that were interrupted.
- Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Only test keys are accepted: a live key stops the server on purpose. Without them, bookings need no deposit.

## Emails and calendar

- Customers get an email when a booking is made, moved or cancelled. New times come with a calendar file and "Add to Google Calendar" and "Add to Outlook" links, for phones that cannot open the file. The reminder goes by email only when no push reached any of their devices.
- A second listener on the same booking events sends them, so the booking code did not change. A failing email provider never breaks a booking.
- Emails go through Brevo (`BREVO_API_KEY` and a verified `EMAIL_FROM` in `server/.env`). Without them the app works and simply sends no emails.
- Customers can turn emails off on the Profile page. My bookings has the same calendar file and links.

## Time off and closed days

- On the Barbers page the owner adds time off for one barber (a holiday, a sick day, an afternoon) or closes the whole shop, eg on Christmas Day. Days and times are on the shop's clock.
- No times are offered inside it, and a booking sent straight to the API for such a time is refused by the same free slot check as always. A day with nobody working shows as closed, so customers are not offered the waitlist for it.
- Bookings already inside new time off are not cancelled by themselves. The owner gets a list and moves or cancels them on the Schedule, and the customer hears about it the usual way.
- Removing time off makes the times free again and tells anyone on the waitlist for those days.

## Loyalty card

- On the Barbers page the owner turns on "every Nth visit free", for N from 5 to 20.
- Each completed visit from that day on is a stamp. With N minus 1 stamps, the customer's next booking is free: the price is $0 and no deposit is asked. Once that visit is completed the card starts again.
- Customers see their stamps on My bookings and on the booking page, and the confirmation says "Free with your loyalty card". The owner sees a Free visit badge on the Schedule.
- Nothing is stored as a running count: the stamps are worked out from the bookings each time, so a free visit that is cancelled or missed simply leaves the reward there to use, and only one free visit can be booked at a time.
- Each free booking remembers which N it was given under, so changing N later never takes stamps away. Pausing the card keeps everyone's stamps for when it comes back.
- Revenue on the dashboard counts the free visit as $0, and it still counts as a completed appointment.

## Barbers who sign in

- On the Barbers page the owner gives a barber the Google email they sign in with. If that account already exists it is linked at once, otherwise the first time they sign in. They get an email saying so.
- A barber who signs in gets My day (only their own appointments, which they mark completed or no show) and Time off (their own, plus the shop's closed days, which only the owner can change). They see the owner's note on a customer, as they are the one cutting.
- They cannot add or cancel bookings, open a customer's history, or see takings, reviews, settings or other barbers' days. The API checks this on every request (`requireShopStaff`), not only the screens, and being a barber in one shop gives nothing in another.
- Barbers get a push for bookings made, moved or cancelled in their own chair, also when the owner made the change. A barber who follows an owner link from a notification lands on My day.
- Taking the sign in away, or archiving the barber, ends their access straight away. Outside their own shop they are a customer like anyone else.

## Phone bookings and walk ins

- On the Schedule the owner presses Add booking for someone who rang or walked in. They need no account: a name is enough, a phone number and an email are optional.
- It goes through the same free slot check as an online booking, so it can never clash with one, and nobody else is offered that time. There is no deposit.
- With an email address the guest gets the confirmation, any change and the reminder by email. Those emails tell them to contact the shop, as they have no account to sign in to. They are never asked for a review.
- The owner can cancel any upcoming booking from the Schedule. The customer is told and gets any deposit back.
- Guest bookings count on the dashboard like any other once they are marked completed or no show. Their phone and email are only ever shown to the shop's owners.

## Customer history and notes

- On the Schedule the owner taps a customer's name to see their visits at this shop, how many were no shows or cancelled, what the completed ones came to, and when they first booked.
- The owner can keep one private note per person, eg "number 2 fade, short on top". It shows on every one of their bookings on the Schedule, so whoever is cutting sees it. Customers do not see it in the app, but it is in the file they get from Download my data, as the Privacy Act gives them the right to see it. The form says so.
- A guest from a phone booking is recognised again by their email, or else by their phone number however it was typed. A guest with only a name has no history or note, as there is no way to tell them apart.
- Everything is reached through one of the person's bookings, so there is no list of everyone's details to leak. Another shop's owner gets "not found".

## Your data and deleting your account

New Zealand's Privacy Act gives people the right to see what is held about them. Both of these are on the Profile page.

- Download my data gives a JSON file: the profile, every booking in every shop (also phone bookings the shop made with their email), reviews and replies, waitlist entries, the devices that get notifications, and the notes shops keep about them. Push addresses are left out, as they are keys to a device rather than information about the person.
- Delete my account asks the person to type DELETE. Upcoming bookings are cancelled the normal way, so the shop is told and the usual deposit rule applies. Past visits stay so the shop's revenue and no show figures stay right, but they become "Former customer": no account, no booking notes, and reviews keep their stars without the words. Waitlist entries, devices and shop notes about them are removed, then the account itself, and the session cookie is cleared.
- Someone who runs a shop cannot delete their account until the shop is closed or handed over, so a shop is never left without an owner.
- Backups made before the deletion still hold the old data until they expire from the backup bucket.

## Booking again

- Past visits have a "Book again" button. It opens the booking page of that shop with the same service and barber already picked, so only the time is left.
- After booking, or from an upcoming booking, a customer can book the same time every 1 to 8 weeks, up to 6 more visits. The time stays the same on the shop's clock, also when daylight saving changes.
- Every visit goes through the normal checks. A time that is taken is skipped and listed with a "Pick another time" link, so nothing is ever double booked.
- Only the first visit takes a deposit. A booking that is still waiting for its deposit cannot be repeated yet.

## Photos on AWS S3

The owner can add a photo to each service and barber. The file goes to `POST /api/uploads/image`, which:

- only accepts JPG, PNG or WebP up to 2 MB, and checks the file's first bytes rather than trusting its name or type
- stores it in S3 under `public/<folder>/<random id>.<ext>` with a long cache lifetime
- returns the URL, which the form then saves on the service or barber

Only URLs from our own bucket are accepted when saving, and the old file is deleted from S3 when a photo is replaced or its service or barber is removed. The bucket blocks public access except for reading the `public/` folder, and the server uses an IAM user that can only put and delete objects in that folder. Without the S3 settings in `.env` the app still works and uploads answer 503.

## Several shops

`Shop` and `Membership` exist and every service, barber, booking and waitlist entry can carry a `shopId`. The app works the same with or without it. To move the data:

```bash
cd server
npm run migrate:shops                                 # look only
npm run migrate:shops -- --apply --db <database>      # back up, test the backup, move
npm run migrate:shops -- --undo --db <database>       # back to one shop
```

The database name must be typed, and anything that does not end in `_dev` also needs `--live`. Running it again only fills in what is missing.

### Shop rules

- Everything a shop owns is under `/api/shops/<slug>/...` (services, barbers, settings, slots, bookings, uploads, stats, waitlist). The old addresses without a slug still work and mean the first shop.
- Being an owner means having a membership of that shop. Owning one shop gives no rights in another: its records answer 404 and its owner screens 403.
- Every repository query takes the shop as an argument, and a booking is always in the same shop as its barber (checked by the model).
- Owner notifications, reminder times and dashboard figures are per shop. Only the first shop can take deposits, because one Stripe account must not hold several businesses' money.
- `tests/integration/shops.test.ts` tries to cross from one shop into another through every owner and customer route.
- In the app each shop has its own pages: `/s/<slug>/book` and `/s/<slug>/owner/...`. `/shops` lists the shops, and with more than one the app asks where to book and remembers the choice.
- Anyone signed in can ask to open a shop from the Shops page (`POST /api/shops`). It starts as `pending`: its owner can set it up, customers cannot see it. One waiting request per person, at most 3 shops each.
- Platform admins are the people in `OWNER_EMAILS`. They approve or suspend shops on the Admin page (`/api/admin/shops`), and the owner is told by push, or by email when no push arrives. The first shop can never be closed.
- My bookings shows every shop in one list (`GET /api/me/bookings`), and each booking is changed in its own shop. The old app addresses (`/book`, `/owner/<page>`) forward to the right shop, so notifications and installed apps keep working.
- Owner notifications open the shop the booking is for (`/s/<slug>/owner/today`), and customer emails and reminders name the shop.
- Each shop picks its time zone on the Barbers page (`PUT /settings/timezone`, New Zealand and Australian zones). Opening hours, slots, messages and the app all use the shop's clock, and My bookings shows each booking in its own shop's time.
- Admins add an owner by email (the person must have signed in once) or remove one (`POST` and `DELETE /api/admin/shops/<slug>/owners`). A shop always keeps at least one owner, and admins always run the first shop. Someone who no longer runs any shop becomes a customer again.
- Customers of a suspended shop still see their bookings there and can cancel them, with any deposit refunded in full. They cannot book, move or review, and nobody on its waitlist is told about freed times.

## Tests

```bash
cd server && npm test            # unit and API tests, in-memory MongoDB
cd server && npm run test:coverage
cd client && npm test            # utilities, offline queue, API client and components
cd client && npm run test:coverage
cd e2e && npm ci && npx playwright install chromium   # once
cd e2e && npm test               # whole app in a real browser (run npm ci in server and client first)
```

- Server tests use `mongodb-memory-server`, so they never touch the real database. Google, the push service and S3 are replaced with fakes in the tests.
- `tests/unit` covers pure logic (slot calculator, validators, token checks, notification wording, image type checks). `tests/integration` drives the real Express app over HTTP with Supertest. No test sends a real email.
- Client tests run in jsdom with Testing Library and an in-memory IndexedDB.

## Debugging

Open the `snipslot` folder in VS Code and use the Run and Debug panel. `.vscode/launch.json` has configurations for the API server, the current server test file, and the client in Edge or Chrome, so breakpoints work in the TypeScript source.

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs lint, type checks, tests with coverage and a production build for both the server and the client on every push and pull request.

## Monitoring

- **Uptime:** `.github/workflows/uptime.yml` checks `/api/health` every 30 minutes. When it fails twice, 5 minutes apart, it opens a GitHub issue labelled `uptime`, which GitHub emails to the repo owner. The issue closes itself when the API answers again. It needs the `API_URL` repository variable, the same one the reminder workflow uses.
- **Crashes in the app:** a crash on any page shows a "Something went wrong" message with a Reload button instead of a blank screen, and is sent to `POST /api/client-errors`. Errors outside React (timers, promises) are sent too. They appear in the Render logs as `Client render: ...` or `Client error: ...`. No user id, IP or query string is logged, and the server removes emails, tokens and long numbers from the text. Each page load sends at most 5 reports.
- **Backups:** see [docs/backups.md](docs/backups.md) for how the nightly backup works, how to check it and how to restore. The uptime workflow also opens an issue labelled `backup` when no backup has worked for two days.

## Deployment

| Part | Where | Notes |
| --- | --- | --- |
| API | Render (free web service, root `server`, https://snipslot-3s14.onrender.com) | Build `npm ci --include=dev && npm run build`, start `npm start`, health check `/api/health`, auto deploy only after CI passes |
| Web app | Vercel (root `client`) | `vercel.json` forwards `/api/*` to Render, so the browser only ever talks to one site and the session cookie stays first party |
| Database | MongoDB Atlas M0 on AWS Sydney | 3 node replica set |
| Photos | AWS S3 (`public/` readable, IAM user limited to that folder) | |
| Reminders | Timer inside the API (`ENABLE_CRON=true`), kept awake by an uptime monitor | GitHub Actions calls `POST /api/jobs/reminders` as a fallback, but its schedule is often hours late |
| Backups | GitHub Actions nightly `mongodump` to a private S3 bucket | Lifecycle rule removes copies after 30 days |

`vercel.json` also sets security headers, including a Content Security Policy that only allows our own scripts and fonts, Google Sign-In and our S3 photos.

To restore a backup: download the archive from S3, then run `mongorestore --uri "<connection string>" --gzip --archive=snipslot-<date>.archive.gz --drop`.
