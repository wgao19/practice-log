import { choiceList } from './choice-list.js';
import { h } from './dom.js';
import { asks, choices, describe, onOffer, sameChoice } from './recording.js';
import { ApiError, current, loadSessions, pick, store } from './store.js';

let fields = 0;

/** The words for a journal and instrument. A name that's too long is cut short in the styles. */
export function which(choice) {
  const { name, instrument } = describe(store.books, choice);
  return h('span', { class: 'which' }, h('b', {}, name), instrument && [' ', h('i', {}, instrument)]);
}

/**
 * The choice of a journal and instrument, made with one press. `draft.into` holds what was
 * picked, if anything was; until then it's what `session` has, or else the last ones used.
 * A choice for a new session is remembered for the other pages.
 * `field` makes it a field in a form, and `label` is what to call it there when there are
 * several journals. `onchange` is called when the choice changes. Returns `el`, hidden when
 * there's nothing to ask; `value()`; and `send(request)`, for a request that has the choice in it.
 */
export function journalChoice(app, { draft, session, field = false, label: name = 'Journal', onchange }) {
  const options = { none: field, current: session };
  const value = () => {
    if (draft.into && onOffer(store.books, draft.into, options)) return draft.into;
    return session ? { bookId: session.bookId, instrument: session.instrument } : current();
  };
  // A form left half filled in keeps its journal, whatever is chosen elsewhere meanwhile.
  if (field && !session) draft.into = value();

  /**
   * If the journal or instrument has gone on another device, this moves to one that's there
   * and says so. Nothing else on the page changes, so what's typed isn't lost. If nothing
   * was asked and there's still nothing to ask, it's sent again with what's there now.
   */
  async function send(request) {
    const sent = value();
    try {
      return await request(sent);
    } catch (err) {
      if (!(err instanceof ApiError) || ![400, 404].includes(err.status)) throw err;
      await loadSessions();
      const lost = session && !store.sessions.some((s) => s.id === session.id);
      // It was about something else. An only journal without instruments is never on offer.
      if (lost || onOffer(store.books, sent, options) || sameChoice(sent, value())) {
        if (!session && onOffer(store.books, sent, options)) draft.into = sent; // still what the field says
        throw err;
      }
      draft.into = undefined;
      const asked = !el.hidden;
      show();
      if (!asked && el.hidden) return request(value());
      onchange?.();
      err.status = 400; // any other would draw the page again
      throw err;
    }
  }

  // These can change while the page is open: see send().
  const label = () => (store.books.length === 1 && asks(store.books) ? 'Instrument' : name);
  const id = `journal-${++fields}`;
  const labelText = h('span', { class: 'field-label', id: `${id}-label` });
  const list = choiceList({
    ...(field ? { title: label } : { label: () => (label() === 'Instrument' ? 'Choose an instrument' : 'Choose a journal') }),
    class: field ? 'journal-field' : 'journal-pick',
    'aria-labelledby': field && `${id}-label ${id}-value`,
    rows: () => choices(store.books, options).map((row) => ({ ...row, current: row.value && sameChoice(row.value, value()) })),
    onpick: (picked) => { draft.into = picked; if (!session) pick(picked); show(); onchange?.(); },
    foot: !field && { text: 'Manage journals', href: '#/journals' },
  });

  function show() {
    el.hidden = !asks(store.books);
    const words = which(value());
    words.id = `${id}-value`;
    list.button.replaceChildren(words);
    labelText.textContent = label();
    if (field) return;
    const { name, instrument } = describe(store.books, value());
    list.button.setAttribute('aria-label', `${label()}: ${[name, instrument].filter(Boolean).join(', ')}`);
  }

  const el = field ? h('div', { class: 'field' }, labelText, list.el) : list.el;
  show();
  return { el, value, send };
}
