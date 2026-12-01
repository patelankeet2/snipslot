import { describe, expect, it } from 'vitest';
import { axisMax, change, changeInPoints, formatHour, heatLevel, hourGrid, toBars } from './stats';

const days = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ date: `day-${i}`, revenue: 10, completed: 1 }));

describe('dashboard helpers', () => {
  it('keeps a bar per day up to 4 weeks and a bar per week after that', () => {
    expect(toBars(days(28))).toHaveLength(28);
    const weeks = toBars(days(84));
    expect(weeks).toHaveLength(12);
    expect(weeks[0]).toEqual({ from: 'day-0', to: 'day-6', revenue: 70, completed: 7 });
  });

  it('ends the axis on a round number that fits the highest bar', () => {
    expect([0, 45, 100, 101, 640].map(axisMax)).toEqual([10, 50, 100, 200, 1000]);
  });

  it('describes changes, and says nothing without earlier data', () => {
    expect(change(150, 100)).toBe('50% up');
    expect(change(75, 100)).toBe('25% down');
    expect(change(100, 100)).toBe('No change');
    expect(change(100, 0)).toBeNull();
    expect(changeInPoints(0.05, 0.1)).toBe('5 points down');
    expect(changeInPoints(0.11, 0.1)).toBe('1 point up');
    expect(changeInPoints(0.1, null)).toBeNull();
  });

  it('lays the busy hours out from Monday to Sunday', () => {
    const grid = hourGrid([
      { weekday: 1, hour: 9, count: 3 },
      { weekday: 0, hour: 11, count: 1 },
    ]);
    expect(grid.columns).toEqual([9, 10, 11]);
    expect(grid.rows[0]).toEqual({ weekday: 1, counts: [3, 0, 0] });
    expect(grid.rows[6]).toEqual({ weekday: 0, counts: [0, 0, 1] });
    expect(hourGrid([]).columns).toEqual([]);
  });

  it('shades hours in steps and names them', () => {
    expect([0, 1, 5, 10].map((n) => heatLevel(n, 10))).toEqual([0, 1, 2, 4]);
    expect([0, 9, 12, 17].map(formatHour)).toEqual(['12am', '9am', '12pm', '5pm']);
  });
});
