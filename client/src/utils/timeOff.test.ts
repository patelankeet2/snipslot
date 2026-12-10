import { describe, expect, it } from 'vitest';
import { timeOffLabel } from './timeOff';

const ZONE = 'Pacific/Auckland';
// 8 January 2030 is a Tuesday, midnight in Auckland is 11:00 the day before in UTC
describe('timeOffLabel', () => {
  it('names a single whole day', () => {
    const t = { start: '2030-01-07T11:00:00.000Z', end: '2030-01-08T11:00:00.000Z' };
    expect(timeOffLabel(t, ZONE)).toBe('Tue, 8 Jan (all day)');
  });

  it('names a run of whole days by the first and last day', () => {
    const t = { start: '2030-01-07T11:00:00.000Z', end: '2030-01-11T11:00:00.000Z' };
    expect(timeOffLabel(t, ZONE)).toBe('Tue, 8 Jan to Fri, 11 Jan');
  });

  it('gives the times for part of a day', () => {
    const t = { start: '2030-01-08T01:00:00.000Z', end: '2030-01-08T11:00:00.000Z' };
    expect(timeOffLabel(t, ZONE)).toBe('Tue, 8 Jan, 2:00 pm to end of day');
  });
});
