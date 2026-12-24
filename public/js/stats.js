// Pure calculations over sessions. Days are 'YYYY-MM-DD' strings and weeks
// start on Monday. Date arithmetic is done in UTC so clock changes can't skew it.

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

/** The last `count` days, weeks or months ending with the one containing today. */
export function buckets(totals, unit, count, today) {
  const days = edges(unit, count, today);
  return days.slice(0, -1).map((from, i) => ({ from, ms: sumBetween(totals, from, days[i + 1]) }));
}

/**
 * Time and number of sessions for each of `types`, over the same period as
 * `buckets`. Types without any time are left out.
 */
export function typeTotals(sessions, types, unit, count, today) {
  const days = edges(unit, count, today);
  const inPeriod = sessions.filter((s) => s.endedAt && s.day >= days[0] && s.day < days.at(-1));
  return types.map((type) => {
    const ofType = inPeriod.filter((s) => s.type === type);
    return { type, ms: ofType.reduce((sum, s) => sum + practiceMs(s), 0), count: ofType.length };
  }).filter(({ ms }) => ms > 0);
}
