// Reads past events from a calendar file (.ics, RFC 5545), as exported by Google
// Calendar or Proton Calendar. Pure, and tested in Node. Only titles and times are
// kept: places, guests and descriptions are never looked at.

import { typeIn } from './line.js';
import { localDay } from './stats.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const dayOf = (wall) => new Date(wall).toISOString().slice(0, 10);

// Times are handled as "wall" times: what a clock there shows, as if it were UTC.
// Repeating events are worked out on the wall, so that they stay at 7 PM all year.

const formats = new Map();
function formatIn(zone) {
  if (!formats.has(zone)) {
    let format = null;
    try {
      format = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, calendar: 'gregory', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric',
      });
    } catch { /* not a zone the browser knows */ }
    formats.set(zone, format);
  }
  return formats.get(zone);
}

function offset(ms, zone) {
  const p = Object.fromEntries(formatIn(zone).formatToParts(ms).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** The moment a clock in `zone` shows `wall`. A null zone is this device's. */
function toEpoch(wall, zone) {
  if (zone === 'UTC') return wall;
  if (!zone) {
    const d = new Date(wall);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime();
  }
  // Around a clock change: the first of two, and an hour later for one that was skipped.
  const [before, after] = [wall - DAY, wall + DAY].map((ms) => wall - offset(ms, zone));
  return after !== before && before + offset(before, zone) !== wall && after + offset(after, zone) === wall ? after : before;
}

export class CalendarError extends Error {}

/** One line as { name, params, value }. Parameters may be quoted, and hold colons then. */
function property(line) {
  const [, name, rest, value] = /^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^";:,]*)(?:,(?:"[^"]*"|[^";:,]*))*)*):(.*)$/s.exec(line) ?? [];
  if (!name) return null;
  const params = {};
  for (const [, key, quoted, plain] of rest.matchAll(/;([\w-]+)=(?:"([^"]*)"|([^;]*))/g)) params[key.toUpperCase()] = quoted ?? plain;
  return { name: name.toUpperCase(), params, value };
}

/** A date or time as { wall, zone, allDay }. Throws for anything it can't place. */
function moment({ params, value }) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(value.trim());
  const wall = m ? Date.UTC(m[1], m[2] - 1, m[3], m[4] ?? 0, m[5] ?? 0, m[6] ?? 0) : NaN;
  if (Number.isNaN(wall) || dayOf(wall) !== `${m[1]}-${m[2]}-${m[3]}`) throw new CalendarError('date');
  if (m[4] === undefined) return { wall, zone: 'UTC', allDay: true };
  const zone = m[7] ? 'UTC' : params.TZID ?? null;
  if (zone && !formatIn(zone)) throw new CalendarError('time zone');
  return { wall, zone, allDay: false };
}

const moments = (properties) => (properties ?? []).flatMap(({ params, value }) =>
  value.split(',').map((one) => moment({ params, value: one })));

function lengthOf(value) {
  const m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
  if (!m) throw new CalendarError('duration');
  const [w, d, h, min, s] = m.slice(1).map((n) => Number(n ?? 0));
  return (w * 7 + d) * DAY + (h * 60 + min) * MIN + s * 1000;
}

const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
// The parts each kind of rule is read with. One with any other part is left out, not guessed at.
const PARTS = {
  DAILY: ['BYDAY', 'BYMONTH'],
  WEEKLY: ['BYDAY', 'BYMONTH'],
  MONTHLY: ['BYDAY', 'BYMONTHDAY', 'BYMONTH', 'BYSETPOS'],
  YEARLY: ['BYDAY', 'BYMONTHDAY', 'BYMONTH', 'BYSETPOS'],
};

function ruleOf({ value }) {
  const parts = Object.fromEntries(value.trim().toUpperCase().split(';').filter(Boolean).map((part) => part.split('=')));
  const { FREQ: freq, INTERVAL = '1', COUNT, UNTIL, WKST = 'MO', ...by } = parts;
  const bad = () => { throw new CalendarError('rule'); };
  if (!Object.hasOwn(PARTS, freq) || Object.keys(by).some((name) => !PARTS[freq].includes(name))) bad();
  const number = (text, min, max) => (/^[+-]?\d+$/.test(text) && Math.abs(text) >= min && Math.abs(text) <= max ? Number(text) : bad());
  const list = (text, min, max) => text?.split(',').map((one) => number(one, min, max));
  const days = by.BYDAY?.split(',').map((one) => {
    const [, nth, name] = /^([+-]?\d+)?([A-Z]{2})$/.exec(one) ?? bad();
    if (!WEEKDAYS.includes(name) || (nth && (freq === 'DAILY' || freq === 'WEEKLY'))) bad();
    return { nth: nth ? number(nth, 1, 5) : null, weekday: WEEKDAYS.indexOf(name) };
  });
  const rule = {
    freq, days,
    interval: number(INTERVAL, 1, 10_000), count: COUNT ? number(COUNT, 1, 1e6) : Infinity,
    until: UNTIL ? moment({ params: {}, value: UNTIL }) : null,
    weekStart: WEEKDAYS.includes(WKST) ? WEEKDAYS.indexOf(WKST) : bad(),
    months: list(by.BYMONTH, 1, 12), monthDays: list(by.BYMONTHDAY, 1, 31), positions: list(by.BYSETPOS, 1, 366),
  };
  if (rule.interval < 1 || rule.count < 1 || rule.months?.some((m) => m < 1)) bad();
  // Without a month these count through the whole year: "the 20th Monday".
  if (freq === 'YEARLY' && (days || rule.monthDays) && !rule.months) bad();
  if (rule.positions && !days && !rule.monthDays) bad();
  return rule;
}

/** The dates in one month that a rule picks, as day numbers from its first. */
function inMonth(year, month, { days, monthDays }, startDate) {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return Array.from({ length: last }, (_, i) => i + 1).filter((date) => {
    if (!days && !monthDays) return date === startDate;
    const weekday = (first + date - 1) % 7;
    return (!monthDays || monthDays.some((d) => d === date || d === date - last - 1))
      && (!days || days.some((d) => d.weekday === weekday
        && (!d.nth || d.nth === Math.ceil(date / 7) || d.nth === -Math.ceil((last - date + 1) / 7))));
  });
}

/** Every wall time a rule gives, in order and without end, starting with the event's own. */
function* repeats(start, rule) {
  const time = start % DAY;
  const date = new Date(start);
  const { freq, interval, months, positions } = rule;
  const inMonths = (wall) => !months || months.includes(new Date(wall).getUTCMonth() + 1);
  yield start;
  for (let n = 0; ; n += interval) {
    let period = [];
    if (freq === 'DAILY') {
      const wall = start + n * DAY;
      if (!rule.days || rule.days.some((d) => d.weekday === new Date(wall).getUTCDay())) period = [wall];
    } else if (freq === 'WEEKLY') {
      const first = start - ((date.getUTCDay() - rule.weekStart + 7) % 7) * DAY + n * 7 * DAY;
      const weekdays = rule.days?.map((d) => d.weekday) ?? [date.getUTCDay()];
      period = Array.from({ length: 7 }, (_, i) => first + i * DAY).filter((wall) => weekdays.includes(new Date(wall).getUTCDay()));
    } else {
      const yearly = freq === 'YEARLY';
      const list = yearly ? (months ?? [date.getUTCMonth() + 1]).toSorted((a, b) => a - b).map((m) => m - 1) : [date.getUTCMonth() + n];
      for (const month of list) {
        const first = new Date(Date.UTC(date.getUTCFullYear() + (yearly ? n : 0), month, 1));
        for (const d of inMonth(first.getUTCFullYear(), first.getUTCMonth(), rule, date.getUTCDate())) {
          period.push(first.getTime() + (d - 1) * DAY + time);
        }
      }
      if (positions) period = period.filter((_, i) => positions.includes(i + 1) || positions.includes(i - period.length));
    }
    period = period.filter((wall) => wall > start && inMonths(wall));
    // A period with nothing in it still moves time on, so a rule that never matches comes to an end.
    if (period.length) yield* period;
    else yield { nothingUntil: start + n * { DAILY: 1, WEEKLY: 7, MONTHLY: 28, YEARLY: 365 }[freq] * DAY };
  }
}

const unescape = (text) => text.replace(/\\([\\;,nN])/g, (_, c) => (/n/i.test(c) ? ' ' : c)).replace(/\s+/g, ' ').trim();

/** Reads a file's text. Throws a CalendarError, with a message for the page, if it isn't a calendar. */
export function readCalendar(text) {
  if (text.startsWith('PK\x03\x04')) {
    throw new CalendarError('That’s a ZIP file. Open it first, then choose one of the .ics files inside.');
  }
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?|\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  if (!/^BEGIN:VCALENDAR\s*$/i.test(lines.find((line) => line.trim()) ?? '')) {
    throw new CalendarError('That isn’t a calendar file. Choose one that ends in .ics.');
  }
  const KEPT = ['UID', 'SUMMARY', 'STATUS', 'DTSTART', 'DTEND', 'DURATION', 'RRULE', 'RECURRENCE-ID', 'SEQUENCE'];
  const events = [];
  const open = [];
  let event;
  for (const line of lines) {
    const edge = /^(BEGIN|END):([\w-]+)\s*$/i.exec(line);
    if (edge) {
      const name = edge[2].toUpperCase();
      if (edge[1].toUpperCase() === 'BEGIN') {
        open.push(name);
        if (name === 'VEVENT') event = {};
      } else {
        if (open.pop() !== name) throw new CalendarError('That calendar file is damaged. Export it again.');
        if (name === 'VEVENT') events.push(event);
      }
    } else if (open.at(-1) === 'VEVENT') { // not in an alarm inside it, which has a title of its own
      const p = property(line);
      if (p && KEPT.includes(p.name)) event[p.name] ??= p;
      else if (p?.name === 'EXDATE' || p?.name === 'RDATE') (event[p.name] ??= []).push(p);
    }
  }
  if (open.length) throw new CalendarError('That calendar file is incomplete. Export it again.');

  // An event, and the dates of it that were changed, share a UID.
  const series = new Map();
  events.forEach((raw, i) => {
    const uid = raw.UID?.value.trim() || `event ${i}`;
    if (!series.has(uid)) series.set(uid, { uid, master: null, changed: new Map() });
    const { changed } = series.get(uid);
    const id = raw['RECURRENCE-ID'];
    const newer = (old) => !old || Number(raw.SEQUENCE?.value ?? 0) >= Number(old.SEQUENCE?.value ?? 0);
    if (!id) {
      if (newer(series.get(uid).master)) series.get(uid).master = raw;
    } else {
      const key = `${id.params.TZID ?? ''} ${id.value.trim()}`;
      if (newer(changed.get(key))) changed.set(key, raw);
    }
  });
  return [...series.values()];
}

const PLURAL = /(?<!\p{L})(lesson|rehearsal|sectional|concert|gig|recital|performance|sound ?check|master ?class)(?:s|es)(?!\p{L})/giu;
const REHEARSAL = /(?<!\p{L})(?:tutti|(?:run|play|read)[ -]?through)(?!\p{L})/giu;

/** The type an event's title suggests, or null. `weekly` events with a concert's name are its rehearsals. */
export function eventType(title, weekly = false) {
  const found = typeIn(title.replace(PLURAL, '$1').replace(REHEARSAL, 'rehearsal'));
  if (!found) return null;
  const type = found.type === 'performance' && found.other === 'rehearsal' ? 'rehearsal' : found.type;
  return type === 'performance' && weekly ? 'rehearsal' : type;
}

/**
 * The events of `calendar` (from readCalendar) that took place from the day `from`
 * until `now`, newest first. Days and times are this device's. Returns:
 *   events: { key, title, day, startedAt, endedAt, type }, where type is null if the title doesn't suggest one
 *   left: how many events were left out, by reason. One that repeats counts once.
 *   unread: titles of events whose dates can't be worked out
 */
export function pastEvents(calendar, from, now) {
  const left = { allDay: new Set(), cancelled: new Set(), future: new Set(), early: new Set(), noLength: new Set(), tooLong: new Set() };
  const unread = [];
  const events = [];
  const today = localDay(now);
  // Zones are within a day of each other, so outside this the exact time doesn't matter.
  const [first, last] = [Date.parse(from) - 2 * DAY, now + 2 * DAY];

  for (const { uid, master, changed } of calendar) {
    const add = (raw, start, id, weekly) => {
      const counted = raw === master ? uid : `${uid} ${id}`;
      const startedAt = toEpoch(start.wall, start.zone);
      const day = start.allDay ? dayOf(start.wall) : localDay(startedAt);
      const length = lengthIn(raw, start.allDay);
      const why = day < from ? 'early'
        : (start.allDay ? day > today : startedAt + length > now) ? 'future'
          : raw.STATUS?.value.trim().toUpperCase() === 'CANCELLED' ? 'cancelled'
            : start.allDay ? 'allDay'
              : length < MIN ? 'noLength'
                : length > DAY && 'tooLong';
      if (why) return left[why].add(counted);
      const title = unescape(raw.SUMMARY?.value ?? '');
      events.push({ key: `${uid} ${id}`, title, day, startedAt, endedAt: startedAt + length, type: eventType(title, weekly) });
    };

    const attempt = (raw, read) => {
      try {
        read();
      } catch (err) {
        if (!(err instanceof CalendarError)) throw err;
        // No need to mention one that can't have been in the period anyway.
        const start = raw.DTSTART?.value.trim().slice(0, 8) ?? '';
        const end = raw.RRULE || raw.RDATE ? /UNTIL=(\d{8})/i.exec(raw.RRULE?.value)?.[1] : start;
        if (start > today.replaceAll('-', '')) left.future.add(uid);
        else if (end && end < from.replaceAll('-', '')) left.early.add(uid);
        else unread.push(unescape(raw.SUMMARY?.value ?? ''));
      }
    };

    const replaced = new Set(); // the dates that `changed` has something else for
    let weekly = !master;       // a changed date on its own came from an event that repeats
    if (master) {
      attempt(master, () => {
        const start = moment(master.DTSTART ?? { params: {}, value: '' });
        const at = (wall) => toEpoch(wall, start.zone);
        // Left out only if it could have had something in the period.
        if (start.wall > last) return add(master, start, '', false);
        for (const raw of changed.values()) {
          const { params } = raw['RECURRENCE-ID'];
          if (params.RANGE) throw new CalendarError('range');
          const { wall, zone, allDay } = moment(raw['RECURRENCE-ID']);
          replaced.add(allDay && !start.allDay ? dayOf(wall) : toEpoch(wall, zone));
        }
        for (const { wall, zone, allDay } of moments(master.EXDATE)) {
          replaced.add(allDay && !start.allDay ? dayOf(wall) : toEpoch(wall, zone));
        }
        const extra = moments(master.RDATE);
        const rule = master.RRULE && ruleOf(master.RRULE);
        weekly = rule?.freq === 'WEEKLY';
        const seen = new Set();
        const addDate = (wall, zone) => {
          if (wall < first) return left.early.add(uid);
          const ms = toEpoch(wall, zone);
          if (seen.has(ms) || replaced.has(ms) || replaced.has(dayOf(wall))) return;
          seen.add(ms);
          add(master, { wall, zone, allDay: start.allDay }, rule || extra.length ? ms : '', weekly);
        };
        const { until } = rule ?? {};
        const over = (wall) => until && (until.allDay ? dayOf(wall) > dayOf(until.wall)
          : until.zone === 'UTC' && !start.allDay ? wall > until.wall - 2 * DAY && at(wall) > until.wall : wall > until.wall);
        let n = 0;
        for (const wall of rule ? repeats(start.wall, rule) : [start.wall]) {
          if (wall.nothingUntil !== undefined) {
            if (wall.nothingUntil > last) break;
            continue;
          }
          if (n++ >= (rule?.count ?? 1) || over(wall)) break;
          addDate(wall, start.zone);
          if (wall > last) break; // counted as still to come
        }
        for (const { wall, zone } of extra) addDate(wall, zone);
      });
    }
    for (const [id, raw] of changed) {
      attempt(raw, () => add(raw, moment(raw.DTSTART ?? { params: {}, value: '' }), id, weekly));
    }
  }
  events.sort((a, b) => b.startedAt - a.startedAt || a.title.localeCompare(b.title));
  return { events, left: Object.fromEntries(Object.entries(left).map(([why, set]) => [why, set.size])), unread };
}

/** How long an event lasts. Every date of one that repeats lasts as long. */
function lengthIn(raw, allDay) {
  if (allDay) return 0;
  if (raw.DURATION) return lengthOf(raw.DURATION.value);
  if (!raw.DTEND) return 0;
  const [start, end] = [moment(raw.DTSTART), moment(raw.DTEND)];
  return toEpoch(end.wall, end.zone) - toEpoch(start.wall, start.zone);
}

/**
 * The lessons, rehearsals and performances between 1970, the earliest a session can be, and
 * the day `from`: the ones a start date leaves out. As in pastEvents, newest first.
 */
export function earlier(calendar, from, now) {
  // Going by the title first saves working out every date of a daily event since 1970.
  const named = (raw) => Boolean(raw) && isRecognized({ type: eventType(unescape(raw.SUMMARY?.value ?? '')) });
  const series = calendar.filter(({ master, changed }) => named(master) || [...changed.values()].some(named));
  return pastEvents(series, '1970-01-01', now).events.filter((e) => e.day < from && isRecognized(e));
}

/** Whether an event's title says it was a lesson, rehearsal or performance. */
export const isRecognized = ({ type }) => Boolean(type) && type !== 'practice';

export const sameTime = (e) => `${e.startedAt} ${e.endedAt}`;

/** For each of `events` that overlaps any other of them or of `others`, all that it overlaps, by key. */
export function overlaps(events, others = []) {
  const all = [...events, ...others].sort((a, b) => a.startedAt - b.startedAt);
  const found = new Map(all.map((e) => [e, []]));
  all.forEach((a, i) => {
    for (let j = i + 1; j < all.length && all[j].startedAt < a.endedAt; j++) {
      found.get(a).push(all[j]);
      found.get(all[j]).push(a);
    }
  });
  return new Map(events.filter((e) => found.get(e).length).map((e) => [e.key, found.get(e)]));
}

/**
 * The clashes among `events`, given which are ticked and what's in the journal. One is a
 * ticked event that overlaps another or the journal, or events at exactly the same time
 * with one of them ticked. Returns:
 *   groups: lists of events that clash with each other, directly or through another one,
 *     in the order of `events`. One that clashes only with the journal is on its own.
 *   overlapping: what each event in a group overlaps, as from `overlaps`
 */
export function clashes(events, journal, isTicked) {
  const ticked = events.filter(isTicked);
  const clashing = overlaps(ticked, journal);
  const times = Map.groupBy(events, sameTime);
  const taken = new Set(ticked.map(sameTime));
  const members = events.filter((e) => clashing.has(e.key) || (taken.has(sameTime(e)) && times.get(sameTime(e)).length > 1));
  const overlapping = overlaps(members, journal);
  const inGroup = new Set(members);
  const groupOf = new Map();
  for (const first of members) {
    if (groupOf.has(first)) continue;
    const reached = [first];
    groupOf.set(first, first);
    for (const e of reached) { // grows as it goes
      for (const other of overlapping.get(e.key)) {
        if (!inGroup.has(other) || groupOf.has(other)) continue;
        groupOf.set(other, first);
        reached.push(other);
      }
    }
  }
  return { groups: [...Map.groupBy(members, (e) => groupOf.get(e)).values()], overlapping };
}

/** The same date a year earlier. */
export const yearBefore = (day) => {
  const date = day.slice(4) === '-02-29' ? '-02-28' : day.slice(4);
  return `${Number(day.slice(0, 4)) - 1}${date}`;
};
