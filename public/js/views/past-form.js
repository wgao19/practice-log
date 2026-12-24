import { dateField } from '../date-field.js';
import { h } from '../dom.js';
import { day as formatDay, duration, timeRange } from '../format.js';
import { journalChoice } from '../journal-choice.js';
import { readLine } from '../line.js';
import { localDay, pastTimes } from '../stats.js';
import { addPast, now, store } from '../store.js';
import { TYPES, typePicker } from '../types.js';
import { NOTES_HINT, NOTES_MAX } from './entry-form.js';

const EXAMPLE = 'For example: lesson Monday 8-9pm';
// The fields the line fills in. Hours and minutes go together: they are one length.
const FILLED = [['type'], ['day'], ['time'], ['hours', 'minutes'], ['notes']];

/**
 * An empty form for the person logged in. Each key is the name of a field, except
 * `handle`; `byHand`, the fields changed by hand, which the line leaves alone; and
 * `into`, the journal and instrument, once picked.
 */
export const newPast = () => ({
  handle: store.handle, byHand: new Set(),
  line: '', type: 'practice', day: localDay(now()), time: '', hours: '', minutes: '', notes: '',
});

/**
 * The form for a session that wasn't timed. `store.past` holds what's typed, so it
 * survives a failed save and moving around the app. The page has the heading,
 * `#past-title`. To fill in the form from code,
 * set `form.elements[name].value` and dispatch an `input` event on the form.
 * Typing in the line does the same for each field that wasn't changed by hand.
 */
export function pastForm(app, { onSaved, onCancel }) {
  const draft = store.past;
  const journal = journalChoice(app, { draft, field: true });
  const total = h('strong');
  const totalLabel = h('span');
  const range = h('span', { class: 'past-range' });
  const summary = h('p', { class: 'practice-total', 'aria-live': 'polite' }, totalLabel, total, ' ', range);
  const error = h('p', { class: 'field-error', id: 'past-error', 'aria-live': 'polite' });
  const length = (name, label, unit) => h('label', {},
    h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', name, value: draft[name], 'aria-label': label }), unit);
  const date = dateField('Date', { name: 'day', max: localDay(now()), value: draft.day });
  const button = h('button', { class: 'button' }, 'Save to journal');
  const hint = h('p', { class: 'hint', id: 'past-line-hint', 'aria-live': 'polite' });
  const line = h('input', {
    name: 'line', maxlength: NOTES_MAX, autocomplete: 'off', enterkeyhint: 'next', value: draft.line, 'aria-describedby': hint.id,
    // Enter moves on to what's missing, or to the save button, so there's a chance to check first.
    onkeydown: (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (!draft.line.trim()) return;
      tried = true;
      const { field } = update();
      (field ? control(field) : button).focus();
    },
  });
  let tried = false; // empty fields are only pointed out after trying to save

  const form = h('form', {
    class: 'entry-form past-form', novalidate: true, 'aria-labelledby': 'past-title',
    oninput: ({ target }) => {
      if (target === line) fillIn();
      else FILLED.find((names) => names.includes(target.name))?.forEach((name) => draft.byHand.add(name));
      for (const [name, value] of new FormData(form)) draft[name] = value;
      update();
    },
    onsubmit: (e) => {
      e.preventDefault();
      tried = true;
      const times = update();
      if (times.error) return control(times.field).focus();
      app.run(button, async () => {
        const { day, startedAt, endedAt } = times;
        const fields = { type: draft.type, day, startedAt, endedAt, notes: draft.notes.trim() };
        onSaved(await journal.send((into) => addPast({ ...fields, ...into })));
      });
    },
  },
  h('div', {}, h('label', {}, 'Describe it in one line', line), hint),
  journal.el,
  typePicker('type', draft.type),
  h('div', { class: 'when' },
    date.el,
    h('label', {}, 'Start time', h('input', { type: 'time', name: 'time', value: draft.time })),
    h('fieldset', { class: 'length' },
      h('legend', {}, 'Length'),
      h('div', { class: 'length-row' }, length('hours', 'Hours', 'h'), length('minutes', 'Minutes', 'min')))),
  error,
  summary,
  h('label', {}, 'Notes', h('textarea', { name: 'notes', rows: 4, maxlength: NOTES_MAX, value: draft.notes, placeholder: NOTES_HINT })),
  h('div', { class: 'actions' }, button, h('button', { class: 'link', type: 'button', onclick: onCancel }, 'Cancel')),
  h('p', { class: 'hint' }, 'Many to add? ', h('a', { href: '#/import' }, 'Import them from a calendar or CSV file')));

  // What to focus and mark as wrong: the date's own field is hidden.
  const control = (name) => (name === 'day' ? date.button : form.elements[name]);

  function fillIn() {
    const read = readLine(line.value, now());
    for (const name of FILLED.flat()) if (!draft.byHand.has(name)) form.elements[name].value = read[name];
    showHint(read);
  }

  function showHint({ unclear }) {
    const message = unclear.join(' ') || EXAMPLE;
    if (hint.textContent !== message) hint.textContent = message;
  }

  function update() {
    date.show();
    const times = pastTimes(draft, now());
    const shown = times.error && (tried || !times.missing) ? times : {};
    const message = shown.error ?? '';
    if (error.textContent !== message) error.textContent = message;
    error.hidden = !message;
    for (const name of ['day', 'time', 'hours', 'minutes']) {
      const field = control(name);
      const wrong = shown.field === name;
      field.setAttribute('aria-invalid', String(wrong));
      if (wrong) field.setAttribute('aria-describedby', error.id);
      else field.removeAttribute('aria-describedby');
    }
    summary.hidden = Boolean(times.error);
    if (!times.error) {
      const on = formatDay(times.day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
      const texts = [`${TYPES[draft.type].name} time: `, duration(times.endedAt - times.startedAt),
        `${on}, ${timeRange(times.startedAt, times.endedAt)}`];
      // Only what changed, so a screen reader isn't told the same thing at every key.
      [totalLabel, total, range].forEach((el, i) => { if (el.textContent !== texts[i]) el.textContent = texts[i]; });
    }
    return times;
  }

  showHint(readLine(draft.line, now()));
  update();
  return form;
}
