import { describe, expect, it } from 'vitest';
import { defaultEnd, parseQuickAdd } from './quick-add';

// Saturday 17 October 2026, 2pm in Toronto.
const opts = {
  now: new Date('2026-10-17T18:00:00Z'),
  timezone: 'America/Toronto',
  categories: [
    { colorKey: 'event:9', name: 'Work' },
    { colorKey: 'event:10', name: 'Health' },
    { colorKey: 'event:3', name: 'Deep work' },
  ],
};

const parse = (s: string) => parseQuickAdd(s, opts);

describe('parseQuickAdd', () => {
  it.each([
    ['gym 6pm #health', { title: 'gym', start: '18:00', colorKey: 'event:10' }],
    ['call mum tomorrow 14:30', { title: 'call mum', date: '2026-10-18', start: '14:30' }],
    ['dentist 3-4pm #peacock', { title: 'dentist', start: '15:00', end: '16:00', colorKey: 'event:7' }],
    ['buy milk', { title: 'buy milk' }],
    ['team sync at 10am 45m', { title: 'team sync', start: '10:00', end: '10:45' }],
    ['pay rent fri', { title: 'pay rent', date: '2026-10-23' }],
    ['standup 9:15', { title: 'standup', start: '09:15' }],
    ['dinner at 7', { title: 'dinner', start: '19:00' }],
    ['#work finish report', { title: 'finish report', colorKey: 'event:9' }],
    ['Lunch with Sam at noon', { title: 'Lunch with Sam', start: '12:00' }],
    ['project review 14:00-15:30 #deep', { title: 'project review', start: '14:00', end: '15:30', colorKey: 'event:3' }],
    ['walk dog 7:30am', { title: 'walk dog', start: '07:30' }],
    ['meeting 11pm', { title: 'meeting', start: '23:00' }],
    ['renew passport #tomato', { title: 'renew passport', colorKey: 'event:11' }],
    ['Gym tomorrow 6am 1h #health', { title: 'Gym', date: '2026-10-18', start: '06:00', end: '07:00', colorKey: 'event:10' }],
    ['submit form yesterday', { title: 'submit form', date: '2026-10-17' }],
    ['email Alex today', { title: 'email Alex', date: '2026-10-17' }],
    ['read 30m', { title: 'read' }],
    ['call 5 people', { title: 'call 5 people' }],
    ['#deepwork write chapter', { title: 'write chapter', colorKey: 'event:3' }],
    ['essay fri !high !ongoing', { title: 'essay', date: '2026-10-23', importance: 'high', ongoing: true }],
    ['!low water plants', { title: 'water plants', importance: 'low' }],
    ['lab tour 3pm !med !once #work', { title: 'lab tour', start: '15:00', importance: 'medium', ongoing: false, colorKey: 'event:9' }],
    ['ship it !highly', { title: 'ship it !highly' }],
  ])('%s', (input, expected) => {
    const r = parse(input);
    expect(r).toEqual({ ...expected });
  });

  it.each([
    ['essay feb 28', { title: 'essay', date: '2027-02-28' }],
    ['essay february 28th 6pm', { title: 'essay', date: '2027-02-28', start: '18:00' }],
    ['essay 2/28', { title: 'essay', date: '2027-02-28' }],
    ['essay dec 1', { title: 'essay', date: '2026-12-01' }],
    ['essay oct 16', { title: 'essay', date: '2027-10-16' }],
    ['essay feb 28 2028', { title: 'essay', date: '2028-02-28' }],
    ['essay in 3 months', { title: 'essay', date: '2027-01-17' }],
    ['essay in a year', { title: 'essay', date: '2027-10-17' }],
    // Not a day: left in the title rather than dropped.
    ['march for science', { title: 'march for science' }],
    ['plan next year', { title: 'plan next year' }],
    ['plan next year feb 28', { title: 'plan next year', date: '2027-02-28' }],
    ['cancel 1 month trial', { title: 'cancel 1 month trial' }],
    ['sign two year lease tomorrow', { title: 'sign two year lease', date: '2026-10-18' }],
    ['oil change every 6 months', { title: 'oil change every 6 months' }],
    // The number before a month and a day is part of the title.
    ['hw 3 feb 26', { title: 'hw 3', date: '2027-02-26' }],
    ['hw 3 feburary 6 6pm', { title: 'hw 3', date: '2027-02-06', start: '18:00' }],
    ['essay 28 feb 6pm', { title: 'essay', date: '2027-02-28', start: '18:00' }],
    ['essay 28 feb 2028', { title: 'essay', date: '2028-02-28' }],
  ])('goes past the end of the year: %s', (input, expected) => {
    expect(parse(input)).toEqual(expected);
  });

  it.each([
    ['essay feburary 28th', '2027-02-28'],
    ['essay Febuary 28', '2027-02-28'],
    ['essay 28th of feburary 2028', '2028-02-28'],
    ['essay janurary 5', '2027-01-05'],
    ['essay agust 3', '2027-08-03'],
    ['essay septmber 12', '2027-09-12'],
    ['essay decemeber 25', '2026-12-25'],
  ])('reads a misspelled month: %s', (input, date) => {
    expect(parse(input)).toEqual({ title: 'essay', date });
  });

  it.each(['call match 3 people', 'member 5', 'octopus 3', 'deciding 3 things', 'read 10 novels', 'log 12 decibels', 'buy 2 jaguars tickets', 'notes on feburary'])(
    'leaves other words alone: %s',
    (input) => {
      expect(parse(input)).toEqual({ title: input });
    },
  );

  it("keeps today's own date today, in the afternoon too", () => {
    for (const now of ['2026-10-17T14:00:00Z', '2026-10-17T22:00:00Z']) {
      expect(parseQuickAdd('essay oct 17', { ...opts, now: new Date(now) })).toEqual({ title: 'essay', date: '2026-10-17' });
    }
  });

  it.each([
    ['2026-12-31', 'in 2 months', '2027-02-28'],
    ['2027-08-31', 'in 6 months', '2028-02-29'],
    ['2028-02-29', 'in a year', '2029-02-28'],
    ['2027-01-31', 'in 2 weeks', '2027-02-14'],
  ])('counts from %s: %s', (today, text, date) => {
    expect(parseQuickAdd(`essay ${text}`, { ...opts, now: new Date(`${today}T18:00:00Z`) })).toEqual({ title: 'essay', date });
  });

  it('keeps a tag that matches nothing', () => {
    expect(parse('essay #school')).toEqual({ title: 'essay', unknownTag: 'school' });
  });

  it('defaults the end to 30 minutes after the start', () => {
    expect(defaultEnd('18:00')).toBe('18:30');
    expect(defaultEnd('23:45')).toBe('23:59');
  });
});
