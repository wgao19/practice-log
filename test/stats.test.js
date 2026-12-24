import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays, buckets, currentStreak, longestStreak, monthWeeks, pastTimes, pencilScale, playedMs, practiceMs, sameDayIn, totalsByDay, typeTotals,
  weekStart,
} from '../public/js/stats.js';

const MIN = 60_000;
const session = (day, minutes, extra = {}) =>
  ({ day, startedAt: 0, endedAt: minutes * MIN, breakMs: 0, pauses: [], ...extra });

test('practice time leaves out pauses and added breaks', () => {
  const s = session('2026-03-02', 60, { breakMs: 5 * MIN, pauses: [{ startedAt: 10 * MIN, endedAt: 20 * MIN }] });
  assert.equal(playedMs(s), 50 * MIN);
  assert.equal(practiceMs(s), 45 * MIN);
});

test('the clock stands still during an open pause', () => {
  const s = session('2026-03-02', 0, { endedAt: null, pauses: [{ startedAt: 10 * MIN, endedAt: null }] });
  assert.equal(practiceMs(s, 12 * MIN), 10 * MIN);
  assert.equal(practiceMs(s, 90 * MIN), 10 * MIN);
});

test('the journal’s pencils share a scale of two to four hours', () => {
  const scale = (...minutes) => pencilScale(minutes.map((m) => m * MIN)) / MIN;
  assert.equal(scale(), 120);
  assert.equal(scale(30, 60), 120);
  assert.equal(scale(60, 185), 185);
  assert.equal(scale(60, 240), 240);
  assert.equal(scale(60, 241), 240);
  assert.equal(scale(60, 600), scale(60, 240)); // the 1-hour pencil is as long as with a session at the cap
});

test('totals add up a day and skip a running session', () => {
  const totals = totalsByDay([session('2026-03-02', 30), session('2026-03-02', 15), session('2026-03-02', 0, { endedAt: null })]);
  assert.deepEqual([...totals], [['2026-03-02', 45 * MIN]]);
});

test('weeks start on Monday', () => {
  assert.equal(weekStart('2026-03-02'), '2026-03-02');
  assert.equal(weekStart('2026-03-08'), '2026-03-02');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
});

test('a streak survives until the day is over', () => {
  const totals = totalsByDay(['2026-02-20', '2026-02-27', '2026-02-28', '2026-03-01'].map((d) => session(d, 10)));
  assert.equal(currentStreak(totals, '2026-03-01'), 3);
  assert.equal(currentStreak(totals, '2026-03-02'), 3);
  assert.equal(currentStreak(totals, '2026-03-03'), 0);
  assert.equal(longestStreak(totals), 3);
});

test('buckets cover days, weeks and months ending today', () => {
  const totals = totalsByDay([session('2025-12-31', 10), session('2026-01-01', 20), session('2026-01-05', 40)]);
  assert.deepEqual(buckets(totals, 'day', 2, '2026-01-01').map((b) => b.ms / MIN), [10, 20]);
  assert.deepEqual(buckets(totals, 'week', 2, '2026-01-07'), [
    { from: '2025-12-29', ms: 30 * MIN }, { from: '2026-01-05', ms: 40 * MIN }]);
  assert.deepEqual(buckets(totals, 'month', 2, '2026-01-31'), [
    { from: '2025-12-01', ms: 10 * MIN }, { from: '2026-01-01', ms: 60 * MIN }]);
});

test('a day with only a lesson, rehearsal or performance keeps the streak going', () => {
  for (const type of ['lesson', 'rehearsal', 'performance']) {
    const totals = totalsByDay([
      session('2026-02-28', 10, { type: 'practice' }), session('2026-03-01', 10, { type }), session('2026-03-02', 10, { type: 'practice' }),
    ]);
    assert.equal(currentStreak(totals, '2026-03-02'), 3);
    assert.equal(longestStreak(totals), 3);
  }
});

const TYPES = ['practice', 'lesson', 'rehearsal', 'performance'];

test('time by type leaves out breaks, running sessions and types without time', () => {
  const sessions = [
    session('2026-03-02', 60, { type: 'lesson', breakMs: 15 * MIN }),
    session('2026-03-01', 30, { type: 'practice' }),
    session('2026-03-02', 20, { type: 'practice', pauses: [{ startedAt: 0, endedAt: 5 * MIN }] }),
    session('2026-03-02', 30, { type: 'rehearsal', breakMs: 30 * MIN }),
    session('2026-03-02', 0, { type: 'performance', endedAt: null }),
  ];
  assert.deepEqual(typeTotals(sessions, TYPES, 'day', 30, '2026-03-02'), [
    { type: 'practice', ms: 45 * MIN, count: 2 }, { type: 'lesson', ms: 45 * MIN, count: 1 }]);
  assert.deepEqual(typeTotals(sessions, TYPES, 'day', 30, '2026-05-02'), []);
});

test('time by type adds up to the bar chart for every period', () => {
  // One a day for over a year, so sessions fall on and beside both ends of each period.
  const sessions = Array.from({ length: 420 }, (_, i) =>
    session(addDays('2026-03-04', 2 - i), 1 + (i % 50), { type: TYPES[i % 4] }));
  const totals = totalsByDay(sessions);
  const sum = (list) => list.reduce((all, { ms }) => all + ms, 0);
  for (const [unit, count] of [['day', 30], ['week', 12], ['month', 12]]) {
    const types = typeTotals(sessions, TYPES, unit, count, '2026-03-04');
    assert.equal(types.length, 4);
    assert.equal(sum(types), sum(buckets(totals, unit, count, '2026-03-04')));
  }
});

/** Runs `check` as if on a device in another time zone. */
function inZone(zone, check) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try { check(); } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}
const typed = (day, time, hours = '1', minutes = '') => ({ day, time, hours, minutes });
const NOW = Date.parse('2026-12-23T12:00:00Z');

test('a typed session is placed in the device’s time zone', () => {
  for (const [zone, start] of [
    ['UTC', '2026-12-22T19:00:00Z'], ['America/New_York', '2026-12-23T00:00:00Z'], ['Asia/Singapore', '2026-12-22T11:00:00Z'],
  ]) {
    inZone(zone, () => assert.deepEqual(pastTimes(typed('2026-12-22', '19:00', '1', '30'), NOW),
      { day: '2026-12-22', startedAt: Date.parse(start), endedAt: Date.parse(start) + 90 * MIN }));
  }
});

test('a typed session past midnight stays on the day it started', () => {
  inZone('America/New_York', () => {
    const { day, startedAt, endedAt } = pastTimes(typed('2026-12-19', '22:00', '2', '30'), NOW);
    assert.equal(day, '2026-12-19');
    assert.equal(new Date(startedAt).toISOString(), '2026-12-20T03:00:00.000Z');
    assert.equal(endedAt - startedAt, 150 * MIN);
  });
});

test('clock changes keep the typed length', () => {
  inZone('America/New_York', () => {
    const at = (...args) => {
      const { day, startedAt, endedAt } = pastTimes(typed(...args), NOW);
      return [day, new Date(startedAt).toISOString().slice(0, 16), (endedAt - startedAt) / MIN];
    };
    assert.deepEqual(at('2026-03-07', '23:00', '6'), ['2026-03-07', '2026-03-08T04:00', 360]);
    // 2:30 was skipped, so it becomes 3:30. 1:30 came twice in November: the first.
    assert.deepEqual(at('2026-03-08', '02:30'), ['2026-03-08', '2026-03-08T07:30', 60]);
    assert.deepEqual(at('2026-11-01', '01:30'), ['2026-11-01', '2026-11-01T05:30', 60]);
  });
});

test('a typed session that can’t be right says what to fix', () => {
  inZone('UTC', () => {
    const wrong = (...args) => { const { field, missing = false } = pastTimes(typed(...args), NOW); return [field, missing]; };
    assert.deepEqual(wrong('', '19:00'), ['day', true]);
    assert.deepEqual(wrong('2026-12-22', ''), ['time', true]);
    assert.deepEqual(wrong('2026-12-22', '19:00', '', ''), ['hours', true]);
    assert.deepEqual(wrong('2026-12-22', '19:00', '0', '0'), ['hours', true]);
    assert.deepEqual(wrong('2026-12-22', '19:00', '2', '-30'), ['hours', false]);
    assert.deepEqual(wrong('2026-12-20', '19:00', '24', '1'), ['hours', false]);
    assert.deepEqual(wrong('0026-12-20', '19:00'), ['day', false]);
    assert.deepEqual(wrong('2026-12-23', '11:30'), ['hours', false]); // ends after now
    assert.deepEqual(wrong('2026-12-24', '11:30'), ['day', false]);
    assert.equal(pastTimes(typed('2026-12-20', '19:00', '24'), NOW).error, undefined);
    assert.equal(pastTimes(typed('2026-12-23', '11:00'), NOW).endedAt, NOW); // ends right now
    const { startedAt, endedAt } = pastTimes(typed('2026-12-22', '19:00', '1.5'), NOW);
    assert.equal(endedAt - startedAt, 90 * MIN);
  });
});

test('moving by months keeps the day, or takes the last one of a shorter month', () => {
  assert.equal(sameDayIn('2026-12-24', -1), '2026-11-24');
  assert.equal(sameDayIn('2026-12-24', 1), '2027-01-24');
  assert.equal(sameDayIn('2026-03-31', -1), '2026-02-28');
  assert.equal(sameDayIn('2024-02-29', -12), '2023-02-28');
  assert.equal(sameDayIn('2024-02-29', 48), '2028-02-29');
});

test('a month is six rows from Monday to Sunday', () => {
  for (const day of ['2026-12-24', '2026-02-28', '2021-02-01', '2026-03-31', '2024-02-29']) {
    const weeks = monthWeeks(day);
    assert.deepEqual(weeks.map((w) => w.length), [7, 7, 7, 7, 7, 7]);
    weeks.forEach((w) => w.forEach((d, i) => d && assert.equal(addDays(weekStart(d), i), d)));
    const days = weeks.flat().filter(Boolean);
    const last = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).getUTCDate();
    assert.equal(days.length, last);
    assert.equal(days[0], `${day.slice(0, 8)}01`);
  }
});
