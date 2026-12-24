// Reads a session typed as one line, such as "lesson Monday 8-9pm". Pure, and
// tested in Node. It fills in what is clear and says what isn't, so the person
// can complete the form: see views/past-form.js.

import { addDays, localDay } from './stats.js';

const DAY_MIN = 24 * 60;
const pad = (n) => String(n).padStart(2, '0');
const re = (source) => new RegExp(source, 'giu');

// Edges of a word or number. \b only knows ASCII letters, so it would find "k" in "Dvořák".
const START = '(?<![\\p{L}\\p{N}]|\\p{N}[.,:/–—-])';
const END = '(?![\\p{L}\\p{N}]|[.,:/]\\p{N}|[\'’]\\p{L})';

export const MONTHS = ['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'june?', 'july?', 'aug(?:ust)?',
  'sept?(?:ember)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];
const MONTH = `(?:${MONTHS.join('|')})`;
const WEEKDAYS = ['sun(?:day)?', 'mon(?:day)?', 'tue(?:s(?:day)?)?', 'wed(?:nesday)?', 'thu(?:r(?:s(?:day)?)?)?', 'fri(?:day)?', 'sat(?:urday)?'];
const WEEKDAY = `(?:${WEEKDAYS.join('|')})`;
// Months that are also names or words, as in "lesson with May".
const NAME_MONTH = /^(?:jan|march|april|may|june|august)$/i;
export const indexIn = (list, word) => list.findIndex((w) => new RegExp(`^${w}$`, 'iu').test(word));

// Words for each type. Those in `also` say more than the type does, so they stay in the notes too.
const TYPE_WORDS = {
  practice: { words: 'practi[cs](?:e|ed|ing)' },
  lesson: { words: 'lesson', also: 'master ?class|coaching' },
  rehearsal: { words: 'rehears(?:al|ed|ing)', also: 'dress rehearsal|sectional|sound ?check|sitzprobe' },
  performance: { words: 'performance|performed|concert|gig', also: 'recital' },
};
const NOT_A_TYPE = '(?!\\s+(?:pieces?|program(?:me)?|music|rep|repertoire|prep|pitch|tickets?|reviews?|halls?|[eé]tudes?)(?!\\p{L}))';
// What comes after these is what the session was for, not what it was: "practice for Sunday's concert".
const FOR = new RegExp(`(?<!\\p{L})(?:for|before|after)\\s+(?:(?:the|my|our|an?|this|next|${WEEKDAY}|\\p{L}+['’]s)\\s+)*$`, 'iu');

/**
 * The type a text mentions: { type, at, text, keep, other }, or null. If `other` is set,
 * the text mentions that type as well, and which one it was isn't clear.
 */
export function typeIn(text) {
  const found = [];
  for (const [type, { words, also }] of Object.entries(TYPE_WORDS)) {
    for (const [source, keep] of [[also, true], [words, false]]) {
      if (!source) continue;
      for (const m of text.matchAll(re(`(?<![\\p{L}\\p{N}-])(?:${source})(?![\\p{L}\\p{N}-]|['’]\\p{L})${NOT_A_TYPE}`))) {
        const inside = found.some((f) => m.index >= f.at && m.index < f.at + f.text.length);
        if (!inside && !FOR.test(text.slice(0, m.index))) found.push({ type, at: m.index, text: m[0], keep });
      }
    }
  }
  found.sort((a, b) => a.at - b.at);
  // A "concert rehearsal" is a rehearsal.
  const [first, ...rest] = found.filter((f, i) => f.type !== 'performance' || !found[i + 1]
    || /\S/.test(text.slice(f.at + f.text.length, found[i + 1].at)));
  return first ? { ...first, other: rest.find((f) => f.type !== first.type)?.type } : null;
}

const CLOCK = '(?:noon|midnight|\\d{1,2}(?:[:.]\\d{2})?(?:\\s?(?:am|pm|a\\.m\\.?|p\\.m\\.?))?)';
const UNIT = '(?:h|hrs?|hours?|m|mins?|minutes?)';
// After am or pm it's a time whatever follows, as in "8pm March slowly".
const NOT_A_CLOCK = `(?:(?<=\\d\\s?[ap]\\.?m\\.?)|(?!\\s*(?:${UNIT}|(?:st|nd|rd|th)?\\s*(?:of\\s+)?${MONTH})(?!\\p{L})))`;
// "bars 7-10" and "op. 8" are never times. "45 m 7pm" is.
const COUNTED = /(?<![\p{L}\d])(?:bars?|measures?|mm?|op|opus|nos?|numbers?|pages?|pp?|lines?|letters?|movements?|mvts?|variations?|vars?|[eé]tudes?|exercises?|chapters?|k|kv|bwv)\.?\s*$/iu;

/** One time as typed: { h, m, half }, where half is 'am', 'pm' or null. Null if no clock shows it. */
function clock(text) {
  const word = text.toLowerCase();
  if (word === 'noon') return { h: 12, m: 0, half: 'pm', exact: true };
  if (word === 'midnight') return { h: 12, m: 0, half: 'am', exact: true };
  const [, hour, minute, letter] = /^(\d+)(?:[:.](\d+))?\s?([ap])?/.exec(word);
  const h = Number(hour);
  const m = Number(minute ?? 0);
  if (m > 59 || h > 23 || (letter && (h < 1 || h > 12))) return null;
  // 19:00 and 09:00 can only be 24-hour times. 8:00 could be morning or evening.
  const is24 = !letter && (h > 12 || (minute !== undefined && hour[0] === '0'));
  return { h, m, half: letter ? `${letter}m` : null, exact: Boolean(letter) || is24, bare: !letter && minute === undefined };
}

const minutes = ({ h, m, half }) => (half ? (h % 12) + (half === 'pm' ? 12 : 0) : h) * 60 + m;
const after = (from, to) => (to - from + DAY_MIN) % DAY_MIN;

/** Morning or evening for a time that doesn't say, from words like "last night". */
function fromPart(time, part) {
  const [half, first, last] = { morning: ['am', 1, 11], afternoon: ['pm', 1, 6], evening: ['pm', 4, 11], night: ['pm', 6, 11] }[part] ?? [];
  return half && time.h >= first && time.h <= last ? { ...time, half, exact: true } : time;
}

/** { start, length } in minutes, or null if it could be morning or evening. */
function resolve(from, to, part) {
  if (!from.exact && !to?.exact) from = fromPart(from, part);
  if (!to) return from.exact ? { start: minutes(from) } : null;
  if (from.exact) {
    const start = minutes(from);
    if (to.exact) return { start, length: after(start, minutes(to)) };
    const half = ['am', 'pm'].sort((a, b) => after(start + 1, minutes({ ...to, half: a })) - after(start + 1, minutes({ ...to, half: b })))[0];
    return { start, length: after(start, minutes({ ...to, half })) };
  }
  if (!to.exact) return null;
  const end = minutes(to);
  if (to.half) {
    // In "8-9pm" pm covers both. In "11-1pm" it can't.
    const same = minutes({ ...from, half: to.half });
    const start = same < end ? same : minutes({ ...from, half: to.half === 'am' ? 'pm' : 'am' });
    return { start, length: after(start, end) };
  }
  const length = after(minutes(from), end);
  return length <= DAY_MIN / 2 ? { start: minutes(from), length } : null;
}

// Not the "m" in "Dec 18 m. 12", which is a measure.
const MIN = '(?:\\s*(?:mins?|minutes?)|m|\\s+m(?!\\.?\\s*\\d))';
const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4 };
const NUMBER = '\\d+(?:[.,]\\d+)?|an?|one|two|three|four';
const amount = (text) => NUMBERS[text.toLowerCase()] ?? Number(text.replace(',', '.'));

/** A real date as 'YYYY-MM-DD', or null for 31 February. */
export function realDay(year, month, day) {
  const value = `${year}-${pad(month)}-${pad(day)}`;
  const ms = Date.parse(value);
  return ms && new Date(ms).toISOString().startsWith(value) ? value : null;
}

/**
 * Returns the fields of the form as text, { type, day, time, hours, minutes, notes },
 * and `unclear`: sentences about what the person still has to settle. A field that
 * isn't mentioned gets its default, and one that isn't clear is left empty.
 */
export function readLine(line, now) {
  const today = localDay(now);
  const date = new Date(now);
  const nowMin = date.getHours() * 60 + date.getMinutes();
  const unclear = [];
  let left = line; // what hasn't been used yet; used characters become NULs, so positions stay the same
  const use = (at, text) => { left = left.slice(0, at) + '\0'.repeat(text.length) + left.slice(at + text.length); };
  const useAll = (list) => list.forEach(({ at, text }) => use(at, text));

  // --- Dates in figures, first, so that their numbers aren't taken for times.
  const dates = [];   // days that are clear: { at, text, day }
  const maybe = [];   // words that might be a day
  const numeric = (m, y, a, b) => {
    const item = { at: m.index, text: m[0] };
    const year = y && (y.length === 2 ? `20${y}` : y);
    const readings = [[a, b], [b, a]].map(([month, day]) => year ? realDay(year, month, day) : latest(month, day));
    const days = [...new Set(readings.filter(Boolean))];
    // 4/4 and 15/8 can also be time signatures.
    if (days.length === 1 && (year || !/^0?[248]$/.test(b))) dates.push({ ...item, day: days[0] });
    else if (days.length) maybe.push(item);
  };
  /** The most recent time this date came round. */
  const latest = (month, day) => {
    const year = Number(today.slice(0, 4));
    const thisYear = `${year}-${pad(month)}-${pad(day)}` <= today;
    return realDay(thisYear ? year : year - 1, month, day);
  };
  for (const m of left.matchAll(re(`(?:(?<!\\p{L})on\\s+)?${START}(\\d{4})-(\\d{1,2})-(\\d{1,2})${END}`))) {
    const day = realDay(m[1], m[2], m[3]);
    (day ? dates : maybe).push({ at: m.index, text: m[0], day });
  }
  for (const m of left.matchAll(re(`(?:(?<!\\p{L})on\\s+)?${START}(?<!(?:^|\\s)in\\s+)(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?${END}(?!\\s*h)`))) numeric(m, m[3], m[1], m[2]);
  for (const m of left.matchAll(re(`(?:(?<!\\p{L})on\\s+)?${START}(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})${END}`))) {
    const day = realDay(m[3], m[2], m[1]);
    (day ? dates : maybe).push({ at: m.index, text: m[0], day });
  }
  const figures = [...dates];
  useAll(figures);

  // --- Times.
  const part = /(?<!\p{L})(?:this|last|yesterday|(?:mon|tues|wednes|thurs|fri|satur|sun)day|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\s+(morning|afternoon|evening|night)(?!\p{L})|(?<!\p{L})to(night)(?!\p{L})/iu.exec(line);
  const partOfDay = (part?.[1] ?? part?.[2])?.toLowerCase();
  const times = [];
  const vague = [];
  const either = []; // "May 7-8pm": 7 May, or a time after a name
  const range = re(`(?:(?<!\\p{L})(from|at)\\s+)?${START}(${CLOCK})(\\s*[-–—]\\s*|\\s+(?:to|till?|until)\\s+)(${CLOCK})${END}${NOT_A_CLOCK}`);
  for (let m; (m = range.exec(left));) {
    const before = left.slice(0, m.index);
    const [from, to] = [clock(m[2]), clock(m[4])];
    const skip = () => { range.lastIndex = m.index + m[0].length - m[4].length - m[3].length; };
    // In "Dec 8 - 7pm" the 8 is the day.
    const bare = (text) => /^\d+$/.test(text);
    const month = !m[1] && bare(m[2])
      && new RegExp(`(?<!\\d(?:st|nd|rd|th)?\\s*(?:of\\s+)?)(?<!\\p{L})(${MONTH})\\.?\\s+$`, 'iu').exec(before);
    // But "May 7-8pm" and "May 19-20:30" may be about someone called May, and "Dec 7-8" may be two days.
    const isRange = from?.h >= 1 && to && !(from.h > 12 && to.half);
    if (month && (bare(m[4]) || (isRange && (NAME_MONTH.test(month[1]) || !/^\s+[-–—]\s+$/.test(m[3]))))) {
      either.push({ at: month.index, text: month[0] + m[0] });
      continue;
    }
    const isDate = Boolean(month);
    if (!from || !to || isDate || COUNTED.test(before) || (from.h > 12 && to.half)) { skip(); continue; }
    const item = { at: m.index, text: m[0] };
    if (from.bare && to.bare) {
      const isTime = from.h >= 1 && to.h >= 1 && from.h <= 12 && to.h <= 12 && (m[1] || /[-–—]/.test(m[3]) || partOfDay);
      if (!isTime) { skip(); continue; }
    }
    const read = resolve(from, to, partOfDay);
    if (read) times.push({ ...item, ...read });
    else vague.push(item);
  }
  useAll(times);
  const hidden = left; // unclear ranges are left for the notes, but aren't read again below
  useAll([...vague, ...either]);
  const named = [];
  for (const m of left.matchAll(re(`(?:(?<!\\p{L})(at|from)\\s+)?${START}(${CLOCK})${END}${NOT_A_CLOCK}`))) {
    const from = clock(m[2]);
    const item = { at: m.index, text: m[0] };
    if (!from || (!from.half && COUNTED.test(left.slice(0, m.index))) || (from.bare && !m[1])) continue;
    if (from.bare && (from.h < 1 || from.h > 12)) continue;
    if (/^\d+\.\d+$/.test(m[2])) continue; // 7.30 needs am or pm
    const read = resolve(from, null, partOfDay);
    if (!read) vague.push(item);
    else if (/^\p{L}/u.test(m[2]) && !m[1]) named.push({ ...item, ...read }); // "Round Midnight" is also a tune
    else times.push({ ...item, ...read });
  }
  if (!times.length) times.push(...named);
  left = hidden;
  const time = times.length === 1 ? times[0] : null;
  if (time) use(time.at, time.text);
  else if (times.length) unclear.push('There’s more than one time here. Enter the start time and length below.');
  else if (vague.length) unclear.push(`“${vague[0].text.replace(/^(?:at|from)\s+/i, '')}” could be morning or evening. Add am or pm.`);

  // --- Type. Before the length, so that "1h 30 lesson" ends in a number.
  const type = typeIn(line);
  if (type && !type.other && !type.keep) use(type.at, type.text);
  if (type?.other) unclear.push(`This mentions both ${type.type} and ${type.other}. Check the type below.`);

  // --- Length. With a range it's already known, and "20 min scales" is a note.
  let length = time?.length;
  if (length === undefined && times.length < 2) {
    const lengths = [];
    const add = (m, min) => lengths.push({ at: m.index, text: m[0], min });
    const lead = '(?:(?<!\\p{L})for\\s+)?';
    // In "1h 72 bpm" and "1h 2 octaves" the number is for the notes. In "1h 30 scales" it could be either.
    const lone = `\\s+(?:and\\s+)?([0-5]\\d)${END}(?!\\s*(?:%|bpm(?!\\p{L})|[-–—]\\s*\\d|(?:of\\s+)?${MONTH}(?!\\p{L})))`;
    const ends = `(?=\\s*(?:$|[\\0,.;:–—-]|(?:on\\s+)?(?:(?:last|this)\\s+)?(?:${WEEKDAY}|yesterday|today|tonight|last night)${END}))`;
    let unsure = null;
    for (const m of left.matchAll(re(`${lead}${START}(?:(half)\\s+an?\\s+hour|an?\\s+(half)\\s+hour|(${NUMBER})\\s*(?:h|hrs?|hours?)(?:\\s+and\\s+a\\s+(half)|\\s*(?:and\\s+)?([0-5]?\\d)${MIN}|([0-5]?\\d)|${lone}${ends})?)${END}`))) {
      add(m, m[1] || m[2] ? 30 : amount(m[3]) * 60 + (m[4] ? 30 : Number(m[5] ?? m[6] ?? m[7] ?? 0)));
      const more = m[3] && !(m[4] ?? m[5] ?? m[6] ?? m[7]) && new RegExp(`^${lone}`, 'iu').exec(left.slice(m.index + m[0].length));
      if (more) unsure = m[0] + more[0];
    }
    const hours = [...lengths];
    for (const m of left.matchAll(re(`${lead}${START}(\\d+)${MIN}${END}`))) {
      if (!hours.some((l) => m.index >= l.at && m.index < l.at + l.text.length)) add(m, Number(m[1]));
    }
    if (lengths.length === 1 && unsure) {
      unclear.push(`It isn’t clear whether all of “${unsure}” is the length. Enter the length below.`);
    } else if (lengths.length === 1) {
      length = Math.round(lengths[0].min);
      use(lengths[0].at, lengths[0].text);
    } else if (lengths.length) unclear.push('There’s more than one length here. Enter the length below.');
  }

  // --- Days in words.
  const weekdays = [];
  const words = left;
  const push = (m, day) => dates.push({ at: m.index, text: m[0], day });
  for (const m of words.matchAll(re(`(?:(?<!\\p{L})on\\s+)?${START}(?:the\\s+)?(day before yesterday|yesterday(?:\\s+(?:morning|afternoon|evening|night))?|today|tonight|tomorrow|last night|this (?:morning|afternoon|evening))${END}`))) {
    const word = m[1].toLowerCase();
    push(m, addDays(today, word.startsWith('day before') ? -2 : /yesterday|last night/.test(word) ? -1 : word === 'tomorrow' ? 1 : 0));
  }
  for (const m of words.matchAll(re(`${START}(\\d{1,3}|an?|one|two|three|four)\\s+(day|week)s?\\s+ago${END}`))) {
    push(m, addDays(today, -amount(m[1]) * (m[2].toLowerCase() === 'week' ? 7 : 1)));
  }
  for (const m of words.matchAll(re(`${START}last\\s+(?:week|month|weekend)${END}`))) maybe.push({ at: m.index, text: m[0] });
  for (const m of words.matchAll(re(`${START}\\d{1,2}\\s*[-–—]\\s*\\d{1,2}\\s+${MONTH}${END}`))) {
    if (!COUNTED.test(words.slice(0, m.index))) maybe.push({ at: m.index, text: m[0] }); // two days
  }
  const taken = []; // "Dvořák 8 Dec 18" can be read two ways
  const YEAR = '(?:,?\\s+(\\d{4}))?';
  for (const [source, d, mo] of [
    [`(?:(?<!\\p{L})on\\s+)?${START}(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTH})\\.?${YEAR}${END}`, 1, 2],
    [`(?:(?<!\\p{L})on\\s+)?${START}(${MONTH})\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?${YEAR}${END}`, 2, 1],
  ]) {
    for (const m of words.matchAll(re(source))) {
      if (either.some((e) => m.index < e.at + e.text.length && m.index + m[0].length > e.at)) continue;
      const month = indexIn(MONTHS, m[mo]) + 1;
      const day = Number(m[d]) && (m[3] ? realDay(m[3], month, m[d]) : latest(month, m[d]));
      const item = { at: m.index, text: m[0], day };
      if (day) taken.push(item);
      else maybe.push(item);
    }
  }
  dates.push(...taken);
  for (const m of words.matchAll(re(`(?:(?<!\\p{L})on\\s+)?${START}(?:(last|this|past|next)\\s+)?(${WEEKDAY})${END}\\.?(?:\\s+(?:morning|afternoon|evening|night)(?!\\p{L}))?`))) {
    const name = m[2];
    const before = words.slice(0, m.index);
    const next = words.slice(m.index + m[0].length).trimStart()[0];
    const item = { at: m.index, text: m[0], name, which: m[1]?.toLowerCase(), weekday: indexIn(WEEKDAYS, name) };
    if (/^(?:sat|sun|mon|wed)$/i.test(name)) {
      // Also words, or parts of names. They count where a day would stand.
      if (/(?<!\p{L})(?:the|in)\s+$/iu.test(before)) continue;
      const led = m[1] || /^on\s/i.test(m[0]) || (/^[A-Z]/.test(name) && before.trimEnd().endsWith('\0'));
      const placed = next === undefined || /[\0,\d]/.test(next) || m[0].length > name.length + 1;
      if (!led && !placed) { maybe.push(item); continue; }
    }
    if (FOR.test(before)) maybe.push(item);
    else weekdays.push(item);
  }
  for (const { at, text, weekday, which } of weekdays) {
    const back = (new Date(today).getUTCDay() - weekday + 7) % 7;
    // Beside a full date, as in "Monday 21 Dec", it only has to agree.
    const agreed = dates.find((d) => new Date(d.day).getUTCDay() === weekday);
    // On that same weekday it's today, unless the session hasn't begun yet.
    const notYet = back === 0 && (which === 'last' || (time && time.start > nowMin));
    dates.push({ at, text, day: agreed?.day ?? addDays(today, which === 'next' ? 7 - back : notYet ? -7 : -back) });
  }
  const days = new Set(dates.map((d) => d.day));
  let day = today;
  if (days.size === 1) {
    [day] = days;
    for (const { at, text } of dates) {
      // "Monday evening" with no time: the evening is worth keeping.
      const evening = !time && /\s+(?:morning|afternoon|evening|night)$/i.exec(text);
      use(at, evening ? text.slice(0, evening.index) : text);
    }
  } else if (days.size) {
    day = '';
    unclear.push('There’s more than one day here. Choose the date below.');
  } else if (either.length) {
    day = '';
  } else if (maybe.length) {
    day = '';
    unclear.push(`It isn’t clear which day “${maybe[0].name ?? maybe[0].text}” means. Choose the date below.`);
  }
  const open = [!day && !days.size && 'date', !time && !times.length && 'start time'].filter(Boolean);
  if (either.length && open.length) unclear.push(`“${either[0].text}” can be read in more than one way. Enter the ${open.join(' and ')} below.`);
  // Whatever was found but couldn't be settled goes back into the notes.
  for (const { at, text } of [...(days.size === 1 ? [] : figures), ...(time ? [] : times)]) {
    left = left.slice(0, at) + text + left.slice(at + text.length);
  }

  // --- Whatever is left, as it was typed.
  let notes = '';
  for (const piece of left.split(/\0+/)) {
    const [, lead, rest] = /^([\s,;:.–—-]*)(.*)$/su.exec(piece);
    const text = rest.replace(/[\s,;:–—-]+$/u, '');
    if (text) notes += (notes && `${/[.,;]/.exec(lead)?.[0] ?? ''} `) + text;
  }

  return {
    type: type && !type.other ? type.type : 'practice',
    day,
    time: time ? `${pad(Math.floor(time.start / 60))}:${pad(time.start % 60)}` : '',
    hours: length >= 60 ? String(Math.floor(length / 60)) : '',
    minutes: length % 60 ? String(length % 60) : '',
    notes,
    unclear,
  };
}
