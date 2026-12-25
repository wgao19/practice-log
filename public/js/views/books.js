import { pencil } from '../charts.js';
import { h } from '../dom.js';
import { duration, plural } from '../format.js';
import { listInstruments } from '../instruments.js';
import { localDay, practiceMs } from '../stats.js';
import { now, readBook, store } from '../store.js';

/** Every journal, as a notebook with this month's time on it. */
export function booksView() {
  const month = localDay(now()).slice(0, 7);
  const books = store.books.map((book) => {
    const sessions = store.sessions.filter((s) => s.bookId === book.id);
    const ms = sessions.filter((s) => s.endedAt && s.day.startsWith(month)).reduce((sum, s) => sum + practiceMs(s), 0);
    return { ...book, count: sessions.length, ms };
  });
  const longest = Math.max(...books.map((b) => b.ms)); // the pencils share one scale
  const only = books.length === 1;

  return {
    el: h('div', { class: 'page wide' },
      h('h1', {}, 'Journals'),
      only && h('p', { class: 'intro' }, 'Keep a journal for each instrument, or put several in one. Everything you’ve logged is in your first one.'),
      h('ul', { class: 'shelf' }, books.map(({ id, name, instruments, count, ms }) =>
        h('li', { id: `journal-${id}`, tabindex: -1 },
          h('a', { class: 'notebook', href: '#/journal', onclick: () => { readBook(id); } },
            h('h2', {}, name),
            h('p', {}, listInstruments(instruments) || (only ? 'No instrument yet' : 'No instrument')),
            h('div', { class: 'month-time' },
              ms > 0 && pencil(ms, 0, longest),
              h('p', {}, ms > 0 ? `${duration(ms)} this month` : 'Nothing this month'))),
          h('div', { class: 'under' },
            h('span', {}, count ? plural(count, 'session') : 'Empty'),
            h('a', { class: 'link', href: `#/edit-journal/${id}`, 'aria-label': `Edit ${name}` }, 'Edit'))))),
      h('a', { class: 'button new-journal', href: '#/new-journal' }, 'New journal')),
  };
}
