import { DateTime } from 'luxon';
import type { BookingRepository, StatusTotal } from '../repositories/BookingRepository';
import type { SettingsRepository } from '../repositories/SettingsRepository';

export interface PeriodTotals {
  revenue: number;
  completed: number;
  noShow: number;
  cancelled: number;
  // share of finished appointments where nobody came, null when nothing has finished
  noShowRate: number | null;
}

const nameOf = (ref: unknown) => (ref as { name?: string } | null)?.name ?? 'Removed';

function toTotals(rows: StatusTotal[]): PeriodTotals {
  const count = (status: string) => rows.find((r) => r._id === status)?.count ?? 0;
  const completed = count('completed');
  const noShow = count('no_show');
  const finished = completed + noShow;
  return {
    // only work that was done counts as revenue
    revenue: rows.find((r) => r._id === 'completed')?.revenue ?? 0,
    completed,
    noShow,
    cancelled: count('cancelled'),
    noShowRate: finished ? noShow / finished : null,
  };
}

export class StatsService {
  constructor(
    private readonly bookings: BookingRepository,
    private readonly settings: SettingsRepository,
  ) {}

  // Figures for the last `days` days up to and including today, in shop time
  async overview(days: number, now = new Date()) {
    const { timezone } = await this.settings.get();
    const local = DateTime.fromJSDate(now).setZone(timezone);
    const from = local.startOf('day').minus({ days: days - 1 });
    const to = local.startOf('day').plus({ days: 1 });

    const [current, previous, unmarked, reviews] = await Promise.all([
      this.bookings.statsBetween(from.toJSDate(), to.toJSDate(), timezone),
      // Stops at the same time of day, so a half finished today is compared with a half day
      this.bookings.statusTotals(from.minus({ days }).toJSDate(), local.minus({ days }).toJSDate()),
      this.bookings.countUnmarked(from.toJSDate(), now),
      this.bookings.latestReviews(from.toJSDate(), to.toJSDate()),
    ]);

    // MongoDB only returns days that have bookings, the chart needs every day
    const byDate = new Map(current.daily.map((d) => [d._id, d]));
    const daily = Array.from({ length: days }, (_, i) => {
      const date = from.plus({ days: i }).toISODate()!;
      const row = byDate.get(date);
      return { date, revenue: row?.revenue ?? 0, completed: row?.completed ?? 0 };
    });

    return {
      days,
      from: from.toISODate()!,
      to: local.toISODate()!,
      current: toTotals(current.totals),
      previous: toTotals(previous),
      unmarked,
      reviews: reviews.map((b) => ({
        id: b.id,
        rating: b.review!.rating,
        comment: b.review!.comment,
        customer: nameOf(b.customer),
        barber: nameOf(b.barber),
        service: nameOf(b.service),
        createdAt: b.review!.createdAt,
      })),
      daily,
      hours: current.hours.map((h) => ({
        weekday: h._id.weekday - 1, // MongoDB counts Sunday as 1, we use 0
        hour: h._id.hour,
        count: h.count,
      })),
      services: current.services.map(({ _id, ...rest }) => ({ id: String(_id), ...rest })),
      barbers: current.barbers.map(({ _id, ...rest }) => ({ id: String(_id), ...rest })),
    };
  }
}
