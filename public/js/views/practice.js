import { h, svg } from '../dom.js';
import { clock, duration, timeRange } from '../format.js';
import { journalChoice, timerChoice } from '../journal-choice.js';
import { staff } from '../staff.js';
import { localDay, pausedMs, playedMs, practiceMs, sumBetween, totalsByDay, weekStart, addDays } from '../stats.js';
import { finish, finished, loadSessions, now, pause, remove, resume, running, save, start, store, takeStart } from '../store.js';
import { TYPES, typePicker } from '../types.js';
import { entryForm, NOTES_MAX } from './entry-form.js';

export function practiceView(app) {
  const into = takeStart();
  const ended = store.draft && finished().find((s) => s.id === store.draft.id);
  if (ended) return finishView(app, ended);
  const session = running();
  return session ? runningView(app, session) : idleView(app, into);
}

const addLink = () => h('a', { class: 'link', href: '#/add' }, 'Add a past session');

function idleView(app, into) {
  const today = localDay(now());
  const totals = totalsByDay(store.sessions);
  const todayMs = totals.get(today) ?? 0;
  const week = weekStart(today);
  const weekMs = sumBetween(totals, week, addDays(week, 7));

  let type = 'practice';
  const draft = { into };
  const journal = journalChoice(app, {
    draft,
    // This is a choice of where to record, so a past session half filled in takes it too.
    onchange: () => { if (store.past) store.past.into = draft.into; },
  });
  const startButton = h('button', {
    class: 'button big', type: 'button',
    onclick: () => app.run(startButton, async () => {
      await journal.send((into) => start(localDay(Date.now()), type, into));
      app.render();
    }),
  }, TYPES[type].start);
  const picker = typePicker('type-new', type, (picked) => {
    type = picked;
    startButton.textContent = TYPES[type].start;
  });

  // Starting is what this screen is for, so the figures stay together below it.
  const figure = (label, ms) => h('div', {}, h('dt', {}, label), h('dd', {}, duration(ms)));
  return {
    el: h('div', { class: 'cover is-idle' },
      journal.el,
      h('h1', {}, 'Ready to play?'),
      picker,
      startButton,
      h('p', {}, 'Didn’t use the timer? ', addLink()),
      weekMs ? h('dl', { class: 'so-far' }, figure('Today', todayMs), figure('This week', weekMs))
        : h('p', { class: 'so-far' }, 'Nothing logged yet this week')),
  };
}

function runningView(app, { id, type, notes: savedNotes }) {
  const session = () => store.sessions.find((s) => s.id === id);
  const paused = () => session().pauses.some((p) => !p.endedAt);

  const status = h('p', { class: 'cover-date', 'aria-live': 'polite' });
  const digits = h('div', { class: 'clock', role: 'timer', 'aria-label': `${TYPES[type].name} time` });
  const journal = timerChoice(app, session);
  const line = staff(() => ({ ...session(), end: now(), live: true }));

  const pauseButton = h('button', {
    class: 'button big quiet', type: 'button',
    onclick: () => app.run(pauseButton, async () => {
      await (paused() ? resume(id) : pause(id));
      paint();
    }),
  });
  const finishButton = h('button', {
    class: 'button big', type: 'button',
    onclick: () => app.run(finishButton, async () => {
      await journal.saved(); // the form that follows shows it
      const written = notes.value;
      await finish(id);
      clearTimeout(timer);
      dirty = false;
      store.draft = { id, type, breakMin: '0', notes: written };
      app.render();
      // The form still has the notes if this fails; saving it sends them again.
      await save(id, { notes: written });
    }),
  }, 'Finish');

  // A false start goes at once. Anything worth keeping asks first.
  const falseStart = () => practiceMs(session(), now()) < 60_000 && !notes.value.trim() && !session().notes.trim();
  const sure = () => confirm('Delete this session? Its time and notes can’t be recovered.');
  const cancelButton = h('button', {
    class: 'cancel', type: 'button', 'aria-label': 'Cancel session', title: 'Cancel session',
    onclick: () => {
      const quick = falseStart();
      if (!quick && !sure()) return;
      app.run(cancelButton, async () => {
        await journal.saved();
        if (quick) {
          // Another device may have added time or notes since this one last looked.
          await loadSessions();
          if (session() && !falseStart() && !sure()) return app.render();
        }
        await remove(id);
        clearTimeout(timer);
        dirty = false;
        app.render();
      });
    },
  }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M4 4L20 20M20 4L4 20' })));

  // Notes save themselves a moment after typing stops, and keep trying if offline.
  let dirty = false;
  let closed = false;
  let timer;
  const saveState = h('span', { class: 'hint', 'aria-live': 'polite' });
  const notes = h('textarea', {
    rows: 5, maxlength: NOTES_MAX, value: savedNotes,
    placeholder: 'Jot things down as you go. You can finish them at the end.',
    oninput: () => {
      dirty = true;
      saveState.textContent = '';
      saveSoon(800);
    },
  });
  function saveSoon(ms) {
    clearTimeout(timer);
    timer = setTimeout(saveNotes, ms);
  }
  async function saveNotes() {
    clearTimeout(timer);
    if (!dirty) return;
    // Being canceled: these are only needed if that fails.
    if (cancelButton.disabled && !closed) return saveSoon(800);
    dirty = false;
    try {
      await save(id, { notes: notes.value });
      if (!dirty) saveState.textContent = 'Saved';
    } catch (err) {
      if (!session()) return; // canceled while these were on their way
      // Once this screen is gone a late retry could overwrite newer notes.
      if (err.status || closed) return app.handle(err);
      dirty = true;
      saveState.textContent = 'Not saved yet. Trying again.';
      saveSoon(5000);
    }
  }

  function paint() {
    if (!session()) return;
    const isPaused = paused();
    const text = clock(practiceMs(session(), now()));
    if (digits.textContent !== text) {
      digits.replaceChildren(...[...text].map((c) => h('span', { class: c === ':' ? 'colon' : 'digit' }, c)));
    }
    const label = isPaused ? `${TYPES[type].name} paused` : TYPES[type].running;
    if (status.textContent !== label) status.textContent = label;
    pauseButton.textContent = isPaused ? 'Resume' : 'Pause';
    if (digits.classList.contains('is-paused') !== isPaused) {
      digits.classList.toggle('is-paused', isPaused);
      app.matchBrowserBar();
    }
    journal.show();
    document.title = `${isPaused ? 'Paused ' : ''}${text} · Practice Log`;
    line.draw();
  }

  const flush = () => { if (document.hidden) saveNotes(); };
  document.addEventListener('visibilitychange', flush);
  const tick = setInterval(paint, 250);
  paint();

  return {
    el: h('div', {},
      h('div', { class: 'cover' }, h('div', { class: 'cover-top' }, status, cancelButton),
        journal.el, digits, line.el,
        h('div', { class: 'cover-buttons' }, pauseButton, finishButton)),
      h('div', { class: 'page' },
        h('label', {}, h('span', { class: 'label-row' }, 'Notes', saveState), notes),
        h('p', { class: 'page-foot' }, addLink()))),
    leave() {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', flush);
      closed = true;
      if (dirty && session()) {
        session().notes = notes.value;
        saveNotes();
      }
    },
  };
}

function finishView(app, session) {
  const line = staff(() => ({ ...session, end: session.endedAt, live: false }));
  const paused = pausedMs(session);
  const done = (view, at) => { store.draft = null; app.go(view, at); };
  const discard = h('button', {
    class: 'link', type: 'button',
    onclick: () => {
      if (!confirm('Delete this session? Its time and notes can’t be recovered.')) return;
      app.run(discard, async () => { await remove(session.id); done('practice'); });
    },
  }, 'Delete session');

  return {
    el: h('div', {},
      h('div', { class: 'cover' },
        h('p', { class: 'cover-date' }, timeRange(session.startedAt, session.endedAt)),
        h('h1', {}, `${duration(playedMs(session))} on the clock`),
        line.el,
        paused >= 60_000 && h('p', { class: 'cover-foot' }, `${duration(paused)} paused, already taken off`)),
      h('div', { class: 'page' }, entryForm(app, session, {
        draft: store.draft, saveLabel: 'Save to journal', actions: discard, onSaved: () => done('journal', `entry-${session.id}`), shown: duration(playedMs(session)),
      }))),
  };
}
