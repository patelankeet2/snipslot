# SnipSlot project report

## 1. What it is

SnipSlot is a booking app for barber shops, built as a Progressive Web App. Customers book a service with a barber at a free time from their phone, even on a patchy connection. Each shop's owner runs the day, the barbers, the hours and the money from the same app, and barbers can sign in to see their own day. One installation serves several shops, each at its own address (`/s/<shop>`).

It is live at https://snipslot.vercel.app, with a sample shop at `/s/demo`. `docs/walkthrough.md` is a 20 minute guided tour.

## 2. Features

| Area | What it does |
| --- | --- |
| Booking | Free times worked out from opening hours, working days, time off and existing bookings, in the shop's own time zone. Repeat bookings every 1 to 8 weeks, and a waitlist for full days |
| Customers | Move or cancel (also offline), calendar links, reminders by push or email, reviews, a loyalty card, data download and account deletion |
| Owners | Day schedule, phone and walk in bookings, customer history with private notes, services, barbers with photos, opening hours, time off, deposits, loyalty settings, a dashboard and review replies |
| Barbers | Sign in to their own day and time off, without the owner's takings or settings |
| Platform | Several shops with an approval step, Google sign in, installable PWA, daily backups, uptime monitoring and crash reports |

## 3. Architecture

- **Client:** React and TypeScript with Vite. A service worker (Workbox) keeps the app and upcoming bookings available offline, and an IndexedDB outbox holds changes made offline until the connection returns.
- **API:** Express and TypeScript in layers: route, validation (Zod), service, repository, MongoDB (Mongoose). Services hold the rules; repositories hold the queries.
- **Events:** services announce what happened (`booking.created`, `booking.cancelled` and so on) on a typed event bus. Listeners send push notifications and emails, and offer freed times to the waitlist, so the booking code never knows about them (observer pattern).
- **Hosting:** Vercel serves the client and forwards `/api` to the API on Render, so the browser talks to one site and the session cookie stays first party. MongoDB Atlas (Sydney) stores the data, AWS S3 the photos and backups, Stripe takes deposits in test mode, Brevo sends email.

## 4. Main design decisions

**No double bookings, even under load.** A booking is only accepted if its start is one of the free times the app would have offered, which covers opening hours, time off, the past and clashes in one check. Because that check reads before it writes, the write then happens in a transaction that first takes a lock on the barber, and a unique index on barber and start time is the last guard.

**Every request is scoped to one shop.** Middleware loads the shop from the address, and every service method takes it, so a booking, barber or service from another shop is simply "not found". Owner rights come from a membership in that shop only, and barber rights from a link to a barber in that shop only.

**Least privilege for barbers.** A barber who signs in passes one middleware check (`requireShopStaff`), and the services then narrow the data to their own chair. Tests try each forbidden action directly against the API, not only through the screens.

**Money and time held as state.** A deposit booking holds the time while the customer pays, and a timer gives back times that were never paid for. Refunds that fail halfway are retried. Time zones are handled with Luxon on the shop's clock, including daylight saving changes for repeat bookings.

**Nothing stored that can be worked out.** Loyalty stamps, customer history and dashboard figures are calculated from the bookings when asked. A cancelled free visit simply leaves the reward there, and figures can never drift from the data.

**Privacy by design.** Under New Zealand's Privacy Act people can download everything held about them, including the notes shops keep, and delete their account. Deletion cancels upcoming bookings the normal way and keeps past visits for the shop's figures without anything that names the person. Crash reports strip emails, tokens and query strings.

## 5. Security

- Google sign in only; the session is a JWT in an httpOnly, SameSite cookie, so scripts cannot read it and other sites cannot use it.
- Every input is validated with Zod; request bodies are sanitised against query operator injection; rate limits protect sign in and crash reports.
- A Content Security Policy only allows the app's own scripts and fonts, Google Sign In and the S3 photos.
- A person can have at most 10 visits coming up in one shop, so nobody can fill a calendar with repeat bookings that need no deposit.
- `npm audit` finds nothing in the API. The one client advisory is in a build tool that never ships to users.

## 6. Testing

| Layer | Tools | What it covers |
| --- | --- | --- |
| API | Vitest, Supertest, in-memory MongoDB replica set | Every route and rule: booking integrity, shop scoping, roles, deposits, time zones, privacy |
| Client | Vitest, Testing Library | Components, forms, the offline outbox and helpers |
| Whole app | Playwright | Real user journeys in a browser, offline mode, and axe scans of every main screen against WCAG 2.1 AA |

GitHub Actions runs all three on every push, and Render only deploys the API after they pass. Lighthouse on a production build scores performance 96, accessibility 100, best practices 96 and SEO 100.

## 7. Running it in production

- Daily `mongodump` backups to a private S3 bucket, kept for 30 days. A practice restore was done and recorded in `docs/backups.md`.
- An uptime check every 30 minutes opens a GitHub issue when the API stops answering, and records what came back.
- The app reports its own crashes to the API logs, without personal data.

## 8. Limitations and next steps

- **Free hosting sleeps.** Render's free plan stops the API after 15 minutes without visitors. The first request after that can take a minute or fail once, and reminders inside the API wait until it is awake. A paid instance, or moving reminders to an always on scheduler, would fix this.
- **No SMS.** Reminders go by push or email only; text messages would reach more people but cost money per message.
- **One payment account.** Only the first shop can take deposits, as one Stripe account must not hold money for several businesses. Stripe Connect would give each shop its own.
