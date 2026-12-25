// Which journal and instrument a session goes to. A choice of both is `{ bookId, instrument }`,
// with a null instrument for none. `books` are the journals, oldest first.

import { findInstrument } from './instruments.js';

const NONE = 'No instrument';

/** Whether there's anything to ask. If not, screens look as if there were no journals. */
export const asks = (books) => books.length > 1 || books[0].instruments.length > 1;

export const sameChoice = (a, b) => a.bookId === b.bookId && a.instrument === b.instrument;

/**
 * What to start on: whichever came last of the choice `picked` on this device, the newest
 * session's journal and instrument, and a journal being made. `sessions` are newest first,
 * and `picked` is a choice with `at`, when it was made.
 */
export function lastUsed(books, sessions, picked) {
  const [newest] = sessions;
  const chosen = picked && books.find((b) => b.id === picked.bookId);
  if (chosen && picked.at >= Math.max(newest?.startedAt ?? 0, ...books.map((b) => b.createdAt ?? 0))) {
    const { bookId, instrument } = picked;
    return chosen.instruments.includes(instrument) ? { bookId, instrument } : startIn(chosen, sessions);
  }
  const made = books.reduce((a, b) => ((b.createdAt ?? 0) > (a.createdAt ?? 0) ? b : a));
  const book = (made.createdAt ?? 0) > (newest?.startedAt ?? 0) ? made
    : books.find((b) => b.id === newest?.bookId) ?? books[0];
  return startIn(book, sessions);
}

/** What to start on in one journal. */
export const startIn = (book, sessions) => ({ bookId: book.id, instrument: lastInstrument(book, sessions) });

/** The one played last in this journal, out of those it still has, or else its first. */
function lastInstrument({ id, instruments }, sessions) {
  if (instruments.length > 1) {
    for (const s of sessions) {
      const known = s.bookId === id && s.instrument && findInstrument(instruments, s.instrument);
      if (known) return known;
    }
  }
  return instruments[0] ?? null;
}

/**
 * The words for a choice: `{ name, instrument }`. The instrument is null when the journal's
 * name says enough, and `name` is the instrument when there's only one journal.
 */
export function describe(books, { bookId, instrument }) {
  // One made on another device may not have arrived yet.
  const { name, instruments } = books.find((b) => b.id === bookId) ?? { name: 'Another journal', instruments: [] };
  const plain = instruments.length < 2 && instrument === (instruments[0] ?? null);
  const played = plain ? null : instrument ?? NONE;
  return books.length === 1 && played ? { name: played, instrument: null } : { name, instrument: played };
}

/**
 * What an entry says about where it belongs: `{ name, instrument }`, each null when it's
 * plain already. `one` is whether only one journal is on show. An entry without an
 * instrument doesn't say so, because older ones have none.
 */
export function placeOf(books, { bookId, instrument }, one) {
  const { name, instruments } = books.find((b) => b.id === bookId) ?? { name: 'Another journal', instruments: [] };
  const plain = !instrument || (instruments.length === 1 && findInstrument(instruments, instrument));
  return { name: one || books.length === 1 ? null : name, instrument: plain ? null : instrument };
}

/**
 * The rows to choose from: `{ heading }`, or `{ name, note, part, value }` where `part` is a
 * row under a heading. `none` offers "No instrument" where there are several. `current` is
 * what a saved session has, which stays on offer even if its journal no longer has it. A
 * journal's only instrument is its note, unless they have the same name.
 */
export function choices(books, { none = false, current } = {}) {
  return books.flatMap(({ id, name, instruments }) => {
    const own = current?.bookId === id ? current : undefined;
    const value = (instrument) => ({ bookId: id, instrument });
    const parts = instruments.map((i) => ({ name: i, value: value(i) }));
    const gone = own?.instrument && !instruments.includes(own.instrument);
    if (gone) parts.push({ name: own.instrument, note: 'No longer in this journal', value: value(own.instrument) });
    const unmarked = own?.instrument === null && instruments.length > 0;
    if (gone || unmarked || (none && instruments.length > 1)) parts.push({ name: NONE, value: value(null) });

    if (books.length === 1) return parts;
    if (parts.length < 2) {
      const [only = null] = instruments;
      const same = only?.toLowerCase() === name.toLowerCase();
      return [{ name, note: same ? null : only, value: value(only) }];
    }
    return [{ heading: name }, ...parts.map((row) => ({ ...row, part: true }))];
  });
}

/** Whether a choice made earlier can still be made. The options are those of `choices`. */
export const onOffer = (books, choice, options) =>
  choices(books, options).some(({ value }) => value && sameChoice(value, choice));
