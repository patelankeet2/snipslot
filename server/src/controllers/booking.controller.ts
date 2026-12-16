import type { Request, Response } from 'express';
import { bookingService, customerService, reviewService } from '../container';
import { env } from '../config/env';
import { buildCalendarFile } from '../utils/calendar';
import type { Actor } from '../services/BookingService';

// loadShop has run before every handler here, so req.shop is always set
const actor = (req: Request): Actor => ({ id: req.user!.id, owner: req.isShopOwner === true });
const id = (req: Request) => String(req.params.id);

export async function getSlots(req: Request, res: Response) {
  const { serviceId, barberId, date, excludeBookingId } = req.query as Record<string, string>;
  const { slots, open, timezone } = await bookingService.getFreeSlots(
    req.shop!,
    serviceId,
    barberId,
    date,
    excludeBookingId,
  );
  res.json({ date, timezone, slots, open });
}

export async function reviewBooking(req: Request, res: Response) {
  const booking = await bookingService.addReview(req.shop!, id(req), actor(req), req.body);
  res.status(201).json({ booking });
}

export async function repeatBooking(req: Request, res: Response) {
  const { made, skipped } = await bookingService.repeat(req.shop!, id(req), actor(req), req.body);
  res.status(201).json({ bookings: made, skipped });
}

export async function refreshPayment(req: Request, res: Response) {
  const booking = await bookingService.refreshPayment(req.shop!, id(req), actor(req));
  res.json({ booking });
}

// the owner books for someone who rang or walked in
export async function createGuestBooking(req: Request, res: Response) {
  const booking = await bookingService.createForGuest(req.shop!, req.body);
  res.status(201).json({ booking });
}

export async function createBooking(req: Request, res: Response) {
  const result = await bookingService.create(req.shop!, req.user!.id, req.body);
  res.status(201).json(result);
}

export async function myBookings(req: Request, res: Response) {
  const scope = req.query.scope === 'past' ? 'past' : 'upcoming';
  const bookings = await bookingService.listForCustomer(req.shop!, req.user!.id, scope);
  res.json({ bookings });
}

export async function getBooking(req: Request, res: Response) {
  const booking = await bookingService.getForActor(req.shop!, id(req), actor(req));
  res.json({ booking });
}

export async function getCalendarFile(req: Request, res: Response) {
  const event = await bookingService.getCalendarEvent(req.shop!, id(req), actor(req));
  res
    .attachment('snipslot-booking.ics')
    .type('text/calendar')
    .send(buildCalendarFile(event, env.appUrl));
}

export async function rescheduleBooking(req: Request, res: Response) {
  const booking = await bookingService.reschedule(req.shop!, id(req), actor(req), req.body);
  res.json({ booking });
}

export async function cancelBooking(req: Request, res: Response) {
  const booking = await bookingService.cancel(req.shop!, id(req), actor(req));
  res.json({ booking });
}

export async function getSchedule(req: Request, res: Response) {
  const date = typeof req.query.date === 'string' ? req.query.date : undefined;
  const schedule = await bookingService.getSchedule(req.shop!, date, req.staffBarberId);
  // the owner's note on each person, so "the usual" is right there on the day
  const notes = await customerService.notesFor(req.shop!, schedule.bookings);
  res.json({ ...schedule, notes });
}

export async function updateBookingStatus(req: Request, res: Response) {
  const booking = await bookingService.updateStatus(
    req.shop!,
    id(req),
    req.body.status,
    req.staffBarberId,
  );
  res.json({ booking });
}

// the customer changes or removes their own review, for a while after leaving it
export async function editReview(req: Request, res: Response) {
  await reviewService.edit(req.shop!, id(req), req.user!.id, req.body);
  res.json({ booking: await bookingService.getForActor(req.shop!, id(req), actor(req)) });
}

export async function deleteReview(req: Request, res: Response) {
  await reviewService.remove(req.shop!, id(req), req.user!.id);
  res.json({ booking: await bookingService.getForActor(req.shop!, id(req), actor(req)) });
}
