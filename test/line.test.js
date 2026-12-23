import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLine, typeIn } from '../public/js/line.js';

process.env.TZ = 'America/New_York'; // each test file runs in its own process
const at = (local) => new Date(local).getTime();
const WEDNESDAY = at('2026-12-23T15:00');

/** What a line fills in, as [type, day, time, length, notes]. */
const read = (line, now = WEDNESDAY) => {
  const { type, day, time, hours, minutes, notes } = readLine(line, now);
  return [type, day, time, [hours && `${hours}h`, minutes && `${minutes}m`].filter(Boolean).join(' '), notes];
};
const reads = (rows, now) => {
  for (const [line, ...expected] of rows) {
    assert.deepEqual(read(line, now), expected, line);
    assert.deepEqual(readLine(line, now ?? WEDNESDAY).unclear, [], line);
  }
};
/** Lines with something to settle: what is filled in, and a word from what the person is told. */
const asks = (rows) => {
  for (const [line, about, ...expected] of rows) {
    assert.deepEqual(read(line), expected, line);
    const { unclear } = readLine(line, WEDNESDAY);
    assert.equal(unclear.length, 1, line);
    assert.match(unclear[0], about, line);
  }
};

test('reads the lines in the issue', () => reads([
  ['lesson Monday 8-9pm', 'lesson', '2026-12-21', '20:00', '1h', ''],
  ['rehearsal with OMM Saturday 7-10pm', 'rehearsal', '2026-12-19', '19:00', '3h', 'with OMM'],
  ['yesterday 19:00-20:30 scales', 'practice', '2026-12-22', '19:00', '1h 30m', 'scales'],
  ['concert 18 Dec 7:30pm 2h', 'performance', '2026-12-18', '19:30', '2h', ''],
  ['Saturday 11am-1pm', 'practice', '2026-12-19', '11:00', '2h', ''],
  ['rehearsal Sat 10pm-12:30am', 'rehearsal', '2026-12-19', '22:00', '2h 30m', ''],
]));

test('a weekday typed on that weekday is today once the session has begun', () => {
  reads([['lesson Wednesday 8-9pm', 'lesson', '2026-12-16', '20:00', '1h', '']], at('2026-12-23T15:00'));
  reads([['lesson Wednesday 8-9pm', 'lesson', '2026-12-23', '20:00', '1h', '']], at('2026-12-23T20:00'));
  reads([['lesson Wednesday 8-9pm', 'lesson', '2026-12-23', '20:00', '1h', '']], at('2026-12-23T22:00'));
  reads([
    ['lesson Wednesday', 'lesson', '2026-12-23', '', '', ''],
    ['last Wednesday 1-2pm', 'practice', '2026-12-16', '13:00', '1h', ''],
  ]);
});

test('the turn of the year', () => {
  const friday = at('2027-01-01T12:00');
  reads([
    ['30 Dec 7-8pm', 'practice', '2026-12-30', '19:00', '1h', ''],
    ['Wed 7-8pm', 'practice', '2026-12-30', '19:00', '1h', ''],
    ['yesterday 11pm-1am', 'practice', '2026-12-31', '23:00', '2h', ''],
    ['1 Jan 9-10am', 'practice', '2027-01-01', '09:00', '1h', ''],
    ['2 Jan 2026 9-10am', 'practice', '2026-01-02', '09:00', '1h', ''],
  ], friday);
});

test('a missing day, time, length or type gets its default', () => reads([
  ['', 'practice', '2026-12-23', '', '', ''],
  ['lesson', 'lesson', '2026-12-23', '', '', ''],
  ['lesson Monday', 'lesson', '2026-12-21', '', '', ''],
  ['lesson 8-9am', 'lesson', '2026-12-23', '08:00', '1h', ''],
  ['Monday 7pm', 'practice', '2026-12-21', '19:00', '', ''],
  ['Monday 45 min', 'practice', '2026-12-21', '', '45m', ''],
  ['long tones 🎻', 'practice', '2026-12-23', '', '', 'long tones 🎻'],
]));

test('ways to write a time', () => {
  for (const [typed, time, length] of [
    ['8 to 9pm', '20:00', '1h'], ['from 8pm until 9', '20:00', '1h'], ['8 – 9 p.m.', '20:00', '1h'], ['8.15-9pm', '20:15', '45m'],
    ['11-1pm', '11:00', '2h'], ['8-12pm', '08:00', '4h'], ['10-12:30am', '22:00', '2h 30m'], ['10pm-midnight', '22:00', '2h'],
    ['noon-1', '12:00', '1h'], ['at noon for an hour', '12:00', '1h'], ['19-20:30', '19:00', '1h 30m'], ['09:00-10:30', '09:00', '1h 30m'],
    ['23:00-0:30', '23:00', '1h 30m'], ['7:30pm 1.5h', '19:30', '1h 30m'], ['7pm 1h30', '19:00', '1h 30m'],
    ['7pm - 2 hours 15 min', '19:00', '2h 15m'], ['7pm half an hour', '19:00', '30m'], ['7PM for 90 minutes', '19:00', '1h 30m'],
    ['evening 8-9', '20:00', '1h'], ['morning 9-10', '09:00', '1h'],
  ]) reads([[`Monday ${typed}`, 'practice', '2026-12-21', time, length, '']]);
});

test('ways to write a day', () => {
  for (const [typed, day] of [
    ['today', '2026-12-23'], ['last night', '2026-12-22'], ['the day before yesterday', '2026-12-21'], ['3 days ago', '2026-12-20'],
    ['a week ago', '2026-12-16'], ['on Thurs', '2026-12-17'], ['Sun', '2026-12-20'], ['Dec 18th', '2026-12-18'], ['18th of December', '2026-12-18'],
    ['Dec 18, 2025,', '2025-12-18'], ['2026-12-18', '2026-12-18'], ['18/12', '2026-12-18'], ['12/18/2026', '2026-12-18'],
    ['18.12.2026', '2026-12-18'], ['Monday 21 Dec', '2026-12-21'], ['Dec 8 -', '2026-12-08'], ['8 Dec', '2026-12-08'],
    // In the future: the form refuses it, so it isn't moved to another day.
    ['tomorrow', '2026-12-24'], ['next Monday', '2026-12-28'],
  ]) reads([[`${typed} 7pm 1h`, 'practice', day, '19:00', '1h', '']]);
});

test('words and numbers that only look like days and times go into the notes', () => reads([
  ['Monday’s piece 8-9am', 'practice', '2026-12-23', '08:00', '1h', 'Monday’s piece'],
  ['yesterday 7-8pm Mozart in the sun', 'practice', '2026-12-22', '19:00', '1h', 'Mozart in the sun'],
  ['yesterday 7-8pm, sat too low', 'practice', '2026-12-22', '19:00', '1h', 'sat too low'],
  ['Dvořák 8 yesterday 7-8pm', 'practice', '2026-12-22', '19:00', '1h', 'Dvořák 8'],
  ['yesterday 7-8pm Dvořák 8, bars 7-10', 'practice', '2026-12-22', '19:00', '1h', 'Dvořák 8, bars 7-10'],
  ['bars 7-10 8-9am', 'practice', '2026-12-23', '08:00', '1h', 'bars 7-10'],
  ['op. 18 no. 4 Monday 7-8pm', 'practice', '2026-12-21', '19:00', '1h', 'op. 18 no. 4'],
  ['Round Midnight Monday 7-8pm', 'practice', '2026-12-21', '19:00', '1h', 'Round Midnight'],
  ['Monday 7-8pm 20 min scales', 'practice', '2026-12-21', '19:00', '1h', '20 min scales'],
  ['lesson: Bach, Monday, 8-9pm. Worked on bars 7-10.', 'lesson', '2026-12-21', '20:00', '1h', 'Bach. Worked on bars 7-10.'],
]));

test('says what isn’t clear instead of guessing', () => asks([
  ['lesson Monday 8-9', /“8-9”.*am or pm/, 'lesson', '2026-12-21', '', '', '8-9'],
  ['lesson Monday 7:30 45 min', /“7:30”.*am or pm/, 'lesson', '2026-12-21', '', '45m', '7:30'],
  ['Sat with OMM 7-10am', /“Sat”/, 'practice', '', '07:00', '3h', 'Sat with OMM'],
  ['12/8 7-8am', /“12\/8”/, 'practice', '', '07:00', '1h', '12/8'],
  ['31 Feb 7-8am', /“31 Feb”/, 'practice', '', '07:00', '1h', '31 Feb'],
  ['last week 7-8am', /“last week”/, 'practice', '', '07:00', '1h', 'last week'],
  ['Monday and Tuesday 7-8am', /more than one day/, 'practice', '', '07:00', '1h', 'Monday and Tuesday'],
  ['Tuesday 21 Dec 7-8am', /more than one day/, 'practice', '', '07:00', '1h', 'Tuesday 21 Dec'],
  ['Dvořák 8 Dec 18 7am 1h', /more than one day/, 'practice', '', '07:00', '1h', 'Dvořák 8 Dec 18'],
  ['practice for Sunday concert 9-10am', /“Sunday”/, 'practice', '', '09:00', '1h', 'for Sunday concert'],
  ['Monday 7-8pm and 9-10pm', /more than one time/, 'practice', '2026-12-21', '', '', '7-8pm and 9-10pm'],
  ['Monday 7pm 20 min scales 40 min Bach', /more than one length/, 'practice', '2026-12-21', '19:00', '', '20 min scales 40 min Bach'],
  ['4/4 march 7-8am', /“4\/4”/, 'practice', '', '07:00', '1h', '4/4 march'],
  ['8-9 Dec 7am 1h', /“8-9 Dec”/, 'practice', '', '07:00', '1h', '8-9 Dec'],
  ['rehearsal then lesson 7-8am', /rehearsal and lesson/, 'practice', '2026-12-23', '07:00', '1h', 'rehearsal then lesson'],
  ['lesson then concert 7-8am', /lesson and performance/, 'practice', '2026-12-23', '07:00', '1h', 'lesson then concert'],
]));

test('figures that could be a time signature stay in the notes when another word gives the day', () => reads([
  ['Monday 7-8pm 3/4 waltz', 'practice', '2026-12-21', '19:00', '1h', '3/4 waltz'],
  ['3/4 waltz Monday 7-8pm', 'practice', '2026-12-21', '19:00', '1h', '3/4 waltz'],
  ['12/8 gigue yesterday 6-7pm', 'practice', '2026-12-22', '18:00', '1h', '12/8 gigue'],
  ['Monday 7-8pm Dvořák 8/2', 'practice', '2026-12-21', '19:00', '1h', 'Dvořák 8/2'],
  ['Monday 7-8pm 4/4 march', 'practice', '2026-12-21', '19:00', '1h', '4/4 march'],
  ['15/8 yesterday 6-7pm', 'practice', '2026-12-22', '18:00', '1h', '15/8'],
  ['4/4/2026 7-8pm', 'practice', '2026-04-04', '19:00', '1h', ''],
]));

test('a month that may be a name, or the first of two days, doesn’t set the date', () => {
  asks([
    ['lesson with May 7-8pm', /“May 7-8pm”.*date and start time/, 'lesson', '', '', '', 'with May 7-8pm'],
    ['lesson with May 7 - 8pm', /“May 7 - 8pm”.*date and start time/, 'lesson', '', '', '', 'with May 7 - 8pm'],
    ['yesterday lesson with May 7-8pm', /“May 7-8pm”.*the start time/, 'lesson', '2026-12-22', '', '', 'with May 7-8pm'],
    ['lesson with May 19-20:30', /“May 19-20:30”.*date and start time/, 'lesson', '', '', '', 'with May 19-20:30'],
    ['lesson with May 14-15:30', /“May 14-15:30”.*date and start time/, 'lesson', '', '', '', 'with May 14-15:30'],
    ['Dec 7-8pm', /“Dec 7-8pm”.*date and start time/, 'practice', '', '', '', 'Dec 7-8pm'],
    ['Dec 7-8 7pm 1h', /“Dec 7-8”.*the date below/, 'practice', '', '19:00', '1h', 'Dec 7-8'],
  ]);
  reads([
    ['lesson with May yesterday 7-8pm', 'lesson', '2026-12-22', '19:00', '1h', 'with May'],
    ['lesson with May 7:30-8pm', 'lesson', '2026-12-23', '19:30', '30m', 'with May'],
    ['lesson with May from 7-8pm', 'lesson', '2026-12-23', '19:00', '1h', 'with May'],
    ['May 19 - 8pm', 'practice', '2026-05-19', '20:00', '', ''],
    ['May 7 7-8pm', 'practice', '2026-05-07', '19:00', '1h', ''],
    ['3rd of May 7-8pm', 'practice', '2026-05-03', '19:00', '1h', ''],
  ]);
});

test('a clear time is read whatever stands beside it', () => reads([
  ['practice 45m 7pm', 'practice', '2026-12-23', '19:00', '45m', ''],
  ['Monday 7-8pm m. 12', 'practice', '2026-12-21', '19:00', '1h', 'm. 12'],
  ['45 m 7pm', 'practice', '2026-12-23', '19:00', '45m', ''],
  ['7pm Dec 18 m. 12', 'practice', '2026-12-18', '19:00', '', 'm. 12'],
  ['yesterday evening 8-9pm', 'practice', '2026-12-22', '20:00', '1h', ''],
  ['Monday 7-8pm March slowly', 'practice', '2026-12-21', '19:00', '1h', 'March slowly'],
]));

test('a word ending in "on" keeps its letters before a date in figures', () => {
  for (const figures of ['12/21', '21.12.2026', '2026-12-21']) {
    reads([
      [`Mon ${figures} 7-8pm`, 'practice', '2026-12-21', '19:00', '1h', ''],
      [`on ${figures} 7-8pm`, 'practice', '2026-12-21', '19:00', '1h', ''],
      [`third position ${figures} 7-8pm`, 'practice', '2026-12-21', '19:00', '1h', 'third position'],
      [`with Ron ${figures} 7-8pm`, 'practice', '2026-12-21', '19:00', '1h', 'with Ron'],
    ]);
  }
  asks(['12/22', '22.12.2026', '2026-12-22'].map((figures) => (
    [`Mon ${figures} 7-8pm`, /more than one day/, 'practice', '', '19:00', '1h', `Mon ${figures}`])));
});

test('a number after the hours is only minutes when that’s clear', () => {
  for (const [typed, length, notes] of [
    ['1h 72 bpm', '1h', '72 bpm'], ['1h 50 bpm', '1h', '50 bpm'], ['1h 2 octaves', '1h', '2 octaves'], ['2h 3 Bach fugues', '2h', '3 Bach fugues'],
    ['1h 90% speed', '1h', '90% speed'], ['1h 50% speed', '1h', '50% speed'], ['1h 10-12 bars', '1h', '10-12 bars'], ['1h, 72 bpm', '1h', '72 bpm'],
    ['1h30', '1h 30m', ''], ['1h30 scales', '1h 30m', 'scales'], ['1h 30', '1h 30m', ''], ['1h 30, scales', '1h 30m', 'scales'],
    ['1h 5 min scales', '1h 5m', 'scales'], ['1 hour and 15 minutes', '1h 15m', ''],
  ]) reads([[`Monday 7pm ${typed}`, 'practice', '2026-12-21', '19:00', length, notes]]);
  reads([
    ['7pm 1h 30 yesterday', 'practice', '2026-12-22', '19:00', '1h 30m', ''],
    ['7pm 1h 30 lesson', 'lesson', '2026-12-23', '19:00', '1h 30m', ''],
    ['7pm 1h 18 Dec', 'practice', '2026-12-18', '19:00', '1h', ''],
  ]);
  asks([
    ['Monday 7pm 1h 30 scales', /“1h 30” is the length/, 'practice', '2026-12-21', '19:00', '', '1h 30 scales'],
    ['Monday 7pm 1h 90 min', /more than one length/, 'practice', '2026-12-21', '19:00', '', '1h 90 min'],
  ]);
});

test('everyday words for each type', () => {
  for (const [text, type] of [
    ['Practising', 'practice'], ['masterclass', 'lesson'], ['coaching', 'lesson'], ['sectional', 'rehearsal'], ['Sound check', 'rehearsal'],
    ['Sitzprobe', 'rehearsal'], ['gig', 'performance'], ['recital', 'performance'], ['concert rehearsal', 'rehearsal'],
    ['practice for Sunday’s concert', 'practice'], ['concert after rehearsal', 'performance'], ['after work lesson', 'lesson'],
  ]) assert.equal(typeIn(text)?.type, type, text);
  for (const text of ['concerto', 'concert piece', 'scales for the recital', 'lessons learned', 'pre-concert nerves']) assert.equal(typeIn(text), null, text);
  // More than the type says, so it's kept.
  reads([['dress rehearsal Saturday 7-10pm for Sunday’s concert', 'rehearsal', '2026-12-19', '19:00', '3h', 'dress rehearsal for Sunday’s concert']]);
});
