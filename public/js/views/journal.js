import { pencil } from '../charts.js';
import { h } from '../dom.js';
import { day as formatDay, duration, timeRange } from '../format.js';
import { pausedMs, practiceMs } from '../stats.js';
import { finished, remove, store } from '../store.js';
import { TYPES } from '../types.js';
import { entryForm } from './entry-form.js';
import { newPast, pastForm } from './past-form.js';

export function journalView(app) {
  const list = h('div');
  const search = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', oninput: draw });
  const onlyNotes = h('input', { type: 'checkbox', onchange: draw });

  function draw() {
    const words = search.value.trim().toLowerCase();
    const sessions = finished().filter((s) =>
      (!onlyNotes.checked || s.notes) && s.notes.toLowerCase().includes(words));

    if (!sessions.length) {
      list.replaceChildren(h('p', { class: 'empty' }, finished().length
        ? 'No entries match.'
        : ['Your journal is empty. ', h('a', { href: '#/practice' }, 'Start a session'), ' and it will appear here, or add a past one.']));
      return;
    }
    // Every pencil shares one scale: the longest session, or two hours.
    const full = Math.max(120 * 60_000, ...finished().map((s) => practiceMs(s) + offMs(s)));
    const days = Map.groupBy(sessions, (s) => s.day);
    const months = Map.groupBy([...days.keys()].sort().reverse(), (d) => d.slice(0, 7));
    list.replaceChildren(...[...months].map(([month, dates]) => h('section', { class: 'month' },
      h('h2', {}, formatDay(`${month}-01`, { month: 'long', year: 'numeric' })),
      dates.map((date) => h('div', { class: 'day' },
        h('h3', { class: 'day-date' },
          h('span', { class: 'day-number' }, String(Number(date.slice(8)))),
          h('span', {}, formatDay(date, { weekday: 'long' }))),
        h('div', { class: 'day-entries' }, days.get(date).map((s) => entry(app, s, full, draw))))))));
  }

  // The form for a past session opens between the heading and the entries.
  const adding = h('div', {}, store.past && openForm());
  const addButton = h('button', {
    class: 'button quiet', type: 'button', hidden: Boolean(store.past),
    onclick: () => {
      store.past = newPast();
      addButton.hidden = true;
      const form = openForm();
      adding.replaceChildren(form);
      form.querySelector('h2').focus();
    },
  }, 'Add a past session');

  function openForm() {
    return pastForm(app, {
      onCancel: () => {
        store.past = null;
        adding.replaceChildren();
        addButton.hidden = false;
        addButton.focus();
      },
      onSaved: ({ id }) => {
        store.past = null;
        if (location.hash !== '#/journal') return; // moved on while it was saving
        app.render();
        const added = document.getElementById(`entry-${id}`);
        added.scrollIntoView({ block: 'center' });
        added.focus({ preventScroll: true });
      },
    });
  }

  draw();
  return {
    el: h('div', { class: 'page' },
      h('div', { class: 'section-head' }, h('h1', {}, 'Journal'), addButton),
      adding,
      finished().length > 0 && h('div', { class: 'filters' }, search,
        h('label', { class: 'check' }, onlyNotes, 'Only entries with notes')),
      list),
  };
}

const offMs = (s) => pausedMs(s) + s.breakMs;

function entry(app, session, full, redraw) {
  const el = h('article', { class: 'entry', id: `entry-${session.id}`, tabindex: -1 });
  const off = offMs(session);

  function read() {
    const removeButton = h('button', {
      class: 'link', type: 'button',
      onclick: () => {
        if (!confirm('Delete this entry? Its time and notes can’t be recovered.')) return;
        app.run(removeButton, async () => { await remove(session.id); redraw(); });
      },
    }, 'Delete');
    el.replaceChildren(...[
      h('p', { class: 'entry-meta' },
        session.type !== 'practice' && h('span', { class: 'entry-type' }, TYPES[session.type].name),
        h('strong', {}, duration(practiceMs(session))),
        h('span', {}, timeRange(session.startedAt, session.endedAt)),
        off >= 60_000 && h('span', { class: 'entry-off' }, `${duration(off)} of breaks`)),
      pencil(practiceMs(session), off, full),
      session.notes && h('p', { class: 'entry-notes' }, session.notes),
      h('div', { class: 'entry-actions' },
        h('button', { class: 'link', type: 'button', onclick: edit }, 'Edit'),
        removeButton),
    ].filter(Boolean));
  }

  function edit() {
    const form = entryForm(app, session, {
      saveLabel: 'Save changes',
      actions: h('button', { class: 'link', type: 'button', onclick: read }, 'Cancel'),
      onSaved: redraw,
    });
    el.replaceChildren(form);
    form.querySelector('textarea').focus();
  }

  read();
  return el;
}
