import { CalendarError, clashes, earlier, isRecognized, overlaps, pastEvents, readCalendar, sameTime, yearBefore } from '../calendar.js';
import { CsvError, dateOrder, decode, readCsv, sessionsIn, template } from '../csv.js';
import { dateField } from '../date-field.js';
import { h } from '../dom.js';
import { fileField } from '../file-field.js';
import { day as formatDay, plural, timeRange } from '../format.js';
import { journalChoice } from '../journal-choice.js';
import { localDay } from '../stats.js';
import { finished, importPast, now, readBook, store } from '../store.js';
import { TYPES } from '../types.js';
import { NOTES_MAX } from './entry-form.js';
import { sessionText } from './session-text.js';

const FILE_MAX = 50 * 1024 * 1024;
const LONG = { day: 'numeric', month: 'long', year: 'numeric' };
const called = ({ row, title }) => (row ? `row ${row}` : title ? `“${title}”` : 'an event without a title');
const isCsv = ({ rows }) => Boolean(rows);

/**
 * Adds past sessions from a calendar or CSV file. The file is read here and never sent.
 * `store.importing` holds { handle, name, from, picked, choices, into }, so the choices survive
 * an error and moving around the app. `choices` has { on, type } by event, `picked` says
 * whether the start date was chosen by hand, and `into` is the journal and instrument, once
 * picked. A calendar also has its `series`, and a CSV file
 * its `rows`, the `example` of a date that can be read several ways, the `order` to read them in,
 * and `asked` if the file doesn't settle that.
 */
export function importView(app) {
  const today = localDay(now());
  const error = h('p', { class: 'field-error', id: 'import-error', role: 'alert', hidden: true });
  const file = fileField('Calendar or CSV file', { accept: '.ics,.csv,.tsv,text/calendar,text/csv,text/tab-separated-values', 'aria-describedby': error.id, onchange: open });
  let picked = store.importing?.picked ?? false;
  const from = dateField('Start date', {
    max: today, value: store.importing?.from ?? yearBefore(today),
    oninput: () => {
      picked = true;
      if (!store.importing) return;
      Object.assign(store.importing, { from: from.input.value, picked });
      show();
    },
  });
  const results = h('div');
  const el = h('div', { class: 'page import' },
    h('h1', {}, 'Import past sessions'),
    h('p', {}, 'Choose a calendar file (.ics) exported from Google Calendar, Proton Calendar or another calendar, or a spreadsheet saved as CSV. ',
      'It’s read on this device and never uploaded. Only the sessions you choose are saved.'),
    h('p', { class: 'hint' }, 'A CSV file needs the headings Date, Start, and End or Minutes. Type and Notes can be left out. ',
      h('button', { class: 'link', type: 'button', onclick: download }, 'Download a template')),
    h('div', { class: 'import-from' }, file.el, from.el),
    error, results);

  function fail(message) {
    error.textContent = message;
    error.hidden = !message;
    file.input.setAttribute('aria-invalid', String(Boolean(message)));
  }

  let latest = 0; // a second file can be chosen while the first is being read
  async function open() {
    const [chosen] = file.input.files;
    if (!chosen) return;
    file.show(chosen.name);
    const turn = ++latest;
    store.importing = null;
    results.replaceChildren();
    fail('');
    try {
      if (chosen.size > FILE_MAX) throw new CsvError('That file is too large to import.');
      const read = readFile(chosen.name, await chosen.arrayBuffer());
      if (turn !== latest || !el.isConnected) return;
      store.importing = { handle: store.handle, name: chosen.name, from: from.input.value, picked, choices: new Map(), ...read };
      startFrom();
      show();
    } catch (err) {
      if (turn !== latest) return;
      const known = err instanceof CalendarError || err instanceof CsvError;
      if (!known) console.error(err);
      fail(known ? err.message : 'That file couldn’t be read. Export it again, or choose another.');
    }
  }

  /** Sets the start date, unless it was chosen by hand: the past year of a calendar, or all of a CSV file. */
  function startFrom() {
    const file = store.importing;
    if (file.picked) return;
    if (isCsv(file) && file.asked && !file.order) return; // its dates aren't known yet
    const first = isCsv(file) && sessionsIn(file.rows, file.order, now()).events.at(-1)?.day;
    since(first || yearBefore(today));
  }

  function since(day) {
    store.importing.from = from.input.value = day;
    from.show();
  }

  function show() {
    fail('');
    file.show(store.importing.name);
    results.replaceChildren(...found(app, results, now(), {
      // What was pressed is drawn again, so the focus has to be put back.
      since: (day) => { since(day); show(); results.querySelector('[role=status]').focus(); },
      onOrder: (order) => {
        Object.assign(store.importing, { order, choices: new Map() }); // other dates clash with other things
        startFrom();
        show();
        results.querySelector('.date-order :checked').focus();
      },
      onPart: () => { show(); results.querySelector('[role=status]').focus(); },
      onAdded: () => { file.input.value = ''; file.show(); },
    }));
  }

  if (store.importing) show();
  return { el };
}

/** What a file holds, as `store.importing` keeps it. */
function readFile(name, buffer) {
  const text = decode(buffer);
  if (/\.ics$/i.test(name) || /^\s*BEGIN:VCALENDAR/i.test(text)) return { series: readCalendar(text) };
  if (/\.(xlsx?|numbers|ods)$/i.test(name)) {
    throw new CsvError('That’s a spreadsheet, but not a CSV file. In your spreadsheet app, save or export it as CSV, then choose that file.');
  }
  if (text.startsWith('PK\x03\x04')) return { series: readCalendar(text) }; // which says to open the ZIP file first
  const rows = readCsv(text);
  const { order, example } = dateOrder(rows, now());
  return { rows, order, example, asked: Boolean(example) && !order };
}

function download() {
  const comma = new Intl.NumberFormat().format(1.5).includes(',');
  const url = URL.createObjectURL(new Blob([template(comma ? ';' : ',')], { type: 'text/csv' }));
  h('a', { href: url, download: 'practice-log-template.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The file's sessions since the start date, and what to say about the rest. */
function readImport(file, at) {
  if (!isCsv(file)) {
    const { events, left, unread } = pastEvents(file.series, file.from, at);
    return { events, left, unread, problems: [], missed: earlier(file.series, file.from, at) };
  }
  const { events, problems } = sessionsIn(file.rows, file.order, at);
  return {
    events: events.filter((e) => e.day >= file.from), missed: events.filter((e) => e.day < file.from),
    problems, left: {}, unread: [],
  };
}

/** What was found in the file: the events to choose from, and the button to add them. */
function found(app, results, at, { since, onOrder, onPart, onAdded }) {
  const file = store.importing;
  const csv = isCsv(file);
  const thing = csv ? 'session' : 'event';
  const order = csv && file.example && dateQuestion(file, onOrder);
  if (order && !file.order) return [order];
  const { events, left, unread, problems, missed: before } = readImport(file, at);
  const journal = store.sessions.map((s) => ({ ...s, endedAt: s.endedAt ?? at }));
  const have = new Set(finished().map(sameTime));
  const fresh = events.filter((e) => !have.has(sameTime(e)));

  // Of events at exactly the same time only one can be added, as in the journal.
  const twins = Map.groupBy(fresh, sameTime);
  // The type of each row in a CSV file was given, so a change to one says nothing about the others.
  const titles = Map.groupBy(fresh, (e) => (csv ? e.key : e.title));
  const alike = (e) => titles.get(csv ? e.key : e.title);
  const { choices } = file;
  // Everything in a CSV file is wanted, except examples. What clashes starts unticked, to be decided.
  const undecided = csv ? clashes(fresh, journal, (e) => !e.example) : null;
  const held = new Set(undecided?.groups.flat());
  for (const e of fresh) {
    if (choices.has(e.key)) continue;
    const on = csv ? !e.example && !held.has(e) : isRecognized(e) && !twins.get(sameTime(e)).some((t) => choices.get(t.key)?.on);
    choices.set(e.key, { on, type: e.type ?? 'practice' });
  }
  const choice = (e) => choices.get(e.key);
  const ticked = () => fresh.filter((e) => choice(e).on);
  // Decided once, so that no event moves to another section while someone is ticking.
  const { groups, overlapping } = undecided ?? clashes(fresh, journal, (e) => choice(e).on);
  const clashing = new Set(groups.flat());

  const rows = new Map();
  let offered = null; // the event whose change can be repeated for others with its title
  function tick(e, on) {
    if (on) for (const twin of twins.get(sameTime(e))) choice(twin).on = false;
    choice(e).on = on;
  }

  function row(e) {
    const id = `event-${rows.size}`;
    const date = formatDay(e.day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const text = sessionText(e, e.title || (csv ? 'No notes' : 'No title'), e.endedAt - e.startedAt, csv ? `, row ${e.row}` : '');
    if (!twins.has(sameTime(e))) {
      return h('li', { class: 'event is-added' }, text, h('span', { class: 'event-added' }, 'Already added'));
    }
    const box = h('input', {
      type: 'checkbox', 'aria-describedby': `${id}-note`,
      onchange: () => {
        tick(e, box.checked);
        offered = clashing.has(e) ? null : e; // settling a clash says nothing about the others
        update(box);
      },
    });
    const type = h('select', {
      'aria-label': `Type of ${called(e)}, ${date}`,
      onchange: () => {
        choice(e).type = type.value;
        offered = clashing.has(e) && !choice(e).on ? null : e;
        update(type);
      },
    }, Object.entries(TYPES).map(([value, { name }]) => h('option', { value }, name)));
    const note = h('p', { class: 'event-note', id: `${id}-note` });
    const all = h('button', {
      class: 'link', type: 'button', hidden: true,
      onclick: () => {
        const { on, type: picked } = choice(e);
        for (const other of alike(e)) {
          choice(other).type = picked;
          if (choice(other).on !== on) tick(other, on);
        }
        offered = null;
        update(box);
        box.focus();
      },
    });
    rows.set(e, { box, type, note, all });
    return h('li', { class: 'event' }, h('label', { class: 'check' }, box, text), type, note, all);
  }

  const to = journalChoice(app, { draft: file, field: true, label: 'Add them to', onchange: () => update() });
  /** The journal the sessions go to, if there are several to tell apart. */
  const named = ({ bookId }) => (store.books.length > 1 ? store.books.find((b) => b.id === bookId) : undefined);
  const mine = () => (store.books.length > 1 ? 'your journals' : 'your journal');

  const count = h('p', { 'aria-live': 'polite' });
  const button = h('button', { class: 'button', type: 'button', onclick: add });

  /** What an event clashes with, in words. In the clash section these stay when it's settled. */
  function noteFor(e, others) {
    const on = (t) => choice(t).on;
    const same = twins.get(sameTime(e)).filter((t) => t !== e && (clashing.has(e) || on(e) || on(t)));
    const rest = new Set([...(overlapping.get(e.key) ?? []), ...others].filter((o) => !same.includes(o)));
    return [
      e.example && 'This is an example from the template.',
      same.length > 0 && `Same time as ${same.map(called).join(' and ')}. Only one of them can be added.`,
      ...[...rest].sort((a, b) => a.startedAt - b.startedAt).map((o) => (o.key ? `Overlaps ${called(o)}, ${timeRange(o.startedAt, o.endedAt)}.`
        : `Overlaps your journal: ${TYPES[o.type].name.toLowerCase()}, ${timeRange(o.startedAt, o.endedAt)}.`)),
    ].filter(Boolean).join(' ');
  }

  let unsettled = []; // events that overlap something and are ticked, or still to be decided, in the order of the list
  let shown = null;
  const next = h('button', {
    class: 'link', type: 'button',
    onclick: () => {
      app.notify(''); // a message above the bar could cover what this shows
      // On from the last one shown, which may be settled by now, and round to the start.
      const order = [...rows.keys()];
      const last = order.indexOf(shown);
      shown = unsettled.find((e) => order.indexOf(e) > last) ?? unsettled[0];
      const { box } = rows.get(shown);
      box.focus({ preventScroll: true });
      box.closest('.clash, .event').scrollIntoView({ block: 'center' });
    },
  });

  /** Brings the words up to date. `held` is what was just used: it stays where it is on the screen. */
  function update(held) {
    const top = held?.getBoundingClientRect().top;
    const chosen = ticked();
    const open = overlaps(chosen, journal);
    for (const [e, { box, type, note, all }] of rows) {
      const { on, type: picked } = choice(e);
      box.checked = on;
      type.value = picked;
      note.textContent = noteFor(e, open.get(e.key) ?? []);
      note.hidden = !note.textContent;
      const same = alike(e);
      const differ = e === offered && same.some((o) => choice(o).on !== on || choice(o).type !== picked);
      all.hidden = !differ;
      if (differ) {
        const what = on ? `Add all ${same.length} as ${TYPES[picked].name.toLowerCase()}` : `Leave out all ${same.length}`;
        all.textContent = `${what}: ${called(e)}`;
      }
    }
    // In a CSV file nothing in a clash is ticked to start with, so that isn't a decision yet.
    const waiting = csv ? groups.filter((group) => !group.some((e) => choice(e).on)) : [];
    const first = new Set(waiting.map((group) => group[0]));
    unsettled = [...rows.keys()].filter((e) => open.has(e.key) || first.has(e));
    let left = 0;
    for (const [group, state] of states) {
      const wait = waiting.includes(group);
      const still = wait || group.some((e) => open.has(e.key));
      const adding = group.filter((e) => choice(e).on).length;
      if (still) left++;
      state.textContent = wait ? 'Overlapping, so not ticked' : still ? 'Overlapping' : `Settled: adding ${group.length > 1 ? `${adding || 'none'} of ${group.length}` : adding ? 'it' : 'nothing'}`;
      state.classList.toggle('is-settled', !still);
    }
    tally.textContent = `${plural(groups.length, 'clash', 'clashes')}, ${left ? `${left === groups.length ? 'none' : (groups.length - left).toLocaleString()} settled` : 'all settled'}.`;
    count.textContent = [
      open.size && `${plural(open.size, `ticked ${thing}`)} ${open.size === 1 ? 'overlaps' : 'overlap'} something else.`,
      waiting.length && `${plural(waiting.length, 'clash', 'clashes')} with nothing ticked.`,
    ].filter(Boolean).join(' ');
    count.hidden = !count.textContent;
    const book = named(to.value());
    button.textContent = `Add ${plural(chosen.length, 'session')}${book ? ` to ${book.name}` : ''}`;
    button.disabled = !chosen.length;
    next.hidden = !unsettled.length;
    next.textContent = unsettled.length === 1 ? 'Show it' : 'Show the next one';
    if (held) window.scrollBy({ top: held.getBoundingClientRect().top - top, behavior: 'instant' });
  }

  const into = h('fieldset', { class: 'import-to' }, to.el);
  const form = h('fieldset', { class: 'import-list' });
  function add() {
    const chosen = ticked();
    app.run(button, async () => {
      form.disabled = into.disabled = true;
      try {
        const sessions = chosen.map((e) => ({
          type: choice(e).type, day: e.day, startedAt: e.startedAt, endedAt: e.endedAt, notes: e.title.slice(0, NOTES_MAX), // a CSV file's are never longer
        }));
        let sent;
        const added = await to.send((place) => importPast(sessions, sent = place));
        if (store.importing === file) store.importing = null;
        onAdded(); // so that the same file can be chosen again
        const already = chosen.length - added;
        const book = named(sent);
        const done = h('h2', { class: 'import-done', tabindex: -1 }, `Added ${plural(added, 'session')}${book ? ` to ${book.name}` : ''}`);
        results.replaceChildren(done,
          h('p', {}, already > 0 && `${already.toLocaleString()} ${already === 1 ? 'was' : 'were'} already in ${mine()}. `,
            h('a', { href: '#/journal', onclick: () => { if (book) readBook(book.id); } }, `Open ${book?.name ?? 'History'}`)));
        if (results.isConnected) done.focus();
      } catch (err) {
        if (err.added && store.importing === file && results.isConnected) onPart();
        throw err;
      } finally {
        form.disabled = into.disabled = false;
      }
    });
  }

  const missed = before.filter((e) => !have.has(sameTime(e)));
  const examples = fresh.filter((e) => e.example).length;
  const period = `since ${formatDay(file.from, LONG)}`;
  const summary = h('div', { class: 'import-summary' },
    h('p', { role: 'status', tabindex: -1 }, events.length
      ? `${file.name}: ${plural(events.length, thing)} ${period}.${events.length > fresh.length ? ` ${(events.length - fresh.length).toLocaleString()} already in ${mine()}.` : ''}`
      : `${file.name} has nothing to add${csv && !missed.length ? '' : ` ${period}`}.${left.early && !missed.length ? ' Try an earlier start date.' : ''}`),
    examples > 0 && h('p', {}, `${plural(examples, 'row')} ${examples === 1 ? 'is an example' : 'are examples'} from the template, so ${examples === 1 ? 'it isn’t' : 'they aren’t'} ticked.`),
    problems.length > 0 && unreadable(problems),
    missed.length > 0 && missing(missed, file.from, since, csv),
    leftOut(left),
    unread.length > 0 && h('p', {}, `Couldn’t work out the dates of ${[...new Set(unread)].map((title) => called({ title })).join(', ')}, so ${unread.length === 1 ? 'it isn’t' : 'they aren’t'} listed. You can add those sessions by hand.`));
  const top = [order, summary].filter(Boolean);
  if (!events.length) return top;

  const list = (title, hint, items) => items.length > 0 && h('section', {},
    h('h2', {}, title), h('p', { class: 'hint' }, hint), h('ul', { class: 'events' }, items.map(row)));
  const rest = events.filter((e) => !clashing.has(e));
  const tally = h('p', { class: 'hint', role: 'status' });
  const states = new Map(); // the line above each group that says whether it's settled
  const clash = (group, i) => {
    const state = h('p', { class: 'clash-state', id: `clash-${i}` });
    states.set(group, state);
    return h('li', { class: 'clash', role: 'group', 'aria-labelledby': state.id }, state, h('ul', { class: 'events' }, group.map(row)));
  };
  form.append(...[
    groups.length > 0 && h('section', {},
      h('h2', {}, 'Clashes'), tally,
      h('p', { class: 'hint' }, csv
        ? 'These take place at the same time as something else, so they aren’t ticked. Tick any you want to add. Sessions that only overlap can both be added.'
        : 'These take place at the same time as something else. Untick any you don’t want. Events that only overlap can both be added.'),
      h('ul', { class: 'clashes' }, groups.map(clash))),
    ...(csv ? [list('Sessions', 'Untick any you don’t want.', rest)] : [
      list('Lessons, rehearsals and performances', 'Recognized from their titles. Untick any you don’t want.', rest.filter(isRecognized)),
      list('Other events', 'Tick any you want to add, and choose what they were.', rest.filter((e) => !isRecognized(e))),
    ]),
  ].filter(Boolean));
  if (!fresh.length) return [...top, form];
  update();
  return [...top, h('p', { class: 'hint' }, `Times are in this device’s time zone, ${Intl.DateTimeFormat().resolvedOptions().timeZone}.${csv ? '' : ' Titles become notes.'}`),
    into, form, h('div', { class: 'import-save' }, count, h('div', { class: 'import-actions' }, button, next))];
}

/** Says what the start date leaves out, with a button to include it. */
function missing(missed, from, since, csv) {
  const [{ type }] = missed;
  const what = csv ? plural(missed.length, 'session') : missed.every((e) => e.type === type) ? plural(missed.length, TYPES[type].name.toLowerCase())
    : `${missed.length.toLocaleString()} lessons, rehearsals and performances`;
  const first = missed.at(-1).day;
  return h('div', { class: 'import-missed' },
    h('p', {}, `${what} from before ${formatDay(from, LONG)} ${missed.length === 1 ? 'isn’t' : 'aren’t'} listed. `,
      missed.length === 1 ? `It’s from ${formatDay(first, LONG)}.` : `The earliest is from ${formatDay(first, LONG)}.`),
    h('button', { class: 'button quiet', type: 'button', onclick: () => since(first) }, missed.length === 1 ? 'Include it' : 'Include them'));
}

/** Asks how to read a CSV file's dates, or says how they're read if the file settles it. */
function dateQuestion({ example, order, asked }, onOrder) {
  const reading = (by) => formatDay(example[by], LONG);
  if (!asked) return h('p', { class: 'date-order' }, `Dates are read with the ${order} first: ${example.text} is ${reading(order)}.`);
  const orders = ['day', 'month', 'year'].filter((by) => example[by]);
  const alike = new Set(orders.map(reading)).size < orders.length; // two orders can agree on this date, but not on others
  const firsts = orders.map((by) => `the ${by}`);
  return h('div', { class: 'date-order' },
    h('fieldset', { class: 'types' },
      h('legend', {}, `Which day is ${example.text}?`),
      h('div', { class: 'segments' }, orders.map((by) =>
        h('label', {}, h('input', { type: 'radio', name: 'date-order', value: by, checked: by === order, onchange: () => onOrder(by) }), `${reading(by)}${alike ? `, ${by} first` : ''}`)))),
    h('p', { class: 'hint' }, `The file doesn’t say whether ${firsts.slice(0, -1).join(', ')} or ${firsts.at(-1)} comes first in its dates.`));
}

/** The rows that can't be read, and why. A long list starts closed. */
function unreadable(problems) {
  return h('details', { class: 'table-view', open: problems.length <= 10 },
    h('summary', {}, `${plural(problems.length, 'row')} can’t be added`),
    h('ul', { class: 'import-problems' }, problems.map(({ row, reason }) => h('li', {}, h('strong', {}, `Row ${row}: `), reason))));
}

const REASONS = [
  ['allDay', 'lasting all day'], ['cancelled', 'canceled'], ['future', 'not over yet'],
  ['noLength', 'without a length'], ['tooLong', 'longer than 24 hours'],
];

/** How many events aren't listed, and why. */
function leftOut(left) {
  const parts = REASONS.filter(([why]) => left[why]).map(([why, words]) => `${left[why].toLocaleString()} ${words}`);
  return parts.length > 0 && h('p', {}, `Left out: ${parts.join(', ')}. An event that repeats counts once.`);
}
