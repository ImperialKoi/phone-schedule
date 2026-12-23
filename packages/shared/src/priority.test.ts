import { describe, expect, it } from 'vitest';
import { choiceKey, classify, editRecord, isFinal, priorityOf, recordKey, updateRecord, type Classifiable } from './priority';
import type { TaskRecord } from './types';

const kind = (title: string, rest: Partial<Classifiable> = {}) => {
  const c = classify({ title, recurring: false, multiDay: false, categoryName: 'Personal', ...rest });
  return `${c.importance} ${c.ongoing ? 'ongoing' : 'one-off'}`;
};

describe('classify', () => {
  it('treats work to hand in or prepare for as important and ongoing', () => {
    for (const title of ['Physics Lab Due', 'Data Project', 'International Business Presentation', 'Data 5.2 and 5.3 HW', 'Physics Unit Test', 'Data Quiz']) {
      expect(`${title}: ${kind(title)}`).toBe(`${title}: high ongoing`);
    }
  });

  it('treats meetings, calls and errands as one-off, whatever they are about', () => {
    expect(kind('Logistics Meeting')).toBe('medium one-off');
    expect(kind('Project meeting')).toBe('medium one-off');
    expect(kind('Email and Call UofT')).toBe('medium one-off');
    expect(kind('Buy milk')).toBe('medium one-off');
    expect(kind('Job interview')).toBe('high one-off');
  });

  it('treats repeating events as routine', () => {
    expect(kind('DECA', { recurring: true, categoryName: 'Clubs' })).toBe('low one-off');
    expect(kind('Weekly quiz', { recurring: true })).toBe('high one-off');
  });

  it('treats school work as important and ongoing even when the title says little', () => {
    expect(kind('Comp Eng ICU', { categoryName: 'School' })).toBe('high ongoing');
    expect(kind('Parent meeting', { categoryName: 'School' })).toBe('high one-off');
  });

  it('treats something that lasts several days as ongoing', () => {
    expect(kind('Holiday Market', { multiDay: true })).toBe('medium ongoing');
  });

  it('lets the category override the guess, and the task override the category', () => {
    const category = { importance: 'low', ongoing: false } as const;
    expect(kind('Data Project', { category })).toBe('low one-off');
    expect(kind('Data Project', { category, chosen: { importance: 'high' } })).toBe('high one-off');
    expect(kind('Data Project', { category, chosen: { ongoing: true } })).toBe('low ongoing');
    expect(kind('Data Project', { category: { importance: null, ongoing: null } })).toBe('high ongoing');
  });
});

describe('priorityOf', () => {
  it('rises as the deadline gets closer, sooner for what matters more', () => {
    const at = (days: number) => (['high', 'medium', 'low'] as const).map((i) => priorityOf(i, days)).join(' ');
    expect(at(30)).toBe('low low low');
    expect(at(14)).toBe('medium low low');
    expect(at(7)).toBe('medium medium low');
    expect(at(3)).toBe('high medium low');
    expect(at(1)).toBe('high medium medium');
    expect(at(0)).toBe('high high medium');
    expect(at(-20)).toBe('high high medium');
  });
});

describe('ticking off', () => {
  const today = '2026-10-18';
  const essay = { ongoing: true, due: '2026-10-25' };

  it('is final for one-off tasks, and for ongoing ones from the day before the deadline', () => {
    expect(isFinal({ ongoing: false, due: '2026-10-25' }, today)).toBe(true);
    expect(isFinal(essay, today)).toBe(false);
    expect(isFinal(essay, '2026-10-23')).toBe(false);
    expect(isFinal(essay, '2026-10-24')).toBe(true);
    expect(isFinal(essay, '2026-10-25')).toBe(true);
    expect(isFinal(essay, '2026-10-29')).toBe(true);
  });

  it('records the day, then the finish, and undoes either', () => {
    const r: TaskRecord = {};
    updateRecord(r, essay, { done: true }, today, 't1');
    expect(r).toEqual({ days: { [today]: 't1' } });
    updateRecord(r, essay, { done: false }, today, 't2');
    expect(r).toEqual({ days: {} });
    updateRecord(r, essay, { done: true }, '2026-10-24', 't3');
    expect(r.finishedAt).toBe('t3');
    updateRecord(r, essay, { done: false }, '2026-10-24', 't4');
    expect(r.finishedAt).toBeUndefined();
  });
});

describe('records', () => {
  it('are kept under the first id, and choices for a repeating event under its series', () => {
    expect(recordKey({ id: 'gcal:a' })).toBe('gcal:a');
    expect(recordKey({ id: 'carry:gcal:a', originalId: 'gcal:a' })).toBe('gcal:a');
    expect(choiceKey({ id: 'gcal:a_1', recurringEventId: 'a' })).toBe('series:a');
    expect(choiceKey({ id: 'carry:local:b', originalId: 'local:b' })).toBe('local:b');
  });

  it('are dropped once nothing is left in them', () => {
    const file = editRecord(null, 'gcal:a', (r) => (r.importance = 'low'));
    expect(file.tasks).toEqual({ 'gcal:a': { importance: 'low' } });
    expect(editRecord(file, 'gcal:a', (r) => delete r.importance).tasks).toEqual({});
  });
});
