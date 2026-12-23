import { h } from './dom.js';

// What a session can be. The server keeps the same list in server/sessions.js.
export const TYPES = {
  practice: { name: 'Practice', start: 'Start practicing', running: 'Practicing' },
  lesson: { name: 'Lesson', start: 'Start lesson', running: 'Lesson' },
  rehearsal: { name: 'Rehearsal', start: 'Start rehearsal', running: 'Rehearsal' },
  performance: { name: 'Performance', start: 'Start performance', running: 'Performance' },
};

/** One choice out of the four. `group` is the field's name, and must be unique on the page. */
export function typePicker(group, value, onpick) {
  return h('fieldset', { class: 'types' },
    h('legend', {}, 'Session type'),
    h('div', { class: 'segments' }, Object.entries(TYPES).map(([type, { name }]) =>
      h('label', {}, h('input', {
        type: 'radio', name: group, value: type, checked: type === value, onchange: onpick && (() => onpick(type)),
      }), name))));
}
