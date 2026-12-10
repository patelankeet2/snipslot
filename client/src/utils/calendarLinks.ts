import type { MyBooking } from '../types';

// 2030-01-07T21:00:00.000Z becomes 20300107T210000Z
const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');

// Links that open a new event in Google Calendar or Outlook, already filled in.
// They work where the .ics file does not, eg in a phone browser without a calendar app.
export function calendarLinks(b: MyBooking) {
  const title = `${b.service.name} with ${b.barber.name}`;
  const details = `Change or cancel: ${window.location.origin}/bookings`;
  const location = b.shop?.name;
  const google = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${utc(b.start)}/${utc(b.end)}`,
    details,
    ...(location && { location }),
  });
  const outlook = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: title,
    startdt: new Date(b.start).toISOString(),
    enddt: new Date(b.end).toISOString(),
    body: details,
    ...(location && { location }),
  });
  return {
    google: `https://calendar.google.com/calendar/render?${google}`,
    outlook: `https://outlook.live.com/calendar/0/deeplink/compose?${outlook}`,
  };
}

// The booking page with the same service and barber already picked
export const bookAgainPath = (b: MyBooking) =>
  `/s/${b.shop!.slug}/book?${new URLSearchParams({ service: b.service.id, barber: b.barber.id })}`;
