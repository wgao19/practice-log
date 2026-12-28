// Reads past sessions from a spreadsheet saved as CSV, by Excel, Numbers or Google
// Sheets. Pure, and tested in Node. What isn't clear is reported or asked about, never
// guessed: see sessionsIn and dateOrder.

import { eventType } from './calendar.js';
import { indexIn, MONTHS, realDay } from './line.js';
import { addDays, localDay, pastTimes } from './stats.js';

const MIN = 60_000;
const DAY_MIN = 24 * 60;
const ROWS_MAX = 5000;
const NOTES_MAX = 20_000; // the same as in server/sessions.js
const HEADINGS = ['date', 'start', 'end', 'minutes', 'type', 'notes'];
const pad = (n) => String(n).padStart(2, '0');
const quote = (text) => `“${text.length > 40 ? `${text.slice(0, 40)}…` : text}”`;

export class CsvError extends Error {}
class RowError extends Error {}

/**
 * The text in a file's bytes. Excel doesn't always write UTF-8, and nothing in the file
 * says so. Then it's taken for Windows or old Mac text, whichever gives more of the
 * characters people write.
 */
export function decode(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    const [windows, mac] = ['windows-1252', 'macintosh'].map((name) => new TextDecoder(name).decode(bytes));
    const usual = (text) => text.match(/[àáâäãåçèéêëìíîïñòóôöõùúûüßæøœÀÁÄÅÇÈÉÊÑÖØÜ’‘“”–—…]/g)?.length ?? 0;
    return usual(mac) > usual(windows) ? mac : windows;
  }
}

/** All rows as lists of cells. `open` is the number of a row with a quotation mark that never closes. */
function parse(text, separator) {
  const rows = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  let open = null;
  const endRow = () => { cells.push(cell); rows.push(cells); cells = []; cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; open = rows.length + 1; }
    else if (c === separator) { cells.push(cell); cell = ''; }
    else if (c === '\n') endRow();
    else cell += c;
  }
  if (cell || cells.length) endRow();
  return { rows, open: quoted ? open : null };
}

const headingOf = (cell) => cell.trim().toLowerCase();
const known = (cells) => HEADINGS.filter((name) => cells.some((cell) => headingOf(cell) === name)).length;

/**
 * The rows below the headings: { row, date, start, end, minutes, type, notes }, as typed.
 * `row` is the number the spreadsheet shows. Throws a CsvError, with a message for the
 * page, if there's nothing to read.
 */
export function readCsv(text) {
  if (text.includes('\0')) throw new CsvError('That isn’t a calendar or CSV file.');
  // Excel can start a file with "sep=;", and doesn't count it as a row.
  const body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^"?sep=.?"?\n/i, '');
  let best = null;
  for (const separator of [',', ';', '\t']) {
    const { rows, open } = parse(body, separator);
    // Numbers can put the table's name above the headings.
    rows.slice(0, 10).forEach((cells, at) => {
      const count = known(cells);
      if (!best || count > best.count) best = { rows, open, at, count };
    });
  }
  if (!best) throw new CsvError('That file is empty.');
  const { rows, open, at } = best;
  const heads = rows[at].map(headingOf);
  const has = (name) => heads.includes(name);
  const missing = [!has('date') && 'Date', !has('start') && 'Start', !has('end') && !has('minutes') && 'End or Minutes'].filter(Boolean);
  if (missing.length) {
    throw new CsvError(`That file has no heading for ${missing.join(', or for ')}. A CSV file needs Date, Start, and End or Minutes. The template has them all.`);
  }
  if (open) throw new CsvError(`Row ${open} has a quotation mark that’s never closed, so the rest of the file can’t be read. Save it as CSV again.`);

  const found = [];
  rows.forEach((cells, i) => {
    if (i <= at) return;
    const row = { row: i + 1 };
    for (const name of HEADINGS) row[name] = (has(name) && cells[heads.indexOf(name)]?.trim()) || '';
    if (HEADINGS.some((name) => row[name])) found.push(row);
  });
  if (!found.length) throw new CsvError('That file has headings, but no rows below them.');
  if (found.length > ROWS_MAX) {
    throw new CsvError(`That file has ${found.length.toLocaleString()} rows, and up to ${ROWS_MAX.toLocaleString()} can be read. Split it into smaller files.`);
  }
  return found;
}

const MONTH = `(${MONTHS.join('|')})\\.?`;
const YEAR = '(\\d{4}|\\d{2})';
const WEEKDAY = '(?:\\p{L}+\\.?,?\\s+)?';
const DAY_FIRST = new RegExp(`^${WEEKDAY}(\\d{1,2})(?:st|nd|rd|th|\\.)?[\\s-]*(?:of\\s+)?${MONTH}(?:[\\s,-]+${YEAR})?$`, 'iu');
const MONTH_FIRST = new RegExp(`^${WEEKDAY}${MONTH}[\\s-]*(\\d{1,2})(?:st|nd|rd|th)?(?:[\\s,-]+${YEAR})?$`, 'iu');

const ORDERS = ['day', 'month', 'year'];

/**
 * The days a date can mean, { day, month, year }: by which of them comes first in it. The
 * same if it's `clear`. Only a `short` date, with a two-digit year, can start with the year.
 */
function readings(text) {
  const date = text.replace(/[\sT]+\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:\s*[ap]\.?m\.?)?Z?$/i, ''); // a time after it
  const full = (year) => (year.length === 2 ? `20${year}` : year);
  const clear = (day) => ({ day, month: day, year: day, clear: true });
  let m = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/.exec(date);
  if (m) return clear(realDay(m[1], m[3], m[4]));
  m = /^(\d{1,2})([-/.])\s?(\d{1,2})\2\s?(\d{4}|\d{2})$/.exec(date);
  if (m) {
    const read = { day: realDay(full(m[4]), m[3], m[1]), month: realDay(full(m[4]), m[1], m[3]) };
    return m[4].length === 4 ? read : { ...read, year: realDay(full(m[1].padStart(2, '0')), m[3], m[4]), short: true };
  }
  const [, d, dayMonth, dayYear] = DAY_FIRST.exec(date) ?? [];
  const [, monthName, md, monthYear] = MONTH_FIRST.exec(date) ?? [];
  if (!d && !md) return clear(null);
  const year = dayYear ?? monthYear;
  if (!year) throw new RowError(`The date ${quote(text)} has no year.`);
  return clear(realDay(full(year), indexIn(MONTHS, dayMonth ?? monthName) + 1, d ?? md));
}

function attempt(read) {
  try {
    return read();
  } catch (err) {
    if (err instanceof RowError) return null;
    throw err;
  }
}

/**
 * The orders a date can be read in. A two-digit year more than a year ahead isn't what was
 * meant, if there's another way to read it. One sooner proves nothing: it may be planned.
 */
function fitting(read, now) {
  const real = ORDERS.filter((by) => read[by]);
  const latest = addDays(localDay(now), 365);
  const near = real.filter((by) => !read.short || read[by] <= latest);
  return near.length ? near : real;
}

const daysIn = (read, orders) => new Set(orders.map((by) => read[by]).filter(Boolean));

/**
 * Whether dates such as 03/04/2026 or 26-11-24 start with the 'day', the 'month' or the
 * 'year', going by all of those in the file. `order` is null if they don't settle it, or
 * disagree. `example` is a date that needs it, or null if none does: its `text`, and the
 * day it is in each order that's possible.
 */
export function dateOrder(rows, now) {
  const dates = [];
  for (const { date } of rows) {
    const read = attempt(() => readings(date));
    const fits = read && !read.clear ? fitting(read, now) : [];
    if (fits.length) dates.push({ text: date, read, fits });
  }
  // A four-digit year says nothing about whether the short ones come first.
  const silent = ({ read }, by) => by === 'year' && !read.short;
  const some = ORDERS.filter((by) => dates.some(({ fits }) => fits.includes(by)));
  const every = some.filter((by) => dates.every((date) => silent(date, by) || date.fits.includes(by)));
  const left = every.length ? every : some;
  // Orders that make the same of every date needn't be told apart.
  const same = (a, b) => dates.every((date) => silent(date, a) || silent(date, b) || date.read[a] === date.read[b]);
  const open = left.filter((by, i) => !left.slice(0, i).some((other) => same(other, by)));

  let best = null;
  for (const { text, read, fits } of dates) {
    const orders = open.length > 1 ? open.filter((by) => fits.includes(by)) : fits;
    if (open.length === 1 && !read[open[0]]) continue; // it can't show how the dates are read
    const { size } = daysIn(read, orders);
    // The date that shows the most answers, and the most different ones.
    const worth = orders.length * ORDERS.length + size;
    if (size > 1 && !(best?.worth >= worth)) best = { text, read, orders, worth };
  }
  if (!best) return { order: null, example: null };
  return {
    order: open.length === 1 ? open[0] : null,
    example: { text: best.text, ...Object.fromEntries(best.orders.map((by) => [by, best.read[by]])) },
  };
}

/** The day a date means in this order, or in the only other way it can be read. */
function dayIn(text, order, now) {
  const read = readings(text);
  if (read[order]) return read[order];
  const days = [...daysIn(read, fitting(read, now))];
  if (!days.length) throw new RowError(`${quote(text)} isn’t a date, such as 2026-12-24.`);
  if (days.length > 1) throw new RowError(`${quote(text)} could be more than one day. Write it like 2026-12-24.`);
  return days[0];
}

/** A time as { min, unsure }, from midnight. `unsure` if it could be evening too, beside one with am or pm. */
function timeIn(text, name) {
  const m = /^(\d{1,2})(?:[:.h](\d{2})(?::\d{2}(?:[.,]\d+)?)?)?\s*(?:([ap])\.?\s?m\.?)?$/i.exec(text);
  const h = Number(m?.[1]);
  const half = m?.[3]?.toLowerCase();
  if (!m || (!m[2] && !half) || Number(m[2] ?? 0) > 59 || h > (half ? 12 : 23) || (half && h < 1)) {
    throw new RowError(`${quote(text)} in ${name} isn’t a time, such as 19:30 or 7:30 pm.`);
  }
  return { min: (half ? (h % 12) + (half === 'p' ? 12 : 0) : h) * 60 + Number(m[2] ?? 0), half, unsure: !half && h >= 1 && h <= 12 && m[1][0] !== '0' };
}

function minutesIn(text) {
  const m = /^(\d+(?:[.,]\d{1,2})?)\s*(?:min(?:ute)?s?\.?)?$/i.exec(text);
  if (!m) throw new RowError(`${quote(text)} in Minutes isn’t a number of minutes, such as 90.`);
  return Math.round(Number(m[1].replace(',', '.')));
}

const EXAMPLE = 'Example from the template:';
const clockText = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

function sessionIn(row, order, now) {
  if (!row.date) throw new RowError('The date is empty.');
  const day = dayIn(row.date, order, now);
  if (!row.start) throw new RowError('The start time is empty.');
  const start = timeIn(row.start, 'Start');
  if (!row.end && !row.minutes) throw new RowError('It needs an end time or minutes.');

  let minutes = row.minutes && minutesIn(row.minutes);
  const startTime = clockText(start.min);
  if (row.end) {
    const end = timeIn(row.end, 'End');
    const vague = start.half && end.unsure ? row.end : end.half && start.unsure ? row.start : null;
    if (vague) throw new RowError(`${quote(vague)} could be morning or evening. Add am or pm.`);
    if (end.min === start.min) throw new RowError('It starts and ends at the same time.');
    const length = (end.min - start.min + DAY_MIN) % DAY_MIN;
    if (row.minutes && minutes !== length) {
      throw new RowError(`From start to end is ${length} minutes, but Minutes says ${minutes}. Correct one, or empty it.`);
    }
    // By the clock, so that it's right on a night the clocks change. An earlier end is past midnight.
    const endDay = end.min < start.min ? addDays(day, 1) : day;
    minutes = (Date.parse(`${endDay}T${clockText(end.min)}`) - Date.parse(`${day}T${startTime}`)) / MIN;
  }
  if (minutes < 1) throw new RowError('It’s shorter than a minute.');
  const times = pastTimes({ day, time: startTime, hours: 0, minutes }, now);
  if (times.error) throw new RowError(times.error);

  const type = row.type ? eventType(row.type) : 'practice';
  if (!type) throw new RowError(`${quote(row.type)} isn’t a type. Use practice, lesson, rehearsal or performance.`);
  if (row.notes.length > NOTES_MAX) throw new RowError(`The notes are longer than ${NOTES_MAX.toLocaleString()} characters.`);
  const { startedAt, endedAt } = times;
  return {
    key: `row ${row.row}`, row: row.row, title: row.notes, day: times.day, startedAt, endedAt, type,
    example: row.notes.startsWith(EXAMPLE),
  };
}

/**
 * The sessions in `rows` (from readCsv), newest first, as pastEvents gives them, with
 * `title` holding the notes, `row`, and `example` for one from the template. `problems`
 * has { row, reason } for each that can't be read. `order` is from dateOrder, or the person.
 */
export function sessionsIn(rows, order, now) {
  const events = [];
  const problems = [];
  for (const row of rows) {
    try {
      events.push(sessionIn(row, order, now));
    } catch (err) {
      if (!(err instanceof RowError)) throw err;
      problems.push({ row: row.row, reason: err.message });
    }
  }
  events.sort((a, b) => b.startedAt - a.startedAt || a.row - b.row);
  return { events, problems };
}

/**
 * A file to fill in. Where decimals have a comma, Excel expects semicolons between the
 * columns. The mark at the start tells it that the text is UTF-8.
 */
export function template(separator) {
  return `\uFEFF${[
    ['Date', 'Start', 'End', 'Minutes', 'Type', 'Notes'],
    ['2026-01-24', '19:30', '21:00', '', 'Practice', `${EXAMPLE} with an end time`],
    ['2026-01-25', '10:00', '', '45', 'Lesson', `${EXAMPLE} with minutes instead`],
  ].map((cells) => cells.join(separator)).join('\r\n')}\r\n`;
}
