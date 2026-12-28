import { pencil } from '../charts.js';
import { choiceList } from '../choice-list.js';
import { h } from '../dom.js';
import { day as formatDay, duration, plural, timeRange } from '../format.js';
import { placeOf, startIn } from '../recording.js';
import { localDay, monthWeeks, pausedMs, pencilScale, practiceMs, totalsByDay } from '../stats.js';
import { finished, now, readBook, readingBook, remove, store } from '../store.js';
import { TYPES } from '../types.js';
import { entryForm } from './entry-form.js';
import { sessionFilters } from './session-filters.js';

const monthName = (month) => formatDay(`${month}-01`, { month: 'long', year: 'numeric' });
const sum = (sessions) => sessions.reduce((ms, s) => ms + practiceMs(s), 0);
const totalOf = (sessions) =>
  `${duration(sum(sessions))} in ${plural(sessions.length, 'session')}`;

/** The finished sessions in the journal on show, or in all of them. */
function shown() {
  const book = readingBook();
  return book ? finished().filter((s) => s.bookId === book.id) : finished();
}

/** Where the part of the window that can be read ends: at the navigation, when that's a bar at the bottom. */
function screenBottom() {
  const nav = document.querySelector('.site-header nav');
  return getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top : window.innerHeight;
}

/**
 * One month at a time, with a calendar of it to jump around in, or a search through
 * every month. With several journals, the title chooses one or all of them.
 * `at` is the id of an entry whose month to open, in its own journal if another is on show.
 */
export function journalView(app, at) {
  const landing = finished().find((s) => `entry-${s.id}` === at);
  if (landing && readingBook()) store.reading = landing.bookId;

  let month = (landing ?? shown()[0] ?? finished()[0])?.day.slice(0, 7);
  let byYear = false;    // choosing a month instead of a day
  let searching = false;
  let drawn = {};        // what the list shows: the journal, the month, and every session when it was drawn
  let gone = null;       // the id of an entry just moved to a journal that isn't on show: a line is in its place
  let bare = false;      // that line was all there was, so what's left has to be drawn
  const body = h('div');

  const { el: filters, search, matches, clear } = sessionFilters({ onchange: () => { gone = null; draw(); } });
  const toggle = h('button', {
    class: 'button quiet', type: 'button', 'aria-expanded': 'false',
    onclick: () => {
      find(!searching);
      draw();
      if (searching) search.focus();
    },
  }, 'Search');

  function find(open) {
    searching = open;
    clear();
    toggle.textContent = open ? 'Close search' : 'Search';
    toggle.setAttribute('aria-expanded', String(open));
  }

  const choice = store.books.length > 1 && choiceList({
    label: () => 'Choose a journal',
    class: 'journal-pick',
    rows: () => [
      { name: 'All journals', note: timeOf(finished()), value: null, current: !readingBook() },
      ...store.books.map(({ id, name }) =>
        ({ name, note: timeOf(finished().filter((s) => s.bookId === id)), value: id, current: readingBook()?.id === id })),
    ],
    onpick: (id) => { readBook(id); draw(); },
    foot: { text: 'Manage journals', href: '#/journals' },
  });
  const moved = h('p', { class: 'moved', id: 'moved', role: 'status', tabindex: -1 },
    store.movedHere > 0 && `Moved ${plural(store.movedHere, 'session')} here.`);
  store.movedHere = 0;

  /** The time in these sessions, out of what the page covers: a month, a year or what a search finds. */
  const timeOf = (sessions) => (sessions.length
    ? duration(sum(sessions.filter(searching ? matches : (s) => s.day.startsWith(period())))) : 'Empty');
  const period = () => (byYear ? month.slice(0, 4) : month);

  // These stay in place while the month changes, so they keep the focus.
  const title = h('button', { class: 'month-title', type: 'button', onclick: () => { byYear = !byYear; draw(); } });
  const turn = (step, to) => h('button', { class: `calendar-turn ${to}`, type: 'button', onclick: () => { month = next(step); draw(); } });
  const back = turn(-1, 'is-back');
  const on = turn(1, 'is-on');
  const total = h('p', { class: 'month-total', role: 'status' });
  const calendar = h('div', { class: 'month-calendar' });
  const list = h('div', { class: 'month-days' });
  const earlier = h('button', {
    class: 'button quiet month-earlier', type: 'button',
    onclick: () => {
      month = next(-1);
      draw();
      title.focus({ preventScroll: true });
      browse.scrollIntoView();
    },
  });
  const browse = h('div', {},
    h('div', { class: 'month-head' }, h('h2', {}, title), h('div', { class: 'month-turns' }, back, on), total),
    h('div', { class: 'month-body' }, calendar, list));

  /** The nearest month before or after this one with something in it; `by` a year, the nearest in another year. */
  function next(step, by = byYear ? 'year' : 'month') {
    const all = [...new Set(shown().map((s) => s.day.slice(0, 7)))].sort();
    const size = by === 'year' ? 4 : 7;
    return step < 0 ? all.findLast((m) => m.slice(0, size) < month.slice(0, size)) : all.find((m) => m.slice(0, size) > month.slice(0, size));
  }

  function draw() {
    const book = readingBook();
    if (choice) {
      const name = book?.name ?? 'All journals';
      choice.button.replaceChildren(h('b', {}, name));
      choice.button.setAttribute('aria-label', `Journal: ${name}`);
    }
    const none = !shown().length;
    // The line about the only entry stays where it is, and so does what's around it.
    toggle.hidden = none && !(gone && searching);
    filters.hidden = toggle.hidden || !searching;
    if (none && !gone) {
      body.replaceChildren(...(book ? nothingIn(book) : [empty()]));
    } else if (!searching) {
      drawMonth();
      // Putting it back when it's already there would lose the focus.
      if (browse.parentNode !== body) body.replaceChildren(browse);
    } else {
      body.replaceChildren(...found());
    }
  }

  /** After an entry is saved or deleted: its form is gone, so the focus needs somewhere to go. */
  function changed(id) {
    if (!body.isConnected) return; // they've moved on
    const session = finished().find((s) => s.id === id);
    const left = session && !shown().includes(session);
    // Another month, journal or search may have been opened while it was saving.
    const inPlace = left && !byYear && body.querySelector(`#entry-${id}`);
    gone = inPlace ? id : null;
    moved.replaceChildren(...(left && !inPlace ? whereTo(session) : []));
    draw();
    const other = [searching ? toggle : title, choice?.button].find((el) => el?.checkVisibility());
    const el = document.getElementById(`entry-${id}`) ?? other;
    el?.focus({ preventScroll: true });
    if (!gone) return;
    // The form was taller, so its place can be above the screen.
    const { top, bottom } = el.getBoundingClientRect();
    if (top < 0 || bottom > screenBottom()) el.scrollIntoView();
  }

  /** Where an entry went, with a link. */
  function whereTo(session) {
    const { name } = store.books.find((b) => b.id === session.bookId) ?? { name: 'another journal' };
    return [`Moved to ${name}. `, h('button', { class: 'link', type: 'button', onclick: () => open(session) }, 'See it there')];
  }

  /** The same, in its place. The focus goes to it, so it isn't a status too: that would say it twice. */
  const movedLine = (session) => h('p', { class: 'entry-moved', id: `entry-${session.id}`, tabindex: -1 }, whereTo(session));

  /**
   * Takes that line away at a press on something else, before the press does its work. What
   * was pressed stays where it is on the screen. Nothing is drawn again, so an open form stays.
   */
  function dropLine({ target }) {
    const line = gone && document.getElementById(`entry-${gone}`);
    if (!line || line.contains(target)) return;
    gone = null;
    const before = target.getBoundingClientRect().top;
    const day = line.closest('.day');
    const inSearch = day.closest('.month');
    line.remove();
    if (!day.querySelector('.entry')) day.remove();
    if (!inSearch?.querySelector('.day')) inSearch?.remove();
    bare = !body.querySelector('.entry');
    if (target.isConnected) window.scrollBy(0, target.getBoundingClientRect().top - before);
  }

  /** Shows an entry in its own journal. */
  function open({ id, bookId, day }) {
    gone = null;
    moved.replaceChildren();
    readBook(bookId);
    month = day.slice(0, 7);
    byYear = false;
    find(false);
    draw();
    const el = document.getElementById(`entry-${id}`);
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }

  function drawMonth() {
    const inMonth = (m) => shown().filter((s) => s.day.startsWith(m));
    if (!inMonth(month).length && !gone) month = next(-1, 'month') ?? next(1, 'month'); // nothing in it, or not any more
    title.textContent = byYear ? month.slice(0, 4) : monthName(month);
    title.setAttribute('aria-label', byYear ? `${title.textContent}, back to days` : `${title.textContent}, choose a month`);
    title.setAttribute('aria-expanded', String(byYear));
    total.textContent = totalOf(inMonth(period()));
    for (const [button, step, words] of [[back, -1, 'Previous'], [on, 1, 'Next']]) {
      const had = document.activeElement === button;
      button.setAttribute('aria-label', `${words} ${byYear ? 'year' : 'month'}`);
      button.disabled = !next(step);
      if (had && button.disabled) title.focus();
    }
    calendar.replaceChildren(byYear ? yearOf(inMonth) : daysOf(month));
    drawList(listed((s) => s.day.startsWith(month)));
    earlier.hidden = byYear || !next(-1);
    if (!earlier.hidden) earlier.textContent = `Go to ${monthName(next(-1))}`;
  }

  /** The sessions on show that are `wanted`, and the one just moved away, for the line in its place. */
  function listed(wanted) {
    const here = new Set(shown());
    return finished().filter((s) => s.id === gone || (here.has(s) && wanted(s)));
  }

  /** The month's entries. Left alone when nothing in them changed, so one being edited stays open. */
  function drawList(sessions) {
    const all = finished();
    const book = readingBook()?.id;
    if (drawn.book === book && drawn.month === month && drawn.all.length === all.length && all.every((s, i) => s === drawn.all[i])) return;
    drawn = { book, month, all };
    list.replaceChildren(...days(sessions), earlier);
  }

  /** The month as a calendar, with a pencil as long as each day's time. */
  function daysOf(month) {
    const totals = totalsByDay(shown());
    const played = new Set(shown().map((s) => s.day));
    const longest = pencilScale([...totalsByDay(finished()).values()]); // one scale, whichever journal is on show
    const today = localDay(now());
    const weeks = monthWeeks(`${month}-01`).filter((week) => week.some(Boolean));
    const full = weeks.find((week) => week.every(Boolean));
    return h('table', {},
      h('thead', {}, h('tr', {}, full.map((day) => h('th', { scope: 'col', abbr: formatDay(day, { weekday: 'long' }) }, formatDay(day, { weekday: 'short' }))))),
      h('tbody', {}, weeks.map((week) => h('tr', {}, week.map((day) => {
        if (!day) return h('td');
        const number = String(Number(day.slice(8)));
        const current = day === today && 'date';
        if (!played.has(day)) return h('td', {}, h('span', { class: 'month-day', 'aria-current': current }, number));
        const ms = totals.get(day);
        return h('td', {}, h('button', {
          class: 'month-day', type: 'button', 'aria-current': current,
          'aria-label': `${formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' })}, ${duration(ms)}`,
          onclick: () => {
            const el = document.getElementById(`day-${day}`);
            el.scrollIntoView();
            el.focus({ preventScroll: true });
          },
        }, number, pencil(ms, 0, longest)));
      })))));
  }

  function yearOf(inMonth) {
    return h('div', { class: 'month-year' }, Array.from({ length: 12 }, (_, i) => {
      const m = `${month.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`;
      const sessions = inMonth(m);
      const ms = sum(sessions);
      return h('button', {
        type: 'button', disabled: !sessions.length, 'aria-pressed': String(m === month),
        onclick: () => { month = m; byYear = false; draw(); title.focus(); },
      }, formatDay(`${m}-01`, { month: 'short' }), h('span', {}, sessions.length ? duration(Math.max(ms, 0)) : '–'));
    }));
  }

  function found() {
    const sessions = shown().filter(matches);
    return [
      h('p', { class: 'empty', role: 'status' }, sessions.length ? totalOf(sessions) : 'No sessions match.'),
      ...[...Map.groupBy(listed(matches), (s) => s.day.slice(0, 7))].sort(([a], [b]) => (a < b ? 1 : -1))
        .map(([m, inMonth]) => h('section', { class: 'month' }, h('h2', {}, monthName(m)), days(inMonth))),
    ];
  }

  function days(sessions) {
    // Every pencil shares one scale, whatever is shown.
    const full = pencilScale(finished().map((s) => practiceMs(s) + offMs(s)));
    return [...Map.groupBy(sessions, (s) => s.day)].sort(([a], [b]) => (a < b ? 1 : -1)).map(([date, entries]) =>
      h('div', { class: 'day', id: `day-${date}`, tabindex: -1 },
        h('h3', { class: 'day-date' },
          h('span', { class: 'day-number' }, String(Number(date.slice(8)))),
          h('span', {}, formatDay(date, { weekday: 'long' }))),
        h('div', { class: 'day-entries' }, entries.map((s) => (s.id === gone ? movedLine(s) : entry(app, s, full, changed))))));
  }

  draw();
  const el = h('div', {
    class: 'page wide journal',
    // What was moved is said until the next press.
    onclick: ({ target }) => {
      if (!moved.contains(target)) moved.replaceChildren();
      // Only now, so that an arrow starts from the month it was pressed in.
      if (bare) { bare = false; draw(); }
    },
  },
  h('div', { class: 'section-head' }, h('h1', {}, choice ? choice.button : 'History'), toggle),
  filters, moved, body,
  choice && choice.el); // only the list: the button is in the title
  el.addEventListener('click', dropLine, { capture: true });
  return { el };
}

/** A journal with no entries, and the ways to add one to it. */
function nothingIn(book) {
  const link = (props, text) => h('a', { ...props, onclick: () => { store.startOn = startIn(book, store.sessions); } }, text);
  return [
    h('p', {}, 'Nothing here yet. Start practicing in this journal, or add sessions you’ve already played.'),
    h('div', { class: 'actions ways-on' },
      link({ class: 'button', href: '#/practice' }, 'Go to Practice'),
      link({ class: 'link', href: '#/add' }, 'Add a past session'),
      h('a', { class: 'link', href: `#/existing/${book.id}` }, 'Add existing sessions')),
  ];
}

const empty = () => h('p', { class: 'empty' }, store.books.length > 1 ? 'Your journals are empty. ' : 'Your journal is empty. ', h('a', { href: '#/practice' }, 'Start a session'),
  ' and it will appear here, or ', h('a', { href: '#/add' }, 'add a past one'), '.');

const offMs = (s) => pausedMs(s) + s.breakMs;

function entry(app, session, full, redraw) {
  const el = h('article', { class: 'entry', id: `entry-${session.id}`, tabindex: -1 });
  const off = offMs(session);
  const time = timeRange(session.startedAt, session.endedAt);

  function read() {
    const { name, instrument } = placeOf(store.books, session, Boolean(readingBook()));
    el.replaceChildren(...[
      (name || instrument) && h('p', { class: 'entry-journal' }, name ?? instrument, name && instrument && [' ', h('i', {}, instrument)]),
      h('p', { class: 'entry-meta' },
        session.type !== 'practice' && h('span', { class: 'entry-type' }, TYPES[session.type].name),
        h('strong', {}, duration(practiceMs(session))),
        h('span', {}, time),
        off >= 60_000 && h('span', { class: 'entry-off' }, `${duration(off)} of breaks`)),
      h('div', { class: 'entry-line' },
        pencil(practiceMs(session), off, full),
        h('button', { class: 'link', type: 'button', 'aria-label': `Edit ${time}`, onclick: edit }, 'Edit')),
      session.notes && h('p', { class: 'entry-notes' }, session.notes),
    ].filter(Boolean));
  }

  function edit() {
    const removeButton = h('button', {
      class: 'link', type: 'button',
      onclick: () => {
        if (!confirm('Delete this entry? Its time and notes can’t be recovered.')) return;
        app.run(removeButton, async () => { await remove(session.id); redraw(session.id); });
      },
    }, 'Delete entry');
    const form = entryForm(app, session, {
      saveLabel: 'Save changes',
      actions: [h('button', { class: 'link', type: 'button', onclick: () => { read(); el.querySelector('.link').focus(); } }, 'Cancel'), removeButton],
      onSaved: () => redraw(session.id),
    });
    el.replaceChildren(form);
    form.querySelector('textarea').focus();
  }

  read();
  return el;
}
