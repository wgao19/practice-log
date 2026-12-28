import { h } from './dom.js';
import { ApiError, forget, loadMe, loadSessions, logout, running, store } from './store.js';
import { addView } from './views/add.js';
import { editBookView, newBookView } from './views/book-form.js';
import { booksView } from './views/books.js';
import { devicesView } from './views/devices.js';
import { existingView } from './views/existing.js';
import { importView } from './views/import.js';
import { journalView } from './views/journal.js';
import { loginView } from './views/login.js';
import { practiceView } from './views/practice.js';
import { statsView } from './views/stats.js';

const VIEWS = {
  practice: { title: 'Practice', view: practiceView },
  journal: { title: 'History', view: journalView },
  stats: { title: 'Stats', view: statsView },
  import: { title: 'Import past sessions', view: importView, under: 'practice' },
  add: { title: 'Add a past session', view: addView, under: 'practice' },
  journals: { title: 'Journals', view: booksView, under: 'account' },
  'new-journal': { title: 'New journal', view: newBookView, under: 'account' },
  'edit-journal': { title: 'Edit journal', view: editBookView, under: 'account' }, // #/edit-journal/<id>
  existing: { title: 'Add existing sessions', view: existingView, under: 'account' }, // #/existing/<id>
  devices: { title: 'Devices', view: devicesView, under: 'account' },
};

const header = document.getElementById('header');
const main = document.getElementById('main');
const notice = document.getElementById('notice');
const browserBar = document.querySelectorAll('meta[name="theme-color"]');
let leave;          // cleanup for the view on screen
let noticeTimer;
let noticeFrame;
let target;         // the id of an element to show on the next page

const route = () => {
  const [name] = location.hash.slice(2).split('/');
  return Object.hasOwn(VIEWS, name) ? name : 'practice';
};

export const app = {
  render() {
    leave?.();
    leave = undefined;
    header.hidden = !store.handle;
    if (!store.handle) {
      document.title = 'Practice Log';
      main.replaceChildren(loginView(app));
      app.matchBrowserBar();
      return;
    }
    const name = route();
    drawHeader(name);
    document.title = `${VIEWS[name].title} · Practice Log`;
    const view = VIEWS[name].view(app, target);
    main.replaceChildren(view.el);
    leave = view.leave;
    app.matchBrowserBar();
  },

  /** Gives the phone browser's own bar the header's color, which CSS takes from the timer. */
  matchBrowserBar() {
    const { backgroundColor } = getComputedStyle(header);
    for (const meta of browserBar) meta.content = backgroundColor;
  },

  /** Opens a page, at the element with the id `at` if there is one. */
  go(name, at) {
    target = at;
    if (route() === name) app.render();
    else location.hash = `/${name}`;
  },

  notify(message) {
    clearTimeout(noticeTimer);
    notice.textContent = message;
    notice.hidden = !message;
    if (!message) return;
    noticeTimer = setTimeout(() => { notice.hidden = true; }, 8000);
    cancelAnimationFrame(noticeFrame);
    placeNotice();
  },

  /** Runs a request from a button: no double submits, and errors are always shown. */
  async run(button, action) {
    if (button.disabled) return;
    button.disabled = true;
    app.notify('');
    try {
      await action();
    } catch (err) {
      await app.handle(err);
    } finally {
      button.disabled = false;
    }
  },

  async handle(err) {
    if (!(err instanceof ApiError)) console.error(err);
    app.notify(err instanceof ApiError ? err.message : 'Something went wrong. Reload the page and try again.');
    if (err.status === 401 && store.handle) {
      forget();
      app.render();
    } else if (store.handle && (err.status === 404 || err.status === 409)) {
      // Another tab or device changed things first: show what is true now.
      await loadSessions().then(app.render, () => {});
    }
  },
};

/**
 * Keeps the message above the bar with the button that saves, on the pages that have one.
 * The bar moves as the page scrolls, grows with its notes and may be drawn again, so this
 * looks at every frame until the message goes.
 */
function placeNotice() {
  if (notice.hidden) return;
  const bar = document.querySelector('.import-save');
  notice.style.setProperty('--bar', bar ? `${window.innerHeight - bar.getBoundingClientRect().top}px` : '0px');
  noticeFrame = requestAnimationFrame(placeNotice);
}

function drawHeader(current) {
  header.replaceChildren(
    h('a', { class: 'brand', href: '#/practice' }, 'Practice Log'),
    h('nav', { 'aria-label': 'Main' }, Object.entries(VIEWS).filter(([, { under }]) => !under).map(([name, { title }]) =>
      h('a', { href: `#/${name}`, 'aria-current': name === current ? 'page' : name === VIEWS[current].under && 'true' }, title))),
    h('div', { class: 'account' },
      h('button', { class: 'account-button', type: 'button', popovertarget: 'account-menu', 'aria-label': `Account: ${store.handle}` },
        h('span', {}, `@${store.handle}`)),
      h('div', { class: 'account-menu', id: 'account-menu', popover: 'auto' },
        // Already there, nothing redraws the header, so the menu has to be closed.
        h('a', { href: '#/journals', onclick: (e) => e.currentTarget.parentNode.hidePopover() }, 'Journals'),
        h('a', { href: '#/devices', onclick: (e) => e.currentTarget.parentNode.hidePopover() }, 'Devices'),
        h('button', {
          type: 'button',
          onclick: (e) => app.run(e.currentTarget, async () => { await logout(); app.render(); }),
        }, 'Log out'))),
  );
}

window.addEventListener('hashchange', () => {
  app.notify('');
  app.render();
  window.scrollTo(0, 0);
  const el = target && document.getElementById(target);
  target = undefined;
  el?.scrollIntoView({ block: 'center' });
  el?.focus({ preventScroll: true });
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', app.matchBrowserBar);

// Coming back to the tab, pick up a session started, paused or finished elsewhere.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !store.handle || route() !== 'practice' || store.draft) return;
  const editing = document.activeElement?.tagName === 'TEXTAREA';
  // Drawing the page again would take away a list someone is choosing from.
  if (editing || document.querySelector('dialog[open]')) return;
  const shown = () => JSON.stringify([running(), store.books]);
  const before = shown();
  try {
    await loadSessions();
    if (route() === 'practice' && !store.draft && shown() !== before && !document.querySelector('dialog[open]')) app.render();
  } catch (err) {
    if (err.status === 401) app.handle(err);
  }
});

try {
  await loadMe();
  app.render();
} catch (err) {
  main.replaceChildren(h('div', { class: 'page' },
    h('p', {}, err.message),
    h('button', { class: 'button', type: 'button', onclick: () => location.reload() }, 'Try again')));
}
