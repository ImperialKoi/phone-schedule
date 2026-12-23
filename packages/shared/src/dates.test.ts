import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  atLocalTime,
  dayBounds,
  dayLabel,
  daysBetween,
  formatTime,
  hhmmIn,
  isISODate,
  localDateOf,
  monthDay,
  monthDayYear,
  monthWeeks,
  monthYear,
  sinceLabel,
  todayIn,
  untilLabel,
  weekdayOf,
  zonedPartsStrategies,
} from './dates';

const TZ = 'America/Toronto';

describe('dates', () => {
  it('finds today in the owner time zone, not UTC', () => {
    expect(todayIn(TZ, new Date('2026-10-17T03:30:00Z'))).toBe('2026-10-16');
    expect(todayIn(TZ, new Date('2026-10-17T04:30:00Z'))).toBe('2026-10-17');
  });

  it('handles the day DST ends (25 hours)', () => {
    const { start, end } = dayBounds('2026-11-01', TZ);
    expect(start.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(end.toISOString()).toBe('2026-11-02T05:00:00.000Z');
  });

  it('handles the day DST starts (23 hours)', () => {
    const { start, end } = dayBounds('2026-03-08', TZ);
    expect(start.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(end.toISOString()).toBe('2026-03-09T04:00:00.000Z');
  });

  it('converts local wall-clock times to instants', () => {
    expect(atLocalTime('2026-10-17', '18:00', TZ).toISOString()).toBe('2026-10-17T22:00:00.000Z');
    expect(atLocalTime('2026-01-15', '09:30', TZ).toISOString()).toBe('2026-01-15T14:30:00.000Z');
    expect(hhmmIn('2026-10-17T22:00:00Z', TZ)).toBe('18:00');
  });

  it('formats times compactly', () => {
    expect(formatTime('2026-10-17T22:00:00Z', TZ)).toBe('6pm');
    expect(formatTime('2026-10-17T22:30:00Z', TZ)).toBe('6:30pm');
    expect(formatTime('2026-10-17T16:00:00Z', TZ)).toBe('12pm');
    expect(formatTime('2026-10-17T04:05:00Z', TZ)).toBe('12:05am');
    expect(formatTime('2026-10-17T22:30:00Z', TZ, '24h')).toBe('18:30');
  });

  it('does calendar arithmetic across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-10-10', '2026-10-17')).toBe(7);
  });

  it('labels days', () => {
    expect(weekdayOf('2026-10-17')).toBe('Saturday');
    expect(monthDay('2026-10-17')).toBe('October 17');
    expect(sinceLabel('2026-10-15', '2026-10-17')).toBe('Thu');
    expect(sinceLabel('2026-10-01', '2026-10-17')).toBe('Oct 1');
    expect(untilLabel('2026-10-19', '2026-10-17')).toBe('Mon');
    expect(untilLabel('2026-10-23', '2026-10-17')).toBe('Fri');
    // A week away would read as today's weekday.
    expect(untilLabel('2026-10-24', '2026-10-17')).toBe('Oct 24');
  });

  it('validates and converts dates', () => {
    expect(isISODate('2026-10-17')).toBe(true);
    expect(isISODate('2026-13-01')).toBe(false);
    expect(isISODate('today')).toBe(false);
    expect(localDateOf('2026-10-18', TZ)).toBe('2026-10-18');
    expect(localDateOf('2026-10-18T02:00:00Z', TZ)).toBe('2026-10-17');
  });
});

describe('labels with a year', () => {
  it('gives the year only when it is not this one', () => {
    expect(dayLabel('2026-12-23', '2026-12-23')).toBe('Today');
    expect(dayLabel('2026-12-28', '2026-12-23')).toBe('Mon, Dec 28');
    expect(dayLabel('2027-02-28', '2026-12-23')).toBe('Sun, Feb 28, 2027');
    expect(monthDayYear('2026-12-28', '2026-12-23')).toBe('December 28');
    expect(monthDayYear('2027-01-29', '2026-12-23')).toBe('January 29, 2027');
  });
});

describe('untilLabel', () => {
  it('adds the year when the day alone would read as a recent one', () => {
    expect(untilLabel('2027-02-28', '2026-12-23')).toBe('Feb 28');
    expect(untilLabel('2027-12-22', '2026-12-23')).toBe('Dec 22, 2027');
    expect(untilLabel('2028-02-28', '2026-12-23')).toBe('Feb 28, 2028');
  });
});

describe('month calendar', () => {
  it('goes from one year to the next', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-12', 14)).toBe('2028-02');
    expect(monthYear('2027-02')).toBe('February 2027');
  });

  it('lays out a month from Sunday to Saturday', () => {
    const weeks = monthWeeks('2027-02');
    expect(weeks[0]).toEqual([null, '2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05', '2027-02-06']);
    expect(weeks[4]).toEqual(['2027-02-28', null, null, null, null, null, null]);
    expect(weeks).toHaveLength(6);
  });

  it('has every day once, under its weekday', () => {
    for (let month = '2026-01'; month < '2029-01'; month = addMonths(month, 1)) {
      const weeks = monthWeeks(month);
      const days = weeks.flat().filter((d) => d !== null);
      expect(days[0]).toBe(`${month}-01`);
      expect(addDays(days.at(-1)!, 1)).toBe(`${addMonths(month, 1)}-01`);
      expect(new Set(days).size).toBe(days.length);
      for (const week of weeks) {
        week.forEach((d, i) => d && expect(new Date(`${d}T00:00:00Z`).getUTCDay()).toBe(i));
      }
    }
  });
});

describe('zonedParts without formatToParts (Hermes on Android)', () => {
  const { viaFields, viaFormatToParts } = zonedPartsStrategies;
  const zones = ['America/Toronto', 'Asia/Kolkata', 'Australia/Lord_Howe', 'UTC', 'Pacific/Kiritimati', 'Europe/London'];
  // Three days around each 2026 daylight-saving change, in both hemispheres.
  const starts = ['2026-03-07T00:00:00Z', '2026-03-28T00:00:00Z', '2026-04-04T00:00:00Z', '2026-10-03T00:00:00Z', '2026-10-24T00:00:00Z', '2026-10-31T00:00:00Z'];

  it('reads the same wall-clock time field by field as formatToParts', () => {
    let checked = 0;
    for (const tz of zones) {
      for (const start of starts) {
        for (let i = 0; i < (3 * 24 * 60) / 37; i++) {
          const instant = new Date(Date.parse(start) + i * 37 * 60_000);
          expect(viaFields(instant, tz)).toEqual(viaFormatToParts(instant, tz));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(4000);
  });

  it('handles midnight', () => {
    expect(viaFields(new Date('2026-10-17T04:00:00Z'), 'America/Toronto')).toMatchObject({ day: 17, hour: 0, minute: 0 });
  });
});
