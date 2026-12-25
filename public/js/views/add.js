import { h } from '../dom.js';
import { store, takeStart } from '../store.js';
import { newPast, pastForm } from './past-form.js';

/** The page for logging a session that wasn't timed. */
export function addView(app) {
  const draft = store.past ??= newPast();
  draft.into = takeStart() ?? draft.into;

  return {
    el: h('div', { class: 'page' },
      h('h1', { id: 'past-title' }, 'Add a past session'),
      pastForm(app, {
        onCancel: () => { store.past = null; app.go('practice'); },
        onSaved: ({ id }) => {
          if (store.past !== draft) return; // canceled while it was saving
          store.past = null;
          if (location.hash === '#/add') app.go('journal', `entry-${id}`);
        },
      })),
    leave() {
      // Keep what's typed, but not an untouched form: its date would go stale.
      if (store.past === draft && !['line', 'time', 'hours', 'minutes', 'notes'].some((name) => draft[name])) store.past = null;
    },
  };
}
