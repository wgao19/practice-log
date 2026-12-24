import { CalendarError, clashes, earlier, isRecognized, overlaps, pastEvents, readCalendar, sameTime, yearBefore } from '../calendar.js';
import { dateField } from '../date-field.js';
import { h } from '../dom.js';
import { fileField } from '../file-field.js';
import { day as formatDay, duration, plural, timeRange } from '../format.js';
import { localDay } from '../stats.js';
import { finished, importPast, now, store } from '../store.js';
import { TYPES } from '../types.js';
import { NOTES_MAX } from './entry-form.js';

const FILE_MAX = 50 * 1024 * 1024;
const IMPORT_MAX = 500; // the same as in server/sessions.js
const LONG = { day: 'numeric', month: 'long', year: 'numeric' };
const called = ({ title }) => (title ? `“${title}”` : 'an event without a title');

/**
 * Adds past sessions from a calendar file. The file is read here and never sent.
 * `store.calendar` holds { handle, name, from, series, choices }, so the choices
 * survive an error and moving around the app. `choices` has { on, type } by event.
 */
export function importView(app) {
  const today = localDay(now());
  const error = h('p', { class: 'field-error', id: 'import-error', role: 'alert', hidden: true });
  const file = fileField('Calendar file', { accept: '.ics,text/calendar', 'aria-describedby': error.id, onchange: open });
  const from = dateField('Start date', {
    max: today, value: store.calendar?.from ?? yearBefore(today),
    oninput: () => {
      if (!store.calendar) return;
      store.calendar.from = from.input.value;
      show();
    },
  });
  const results = h('div');
  const el = h('div', { class: 'page import' },
    h('h1', {}, 'Import from a calendar'),
    h('p', {}, 'Choose a calendar file (.ics) exported from Google Calendar, Proton Calendar or another calendar. ',
      'It’s read on this device and never uploaded. Only the sessions you choose are saved.'),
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
    store.calendar = null;
    results.replaceChildren();
    fail('');
    try {
      if (chosen.size > FILE_MAX) throw new CalendarError('That file is too large to be a calendar.');
      const series = readCalendar(await chosen.text());
      if (turn !== latest || !el.isConnected) return;
      store.calendar = { handle: store.handle, name: chosen.name, from: from.input.value, series, choices: new Map() };
      show();
    } catch (err) {
      if (turn !== latest) return;
      if (!(err instanceof CalendarError)) console.error(err);
      fail(err instanceof CalendarError ? err.message : 'That file couldn’t be read. Export it again, or choose another.');
    }
  }

  function show() {
    fail('');
    file.show(store.calendar.name);
    results.replaceChildren(...found(app, results, now(), {
      since: (day) => {
        store.calendar.from = from.input.value = day;
        from.show();
        show();
        results.querySelector('[role=status]').focus(); // the button that was pressed is gone
      },
      onAdded: () => { file.input.value = ''; file.show(); },
    }));
  }

  if (store.calendar) show();
  return { el };
}

/** What was found in the file: the events to choose from, and the button to add them. */
function found(app, results, at, { since, onAdded }) {
  const calendar = store.calendar;
  const { events, left, unread } = pastEvents(calendar.series, calendar.from, at);
  const journal = store.sessions.map((s) => ({ ...s, endedAt: s.endedAt ?? at }));
  const have = new Set(finished().map(sameTime));
  const fresh = events.filter((e) => !have.has(sameTime(e)));

  // Of events at exactly the same time only one can be added, as in the journal.
  const twins = Map.groupBy(fresh, sameTime);
  const titles = Map.groupBy(fresh, (e) => e.title);
  const { choices } = calendar;
  for (const e of fresh) {
    if (choices.has(e.key)) continue;
    const on = isRecognized(e) && !twins.get(sameTime(e)).some((t) => choices.get(t.key)?.on);
    choices.set(e.key, { on, type: e.type ?? 'practice' });
  }
  const choice = (e) => choices.get(e.key);
  const ticked = () => fresh.filter((e) => choice(e).on);
  // Decided once, so that no event moves to another section while someone is ticking.
  const { groups, overlapping } = clashes(fresh, journal, (e) => choice(e).on);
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
    const about = h('span', { class: 'event-when', id: `${id}-when` },
      `${date}, ${timeRange(e.startedAt, e.endedAt)} (${duration(e.endedAt - e.startedAt)})`);
    const text = h('span', { class: 'event-text' }, h('span', { class: 'event-title' }, e.title || 'No title'), about);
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
        for (const other of titles.get(e.title)) {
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

  const count = h('p', { 'aria-live': 'polite' });
  const button = h('button', { class: 'button', type: 'button', onclick: add });

  /** What an event clashes with, in words. In the clash section these stay when it's settled. */
  function noteFor(e, others) {
    const on = (t) => choice(t).on;
    const same = twins.get(sameTime(e)).filter((t) => t !== e && (clashing.has(e) || on(e) || on(t)));
    const rest = new Set([...(overlapping.get(e.key) ?? []), ...others].filter((o) => !same.includes(o)));
    return [
      same.length > 0 && `Same time as ${same.map(called).join(' and ')}. Only one of them can be added.`,
      ...[...rest].sort((a, b) => a.startedAt - b.startedAt).map((o) => (o.key ? `Overlaps ${called(o)}, ${timeRange(o.startedAt, o.endedAt)}.`
        : `Overlaps your journal: ${TYPES[o.type].name.toLowerCase()}, ${timeRange(o.startedAt, o.endedAt)}.`)),
    ].filter(Boolean).join(' ');
  }

  let unsettled = []; // ticked events that overlap something, in the order of the list
  let shown = null;
  const next = h('button', {
    class: 'link', type: 'button',
    onclick: () => {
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
      const same = titles.get(e.title);
      const differ = e === offered && same.some((o) => choice(o).on !== on || choice(o).type !== picked);
      all.hidden = !differ;
      if (differ) {
        const what = on ? `Add all ${same.length} as ${TYPES[picked].name.toLowerCase()}` : `Leave out all ${same.length}`;
        all.textContent = `${what}: ${called(e)}`;
      }
    }
    unsettled = [...rows.keys()].filter((e) => open.has(e.key));
    let left = 0;
    for (const [group, state] of states) {
      const still = group.some((e) => open.has(e.key));
      const adding = group.filter((e) => choice(e).on).length;
      if (still) left++;
      state.textContent = still ? 'Overlapping' : `Settled: adding ${group.length > 1 ? `${adding || 'none'} of ${group.length}` : adding ? 'it' : 'nothing'}`;
      state.classList.toggle('is-settled', !still);
    }
    tally.textContent = `${plural(groups.length, 'clash', 'clashes')}, ${left ? `${left === groups.length ? 'none' : (groups.length - left).toLocaleString()} settled` : 'all settled'}.`;
    const tooMany = chosen.length > IMPORT_MAX;
    count.textContent = tooMany
      ? `Up to ${IMPORT_MAX} can be added at once, and ${chosen.length.toLocaleString()} are ticked. Untick some, or choose a later start date.`
      : open.size ? `${plural(open.size, 'ticked event')} ${open.size === 1 ? 'overlaps' : 'overlap'} something else.` : '';
    count.hidden = !count.textContent;
    count.classList.toggle('field-error', tooMany);
    button.textContent = `Add ${plural(chosen.length, 'session')}`;
    button.disabled = !chosen.length || tooMany;
    next.hidden = !open.size;
    next.textContent = open.size === 1 ? 'Show it' : 'Show the next one';
    if (held) window.scrollBy({ top: held.getBoundingClientRect().top - top, behavior: 'instant' });
  }

  const form = h('fieldset', { class: 'import-list' });
  function add() {
    const chosen = ticked();
    app.run(button, async () => {
      form.disabled = true;
      try {
        const added = await importPast(chosen.map((e) => ({
          type: choice(e).type, day: e.day, startedAt: e.startedAt, endedAt: e.endedAt, notes: e.title.slice(0, NOTES_MAX),
        })));
        if (store.calendar === calendar) store.calendar = null;
        onAdded(); // so that the same file can be chosen again
        const already = chosen.length - added;
        const done = h('h2', { class: 'import-done', tabindex: -1 }, `Added ${plural(added, 'session')}`);
        results.replaceChildren(done,
          h('p', {}, already > 0 && `${already.toLocaleString()} ${already === 1 ? 'was' : 'were'} already in your journal. `,
            h('a', { href: '#/journal' }, 'Open the journal')));
        if (results.isConnected) done.focus();
      } finally {
        form.disabled = false;
      }
    });
  }

  const missed = earlier(calendar.series, calendar.from, at).filter((e) => !have.has(sameTime(e)));
  const period = `since ${formatDay(calendar.from, LONG)}`;
  const summary = h('div', { class: 'import-summary' },
    h('p', { role: 'status', tabindex: -1 }, events.length
      ? `${calendar.name}: ${plural(events.length, 'event')} ${period}.${events.length > fresh.length ? ` ${(events.length - fresh.length).toLocaleString()} already in your journal.` : ''}`
      : `${calendar.name} has nothing to add ${period}.${left.early && !missed.length ? ' Try an earlier start date.' : ''}`),
    missed.length > 0 && missing(missed, calendar.from, since),
    leftOut(left),
    unread.length > 0 && h('p', {}, `Couldn’t work out the dates of ${[...new Set(unread)].map((title) => called({ title })).join(', ')}, so ${unread.length === 1 ? 'it isn’t' : 'they aren’t'} listed. You can add those sessions by hand.`));
  if (!events.length) return [summary];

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
      h('p', { class: 'hint' }, 'These take place at the same time as something else. Untick any you don’t want. Events that only overlap can both be added.'),
      h('ul', { class: 'clashes' }, groups.map(clash))),
    list('Lessons, rehearsals and performances', 'Recognized from their titles. Untick any you don’t want.', rest.filter(isRecognized)),
    list('Other events', 'Tick any you want to add, and choose what they were.', rest.filter((e) => !isRecognized(e))),
  ].filter(Boolean));
  if (!fresh.length) return [summary, form];
  update();
  return [summary, h('p', { class: 'hint' }, `Times are in this device’s time zone, ${Intl.DateTimeFormat().resolvedOptions().timeZone}. Titles become notes.`),
    form, h('div', { class: 'import-save' }, count, h('div', { class: 'import-actions' }, button, next))];
}

/** Says what the start date leaves out, with a button to include it. */
function missing(missed, from, since) {
  const [{ type }] = missed;
  const what = missed.every((e) => e.type === type) ? plural(missed.length, TYPES[type].name.toLowerCase())
    : `${missed.length.toLocaleString()} lessons, rehearsals and performances`;
  const first = missed.at(-1).day;
  return h('div', { class: 'import-missed' },
    h('p', {}, `${what} from before ${formatDay(from, LONG)} ${missed.length === 1 ? 'isn’t' : 'aren’t'} listed. `,
      missed.length === 1 ? `It’s from ${formatDay(first, LONG)}.` : `The earliest is from ${formatDay(first, LONG)}.`),
    h('button', { class: 'button quiet', type: 'button', onclick: () => since(first) }, missed.length === 1 ? 'Include it' : 'Include them'));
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
