import { DateTime } from 'luxon';
import type { BookingEventData, MessageEventName, ShopInfo } from '../events/bookingEvents';
import { buildCalendarFile, calendarLinks } from '../utils/calendar';

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
  attachment?: { name: string; content: string };
}

// names come from Google accounts and the owner's forms, so never trust them as HTML
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

// one extra sentence about the money, when there was a deposit
function depositNote({ deposit }: BookingEventData) {
  if (!deposit) return '';
  const amount = `$${deposit.amount.toFixed(2)}`;
  switch (deposit.status) {
    case 'paid':
      return ` Your ${amount} deposit is paid and comes off the price.`;
    case 'kept':
      return ` Your ${amount} deposit was not refunded, because there was less than 24 hours notice.`;
    case 'refund_pending':
    case 'refunded':
      return ` Your ${amount} deposit is being refunded.`;
    default:
      return '';
  }
}

// Wording of the emails a customer gets, next to NotificationFactory for pushes
export class EmailFactory {
  constructor(private readonly appUrl: string) {}

  create(event: MessageEventName, data: BookingEventData, shop: ShopInfo): EmailContent {
    // in the shop's own time, wherever the customer or the server is
    const at = DateTime.fromJSDate(data.start)
      .setZone(shop.timezone)
      .setLocale('en-NZ')
      .toFormat("cccc d LLLL yyyy 'at' h:mm a");
    const what = `${data.serviceName} with ${data.barberName} at ${shop.name}`;
    const byShop = data.actorRole === 'owner';

    switch (event) {
      case 'booking.created':
        return this.build(
          'Your booking is confirmed',
          `${what}, ${at}.${data.free ? ' This visit is free with your loyalty card.' : ''}${depositNote(data)}`,
          data,
          shop,
          true,
        );
      case 'booking.rescheduled':
        return this.build(
          byShop ? 'The shop moved your booking' : 'Your booking has moved',
          `${what} is now ${at}.`,
          data,
          shop,
          true,
        );
      case 'booking.cancelled':
        return this.build(
          byShop ? 'The shop cancelled your booking' : 'Your booking is cancelled',
          `${what}, ${at}, is cancelled. Please remove it from your calendar if you added it.${depositNote(data)}`,
          data,
          shop,
          false,
        );
      case 'booking.reminder':
        return this.build('See you soon', `Reminder: ${what}, ${at}.`, data, shop, false);
    }
  }

  // a one off message with one button, eg "your shop is open"
  notice(name: string, subject: string, message: string, button: { text: string; path: string }) {
    return this.layout(subject, message, name, button);
  }

  // a barber invited to sign in; they may have no account yet, so no profile link
  staffInvite(name: string, shopName: string, email: string) {
    return this.layout(
      `${shopName} added you on SnipSlot`,
      `You can now see your appointments and add your own time off. Sign in with Google as ${email} and your day is under My day.`,
      name,
      { text: 'Sign in', path: '/login' },
      undefined,
      `You get this because the owner of ${shopName} added your email address.`,
    );
  }

  waitlist(name: string, subject: string, message: string, path: string): EmailContent {
    return this.layout(subject, message, name, { text: 'Book now', path });
  }

  private build(
    subject: string,
    message: string,
    data: BookingEventData,
    shop: ShopInfo,
    withCalendar: boolean,
  ): EmailContent {
    const event = { ...data, location: shop.name };
    const links = withCalendar ? calendarLinks(event, this.appUrl) : undefined;
    // a guest the owner booked has no account, so no bookings page or profile to point at
    const guest = !data.customerId;
    return {
      ...this.layout(
        subject,
        message,
        data.customerName,
        guest ? undefined : { text: 'See your bookings', path: '/bookings' },
        links,
        guest ? `To change or cancel it, please contact ${shop.name}.` : undefined,
      ),
      ...(withCalendar && {
        attachment: {
          name: 'snipslot-booking.ics',
          content: buildCalendarFile(event, this.appUrl),
        },
      }),
    };
  }

  private layout(
    subject: string,
    message: string,
    name: string,
    button: { text: string; path: string } | undefined,
    calendar?: { google: string; outlook: string },
    // replaces the line about turning emails off, for people without an account
    footer?: string,
  ): EmailContent {
    const hello = `Hi ${name},`;
    const link = button && `${this.appUrl}${button.path}`;
    const profile = `${this.appUrl}/profile`;
    const calendarText = calendar
      ? [`Add to Google Calendar: ${calendar.google}`, `Add to Outlook: ${calendar.outlook}`]
      : [];
    const calendarHtml = calendar
      ? `\n  <p style="font-size:14px">Add it to <a href="${escapeHtml(calendar.google)}">Google Calendar</a> or <a href="${escapeHtml(calendar.outlook)}">Outlook</a>, or open the attached file.</p>`
      : '';

    return {
      subject,
      text: [
        hello,
        message,
        ...(button ? [`${button.text}: ${link}`] : []),
        ...calendarText,
        footer ?? `Turn these emails off: ${profile}`,
      ].join('\n\n'),
      html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#1b1b1f">
  <h1 style="font-size:22px;color:#1d3557">${escapeHtml(subject)}</h1>
  <p>${escapeHtml(hello)}</p>
  <p style="font-size:16px">${escapeHtml(message)}</p>
  ${button ? `<p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#1d3557;color:#ffffff;text-decoration:none;border-radius:8px">${button.text}</a></p>` : ''}${calendarHtml}
  <p style="font-size:13px;color:#475569">${footer ? escapeHtml(footer) : `You can turn these emails off on your <a href="${profile}">profile</a>.`}</p>
</div>`,
    };
  }
}
