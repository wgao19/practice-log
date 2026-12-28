import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CsvError, dateOrder, decode, readCsv, sessionsIn, template } from '../public/js/csv.js';

process.env.TZ = 'Europe/London'; // this device: the clocks go forward on 29 March 2026 and back on 25 October
const NOW = Date.parse('2026-12-24T12:00:00Z');
const read = (text) => {
  const rows = readCsv(text);
  return sessionsIn(rows, dateOrder(rows, NOW).order, NOW);
};
const one = (date, start, end = '', minutes = '', type = '', notes = '') => {
  const { events, problems } = read(`Date\tStart\tEnd\tMinutes\tType\tNotes\n${[date, start, end, minutes, type, notes].join('\t')}`);
  return events[0] ?? problems[0].reason;
};
const span = (...cells) => {
  const e = one(...cells);
  return typeof e === 'string' ? e : `${e.day} ${new Date(e.startedAt).toISOString().slice(0, 16)} ${(e.endedAt - e.startedAt) / 60_000}`;
};
const bytes = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p))).buffer;

test('a file in each app’s style', () => {
  const expected = [
    { key: 'row 3', row: 3, title: 'Dvořák, slow', day: '2026-12-02', type: 'practice', example: false,
      startedAt: Date.parse('2026-12-02T19:30Z'), endedAt: Date.parse('2026-12-02T21:00Z') },
    { key: 'row 2', row: 2, title: 'Scales\nand "études"', day: '2026-11-24', type: 'lesson', example: false,
      startedAt: Date.parse('2026-11-24T09:00Z'), endedAt: Date.parse('2026-11-24T10:00Z') },
  ];
  const notes = '"Scales\nand ""études"""';
  for (const [app, text] of Object.entries({
    'Google Sheets, US': `Date,Start,End,Type,Notes\r\n11/24/2026,9:00:00 AM,10:00:00 AM,Lesson,${notes}\r\n12/2/2026,7:30:00 PM,9:00:00 PM,,"Dvořák, slow"`,
    'Excel, UK': `\uFEFFDate,Start,End,Type,Notes\r\n24/11/2026,09:00,10:00,Lesson,${notes}\r\n02/12/2026,19:30,21:00,,"Dvořák, slow"\r\n`,
    'Excel, Germany': `sep=;\r\nDate;Start;End;Type;Notes\r\n24.11.2026;09:00;10:00;Lesson;${notes}\r\n02.12.2026;19:30;21:00;;Dvořák, slow\r\n`,
    'Numbers': `Date;Start;End;Type;Notes\n24 Nov 2026;9:00;10:00;Lesson;${notes}\n2 Dec 2026;19:30;21:00;;Dvořák, slow`,
    'tabs, other columns, another order': `END\tnotes\tMood\t Start \tTYPE\tdate\n10:00\t${notes}\tgood\t9:00\tlesson\tTuesday, November 24, 2026\n21:00\tDvořák, slow\t\t19:30\t\tDec 2, 2026`,
  })) assert.deepEqual(read(text), { events: expected, problems: [] }, app);
});

test('rows are numbered as in the spreadsheet, below a table name and past empty rows', () => {
  const { events, problems } = read('Table 1,,\nDate,Start,Minutes\n,,\n2026-12-01,19:30,"90"\n,,\n2026-12-02,late,30\n');
  assert.deepEqual(events.map((e) => e.row), [4]);
  assert.deepEqual(problems, [{ row: 6, reason: '“late” in Start isn’t a time, such as 19:30 or 7:30 pm.' }]);
});

test('text that isn’t UTF-8', () => {
  assert.equal(decode(new TextEncoder().encode('Dvořák').buffer), 'Dvořák');
  assert.equal(decode(bytes([0xff, 0xfe], 'H\0', [0xe9, 0], 'l\0')), 'Hél');
  assert.equal(decode(bytes([0xc9], 'tude, Saint-Sa', [0xeb], 'ns, don', [0x92], 't')), 'Étude, Saint-Saëns, don’t');
  assert.equal(decode(bytes([0x83], 'tude, Saint-Sa', [0x91], 'ns, don', [0xd5], 't')), 'Étude, Saint-Saëns, don’t');
});

test('dates', () => {
  const day = (text) => { const e = one(text, '10:00', '', '60'); return e.day ?? e; };
  for (const text of ['2026-11-24', '2026/11/24', '24/11/2026', '11/24/2026', '11/24/26', '24.11.2026', '24-Nov-26', 'Nov 24, 2026', '24th of November 2026',
    'Tue 24 Nov 2026', '2026-11-24 00:00:00', '11/24/2026 0:00', '2026-11-24T00:00:00Z']) assert.equal(day(text), '2026-11-24', text);
  for (const text of ['31/02/2026', '2026-02-30', 'Feb 30 2026', '46350', '########', 'yesterday']) assert.match(day(text), /isn’t a date/, text);
  assert.equal(day('24-Nov'), 'The date “24-Nov” has no year.');
  assert.equal(day(''), 'The date is empty.');
});

test('a date that can mean two days goes by the others, or is asked about', () => {
  const rows = (...dates) => dates.map((date, i) => ({ row: i + 2, date, start: '10:00', end: '', minutes: '60', type: '', notes: '' }));
  const example = { text: '03/04/2026', day: '2026-04-03', month: '2026-03-04' };
  assert.deepEqual(dateOrder(rows('03/04/2026', '24/11/2026', 'nonsense'), NOW), { order: 'day', example });
  assert.deepEqual(dateOrder(rows('03/04/2026', '11/24/2026', '5 May'), NOW), { order: 'month', example });
  assert.deepEqual(dateOrder(rows('03/04/2026', '05/06/2026'), NOW), { order: null, example });
  assert.deepEqual(dateOrder(rows('24/11/2026', '03/04/2026', '11/24/2026'), NOW), { order: null, example }); // they disagree
  assert.deepEqual(dateOrder(rows('04/04/2026', '2026-03-04', '3 Apr 2026'), NOW), { order: null, example: null }); // nothing to ask
  const days = (order) => sessionsIn(rows('03/04/2026', '24/11/2026', '11/25/2026'), order, NOW).events.map((e) => e.day);
  assert.deepEqual(days('day'), ['2026-11-25', '2026-11-24', '2026-04-03']);
  assert.deepEqual(days('month'), ['2026-11-25', '2026-11-24', '2026-03-04']);
});

test('a two-digit year can come first or last', () => {
  const rows = (...dates) => dates.map((date, i) => ({ row: i + 2, date, start: '10:00', end: '', minutes: '60', type: '', notes: '' }));
  const order = (...dates) => dateOrder(rows(...dates), NOW);
  const days = (by, ...dates) => {
    const { events, problems } = sessionsIn(rows(...dates), by, NOW);
    return [...events, ...problems].sort((a, b) => a.row - b.row).map((r) => r.day ?? r.reason);
  };
  const short = { text: '26-11-24', day: '2024-11-26', year: '2026-11-24' };

  // Nothing settles it: each answer that suits all the dates is offered.
  assert.deepEqual(order('26-11-24'), { order: null, example: short });
  assert.deepEqual(order('05/06/26', '03/04/26'), { order: null, example: { text: '05/06/26', day: '2026-06-05', month: '2026-05-06', year: '2005-06-26' } });
  assert.deepEqual(order('05/06/26', '26-11-24'), { order: null, example: { text: '05/06/26', day: '2026-06-05', year: '2005-06-26' } }); // the month can’t be first in the second
  assert.deepEqual(days('day', '26-11-24'), ['2024-11-26']);
  assert.deepEqual(days('year', '26-11-24', '5-6-26'), ['2026-11-24', '2005-06-26']);
  assert.deepEqual(days('month', '05/06/26'), ['2026-05-06']);

  // Others settle it: a number that's no day or month, or a year far ahead.
  assert.equal(order('24/11/26', '31/10/26').order, 'day');
  assert.equal(order('05/06/26', '11/24/26').order, 'month');
  assert.equal(order('26-11-24', '26-10-31').order, 'year');
  assert.deepEqual(order('11/24/26', '12/13/26'), { order: null, example: null }); // nothing to ask

  // A session planned for the coming year proves nothing, whichever way it's written.
  assert.equal(order('20/12/26', '05/01/27').order, null);
  assert.equal(order('26-11-24', '27-01-05').order, null);

  // Mixed files: what doesn't suit the order is read only if there's one way to, and never guessed.
  assert.equal(order('26-11-24', '11/24/26').order, null); // they disagree
  assert.deepEqual(days('year', '26-11-24', '11/24/26'), ['2026-11-24', '2026-11-24']);
  assert.match(days('month', '26-11-24')[0], /could be more than one day/);
  assert.match(days(null, '26-11-24')[0], /could be more than one day/);
  assert.deepEqual(order('24/11/2026', '26-11-24'), { order: null, example: short }); // a four-digit year doesn't settle a short one
  assert.match(days('year', '03/04/2026')[0], /could be more than one day/);

  assert.deepEqual(order('26-10-31', '03/04/2026'), { order: null, example: null }); // no date can show year first and another way
  assert.deepEqual(days(null, '26-10-31', '03/04/2026'), ['2026-10-31', '“03/04/2026” could be more than one day. Write it like 2026-12-24.']);

  // Dates that are the same in two orders: the question has every order that matters.
  assert.deepEqual(order('05/05/26'), { order: null, example: { text: '05/05/26', day: '2026-05-05', year: '2005-05-26' } });
  assert.deepEqual(Object.keys(order('11-05-11', '05-05-26').example), ['text', 'day', 'month', 'year']);
});

test('times and lengths', () => {
  const from = (start) => span('2026-12-01', start, '', '30');
  for (const start of ['19:30', '19:30:00', '7:30 pm', '7:30\u202fPM', '7:30 p.m.', '19.30']) assert.equal(from(start), '2026-12-01 2026-12-01T19:30 30', start);
  assert.equal(from('7:30'), '2026-12-01 2026-12-01T07:30 30');
  assert.equal(from('12 am'), '2026-12-01 2026-12-01T00:00 30');
  for (const start of ['25:00', '13:00 pm', '7', '0.8125', '7:75', 'x']) assert.match(from(start), /isn’t a time/, start);
  assert.equal(span('2026-12-01', '19:30', '21:00'), '2026-12-01 2026-12-01T19:30 90');
  assert.equal(span('2026-12-01', '23:30', '00:15'), '2026-12-01 2026-12-01T23:30 45'); // past midnight
  assert.equal(span('2026-12-01', '19:30', '', '45.5 min'), '2026-12-01 2026-12-01T19:30 46');
  assert.equal(span('2026-12-01', '19:30', '21:00', '90'), '2026-12-01 2026-12-01T19:30 90');
  // By the clock on the nights it changes.
  assert.equal(span('2026-03-28', '23:30', '03:00'), '2026-03-28 2026-03-28T23:30 150');
  assert.equal(span('2026-10-24', '23:30', '03:00'), '2026-10-24 2026-10-24T22:30 270');
});

test('rows that don’t say enough, or say two things, are reported', () => {
  for (const [cells, reason] of [
    [['2026-12-01', '', '21:00'], /start time is empty/],
    [['2026-12-01', '19:30'], /needs an end time or minutes/],
    [['2026-12-01', '7:30', '9:00 pm'], /“7:30” could be morning or evening/],
    [['2026-12-01', '7:30 pm', '9:00'], /“9:00” could be morning or evening/],
    [['2026-12-01', '19:30', '19:30'], /starts and ends at the same time/],
    [['2026-12-01', '19:30', '21:00', '75'], /is 90 minutes, but Minutes says 75/],
    [['2026-12-01', '19:30', '', '0'], /shorter than a minute/],
    [['2026-12-01', '19:30', '', '1:30'], /isn’t a number of minutes/],
    [['2026-12-01', '19:30', '', '1,440'], /isn’t a number of minutes/],
    [['2026-12-01', '19:30', '', '1441'], /up to 24 hours/],
    [['2026-12-25', '19:30', '', '30'], /in the future/],
    [['1969-12-25', '19:30', '', '30'], /year/],
    [['2026-12-01', '19:30', '', '30', 'jogging'], /“jogging” isn’t a type/],
    [['2026-12-01', '19:30', '', '30', '', 'x'.repeat(20_001)], /notes are longer/],
  ]) assert.match(one(...cells), reason);
});

test('types', () => {
  const type = (text) => one('2026-12-01', '19:30', '', '30', text).type;
  assert.deepEqual(['', 'Practice', 'practising', 'LESSON', 'lessons', 'Rehearsal', 'concert', 'Performance'].map(type),
    ['practice', 'practice', 'practice', 'lesson', 'lesson', 'rehearsal', 'performance', 'performance']);
});

test('files that can’t be read say why', () => {
  const fails = (text, message) => assert.throws(() => readCsv(text), (err) => err instanceof CsvError && message.test(err.message));
  fails('', /empty/);
  fails('Date,Start,Notes\n1,2,3', /no heading for End or Minutes\./);
  fails('a,b\n1,2', /no heading for Date, or for Start, or for End or Minutes\./);
  fails('Date,Start,End\n,,\n', /no rows/);
  fails('Date,Start,End,Notes\n2026-12-01,19:30,21:00,"Scales\n2026-12-02,19:30,21:00,', /Row 2 has a quotation mark/);
  fails(`Date,Start,End\n${'2026-12-01,19:30,21:00\n'.repeat(5001)}`, /5,001 rows/);
  fails('\x89PNG\0\0', /isn’t a calendar or CSV file/);
});

test('the template can be read as it is, and its rows are known to be examples', () => {
  for (const separator of [',', ';']) {
    const { events, problems } = read(template(separator));
    assert.deepEqual(problems, []);
    assert.deepEqual(events.map((e) => [e.day, e.type, e.example]), [['2026-01-25', 'lesson', true], ['2026-01-24', 'practice', true]]);
  }
  assert.equal(one('2026-12-01', '19:30', '', '30', '', 'Example 3 in Kreutzer').example, false);
});
