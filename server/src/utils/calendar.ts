// Builds an iCalendar (.ics) file that Google, Apple and Outlook calendars can open (RFC 5545)

export interface CalendarEvent {
  bookingId: string;
  serviceName: string;
  barberName: string;
  start: Date;
  end: Date;
  updatedAt: Date;
  location?: string; // the shop's name
}

// 2030-01-07T21:00:00.000Z becomes 20300107T210000Z
const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');

// these characters have a meaning in the format, and a raw line break would start a new field
const text = (value: string) =>
  value.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r\n|\r|\n/g, '\\n');

// lines may be at most 75 bytes, longer ones continue on the next line after a space
function fold(line: string) {
  const parts: string[] = [];
  let current = '';
  for (const char of line) {
    if (Buffer.byteLength(current + char) > 73) {
      parts.push(current);
      current = '';
    }
    current += char;
  }
  return [...parts, current].join('\r\n ');
}

export function buildCalendarFile(event: CalendarEvent, appUrl: string) {
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//SnipSlot//Booking//EN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      // the same id with a higher sequence lets a calendar update the entry it already has
      `UID:${event.bookingId}@snipslot`,
      `SEQUENCE:${Math.floor(event.updatedAt.getTime() / 1000)}`,
      `DTSTAMP:${utc(event.updatedAt)}`,
      `DTSTART:${utc(event.start)}`,
      `DTEND:${utc(event.end)}`,
      `SUMMARY:${text(`${event.serviceName} with ${event.barberName}`)}`,
      `DESCRIPTION:${text(`Change or cancel: ${appUrl}/bookings`)}`,
      ...(event.location ? [`LOCATION:${text(event.location)}`] : []),
      'STATUS:CONFIRMED',
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}
