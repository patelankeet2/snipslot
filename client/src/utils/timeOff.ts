import { formatShortDate, formatTime } from './format';
import type { TimeOff } from '../types';

const midnight = (iso: string, zone?: string) => formatTime(iso, zone) === '12:00 am';

// "Tue, 8 Jan (all day)", "Tue, 8 Jan to Fri, 11 Jan" or "Tue, 8 Jan, 2:00 pm to 6:00 pm"
export function timeOffLabel(t: Pick<TimeOff, 'start' | 'end'>, zone?: string) {
  const startDay = formatShortDate(t.start, zone);
  if (midnight(t.start, zone) && midnight(t.end, zone)) {
    // a whole day ends at midnight, which belongs to the next day
    const lastDay = formatShortDate(new Date(Date.parse(t.end) - 1).toISOString(), zone);
    return lastDay === startDay ? `${startDay} (all day)` : `${startDay} to ${lastDay}`;
  }
  const endDay = formatShortDate(t.end, zone);
  const from = midnight(t.start, zone) ? 'start of day' : formatTime(t.start, zone);
  const until = midnight(t.end, zone) ? 'end of day' : formatTime(t.end, zone);
  return endDay === startDay || midnight(t.end, zone)
    ? `${startDay}, ${from} to ${until}`
    : `${startDay} ${from} to ${endDay} ${until}`;
}
