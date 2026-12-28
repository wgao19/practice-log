import { h } from '../dom.js';
import { plural } from '../format.js';
import { FAMILIES, OFFERED, findInstrument, inSentence, tidyName } from '../instruments.js';
import { addBook, removeBook, store, updateBook } from '../store.js';

/**
 * What the form starts with. `id` is null for a new journal. `ticked` is in the order
 * chosen, and `typed` has every instrument that isn't offered, ticked or not. `older` is
 * whether to mark the sessions that have no instrument with the only one ticked. `saving`
 * is true while a save is on its way, and `form` is the form on the page.
 */
export function newDraft({ id, name, instruments }) {
  const ticked = instruments.map((i) => findInstrument(OFFERED, i) ?? i);
  return {
    handle: store.handle, id, name, other: '', ticked, typed: ticked.filter((i) => !OFFERED.includes(i)), older: false,
    saved: { name, instruments: [...ticked] }, // a copy, because ticking changes `ticked`
  };
}

/** What differs from the saved journal, as the fields to send. */
export function changes({ name, ticked, saved, older }) {
  const same = ticked.length === saved.instruments.length && ticked.every((i) => saved.instruments.includes(i));
  return { ...(tidyName(name) !== saved.name && { name: tidyName(name) }), ...((!same || older) && { instruments: ticked }), ...(older && { markOlder: true }) };
}

export const newBookView = (app) => formView(app, { id: null, name: '', instruments: [] });

export function editBookView(app) {
  const id = location.hash.split('/')[2];
  const book = store.books.find((b) => String(b.id) === id);
  if (book) return formView(app, book);
  return {
    el: h('div', { class: 'page' },
      h('h1', {}, 'Edit journal'),
      h('p', { class: 'empty' }, 'This journal no longer exists. ', h('a', { href: '#/journals' }, 'See your journals'), '.')),
  };
}

function formView(app, book) {
  const draft = store.bookForms.get(book.id) ?? newDraft(book);
  store.bookForms.set(book.id, draft);
  return {
    el: h('div', { class: 'page' },
      h('h1', { id: 'book-title' }, book.id === null ? 'New journal' : 'Edit journal'),
      bookForm(app, draft),
      book.id !== null && store.books.length > 1 && h('div', { class: 'danger-zone' },
        h('a', { class: 'link', href: `#/existing/${book.id}` }, 'Add existing sessions')),
      book.id !== null && deleting(app, book)),
    leave() {
      // Keep what's typed, but not an untouched form: the journal may change elsewhere.
      if (!draft.other && !Object.keys(changes(draft)).length) forget(draft);
    },
  };
}

const forget = (draft) => { if (store.bookForms.get(draft.id) === draft) store.bookForms.delete(draft.id); };

function bookForm(app, draft) {
  const error = h('p', { class: 'field-error', id: 'name-error', 'aria-live': 'polite' });
  const name = h('input', {
    id: 'name', maxlength: 60, autocomplete: 'off', value: draft.name,
    oninput: () => { draft.name = name.value; if (error.textContent) checkName(); },
  });
  const typed = h('div', { class: 'chips' });
  const status = h('p', { class: 'hint', role: 'status' });
  const other = h('input', {
    'aria-label': 'Another instrument', placeholder: 'Type an instrument', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done', value: draft.other,
    oninput: () => { draft.other = other.value; },
    onkeydown: (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault(); // it adds the instrument, and doesn't save the form
      addOther();
    },
  });
  const button = h('button', { class: 'button' }, draft.id === null ? 'Create journal' : 'Save changes');
  const boxes = new Map();

  function chip(instrument) {
    const box = h('input', {
      type: 'checkbox', name: 'instrument', value: instrument, checked: draft.ticked.includes(instrument),
      onchange: () => {
        draft.ticked = draft.ticked.filter((i) => i !== instrument);
        if (box.checked) draft.ticked.push(instrument);
        offerOlder();
      },
    });
    boxes.set(instrument, box);
    return h('label', {}, box, instrument);
  }

  /** Ticks what's typed under "Other", adding it first if it isn't there yet. */
  function addOther() {
    const wanted = tidyName(other.value);
    other.value = draft.other = '';
    if (!wanted) return;
    const known = findInstrument([...OFFERED, ...draft.typed], wanted);
    if (!known) {
      draft.typed.push(wanted);
      typed.append(chip(wanted));
    }
    const instrument = known ?? wanted;
    if (!draft.ticked.includes(instrument)) draft.ticked.push(instrument);
    offerOlder();
    boxes.get(instrument).checked = true;
    status.textContent = known ? `${known} was already in the list. It’s ticked now.` : `Added ${wanted}.`;
  }

  const olderBox = h('input', { type: 'checkbox', checked: draft.older, onchange: () => { draft.older = olderBox.checked; } });
  const olderText = h('span');
  const older = h('label', { class: 'check older' }, olderBox, olderText);
  const notMarked = h('p', { class: 'not-marked', tabindex: -1, hidden: true });

  /** With one instrument ticked, offers to mark the sessions that have none. A tick is for that instrument only. */
  function offerOlder() {
    const count = draft.id === null ? 0 : store.sessions.filter((s) => s.bookId === draft.id && s.instrument === null).length;
    older.hidden = !count || draft.ticked.length !== 1;
    if (older.hidden) return void (olderBox.checked = draft.older = false);
    notMarked.hidden = true;
    olderText.textContent = `Mark the ${count === 1 ? 'one session here that has' : `${count.toLocaleString()} sessions here that have`} no instrument as ${inSentence(draft.ticked[0])}`;
  }

  /** Adds what's typed under "Other". False if that dropped the tick to mark older sessions, after saying so. */
  function addBeforeSaving() {
    const wasOlder = draft.older;
    addOther();
    if (!wasOlder || draft.ticked.length === 1) return true;
    notMarked.textContent = `Not saved yet. You’ve added ${inSentence(draft.ticked.at(-1))}, and sessions can only be marked when the journal has one instrument. Save again to leave them unmarked, or untick an instrument to choose again.`;
    notMarked.hidden = false;
    notMarked.focus();
    return false;
  }

  function checkName() {
    const missing = !tidyName(name.value);
    const message = missing ? 'Give the journal a name.' : '';
    if (error.textContent !== message) error.textContent = message;
    name.setAttribute('aria-invalid', String(missing));
    if (missing) name.setAttribute('aria-describedby', error.id);
    else name.removeAttribute('aria-describedby');
    return !missing;
  }

  async function save() {
    const fields = changes(draft);
    let { id } = draft;
    if (id === null) ({ id } = await addBook({ instruments: [], ...fields }));
    else if (Object.keys(fields).length) await updateBook(id, fields);
    forget(draft);
    // They may have moved on while it was saving.
    if (['#/journals', draft.id === null ? '#/new-journal' : `#/edit-journal/${id}`].includes(location.hash)) app.go('journals', `journal-${id}`);
  }

  /** Nothing can be typed meanwhile, because it would be lost once this is saved. */
  async function saveOnce() {
    draft.saving = draft.form.inert = true;
    try {
      await save();
    } finally {
      draft.saving = draft.form.inert = false; // maybe not this form: they may have left and come back
    }
  }

  typed.append(...draft.typed.map(chip));
  offerOlder();
  const form = h('form', {
    class: 'entry-form book-form', novalidate: true, 'aria-labelledby': 'book-title',
    onsubmit: (e) => {
      e.preventDefault();
      // Without a name nothing is saved, so the tick must not be lost on the way.
      if (draft.older && !checkName()) return void name.focus();
      if (!addBeforeSaving()) return;
      if (checkName()) app.run(button, saveOnce).then(() => { if (form.isConnected && document.activeElement === document.body) button.focus(); });
      else name.focus();
    },
  },
  h('div', { class: 'field' }, h('label', { for: name.id }, 'Name'), name, error),
  h('fieldset', { class: 'instruments' },
    h('legend', {}, 'Instruments'),
    h('p', { class: 'hint' }, 'Choose one, several or none. With several, you say which one you’re playing each time.'),
    Object.entries(FAMILIES).map(([family, names]) => [h('h3', {}, family), h('div', { class: 'chips' }, names.map(chip))]).flat(),
    h('h3', {}, 'Other'),
    typed,
    h('div', { class: 'other-row' }, other,
      h('button', { class: 'button quiet', type: 'button', onclick: () => { addOther(); other.focus(); } }, 'Add')),
    status),
  older,
  notMarked,
  h('div', { class: 'actions' }, button,
    h('a', { class: 'link', href: '#/journals', onclick: () => forget(draft) }, 'Cancel')));
  draft.form = form;
  form.inert = Boolean(draft.saving);
  return form;
}

/** The end of the form: a way to delete the journal, or why it can't be. */
function deleting(app, { id, name }) {
  const zone = h('div', { class: 'danger-zone' });
  const count = store.sessions.filter((s) => s.bookId === id).length;
  if (store.books.length === 1) zone.append(h('p', { class: 'hint' }, 'This is your only journal, so it can’t be deleted.'));
  else if (count) zone.append(h('p', { class: 'hint' }, `This journal has ${plural(count, 'session')}, so it can’t be deleted. To empty it, open another journal and add these sessions to it.`));
  else offer();

  function offer() {
    const ask = h('button', { class: 'link', type: 'button', onclick: question }, 'Delete journal');
    zone.replaceChildren(ask);
    return ask;
  }

  function question() {
    const keep = h('button', { class: 'link', type: 'button', onclick: () => offer().focus() }, 'Keep it');
    const button = h('button', {
      class: 'button', type: 'button',
      onclick: () => app.run(button, async () => {
        await removeBook(id);
        store.bookForms.delete(id);
        if (location.hash === `#/edit-journal/${id}`) app.go('journals');
      }),
    }, 'Delete journal');
    zone.replaceChildren(h('div', { role: 'group', 'aria-labelledby': 'delete-question' },
      h('p', { id: 'delete-question' }, `Delete “${name}”? It’s empty.`),
      h('div', { class: 'actions' }, button, keep)));
    keep.focus();
  }

  return zone;
}
