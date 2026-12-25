import { choiceList } from '../choice-list.js';
import { h } from '../dom.js';
import { plural } from '../format.js';
import { practiceMs } from '../stats.js';
import { ApiError, finished, loadSessions, moveTo, readBook, store } from '../store.js';
import { TYPES } from '../types.js';
import { sessionFilters } from './session-filters.js';
import { sessionText } from './session-text.js';

/**
 * Moves sessions that are already logged to one journal, whose id is in the address.
 * `store.moving` holds { handle, id, from, as, ticks, words, kind }, so the choices survive an
 * error and moving around the app. `from` is a journal's id, or null for all others. `as` is
 * the instrument they get, null to leave them as they are, or undefined until it's chosen.
 * `ticks` has the ids of the sessions, and `words` and `kind` are the search.
 */
export function existingView(app) {
  const address = location.hash;
  const book = store.books.find((b) => String(b.id) === address.split('/')[2]);
  const others = store.books.filter((b) => b !== book);
  if (!book || !others.length) {
    return {
      el: h('div', { class: 'page' },
        h('h1', {}, 'Add existing sessions'),
        h('p', { class: 'empty' }, book ? 'This is your only journal, so there are no others to add from. ' : 'This journal no longer exists. ',
          h('a', { href: '#/journals' }, 'See your journals'), '.')),
    };
  }

  if (store.moving?.id !== book.id) {
    store.moving = { handle: store.handle, id: book.id, from: others[0].id, as: undefined, ticks: new Set(), words: '', kind: 'any' };
  }
  const draft = store.moving;
  // Another device may have deleted the journal, or taken the instrument out.
  if (draft.from !== null && !others.some((b) => b.id === draft.from)) draft.from = others[0].id;
  if (draft.as && !book.instruments.includes(draft.as)) draft.as = undefined;

  const all = finished().filter((s) => s.bookId !== book.id);
  const inBook = (id) => (id === null ? all : all.filter((s) => s.bookId === id));
  const nameOf = (id) => others.find((b) => b.id === id)?.name ?? 'Another journal';
  const as = () => (draft.as !== undefined ? draft.as : book.instruments.length === 1 ? book.instruments[0] : null);
  const ticked = () => all.filter((s) => draft.ticks.has(s.id));

  const from = field('From', {
    rows: () => [
      { name: 'All other journals', note: plural(all.length, 'session'), value: null, current: draft.from === null },
      ...others.map(({ id, name }) => ({ name, note: plural(inBook(id).length, 'session'), value: id, current: draft.from === id })),
    ],
    onpick: (id) => { draft.from = id; draw(); },
  });
  const played = book.instruments.length > 0 && field('Instrument', {
    rows: () => [...book.instruments.map((i) => ({ name: i, value: i })), { name: 'Leave as they are', value: null }]
      .map((row) => ({ ...row, current: row.value === as() })),
    onpick: (instrument) => { draft.as = instrument; draw(); },
  });
  const filters = sessionFilters({
    words: draft.words, kind: draft.kind,
    onchange: () => { Object.assign(draft, { words: filters.search.value, kind: filters.only.value }); draw(); },
  });

  const status = h('p', { role: 'status' });
  const tickAll = h('button', {
    class: 'link', type: 'button',
    onclick: () => {
      const on = !allTicked();
      for (const { id } of shown) draft.ticks[on ? 'add' : 'delete'](id);
      update();
    },
  });
  const list = h('ul', { class: 'events' });
  const button = h('button', { class: 'button', type: 'button', onclick: move });
  const form = h('fieldset', { class: 'import-list' },
    h('div', { class: 'existing-from' }, from.el, played && played.el),
    filters.el,
    h('div', { class: 'existing-head' }, status, tickAll),
    list);

  let shown = [];
  const allTicked = () => shown.every((s) => draft.ticks.has(s.id));

  // Each row is made once, because a long list is drawn again with every letter of a search.
  const rows = new Map();
  function row(s) {
    if (rows.has(s.id)) return rows.get(s.id);
    const box = h('input', {
      type: 'checkbox',
      onchange: () => { draft.ticks[box.checked ? 'add' : 'delete'](s.id); update(); },
    });
    const text = sessionText(s, s.notes || 'No notes', practiceMs(s));
    const where = h('span', { class: 'event-when' }, nameOf(s.bookId));
    text.append(where);
    const made = { box, where, el: h('li', { class: 'event' }, h('label', { class: 'check' }, box, text), h('span', {}, TYPES[s.type].name)) };
    rows.set(s.id, made);
    return made;
  }

  /** Shows what the choices and the search leave. */
  function draw() {
    from.show(draft.from === null ? 'All other journals' : nameOf(draft.from));
    if (played) played.show(as() ?? 'Leave as they are');
    const here = inBook(draft.from);
    shown = here.filter(filters.matches);
    list.replaceChildren(...shown.map((s) => {
      const { el, where } = row(s);
      where.hidden = draft.from !== null;
      return el;
    }));
    list.hidden = !shown.length;
    const place = draft.from === null ? 'your other journals' : nameOf(draft.from);
    status.textContent = shown.length ? `${plural(shown.length, 'session')}${shown.length > 1 ? ', newest first' : ''}`
      : here.length ? `No sessions match in ${place}.` : `There are no sessions to add in ${place}.`;
    update();
  }

  /** Brings the ticks, and the words that count them, up to date. */
  function update() {
    for (const { id } of shown) rows.get(id).box.checked = draft.ticks.has(id);
    tickAll.hidden = !shown.length;
    const which = shown.length === 1 ? 'it' : `all ${shown.length.toLocaleString()}`;
    tickAll.textContent = `${allTicked() ? 'Untick' : 'Tick'} ${which}`;
    const count = ticked().length;
    button.textContent = count ? `Move ${plural(count, 'session')}` : 'Move sessions';
    button.disabled = !count;
  }

  async function move() {
    await app.run(button, async () => {
      form.disabled = true;
      try {
        const ids = ticked().map((s) => s.id);
        await moveTo(book.id, ids, as());
        if (store.moving === draft) store.moving = null;
        if (location.hash !== address) return; // they've moved on
        readBook(book.id);
        store.movedHere = ids.length;
        app.go('journal', 'moved');
      } catch (err) {
        // The instrument may have been taken out of the journal on another device.
        if (err instanceof ApiError && err.status === 400) {
          await loadSessions().catch(() => {});
          if (location.hash === address) app.render();
        }
        throw err;
      } finally {
        form.disabled = false;
      }
    });
    if (el.isConnected && document.activeElement === document.body) button.focus();
  }

  const el = h('div', { class: 'page' },
    h('h1', {}, 'Add existing sessions'),
    h('p', { class: 'intro' }, `Choose sessions from another journal to move to ${book.name}.`),
    form,
    h('div', { class: 'import-save' }, button));
  draw();
  return { el };
}

let fields = 0;

/** A choice from a list, as a field in a form. `show(words)` says what's chosen. */
function field(title, options) {
  const id = `existing-${++fields}`;
  const { button, el } = choiceList({
    ...options, title: () => title, class: 'journal-field', 'aria-labelledby': `${id}-label ${id}-value`,
  });
  return {
    el: h('div', { class: 'field' }, h('span', { class: 'field-label', id: `${id}-label` }, title), el),
    show: (words) => button.replaceChildren(h('span', { class: 'which', id: `${id}-value` }, h('b', {}, words))),
  };
}
