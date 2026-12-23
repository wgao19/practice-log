import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays, buckets, currentStreak, longestStreak, playedMs, practiceMs, totalsByDay, weekStart,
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
