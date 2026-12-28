import test from 'node:test';
import assert from 'node:assert/strict';
import './plan.js';

const { addDays, range, changePeriod, movePeriod, dayName, periodName, read, picked, markShopped, isDay } = globalThis.Plan;
const today = '2026-12-31'; // a Thursday
const dish = (id, more = {}) => ({ id, meal: 'Middag', portions: 4, ...more });
const ids = (dishes) => dishes.map((d) => d.id);

test('counts days over new year, leap day and summer time', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.deepEqual(range({ from: '2027-03-27', to: '2027-03-29' }), ['2027-03-27', '2027-03-28', '2027-03-29']);
  assert.equal(range({ from: '2027-10-30', to: '2027-11-01' }).length, 3);
  assert.equal(isDay('2027-02-30'), false);
});
test('writes days and periods', () => {
  assert.equal(dayName('2027-01-01'), 'fredag 1 januari');
  assert.equal(periodName({ from: '2027-01-01', to: '2027-01-03' }), '1–3 januari');
  assert.equal(periodName({ from: '2026-12-28', to: '2027-01-03' }), '28 december–3 januari');
  assert.equal(periodName({ from: '2027-01-01', to: '2027-01-01' }), '1 januari');
});
test('a period is always in order and at most 31 days', () => {
  const week = { from: '2027-01-04', to: '2027-01-10' };
  assert.deepEqual(changePeriod(week, { from: '2027-01-08' }), { from: '2027-01-08', to: '2027-01-10' });
  assert.deepEqual(changePeriod(week, { from: '2027-01-15' }), { from: '2027-01-15', to: '2027-01-21' });
  assert.deepEqual(changePeriod(week, { to: '2027-01-02' }), { from: '2027-01-02', to: '2027-01-02' });
  assert.equal(range(changePeriod(week, { to: '2027-06-01' })).length, 31);
  assert.equal(range(changePeriod(week, { from: '2026-06-01' })).length, 31);
  assert.deepEqual(movePeriod(week, 1), { from: '2027-01-11', to: '2027-01-17' });
});
test('an old week gets the dates of this week', () => {
  const plan = read({ week: [[dish('a')], [], [], [], [], [], [dish('b'), dish('gone')]] }, today, (id) => id !== 'gone');
  assert.deepEqual(plan, { days: { '2026-12-28': [dish('a')], '2027-01-03': [dish('b')] }, from: '2026-12-28', to: '2027-01-03' });
});
test('a dish keeps its portions, and one saved without a number gets the usual one', () => {
  const days = { '2027-01-01': [{ id: 'a', meal: 'Middag' }, dish('b', { portions: 8 })] };
  const portions = (usual) => read({ days, portions: usual }, today, () => true).days['2027-01-01'].map((d) => d.portions);
  assert.deepEqual(portions(6), [6, 8]);
  assert.deepEqual(portions(undefined), [4, 8]);
});
test('a period that has passed starts over today, but the dishes are still there', () => {
  const days = { '2026-12-01': [dish('a')] };
  assert.deepEqual(read({ days, from: '2026-12-01', to: '2026-12-07' }, today, () => true), { days, from: today, to: '2027-01-06' });
});
test('shopping for some days leaves the rest for next time', () => {
  const days = {
    '2027-01-05': [dish('tuesday', { pick: false })],
    '2026-12-30': [dish('yesterday')],
    '2027-01-01': [dish('friday'), dish('dessert', { portions: 8 })],
    '2027-01-04': [dish('monday')],
  };
  assert.deepEqual(ids(picked(days, today)), ['friday', 'dessert', 'monday']);
  const after = markShopped(days, today);
  assert.deepEqual(ids(picked(after, today)), ['tuesday']);
  assert.deepEqual(after['2027-01-01'], [dish('friday', { shopped: true }), dish('dessert', { portions: 8, shopped: true })]);
  assert.equal(after['2026-12-30'][0].shopped, undefined);
});
