// Pure calculations over sessions. Days are 'YYYY-MM-DD' strings and weeks
// start on Monday. Date arithmetic is done in UTC so clock changes can't skew it.

const DAY = 24 * 60 * 60 * 1000;
const toDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (day, n) => toDay(Date.parse(day) + n * DAY);
export const weekStart = (day) => addDays(day, -((new Date(day).getUTCDay() + 6) % 7));

export function addMonths(day, n) {
  const date = new Date(day);
  return toDay(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n, 1));
}

export function localDay(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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

/** The last `count` days, weeks or months ending with the one containing today. */
export function buckets(totals, unit, count, today) {
  const start = { day: today, week: weekStart(today), month: addMonths(today, 0) }[unit];
  const step = { day: addDays, week: (d, n) => addDays(d, n * 7), month: addMonths }[unit];
  return Array.from({ length: count }, (_, i) => {
    const from = step(start, i - count + 1);
    return { from, ms: sumBetween(totals, from, step(from, 1)) };
  });
}
