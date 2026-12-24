import { h } from '../dom.js';
import { duration } from '../format.js';
import { journalChoice } from '../journal-choice.js';
import { save } from '../store.js';
import { playedMs } from '../stats.js';
import { TYPES, typePicker } from '../types.js';

const MIN = 60_000;
export const NOTES_MAX = 20_000;
export const NOTES_HINT = 'What you worked on, what improved, what to pick up next time';

/**
 * Journal, type, break time and notes for a finished session. `draft` holds unsaved input so
 * it survives moving to another tab of the app. `shown` is a time already on the
 * screen: the total isn't repeated while it's the same.
 */
export function entryForm(app, session, { draft, onSaved, actions = [], saveLabel, shown }) {
  const played = playedMs(session);
  const most = Math.floor(played / MIN);
  draft ??= { type: session.type, breakMin: String(session.breakMs / MIN), notes: session.notes };

  const journal = journalChoice(app, { draft, session, field: true });
  const total = h('strong');
  const totalLabel = h('span');
  const totalLine = h('p', { class: 'practice-total', 'aria-live': 'polite' }, totalLabel, total);
  const picker = typePicker(`type-${session.id}`, draft.type, (picked) => { draft.type = picked; update(); });
  const error = h('p', { class: 'field-error', id: `break-error-${session.id}`, 'aria-live': 'polite' });
  const input = h('input', {
    type: 'number', inputmode: 'numeric', min: 0, max: most, step: 1, value: draft.breakMin,
    'aria-describedby': error.id,
    oninput: () => { draft.breakMin = input.value; update(); },
  });
  const notes = h('textarea', {
    rows: 7, maxlength: NOTES_MAX, value: draft.notes,
    placeholder: NOTES_HINT,
    oninput: () => { draft.notes = notes.value; },
  });
  const button = h('button', { class: 'button' }, saveLabel);

  function update() {
    const minutes = Number(input.value);
    const tooLong = minutes > most;
    error.textContent = tooLong ? `This session has ${duration(played)} on the clock, so breaks can be up to ${most} min.` : '';
    totalLabel.textContent = `${TYPES[draft.type].name} time: `;
    total.textContent = tooLong ? '–' : duration(played - Math.max(0, minutes) * MIN);
    totalLine.hidden = total.textContent === shown;
  }

  const add = (n) => h('button', {
    class: 'button small', type: 'button',
    onclick: () => { input.value = draft.breakMin = String(Number(input.value) + n); update(); },
  }, `+${n}`);

  update();
  return h('form', {
    class: 'entry-form',
    onsubmit: (e) => {
      e.preventDefault();
      app.run(button, async () => {
        const fields = { type: draft.type, notes: notes.value.trim(), breakMs: Number(input.value) * MIN };
        // Left out unless it was picked, so a move on another device isn't undone.
        await journal.send((into) => save(session.id, { ...fields, ...(draft.into && into) }));
        onSaved();
      });
    },
  },
  journal.el,
  picker,
  h('div', { class: 'field' },
    h('label', { for: input.id = `break-${session.id}` }, 'Break time to deduct, in minutes'),
    h('div', { class: 'break-row' }, input, add(5), add(10), add(15)),
    error),
  totalLine,
  h('label', {}, 'Notes', notes),
  h('div', { class: 'actions' }, button, ...[actions].flat()));
}
