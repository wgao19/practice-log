import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays, buckets, calendarYear, currentStreak, longestStreak, mapDays, monthsIn, monthWeeks, pastTimes, pastYear, pencilScale, periodSummary,
  playedMs, practiceMs, sameDayIn, splits, totalOf, totalsByDay, typesIn, typeTotals, weekStart, yearsToChoose,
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

test('the past year is 53 weeks ending today', () => {
  assert.deepEqual(pastYear('2026-12-24'), { from: '2025-12-22', to: '2026-12-25', end: '2026-12-25' });
  for (const [today, days] of [['2026-12-21', 365], ['2026-12-24', 368], ['2026-12-27', 371]]) { // Monday, Thursday, Sunday
    const map = mapDays(pastYear(today));
    assert.equal(map.weeks, 53);
    assert.equal(map.days.length, days);
    assert.equal(map.days[0], addDays(weekStart(today), -364));
    assert.equal(map.days.at(-1), today);
  }
});

test('a calendar year’s map has every day of it in the right week, and no others', () => {
  // Year, days, blanks before 1 January, and weeks.
  for (const [year, count, blanks, weeks] of [
    ['2024', 366, 0, 53], // leap, from a Monday
    ['2018', 365, 0, 53], // from a Monday
    ['2023', 365, 6, 53], // from a Sunday
    ['2012', 366, 6, 54], // leap, from a Sunday
    ['2026', 365, 3, 53],
  ]) {
    const map = mapDays(calendarYear(year, '2030-06-01'));
    const days = map.days.filter(Boolean);
    assert.equal(days.length, count, year);
    assert.deepEqual([days[0], days.at(-1)], [`${year}-01-01`, `${year}-12-31`]);
    assert.equal(map.days.indexOf(days[0]), blanks, year);
    assert.equal(map.weeks, weeks, year);
    assert.equal(Math.ceil(map.days.length / 7), weeks, year);
    map.days.forEach((day, i) => day && assert.equal((new Date(day).getUTCDay() + 6) % 7, i % 7));
    assert.equal(map.months.length, 12);
    for (const { day, column } of map.months) assert.equal(Math.floor(map.days.indexOf(day) / 7) + 1, column);
  }
});

test('the current year stops today but keeps the width of a whole year', () => {
  const early = mapDays(calendarYear('2027', '2027-01-02')); // starts on a Friday
  assert.deepEqual(early.days, [null, null, null, null, '2027-01-01', '2027-01-02', null]);
  assert.equal(early.weeks, 53);
  assert.deepEqual(early.months, [{ day: '2027-01-01', column: 1 }]);
  assert.equal(mapDays(calendarYear('2026', '2026-12-24')).days.at(-1), '2026-12-24');
  assert.deepEqual(calendarYear('2026', '2026-12-31'), { from: '2026-01-01', to: '2027-01-01', end: '2027-01-01' });
});

test('years to choose from are those with sessions, once one is older than the past year', () => {
  const years = (...days) => yearsToChoose(days.map((d) => session(d, 10)), '2026-12-24');
  assert.deepEqual(years(), []);
  assert.deepEqual(years('2026-12-24', '2025-12-22'), []); // the first day of the past year
  assert.deepEqual(years('2026-12-24', '2025-12-21'), ['2026', '2025']);
  assert.deepEqual(years('2022-05-01', '2026-01-01', '2022-06-01', '2024-12-31'), ['2026', '2024', '2022']);
  assert.deepEqual(years('2022-05-01'), ['2022']);
  assert.deepEqual(yearsToChoose([session('2020-01-01', 0, { endedAt: null })], '2026-12-24'), []);
});

test('a session belongs to the year it started in', () => {
  const startedAt = Date.parse('2025-12-31T23:30:00Z');
  const sessions = [
    { ...session('2025-12-31', 0), startedAt, endedAt: startedAt + 60 * MIN },
    session('2026-01-01', 20), session('2024-12-31', 5),
  ];
  assert.deepEqual(periodSummary(sessions, calendarYear('2025', '2026-12-24')), { ms: 60 * MIN, count: 1, days: 1 });
  assert.deepEqual(periodSummary(sessions, calendarYear('2026', '2026-12-24')), { ms: 20 * MIN, count: 1, days: 1 });
  assert.deepEqual(periodSummary(sessions, calendarYear('2023', '2026-12-24')), { ms: 0, count: 0, days: 0 });
});

test('a year’s map, summary, months and types add up to the same total', () => {
  // One a day across three new years, the last of them in the current year.
  const today = '2026-03-04';
  const sessions = Array.from({ length: 900 }, (_, i) => session(addDays(today, -i), 1 + (i % 50), { type: TYPES[i % 4] }));
  sessions.push(session('2025-06-01', 30, { type: 'lesson', breakMs: 30 * MIN })); // a session with no time left
  const totals = totalsByDay(sessions);
  const sum = (list) => list.reduce((all, { ms }) => all + ms, 0);
  let all = 0;
  for (const [year, months, count] of [['2026', 3, 63], ['2025', 12, 366], ['2024', 12, 366], ['2023', 12, 106]]) {
    const period = calendarYear(year, today);
    const summary = periodSummary(sessions, period);
    assert.equal(summary.count, count, year);
    assert.equal(monthsIn(totals, period).length, months);
    assert.equal(sum(monthsIn(totals, period)), summary.ms);
    assert.equal(sum(typesIn(sessions, TYPES, period)), summary.ms);
    assert.equal(sum(mapDays(period).days.map((day) => ({ ms: totals.get(day) ?? 0 }))), summary.ms);
    all += summary.ms;
  }
  assert.equal(all, [...totals.values()].reduce((a, b) => a + b, 0));
});

const JOURNALS = [
  { id: 1, name: 'My journal', instruments: ['Viola'] },
  { id: 2, name: 'Early music', instruments: ['Harpsichord', 'Viola', 'Theorbo'] },
  { id: 3, name: 'Theory', instruments: [] },
];
const inJournal = (bookId, instrument, minutes, extra) => session('2026-03-02', minutes, { bookId, instrument, ...extra });
const named = (list) => list.map(({ name, sessions }) => `${name} ${totalOf(sessions) / MIN}`);

test('stats can be narrowed to each journal, and to each instrument across journals', () => {
  // Newest first, as in the app.
  const sessions = [
    inJournal(2, 'Viola', 10), inJournal(1, null, 20, { breakMs: 5 * MIN }), inJournal(2, 'harpsichord', 30),
    inJournal(1, 'Oboe', 40), inJournal(1, 'Viola', 50), inJournal(1, 'Zither', 60),
  ];
  const { journals, instruments } = splits(JOURNALS, sessions);
  // An empty journal is there, but not an instrument nobody has played.
  assert.deepEqual(named(journals), ['My journal 165', 'Early music 40', 'Theory 0']);
  // Those that have left every journal follow, the one logged first before the others.
  assert.deepEqual(named(instruments), ['Viola 60', 'Harpsichord 30', 'Zither 60', 'Oboe 40', 'No instrument 15']);
  for (const list of [journals, instruments]) {
    assert.equal(list.reduce((sum, { sessions: own }) => sum + totalOf(own), 0), totalOf(sessions));
    assert.equal(list.reduce((sum, { sessions: own }) => sum + own.length, 0), sessions.length);
    assert.equal(new Set(list.map(({ key }) => key)).size, list.length);
  }
});

test('“No instrument” can be chosen only when there are such sessions', () => {
  assert.deepEqual(named(splits(JOURNALS, [inJournal(1, 'Viola', 10)]).instruments), ['Viola 10']);
  assert.deepEqual(named(splits(JOURNALS, [inJournal(1, null, 10)]).instruments), ['No instrument 10']);
  assert.deepEqual(splits(JOURNALS, []).instruments, []);
});

test('an instrument keeps its key when its capitals change', () => {
  const key = (instrument) => splits([{ id: 1, name: 'My journal', instruments: [] }], [inJournal(1, instrument, 10)]).instruments[0].key;
  assert.equal(key('Harpsichord'), key('harpsichord'));
  assert.notEqual(key('No instrument'), key(null));
});

test('a journal without sessions has zeros everywhere', () => {
  const totals = totalsByDay([]);
  const today = '2026-03-02';
  assert.equal(totalOf([]), 0);
  assert.ok(buckets(totals, 'month', 12, today).every(({ ms }) => ms === 0));
  assert.deepEqual(yearsToChoose([], today), []);
  assert.deepEqual(typeTotals([], TYPES, 'day', 30, today), []);
  assert.deepEqual(periodSummary([], pastYear(today)), { ms: 0, count: 0, days: 0 });
});
