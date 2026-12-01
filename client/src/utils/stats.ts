import type { DayFigure, HourFigure } from '../types';

// Over 12 weeks a bar per day is too thin to read, so show a bar per week instead
export function toBars(daily: DayFigure[]) {
  const size = daily.length > 28 ? 7 : 1;
  const bars = [];
  for (let i = 0; i < daily.length; i += size) {
    const part = daily.slice(i, i + size);
    bars.push({
      from: part[0].date,
      to: part[part.length - 1].date,
      revenue: part.reduce((sum, d) => sum + d.revenue, 0),
      completed: part.reduce((sum, d) => sum + d.completed, 0),
    });
  }
  return bars;
}

// The first round number (1, 2 or 5 times a power of ten) that fits, split into two steps
export function axisMax(value: number) {
  if (value <= 0) return 10;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 5, 10].map((n) => n * power).find((n) => n >= value)!;
}

// "12% up" style text, or null when there is nothing to compare with
export function change(current: number, previous: number) {
  if (previous === 0) return null;
  const percent = Math.round(((current - previous) / previous) * 100);
  if (percent === 0) return 'No change';
  return `${Math.abs(percent)}% ${percent > 0 ? 'up' : 'down'}`;
}

// Rates are compared in points: going from 10% to 5% is "5 points down"
export function changeInPoints(current: number | null, previous: number | null) {
  if (current === null || previous === null) return null;
  const points = Math.round(current * 100) - Math.round(previous * 100);
  if (points === 0) return 'No change';
  const size = Math.abs(points);
  return `${size} point${size > 1 ? 's' : ''} ${points > 0 ? 'up' : 'down'}`;
}

// Monday to Sunday rows, and only the hours that were ever booked
export function hourGrid(hours: HourFigure[]) {
  const all = hours.map((h) => h.hour);
  const first = Math.min(...all);
  const columns = hours.length
    ? Array.from({ length: Math.max(...all) - first + 1 }, (_, i) => first + i)
    : [];
  const count = (weekday: number, hour: number) =>
    hours.find((h) => h.weekday === weekday && h.hour === hour)?.count ?? 0;
  return {
    columns,
    max: Math.max(0, ...hours.map((h) => h.count)),
    rows: [1, 2, 3, 4, 5, 6, 0].map((weekday) => ({
      weekday,
      counts: columns.map((hour) => count(weekday, hour)),
    })),
  };
}

// 0 = empty, then four steps from quiet to busy
export function heatLevel(count: number, max: number) {
  return count === 0 ? 0 : Math.ceil((count / max) * 4);
}

export function formatHour(hour: number) {
  return `${hour % 12 || 12}${hour < 12 ? 'am' : 'pm'}`;
}
