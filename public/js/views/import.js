import { CalendarError, overlaps, pastEvents, readCalendar, yearBefore } from '../calendar.js';
import { h } from '../dom.js';
import { day as formatDay, duration, plural, timeRange } from '../format.js';
import { localDay } from '../stats.js';
import { finished, importPast, now, store } from '../store.js';
import { TYPES } from '../types.js';
import { NOTES_MAX } from './entry-form.js';

const FILE_MAX = 50 * 1024 * 1024;
const IMPORT_MAX = 500; // the same as in server/sessions.js
const sameTime = (e) => `${e.startedAt} ${e.endedAt}`;
const called = ({ title }) => (title ? `“${title}”` : 'an event without a title');

/**
 * Adds past sessions from a calendar file. The file is read here and never sent.
 * `store.calendar` holds { handle, name, from, series, choices }, so the choices
 * survive an error and moving around the app. `choices` has { on, type } by event.
 */
export function importView(app) {
  const today = localDay(now());
  const error = h('p', { class: 'field-error', id: 'import-error', role: 'alert', hidden: true });
  const file = h('input', { type: 'file', accept: '.ics,text/calendar', 'aria-describedby': error.id, onchange: open });
  const from = h('input', {
    type: 'date', max: today, value: store.calendar?.from ?? yearBefore(today), 'aria-describedby': error.id,
    onchange: () => {
      if (!store.calendar) return;
      if (from.value) store.calendar.from = from.value;
      show();
    },
  });
  const results = h('div');
  const el = h('div', { class: 'page import' },
    h('h1', {}, 'Import from a calendar'),
    h('p', {}, 'Choose a calendar file (.ics) exported from Google Calendar, Proton Calendar or another calendar. ',
      'It’s read on this device and never uploaded. Only the sessions you choose are saved.'),
    h('div', { class: 'import-from' },
      h('label', {}, 'Calendar file', file),
      h('label', {}, 'Start date', from)),
    error, results);

  function fail(message, field) {
    error.textContent = message;
    error.hidden = !message;
    for (const input of [file, from]) input.setAttribute('aria-invalid', String(Boolean(message) && input === field));
  }

  let latest = 0; // a second file can be chosen while the first is being read
  async function open() {
    const [chosen] = file.files;
    if (!chosen) return;
    const turn = ++latest;
    store.calendar = null;
    results.replaceChildren();
    fail('');
    try {
      if (chosen.size > FILE_MAX) throw new CalendarError('That file is too large to be a calendar.');
      const series = readCalendar(await chosen.text());
      if (turn !== latest || !el.isConnected) return;
      store.calendar = { handle: store.handle, name: chosen.name, from: from.value || yearBefore(today), series, choices: new Map() };
      show();
    } catch (err) {
      if (turn !== latest) return;
      if (!(err instanceof CalendarError)) console.error(err);
      fail(err instanceof CalendarError ? err.message : 'That file couldn’t be read. Export it again, or choose another.', file);
    }
  }

  function show() {
    if (!from.value) {
      results.replaceChildren();
      return fail('Enter a start date.', from);
    }
    fail('');
    results.replaceChildren(...found(app, results, now(), () => { file.value = ''; }));
  }

  if (store.calendar) show();
  return { el };
}

/** What was found in the file: the events to choose from, and the button to add them. */
function found(app, results, at, onAdded) {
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
    const on = Boolean(e.type) && e.type !== 'practice' && !twins.get(sameTime(e)).some((t) => choices.get(t.key)?.on);
    choices.set(e.key, { on, type: e.type ?? 'practice' });
  }
  const choice = (e) => choices.get(e.key);
  const ticked = () => fresh.filter((e) => choice(e).on);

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
      onchange: () => { tick(e, box.checked); offered = e; update(); },
    });
    const type = h('select', {
      'aria-label': `Type of ${called(e)}, ${date}`,
      onchange: () => { choice(e).type = type.value; offered = e; update(); },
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
        update();
        box.focus();
      },
    });
    rows.set(e, { box, type, note, all });
    return h('li', { class: 'event' }, h('label', { class: 'check' }, box, text), type, note, all);
  }

  const count = h('p', { 'aria-live': 'polite' });
  const button = h('button', { class: 'button', type: 'button', onclick: add });

  function update() {
    const chosen = ticked();
    const clashes = overlaps(chosen, journal);
    for (const [e, { box, type, note, all }] of rows) {
      const { on, type: picked } = choice(e);
      box.checked = on;
      type.value = picked;
      const twin = twins.get(sameTime(e)).find((t) => t !== e && (on || choice(t).on));
      const clash = clashes.get(e.key);
      note.textContent = twin ? `Same time as ${called(twin)}. Only one of them can be added.`
        : !clash ? ''
          : clash.key ? `Overlaps ${called(clash)}, ${timeRange(clash.startedAt, clash.endedAt)}.`
            : `Overlaps your journal: ${TYPES[clash.type].name.toLowerCase()}, ${timeRange(clash.startedAt, clash.endedAt)}.`;
      note.hidden = !note.textContent;
      const same = titles.get(e.title);
      const differ = e === offered && same.some((o) => choice(o).on !== on || choice(o).type !== picked);
      all.hidden = !differ;
      if (differ) {
        const what = on ? `Add all ${same.length} as ${TYPES[picked].name.toLowerCase()}` : `Leave out all ${same.length}`;
        all.textContent = `${what}: ${called(e)}`;
      }
    }
    const tooMany = chosen.length > IMPORT_MAX;
    count.textContent = tooMany
      ? `Up to ${IMPORT_MAX} can be added at once, and ${chosen.length.toLocaleString()} are ticked. Untick some, or choose a later start date.`
      : clashes.size ? `${plural(clashes.size, 'ticked event')} ${clashes.size === 1 ? 'overlaps' : 'overlap'} something else. Look for the notes in the list.` : '';
    count.hidden = !count.textContent;
    count.classList.toggle('field-error', tooMany);
    button.textContent = `Add ${plural(chosen.length, 'session')}`;
    button.disabled = !chosen.length || tooMany;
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

  const period = `since ${formatDay(calendar.from, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const summary = h('div', { class: 'import-summary' },
    h('p', { role: 'status' }, events.length
      ? `${calendar.name}: ${plural(events.length, 'event')} ${period}.${events.length > fresh.length ? ` ${(events.length - fresh.length).toLocaleString()} already in your journal.` : ''}`
      : `${calendar.name} has nothing to add ${period}.${left.early ? ' Try an earlier start date.' : ''}`),
    leftOut(left),
    unread.length > 0 && h('p', {}, `Couldn’t work out the dates of ${[...new Set(unread)].map((title) => called({ title })).join(', ')}, so ${unread.length === 1 ? 'it isn’t' : 'they aren’t'} listed. You can add those sessions by hand.`));
  if (!events.length) return [summary];

  const list = (title, hint, items) => items.length > 0 && h('section', {},
    h('h2', {}, title), h('p', { class: 'hint' }, hint), h('ul', { class: 'events' }, items.map(row)));
  const known = (e) => Boolean(e.type) && e.type !== 'practice';
  form.append(...[
    list('Lessons, rehearsals and performances', 'Recognized from their titles. Untick any you don’t want.', events.filter(known)),
    list('Other events', 'Tick any you want to add, and choose what they were.', events.filter((e) => !known(e))),
  ].filter(Boolean));
  if (!fresh.length) return [summary, form];
  update();
  return [summary, h('p', { class: 'hint' }, `Times are in this device’s time zone, ${Intl.DateTimeFormat().resolvedOptions().timeZone}. Titles become notes.`),
    form, h('div', { class: 'import-save' }, count, button)];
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
