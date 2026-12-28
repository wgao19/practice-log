import { choiceList } from './choice-list.js';
import { h } from './dom.js';
import { asks, choices, describe, onOffer, sameChoice } from './recording.js';
import { ApiError, current, loadSessions, pick, record, store } from './store.js';

let fields = 0;

/** The words for a journal and instrument. A name that's too long is cut short in the styles. */
function which(choice) {
  const { name, instrument } = describe(store.books, choice);
  return h('span', { class: 'which' }, h('b', {}, name), instrument && [' ', h('i', {}, instrument)]);
}

// With one journal there's only the instrument to choose. This can change while the page is open.
const onlyInstrument = () => store.books.length === 1 && asks(store.books);

const rowsFor = (value, options) =>
  choices(store.books, options).map((row) => ({ ...row, current: row.value && sameChoice(row.value, value) }));

/** The choice as a line of text to press, for Practice and the timer. `show(value)` fills it in. */
function choiceLine({ rows, onpick }) {
  const { button, el } = choiceList({
    label: () => (onlyInstrument() ? 'Choose an instrument' : 'Choose a journal'),
    class: 'journal-pick',
    rows,
    onpick,
    foot: { text: 'Manage journals', href: '#/journals' },
  });
  function show(value) {
    el.hidden = !asks(store.books);
    const { name, instrument } = describe(store.books, value);
    const label = `${onlyInstrument() ? 'Instrument' : 'Journal'}: ${[name, instrument].filter(Boolean).join(', ')}`;
    if (button.getAttribute('aria-label') === label) return;
    button.setAttribute('aria-label', label);
    button.replaceChildren(which(value));
  }
  return { el, show };
}

/**
 * The journal and instrument of the session being timed, saved as soon as another is chosen.
 * `session()` is the session as it's stored now. Returns `el`; `show()`, to call when the
 * session may have changed; and `saved()`, which waits for a choice that's still being saved.
 */
export function timerChoice(app, session) {
  let wanted; // chosen, but not saved yet
  let saving;
  const value = () => {
    const { bookId, instrument } = wanted ?? session();
    return { bookId, instrument };
  };
  const line = choiceLine({
    rows: () => rowsFor(value(), { current: session() }),
    onpick: (picked) => {
      if (!session() || sameChoice(picked, value())) return;
      wanted = picked;
      show();
      saving ??= send(session().id).finally(() => { saving = undefined; });
    },
  });
  const show = () => { if (session()) line.show(value()); };

  async function send(id) {
    app.notify('');
    try {
      // Another may be chosen while one is on its way. The last one counts.
      while (wanted) {
        const sent = wanted;
        await record(id, sent);
        pick(sent);
        if (wanted === sent) wanted = undefined;
      }
    } catch (err) {
      wanted = undefined;
      // The journal or instrument has gone on another device. Only the line changes, so notes
      // being typed aren't lost. If the session itself is over, the page is drawn again.
      if (err instanceof ApiError && [400, 404].includes(err.status)) {
        await loadSessions().catch(() => {});
        app.notify(err.message);
        if (line.el.isConnected && (!session() || session().endedAt)) app.render();
      } else {
        await app.handle(err);
      }
    }
    show();
  }

  show();
  return { el: line.el, show, saved: async () => saving };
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
  const label = () => (onlyInstrument() ? 'Instrument' : name);
  const id = `journal-${++fields}`;
  const labelText = h('span', { class: 'field-label', id: `${id}-label` });
  const rows = () => rowsFor(value(), options);
  const onpick = (picked) => { draft.into = picked; if (!session) pick(picked); show(); onchange?.(); };
  const list = field
    ? choiceList({ title: label, class: 'journal-field', 'aria-labelledby': `${id}-label ${id}-value`, rows, onpick })
    : choiceLine({ rows, onpick });

  function show() {
    if (!field) return list.show(value());
    el.hidden = !asks(store.books);
    const words = which(value());
    words.id = `${id}-value`;
    list.button.replaceChildren(words);
    labelText.textContent = label();
  }

  const el = field ? h('div', { class: 'field' }, labelText, list.el) : list.el;
  show();
  return { el, value, send };
}
