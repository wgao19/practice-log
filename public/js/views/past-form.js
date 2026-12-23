import { h } from '../dom.js';
import { duration, timeRange } from '../format.js';
import { localDay, pastTimes } from '../stats.js';
import { addPast, now, store } from '../store.js';
import { TYPES, typePicker } from '../types.js';
import { NOTES_HINT, NOTES_MAX } from './entry-form.js';

/** An empty form for the person logged in. Each key but `handle` is the name of a field. */
export const newPast = () =>
  ({ handle: store.handle, type: 'practice', day: localDay(now()), time: '', hours: '', minutes: '', notes: '' });

/**
 * The form for a session that wasn't timed. `store.past` holds what's typed, so it
 * survives a failed save and moving around the app. To fill in the form from code,
 * set `form.elements[name].value` and dispatch an `input` event on the form.
 */
export function pastForm(app, { onSaved, onCancel }) {
  const draft = store.past;
  const total = h('strong');
  const totalLabel = h('span');
  const range = h('span', { class: 'past-range' });
  const summary = h('p', { class: 'practice-total', 'aria-live': 'polite' }, totalLabel, total, ' ', range);
  const error = h('p', { class: 'field-error', id: 'past-error', 'aria-live': 'polite' });
  const length = (name, label, unit) => h('label', {},
    h('input', { type: 'number', inputmode: 'decimal', min: 0, step: 'any', name, value: draft[name], 'aria-label': label }), unit);
  const button = h('button', { class: 'button' }, 'Save to journal');
  let tried = false; // empty fields are only pointed out after trying to save

  const form = h('form', {
    class: 'entry-form past-form', novalidate: true, 'aria-labelledby': 'past-title',
    oninput: () => {
      for (const [name, value] of new FormData(form)) draft[name] = value;
      update();
    },
    onsubmit: (e) => {
      e.preventDefault();
      tried = true;
      const times = update();
      if (times.error) return form.elements[times.field].focus();
      app.run(button, async () => {
        const { day, startedAt, endedAt } = times;
        onSaved(await addPast({ type: draft.type, day, startedAt, endedAt, notes: draft.notes.trim() }));
      });
    },
  },
  h('h2', { id: 'past-title', tabindex: -1 }, 'Add a past session'),
  typePicker('type', draft.type),
  h('div', { class: 'when' },
    h('label', {}, 'Date', h('input', { type: 'date', name: 'day', max: localDay(now()), value: draft.day })),
    h('label', {}, 'Start time', h('input', { type: 'time', name: 'time', value: draft.time })),
    h('fieldset', { class: 'length' },
      h('legend', {}, 'Length'),
      h('div', { class: 'length-row' }, length('hours', 'Hours', 'h'), length('minutes', 'Minutes', 'min')))),
  error,
  summary,
  h('label', {}, 'Notes', h('textarea', { name: 'notes', rows: 4, maxlength: NOTES_MAX, value: draft.notes, placeholder: NOTES_HINT })),
  h('div', { class: 'actions' }, button, h('button', { class: 'link', type: 'button', onclick: onCancel }, 'Cancel')));

  function update() {
    const times = pastTimes(draft, now());
    const shown = times.error && (tried || !times.missing) ? times : {};
    const message = shown.error ?? '';
    if (error.textContent !== message) error.textContent = message;
    error.hidden = !message;
    for (const name of ['day', 'time', 'hours', 'minutes']) {
      const field = form.elements[name];
      const wrong = shown.field === name;
      field.setAttribute('aria-invalid', String(wrong));
      if (wrong) field.setAttribute('aria-describedby', error.id);
      else field.removeAttribute('aria-describedby');
    }
    summary.hidden = Boolean(times.error);
    if (!times.error) {
      totalLabel.textContent = `${TYPES[draft.type].name} time: `;
      total.textContent = duration(times.endedAt - times.startedAt);
      range.textContent = timeRange(times.startedAt, times.endedAt);
    }
    return times;
  }

  update();
  return form;
}
