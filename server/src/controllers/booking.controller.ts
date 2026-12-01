import type { Request, Response } from 'express';
import { bookingService } from '../container';
import { env } from '../config/env';
import { buildCalendarFile } from '../utils/calendar';

const actor = (req: Request) => ({ id: req.user!.id, role: req.user!.role });

export async function getSlots(req: Request, res: Response) {
  const { serviceId, barberId, date, excludeBookingId } = req.query as Record<string, string>;
  const { slots, open, timezone } = await bookingService.getFreeSlots(
    serviceId,
    barberId,
    date,
    excludeBookingId,
  );
  res.json({ date, timezone, slots, open });
}

export async function reviewBooking(req: Request, res: Response) {
  const booking = await bookingService.addReview(String(req.params.id), actor(req), req.body);
  res.status(201).json({ booking });
}

export async function refreshPayment(req: Request, res: Response) {
  const booking = await bookingService.refreshPayment(String(req.params.id), actor(req));
  res.json({ booking });
}

export async function createBooking(req: Request, res: Response) {
  const result = await bookingService.create(req.user!.id, req.body);
  res.status(201).json(result);
}

export async function myBookings(req: Request, res: Response) {
  const scope = req.query.scope === 'past' ? 'past' : 'upcoming';
  const bookings = await bookingService.listForCustomer(req.user!.id, scope);
  res.json({ bookings });
}

export async function getBooking(req: Request, res: Response) {
  const booking = await bookingService.getForActor(String(req.params.id), actor(req));
  res.json({ booking });
}

export async function getCalendarFile(req: Request, res: Response) {
  const event = await bookingService.getCalendarEvent(String(req.params.id), actor(req));
  res
    .attachment('snipslot-booking.ics')
    .type('text/calendar')
    .send(buildCalendarFile(event, env.appUrl));
}

export async function rescheduleBooking(req: Request, res: Response) {
  const booking = await bookingService.reschedule(String(req.params.id), actor(req), req.body);
  res.json({ booking });
}

export async function cancelBooking(req: Request, res: Response) {
  const booking = await bookingService.cancel(String(req.params.id), actor(req));
  res.json({ booking });
}

export async function getSchedule(req: Request, res: Response) {
  const date = typeof req.query.date === 'string' ? req.query.date : undefined;
  const schedule = await bookingService.getSchedule(date);
  res.json(schedule);
}

export async function updateBookingStatus(req: Request, res: Response) {
  const booking = await bookingService.updateStatus(String(req.params.id), req.body.status);
  res.json({ booking });
}
