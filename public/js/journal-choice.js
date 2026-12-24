import { choiceList } from './choice-list.js';
import { h } from './dom.js';
import { asks, choices, describe, lastUsed, onOffer, sameChoice } from './recording.js';
import { ApiError, loadSessions, store } from './store.js';

let fields = 0;

/** The words for a journal and instrument. A name that's too long is cut short in the styles. */
export function which(choice) {
  const { name, instrument } = describe(store.books, choice);
  return h('span', { class: 'which' }, h('b', {}, name), instrument && [' ', h('i', {}, instrument)]);
}

/**
 * The choice of a journal and instrument, made with one press. `draft.into` holds what was
 * picked, if anything was; until then it's what `session` has, or else the last ones used.
 * `field` makes it a field in a form. Returns `el`, null when there's nothing to ask;
 * `value()`; and `send(request)`, for a request that has the choice in it.
 */
export function journalChoice(app, { draft, session, field = false }) {
  const options = { none: field, current: session };
  const value = () => {
    if (draft.into && onOffer(store.books, draft.into, options)) return draft.into;
    return session ? { bookId: session.bookId, instrument: session.instrument } : lastUsed(store.books, store.sessions);
  };

  /**
   * If the journal or instrument has gone on another device, this moves to one that's there
   * and says so. Nothing else on the page changes, so what's typed isn't lost. If nothing
   * was asked, there's nothing to say, and it's sent again with what's there now.
   */
  async function send(request) {
    const sent = value();
    try {
      return await request(sent);
    } catch (err) {
      if (!(err instanceof ApiError) || ![400, 404].includes(err.status)) throw err;
      await loadSessions();
      const lost = session && !store.sessions.some((s) => s.id === session.id);
      if (lost || onOffer(store.books, sent, options)) throw err; // it was about something else
      draft.into = undefined;
      if (!list) return request(value());
      show();
      throw new ApiError(400, err.message); // any other status would draw the page again
    }
  }

  let list; // stays empty when there's nothing to ask
  if (!asks(store.books)) return { el: null, value, send };

  // These can change while the page is open: see send().
  const label = () => (store.books.length === 1 && asks(store.books) ? 'Instrument' : 'Journal');
  const heading = () => (field || label() === 'Instrument' ? label() : 'Record in');
  const id = `journal-${++fields}`;
  const labelText = h('span', { class: 'field-label', id: `${id}-label` });
  list = choiceList({
    title: heading,
    class: field ? 'journal-field' : 'journal-pick',
    'aria-labelledby': field && `${id}-label ${id}-value`,
    rows: () => choices(store.books, options).map((row) => ({ ...row, current: row.value && sameChoice(row.value, value()) })),
    onpick: (picked) => { draft.into = picked; show(); },
    foot: !field && { text: 'Edit journals', href: '#/journals' },
  });

  function show() {
    const words = which(value());
    words.id = `${id}-value`;
    list.button.replaceChildren(words);
    labelText.textContent = label();
    if (field) return;
    const { name, instrument } = describe(store.books, value());
    list.button.setAttribute('aria-label', `${heading()}: ${[name, instrument].filter(Boolean).join(', ')}`);
  }

  show();
  const el = field ? h('div', { class: 'field' }, labelText, list.el) : list.el;
  return { el, value, send };
}
