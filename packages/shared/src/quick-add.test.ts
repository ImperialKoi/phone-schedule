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

  it('keeps a tag that matches nothing', () => {
    expect(parse('essay #school')).toEqual({ title: 'essay', unknownTag: 'school' });
  });

  it('defaults the end to 30 minutes after the start', () => {
    expect(defaultEnd('18:00')).toBe('18:30');
    expect(defaultEnd('23:45')).toBe('23:59');
  });
});
