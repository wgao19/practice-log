import { pencil } from '../charts.js';
import { h } from '../dom.js';
import { day as formatDay, duration, plural, timeRange } from '../format.js';
import { localDay, monthWeeks, pausedMs, pencilScale, practiceMs, totalsByDay } from '../stats.js';
import { finished, now, remove } from '../store.js';
import { TYPES } from '../types.js';
import { entryForm } from './entry-form.js';

const monthName = (month) => formatDay(`${month}-01`, { month: 'long', year: 'numeric' });
const totalOf = (sessions) =>
  `${duration(sessions.reduce((sum, s) => sum + practiceMs(s), 0))} in ${plural(sessions.length, 'session')}`;

// What a search can be narrowed to, besides one type.
const ANY = { any: 'All sessions', notes: 'With notes' };

/**
 * One month at a time, with a calendar of it to jump around in, or a search through
 * everything. `at` is the id of an entry whose month to open.
 */
export function journalView(app, at) {
  if (!finished().length) return { el: h('div', { class: 'page' }, h('h1', {}, 'Journal'), empty()) };

  let month = (finished().find((s) => `entry-${s.id}` === at) ?? finished()[0]).day.slice(0, 7);
  let byYear = false; // choosing a month instead of a day
  let drawn = {};     // what the list shows: the month, and every session when it was drawn
  const body = h('div');

  const search = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', oninput: draw });
  const only = h('select', { 'aria-label': 'Show', onchange: draw },
    Object.entries(ANY).map(([value, name]) => h('option', { value }, name)),
    Object.entries(TYPES).map(([value, { name }]) => h('option', { value }, name)));
  const filters = h('div', { class: 'filters', hidden: true }, search, only);
  const toggle = h('button', {
    class: 'button quiet', type: 'button', 'aria-expanded': 'false',
    onclick: () => {
      filters.hidden = !filters.hidden;
      search.value = '';
      only.value = 'any';
      toggle.textContent = filters.hidden ? 'Search' : 'Close search';
      toggle.setAttribute('aria-expanded', String(!filters.hidden));
      draw();
      if (!filters.hidden) search.focus();
    },
  }, 'Search');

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
    const all = [...new Set(finished().map((s) => s.day.slice(0, 7)))].sort();
    const size = by === 'year' ? 4 : 7;
    return step < 0 ? all.findLast((m) => m.slice(0, size) < month.slice(0, size)) : all.find((m) => m.slice(0, size) > month.slice(0, size));
  }

  function draw() {
    if (!finished().length) {
      toggle.hidden = filters.hidden = true;
      body.replaceChildren(empty());
    } else if (filters.hidden) {
      drawMonth();
      // Putting it back when it's already there would lose the focus.
      if (browse.parentNode !== body) body.replaceChildren(browse);
    } else {
      body.replaceChildren(...found());
    }
  }

  /** After an entry is saved or deleted: its form is gone, so the focus needs somewhere to go. */
  function changed(id) {
    draw();
    const el = document.getElementById(`entry-${id}`) ?? (filters.hidden ? title : toggle);
    el.focus({ preventScroll: true });
  }

  function drawMonth() {
    const inMonth = (m) => finished().filter((s) => s.day.startsWith(m));
    if (!inMonth(month).length) month = next(-1, 'month') ?? next(1, 'month'); // its last entry was deleted
    const shown = inMonth(byYear ? month.slice(0, 4) : month);
    title.textContent = byYear ? month.slice(0, 4) : monthName(month);
    title.setAttribute('aria-label', byYear ? `${title.textContent}, back to days` : `${title.textContent}, choose a month`);
    title.setAttribute('aria-expanded', String(byYear));
    total.textContent = totalOf(shown);
    for (const [button, step, words] of [[back, -1, 'Previous'], [on, 1, 'Next']]) {
      const had = document.activeElement === button;
      button.setAttribute('aria-label', `${words} ${byYear ? 'year' : 'month'}`);
      button.disabled = !next(step);
      if (had && button.disabled) title.focus();
    }
    calendar.replaceChildren(byYear ? yearOf(inMonth) : daysOf(month));
    drawList(inMonth(month));
    earlier.hidden = byYear || !next(-1);
    if (!earlier.hidden) earlier.textContent = `Go to ${monthName(next(-1))}`;
  }

  /** The month's entries. Left alone when nothing in them changed, so one being edited stays open. */
  function drawList(sessions) {
    const all = finished();
    if (drawn.month === month && drawn.all.length === all.length && all.every((s, i) => s === drawn.all[i])) return;
    drawn = { month, all };
    list.replaceChildren(...days(sessions), earlier);
  }

  /** The month as a calendar, with a pencil as long as each day's time. */
  function daysOf(shown) {
    const totals = totalsByDay(finished());
    const played = new Set(finished().map((s) => s.day));
    const longest = pencilScale([...totals.values()]);
    const today = localDay(now());
    const weeks = monthWeeks(`${shown}-01`).filter((week) => week.some(Boolean));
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
      const ms = sessions.reduce((sum, s) => sum + practiceMs(s), 0);
      return h('button', {
        type: 'button', disabled: !sessions.length, 'aria-pressed': String(m === month),
        onclick: () => { month = m; byYear = false; draw(); title.focus(); },
      }, formatDay(`${m}-01`, { month: 'short' }), h('span', {}, sessions.length ? duration(Math.max(ms, 0)) : '–'));
    }));
  }

  function found() {
    const words = search.value.trim().toLowerCase();
    const sessions = finished().filter((s) => s.notes.toLowerCase().includes(words)
      && (only.value === 'any' || (only.value === 'notes' ? s.notes : s.type === only.value)));
    if (!sessions.length) return [h('p', { class: 'empty', role: 'status' }, 'No sessions match.')];
    return [
      h('p', { class: 'empty', role: 'status' }, totalOf(sessions)),
      ...[...Map.groupBy(sessions, (s) => s.day.slice(0, 7))].sort(([a], [b]) => (a < b ? 1 : -1))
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
        h('div', { class: 'day-entries' }, entries.map((s) => entry(app, s, full, changed)))));
  }

  draw();
  return { el: h('div', { class: 'page wide journal' }, h('div', { class: 'section-head' }, h('h1', {}, 'Journal'), toggle), filters, body) };
}

const empty = () => h('p', { class: 'empty' }, 'Your journal is empty. ', h('a', { href: '#/practice' }, 'Start a session'),
  ' and it will appear here, or ', h('a', { href: '#/add' }, 'add a past one'), '.');

const offMs = (s) => pausedMs(s) + s.breakMs;

function entry(app, session, full, redraw) {
  const el = h('article', { class: 'entry', id: `entry-${session.id}`, tabindex: -1 });
  const off = offMs(session);
  const time = timeRange(session.startedAt, session.endedAt);

  function read() {
    el.replaceChildren(...[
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
