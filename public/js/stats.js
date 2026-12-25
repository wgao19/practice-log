// Pure calculations over sessions. Days are 'YYYY-MM-DD' strings and weeks
// start on Monday. Date arithmetic is done in UTC so clock changes can't skew it.

import { findInstrument } from './instruments.js';

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const toDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (day, n) => toDay(Date.parse(day) + n * DAY);
export const weekStart = (day) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

export function addMonths(day, n) {
  const date = new Date(day);
  return toDay(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n, 1));
}

/** The same day of the month `n` months on, or that month's last day if it's shorter. */
export function sameDayIn(day, n) {
  const last = addDays(addMonths(day, n + 1), -1);
  const same = last.slice(0, 8) + day.slice(8);
  return same < last ? same : last;
}

/** The days of a month in rows from Monday to Sunday, with null outside it. Always six rows, so every month is as tall. */
export function monthWeeks(day) {
  const first = addMonths(day, 0);
  const start = weekStart(first);
  return Array.from({ length: 6 }, (_, week) => Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, week * 7 + i);
    return d.slice(0, 7) === first.slice(0, 7) ? d : null;
  }));
}

export function localDay(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * When a session typed in afterwards took place. Fields are as typed: 'YYYY-MM-DD',
 * 'HH:MM', and hours and minutes as text. Returns { day, startedAt, endedAt }, or
 * { field, error } for the first thing to fix, with `missing` if it's just empty.
 *
 * The time is local to this device. One skipped by a clock change moves on by
 * the hour skipped, and one that happens twice means the first.
 */
export function pastTimes({ day, time, hours, minutes }, now) {
  if (!day) return { field: 'day', error: 'Enter the date.', missing: true };
  if (!time) return { field: 'time', error: 'Enter the start time.', missing: true };
  const length = Math.round((Number(hours) * 60 + Number(minutes)) * MIN);
  if (Number(hours) < 0 || Number(minutes) < 0) return { field: 'hours', error: 'The length can’t be less than zero.' };
  if (!(length >= MIN)) return { field: 'hours', error: 'Enter how long the session was.', missing: true };
  if (length > DAY) return { field: 'hours', error: 'A session can be up to 24 hours long.' };
  const startedAt = Date.parse(`${day}T${time}`);
  if (!(startedAt >= 0)) return { field: 'day', error: 'Check the year of the date.' };
  const endedAt = startedAt + length;
  if (startedAt > now) return { field: 'day', error: 'That’s in the future. Check the date and start time.' };
  if (endedAt > now) return { field: 'hours', error: 'That would end in the future. Check the start time and length.' };
  return { day: localDay(startedAt), startedAt, endedAt };
}

export function pausedMs(session, now) {
  return session.pauses.reduce((sum, p) => sum + (p.endedAt ?? now) - p.startedAt, 0);
}

/** Time on the clock, not counting pauses. */
export function playedMs(session, now) {
  return Math.max(0, (session.endedAt ?? now) - session.startedAt - pausedMs(session, now));
}

/** What counts as practice: time on the clock less the break time added afterwards. */
export function practiceMs(session, now) {
  return Math.max(0, playedMs(session, now) - session.breakMs);
}

/**
 * The time that fills the width in the journal, given the length of every
 * session. At least two hours, so short sessions look short, and at most four,
 * so a timer left on overnight doesn't shrink all the others.
 */
export function pencilScale(lengths) {
  return Math.min(240 * MIN, Math.max(120 * MIN, ...lengths));
}

export function totalsByDay(sessions) {
  const totals = new Map();
  for (const s of sessions) {
    if (s.endedAt) totals.set(s.day, (totals.get(s.day) ?? 0) + practiceMs(s));
  }
  return totals;
}

/** The practice time in all of these finished sessions. */
export const totalOf = (sessions) => sessions.reduce((sum, s) => sum + practiceMs(s), 0);

/**
 * What Stats can be narrowed to: `{ journals, instruments }`, each a list of
 * `{ key, name, sessions }`. Every session is in one of each, so both add up to the total.
 *
 * All journals are there, also empty ones. An instrument is counted across journals, in any
 * capitals, and only if it has sessions: first those in a journal, in that order, then any
 * that have left them all, and last the sessions without one.
 */
export function splits(books, sessions) {
  const names = [];
  for (const name of [...books.flatMap((b) => b.instruments), ...sessions.toReversed().map((s) => s.instrument)]) {
    if (name && !findInstrument(names, name)) names.push(name);
  }
  const played = Map.groupBy(sessions, (s) => s.instrument?.toLowerCase() ?? '');
  return {
    journals: books.map(({ id, name }) => ({ key: `journal ${id}`, name, sessions: sessions.filter((s) => s.bookId === id) })),
    instruments: [...names, ''].map((name) => {
      const id = name.toLowerCase();
      return { key: `instrument ${id}`, name: name || 'No instrument', sessions: played.get(id) ?? [] };
    }).filter((i) => i.sessions.length),
  };
}

/** Total from `from` up to but not including `to`. */
export function sumBetween(totals, from, to) {
  let sum = 0;
  for (const [day, ms] of totals) if (day >= from && day < to) sum += ms;
  return sum;
}

/** Days in a row up to today. A day not practised yet doesn't break the streak until it's over. */
export function currentStreak(totals, today) {
  let day = totals.get(today) ? today : addDays(today, -1);
  let count = 0;
  while (totals.get(day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}

export function longestStreak(totals) {
  let best = 0;
  for (const first of totals.keys()) {
    if (totals.get(addDays(first, -1))) continue; // not the start of a streak
    let count = 0;
    for (let day = first; totals.get(day); day = addDays(day, 1)) count++;
    best = Math.max(best, count);
  }
  return best;
}

/**
 * The first day of each of the last `count` days, weeks or months, ending with
 * the one containing today, and then the day after they end.
 */
function edges(unit, count, today) {
  const start = { day: today, week: weekStart(today), month: addMonths(today, 0) }[unit];
  const step = { day: addDays, week: (d, n) => addDays(d, n * 7), month: addMonths }[unit];
  return Array.from({ length: count + 1 }, (_, i) => step(start, i - count + 1));
}

const between = (totals, days) => days.slice(0, -1).map((from, i) => ({ from, ms: sumBetween(totals, from, days[i + 1]) }));

/** The last `count` days, weeks or months ending with the one containing today. */
export const buckets = (totals, unit, count, today) => between(totals, edges(unit, count, today));

/**
 * Time and number of sessions for each of `types`, over the same period as
 * `buckets`. Types without any time are left out.
 */
export function typeTotals(sessions, types, unit, count, today) {
  const days = edges(unit, count, today);
  return typesIn(sessions, types, { from: days[0], to: days.at(-1) });
}

// A period to look back at is { from, to, end }: its days run from `from` up to
// but not including `to`. `end` is later than `to` if some of it is still to come.

/** The 53 weeks up to today, the last of them unfinished unless it's Sunday. */
export function pastYear(today) {
  const to = addDays(today, 1);
  return { from: addDays(weekStart(today), -52 * 7), to, end: to };
}

/** A calendar year, such as '2025', up to `last` if that comes before its end. */
export function calendarYear(year, last) {
  const from = `${year}-01-01`;
  const end = addMonths(from, 12);
  const to = addDays(last, 1);
  return { from, to: to < end ? to : end, end };
}

/** The calendar years with a session, newest first, or none if they are all within the past year. */
export function yearsToChoose(sessions, today) {
  const days = sessions.filter((s) => s.endedAt).map((s) => s.day);
  const { from } = pastYear(today);
  if (!days.some((day) => day < from)) return [];
  return [...new Set(days.map((day) => day.slice(0, 4)))].sort().reverse();
}

const sessionsIn = (sessions, { from, to }) => sessions.filter((s) => s.endedAt && s.day >= from && s.day < to);

/** Time, number of sessions and days played in a period. */
export function periodSummary(sessions, period) {
  const inPeriod = sessionsIn(sessions, period);
  const totals = [...totalsByDay(inPeriod).values()];
  return { ms: totals.reduce((a, b) => a + b, 0), count: inPeriod.length, days: totals.filter(Boolean).length };
}

/** `typeTotals` for a period. */
export function typesIn(sessions, types, period) {
  const inPeriod = sessionsIn(sessions, period);
  return types.map((type) => {
    const ofType = inPeriod.filter((s) => s.type === type);
    return { type, ms: ofType.reduce((sum, s) => sum + practiceMs(s), 0), count: ofType.length };
  }).filter(({ ms }) => ms > 0);
}

/** The time in each month of a period that starts on the first of one. Months still to come are left out. */
export function monthsIn(totals, { from, to }) {
  const days = [];
  for (let day = from; day < to; day = addMonths(day, 1)) days.push(day);
  return between(totals, [...days, to]);
}

/**
 * Where a period's days go on a map with a column for each week. `days` runs down
 * the columns from a Monday, with null outside the period. `months` has the first
 * day of each month and its column, counted from 1. `weeks` is the number of
 * columns the whole period needs, with what's still to come.
 */
export function mapDays({ from, to, end }) {
  const start = weekStart(from);
  const weeks = Math.round((Date.parse(weekStart(addDays(end, -1))) - Date.parse(start)) / (7 * DAY)) + 1;
  const days = [];
  const months = [];
  // The first column is always whole, so that every row has its height.
  for (let day = start; day < to || days.length < 7; day = addDays(day, 1)) {
    const inside = day >= from && day < to;
    days.push(inside ? day : null);
    if (inside && day.endsWith('-01')) months.push({ day, column: Math.ceil(days.length / 7) });
  }
  return { weeks, days, months };
}
