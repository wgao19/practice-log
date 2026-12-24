import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clashes, earlier, eventType, overlaps, pastEvents, readCalendar, yearBefore } from '../public/js/calendar.js';

process.env.TZ = 'Asia/Singapore'; // this device: UTC+8, no clock changes
const NOW = Date.parse('2026-12-23T12:00:00Z');
const FROM = '2025-12-23';

const file = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//EN', ...events.flat(), 'END:VCALENDAR', ''].join('\r\n');
let uids = 0;
const event = (...lines) => ['BEGIN:VEVENT', ...(lines.some((l) => l.startsWith('UID')) ? [] : [`UID:made-up-${uids++}`]), ...lines, 'END:VEVENT'];
const read = (text, from = FROM, now = NOW) => pastEvents(readCalendar(text), from, now);
const starts = (result) => result.events.map((e) => new Date(e.startedAt).toISOString().slice(0, 16)).reverse();
const dates = (...lines) => starts(read(file(event('SUMMARY:Tutti', ...lines))));

test('events in Google’s style: UTC times, and local times with a zone', () => {
  const { events, left, unread } = read(file(
    event('DTSTART:20261201T110000Z', 'DTEND:20261201T123000Z', 'UID:a@google.com', 'STATUS:CONFIRMED', 'SUMMARY:Lesson',
      'LOCATION:12 Made Up Street', 'DESCRIPTION:Secret', 'ATTENDEE;CN=Someone;PARTSTAT=ACCEPTED:mailto:someone@example.com'),
    event('DTSTART;TZID=America/New_York:20260704T200000', 'DTEND;TZID=America/New_York:20260704T220000', 'UID:b', 'STATUS:CONFIRMED', 'SUMMARY:Concert'),
  ));
  assert.deepEqual(events, [
    { key: 'a@google.com ', title: 'Lesson', day: '2026-12-01', type: 'lesson',
      startedAt: Date.parse('2026-12-01T11:00Z'), endedAt: Date.parse('2026-12-01T12:30Z') },
    // 8 PM in New York is the next morning here.
    { key: 'b ', title: 'Concert', day: '2026-07-05', type: 'performance',
      startedAt: Date.parse('2026-07-05T00:00Z'), endedAt: Date.parse('2026-07-05T02:00Z') },
  ]);
  assert.deepEqual(Object.values(left), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(unread, []);
});

test('events in Proton’s style: TZID=UTC, no status, no BYDAY, no end on all-day events', () => {
  const { events, left } = read(file(
    event('UID:p1', 'DTSTAMP:20260101T000000Z', 'SUMMARY:Rehearsal', 'DTSTART;TZID=UTC:20261201T110000', 'DTEND;TZID=UTC:20261201T130000',
      'RRULE:FREQ=WEEKLY;COUNT=3', 'SEQUENCE:0'),
    event('UID:p2', 'SUMMARY:Festival', 'DTSTART;VALUE=DATE:20261205'),
  ));
  assert.deepEqual(events.map((e) => [new Date(e.startedAt).toISOString(), e.type]), [
    ['2026-12-15T11:00:00.000Z', 'rehearsal'], ['2026-12-08T11:00:00.000Z', 'rehearsal'], ['2026-12-01T11:00:00.000Z', 'rehearsal']]);
  assert.equal(left.allDay, 1);
});

test('nothing but titles and times is kept from the file', () => {
  const calendar = readCalendar(file(event('SUMMARY:Lesson', 'DTSTART:20261201T110000Z', 'DTEND:20261201T120000Z',
    'LOCATION:Made Up Street', 'DESCRIPTION:Secret', 'ORGANIZER:mailto:someone@example.com', 'ATTENDEE:mailto:other@example.com', 'X-NOTE:Hidden')));
  assert.doesNotMatch(JSON.stringify(calendar), /Street|Secret|example\.com|Hidden/);
});

test('a weekly event stays at the same time on the clock, without skipped dates and with moved ones moved', () => {
  const zone = 'TZID=Europe/London';
  const result = read(file(
    event('UID:w', 'SUMMARY:Tutti', `DTSTART;${zone}:20260316T190000`, `DTEND;${zone}:20260316T210000`,
      'RRULE:FREQ=WEEKLY;WKST=MO;UNTIL=20260420T225959Z;BYDAY=MO', `EXDATE;${zone}:20260323T190000`),
    event('UID:w', 'SUMMARY:Tutti (moved)', `RECURRENCE-ID;${zone}:20260406T190000`, `DTSTART;${zone}:20260408T180000`, `DTEND;${zone}:20260408T193000`),
    event('UID:w', 'SUMMARY:Tutti', 'STATUS:CANCELLED', 'RECURRENCE-ID:20260413T180000Z', 'DTSTART:20260413T180000Z', 'DTEND:20260413T200000Z'),
  ));
  // The clocks go forward on 29 March.
  assert.deepEqual(starts(result), ['2026-03-16T19:00', '2026-03-30T18:00', '2026-04-08T17:00', '2026-04-20T18:00']);
  assert.equal(result.left.cancelled, 1);
  assert.equal(new Set(result.events.map((e) => e.key)).size, 4);
});

test('repeating rules', () => {
  const at = (date) => [`DTSTART:${date}T100000Z`, `DTEND:${date}T110000Z`];
  const days = (...lines) => dates(...lines).map((d) => d.slice(5, 10));
  assert.deepEqual(days(...at('20261201'), 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=4'), ['12-01', '12-03', '12-08', '12-10']);
  assert.deepEqual(days(...at('20261101'), 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;COUNT=4'), ['11-01', '11-09', '11-15', '11-23']);
  assert.deepEqual(days(...at('20261101'), 'RRULE:FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=SU,MO;COUNT=4'), ['11-01', '11-02', '11-15', '11-16']);
  assert.deepEqual(days(...at('20261201'), 'RRULE:FREQ=DAILY;INTERVAL=3;UNTIL=20261208'), ['12-01', '12-04', '12-07']);
  assert.deepEqual(days(...at('20260131'), 'RRULE:FREQ=MONTHLY;COUNT=3'), ['01-31', '03-31', '05-31']);
  assert.deepEqual(days(...at('20260908'), 'RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=3'), ['09-08', '10-13', '11-10']);
  assert.deepEqual(days(...at('20260925'), 'RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=3'), ['09-25', '10-30', '11-27']);
  assert.deepEqual(days(...at('20260908'), 'RRULE:FREQ=MONTHLY;BYDAY=TU;BYSETPOS=2;COUNT=3'), ['09-08', '10-13', '11-10']);
  assert.deepEqual(days(...at('20260930'), 'RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3'), ['09-30', '10-31', '11-30']);
  assert.deepEqual(dates(...at('20201220'), 'RRULE:FREQ=YEARLY'), ['2026-12-20T10:00']);
  assert.deepEqual(days(...at('20261201'), 'RDATE:20261203T100000Z,20261206T120000Z'), ['12-01', '12-03', '12-06']);
  // Long before the period, and with a rule that never comes round.
  assert.equal(dates(...at('19900102'), 'RRULE:FREQ=WEEKLY').length, 53);
  assert.deepEqual(dates(...at('20260101'), 'RRULE:FREQ=MONTHLY;BYMONTH=2;BYMONTHDAY=30'), ['2026-01-01T10:00']);
});

test('what can’t be read is named, not guessed at or skipped in silence', () => {
  const times = ['DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z'];
  for (const rule of ['FREQ=HOURLY', 'FREQ=WEEKLY;BYHOUR=9', 'FREQ=YEARLY;BYDAY=20MO', 'FREQ=WEEKLY;INTERVAL=0', 'FREQ=WEEKLY;BYDAY=XX', 'nonsense']) {
    const { events, unread } = read(file(event('SUMMARY:Odd one', ...times, `RRULE:${rule}`), event('SUMMARY:Lesson', ...times)));
    assert.deepEqual([events.length, unread], [1, ['Odd one']], rule);
  }
  const { unread, left } = read(file(
    event('SUMMARY:Lost', 'DTSTART;TZID=Mars/Base:20261201T100000', 'DTEND;TZID=Mars/Base:20261201T110000'),
    event('SUMMARY:No date'), event('SUMMARY:31 Nov', 'DTSTART:20261131T100000Z'),
    event('SUMMARY:Old', 'DTSTART;TZID=Mars/Base:20101201T100000')));
  assert.deepEqual(unread, ['Lost', 'No date', '31 Nov']);
  assert.equal(left.early, 1);
});

test('events that can’t be sessions are left out and counted once each', () => {
  const { events, left } = read(file(
    event('SUMMARY:Tour', 'DTSTART;VALUE=DATE:20261201', 'DTEND;VALUE=DATE:20261204', 'RRULE:FREQ=WEEKLY;COUNT=2'),
    event('SUMMARY:Lesson', 'STATUS:CANCELLED', 'DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z'),
    event('SUMMARY:Concert', 'DTSTART:20270101T100000Z', 'DTEND:20270101T110000Z'),
    event('SUMMARY:Now', 'DTSTART:20261223T113000Z', 'DTEND:20261223T123000Z'),
    event('SUMMARY:Tutti', 'DTSTART:20261216T100000Z', 'DTEND:20261216T110000Z', 'RRULE:FREQ=WEEKLY'),
    event('SUMMARY:Old', 'DTSTART:20200101T100000Z', 'DTEND:20200101T110000Z'),
    event('SUMMARY:Reminder', 'DTSTART:20261201T100000Z'),
    event('SUMMARY:Retreat', 'DTSTART:20261201T100000Z', 'DURATION:P1DT1M')));
  assert.deepEqual(events.map((e) => e.day), ['2026-12-23', '2026-12-16']); // the first ended an hour ago
  assert.deepEqual(left, { allDay: 1, cancelled: 1, future: 3, early: 1, noLength: 1, tooLong: 1 });
});

test('the start date is this device’s, and includes that day', () => {
  // 23 December here begins at 16:00 UTC on the 22nd.
  const one = (start) => dates(`DTSTART:${start}`, 'DURATION:PT1H').length;
  assert.equal(one('20251222T160000Z'), 1);
  assert.equal(one('20251222T155900Z'), 0);
});

test('times around a clock change', () => {
  const inLondon = (time) => dates(`DTSTART;TZID=Europe/London:${time}`, 'DURATION:PT1H');
  assert.deepEqual(inLondon('20260329T013000'), ['2026-03-29T01:30']); // skipped: an hour later
  assert.deepEqual(inLondon('20261025T013000'), ['2026-10-25T00:30']); // twice: the first
  assert.deepEqual(inLondon('20261025T030000'), ['2026-10-25T03:00']);
  // No zone at all: this device's.
  assert.deepEqual(dates('DTSTART:20261201T190000', 'DURATION:PT1H'), ['2026-12-01T11:00']);
});

test('long lines, escapes, quotes and alarms', () => {
  const { events: [only] } = read(file(event('SUMMARY;LANGUAGE="en:x";X-A=b:Dvořák\\, no. 8\\; first re', ' hearsal\\nwith C:\\\\D',
    'DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z',
    'BEGIN:VALARM', 'SUMMARY:Alarm', 'DURATION:PT5M', 'TRIGGER:-PT5M', 'END:VALARM')));
  assert.equal(only.title, 'Dvořák, no. 8; first rehearsal with C:\\D');
  assert.equal(only.type, 'rehearsal');
  assert.equal(only.endedAt - only.startedAt, 60 * 60_000);
});

test('files that aren’t a whole calendar get a clear message', () => {
  assert.throws(() => readCalendar('hello'), /isn’t a calendar file/);
  assert.throws(() => readCalendar(''), /isn’t a calendar file/);
  assert.throws(() => readCalendar('PK\x03\x04rest'), /ZIP/);
  assert.throws(() => readCalendar(file(event('SUMMARY:Lesson')).slice(0, -30)), /incomplete/);
  assert.deepEqual(read(file()).events, []);
  assert.equal(read(`\uFEFF${file(event('DTSTART:20261201T100000Z', 'DURATION:PT1H'))}`.replaceAll('\r\n', '\n')).events[0].title, '');
});

test('types from titles', () => {
  const cases = {
    lesson: ['Lesson', 'Viola lessons', 'Masterclass', 'Lesson before rehearsal'],
    rehearsal: ['Tutti 3', 'Viola Sectional', 'Sectionals', 'Dress Rehearsal', 'Sound Check', 'Soundcheck', 'Sitzprobe',
      'Tutti 1 - Pops in Concert', 'Concert: dress rehearsal', 'Rehearsal for concert', 'Run-through'],
    performance: ['Concert', 'Recital', 'Pops in Concert', 'Gig @ The Bell'],
    practice: ['Practice', 'Practice for recital'],
  };
  for (const [type, titles] of Object.entries(cases)) for (const title of titles) assert.equal(eventType(title), type, title);
  for (const title of ['Dentist', '', 'Concert tickets', 'Performance review', 'Concerto', 'OMM']) assert.equal(eventType(title), null, title);
  assert.equal(eventType('Pops in Concert', true), 'rehearsal');
  assert.equal(eventType('Lesson', true), 'lesson');
  const { events } = read(file(event('SUMMARY:Pops in Concert', 'DTSTART:20261201T100000Z', 'DURATION:PT2H', 'RRULE:FREQ=WEEKLY;COUNT=2')));
  assert.deepEqual(events.map((e) => e.type), ['rehearsal', 'rehearsal']);
});

test('overlaps are found, and events that only touch are not', () => {
  const e = (key, startedAt, endedAt) => ({ key, startedAt, endedAt });
  const [a, b, c, d] = [e('a', 0, 10), e('b', 5, 8), e('c', 10, 20), e('d', 30, 40)];
  const journal = { startedAt: 39, endedAt: 50 };
  assert.deepEqual([...overlaps([d, c, b, a], [journal])], [['d', [journal]], ['b', [a]], ['a', [b]]]);
});

const at = (key, from, to) => ({ key, startedAt: from, endedAt: to });
const keys = (groups) => groups.map((group) => group.map((e) => e.key).join(' '));

test('everything an event overlaps is found, in the file and in the journal', () => {
  const [long, early, late] = [at('long', 0, 100), at('early', 10, 20), at('late', 30, 40)];
  const journal = { startedAt: 90, endedAt: 120 };
  assert.deepEqual(overlaps([late, early, long], [journal]).get('long'), [early, late, journal]);
});

test('events that clash are grouped, also through another one', () => {
  const [a, b, c] = [at('a', 0, 20), at('b', 10, 40), at('c', 30, 50)]; // a and c only through b
  const [d, e, alone] = [at('d', 100, 120), at('e', 110, 130), at('alone', 200, 210)];
  const { groups, overlapping } = clashes([alone, e, c, d, b, a], [], () => true);
  assert.deepEqual(keys(groups), ['e d', 'c b a']);
  assert.deepEqual(overlapping.get('b'), [a, c]);
  assert.deepEqual(clashes([alone, a, c], [], () => true).groups, []);
});

test('an event that clashes only with the journal is a group of its own', () => {
  const journal = [{ startedAt: 0, endedAt: 100 }];
  const [a, b] = [at('a', 0, 20), at('b', 50, 60)];
  const { groups, overlapping } = clashes([b, a], journal, () => true);
  assert.deepEqual(keys(groups), ['b', 'a']);
  assert.deepEqual(overlapping.get('a'), journal);
});

test('an event that isn’t ticked only clashes with one at exactly the same time', () => {
  const [work, lesson, twin] = [at('work', 0, 100), at('lesson', 10, 20), at('twin', 10, 20)];
  const only = (...on) => (e) => on.includes(e.key);
  assert.deepEqual(keys(clashes([work, lesson], [], only('lesson')).groups), []);
  assert.deepEqual(keys(clashes([work, lesson, twin], [], only('lesson')).groups), ['lesson twin']);
  assert.deepEqual(keys(clashes([work, lesson, twin], [], only('lesson', 'work')).groups), ['work lesson twin']);
  assert.deepEqual(keys(clashes([lesson, twin], [], only()).groups), []);
});

test('what the start date leaves out: every date of a lesson, and nothing else', () => {
  const calendar = readCalendar(file(
    event('SUMMARY:Lesson', 'DTSTART:20251201T110000Z', 'DTEND:20251201T120000Z', 'RRULE:FREQ=WEEKLY;COUNT=6'),
    event('SUMMARY:Concert', 'DTSTART:19990101T110000Z', 'DTEND:19990101T120000Z'),
    event('SUMMARY:Concert', 'DTSTART:19600101T110000Z', 'DTEND:19600101T120000Z'),
    event('SUMMARY:Practice', 'DTSTART:20250101T110000Z', 'DTEND:20250101T120000Z'),
    event('SUMMARY:Dentist', 'DTSTART:20250101T110000Z', 'DTEND:20250101T120000Z'),
    event('SUMMARY:Rehearsal', 'STATUS:CANCELLED', 'DTSTART:20250101T110000Z', 'DTEND:20250101T120000Z'),
  ));
  assert.deepEqual(earlier(calendar, FROM, NOW).map((e) => e.day), ['2025-12-22', '2025-12-15', '2025-12-08', '2025-12-01', '1999-01-01']);
  assert.equal(pastEvents(calendar, FROM, NOW).events.length, 2);
  // The same event has the same key whatever the start date, so its tick is kept.
  const all = new Set(pastEvents(calendar, '1999-01-01', NOW).events.map((e) => e.key));
  assert.ok(pastEvents(calendar, FROM, NOW).events.every((e) => all.has(e.key)));
});

test('a date of an unrecognized event that was renamed to a lesson is left out by the start date too', () => {
  const calendar = readCalendar(file(
    event('UID:r', 'SUMMARY:Busy', 'DTSTART:20250106T110000Z', 'DTEND:20250106T120000Z', 'RRULE:FREQ=WEEKLY;COUNT=3'),
    event('UID:r', 'SUMMARY:Lesson', 'RECURRENCE-ID:20250113T110000Z', 'DTSTART:20250113T110000Z', 'DTEND:20250113T120000Z'),
  ));
  assert.deepEqual(earlier(calendar, FROM, NOW).map((e) => [e.day, e.type]), [['2025-01-13', 'lesson']]);
});

test('a year before', () => {
  assert.equal(yearBefore('2026-12-23'), '2025-12-23');
  assert.equal(yearBefore('2028-02-29'), '2027-02-28');
});
