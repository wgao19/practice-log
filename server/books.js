import { HttpError } from './errors.js';

const NAME_MAX = 60;
const INSTRUMENTS_MAX = 50; // more than the form offers: see public/js/instruments.js
const INSTRUMENT_MAX = 40;

/** Oldest first. Everyone has at least one: see the trigger in migrations.js. */
export async function listBooks(db, userId) {
  return (await db.query('SELECT * FROM books WHERE user_id = $1 ORDER BY id', [userId])).map(toJson);
}

export async function addBook(db, userId, { name, instruments = [] }) {
  const [row] = await db.query('INSERT INTO books (user_id, name, instruments, created_at) VALUES ($1, $2, $3, $4) RETURNING *',
    [userId, checkName(name), checkInstruments(instruments), Date.now()]);
  return toJson(row);
}

/**
 * Only what was sent is changed. Sessions keep an instrument that is taken out.
 * `markOlder` also gives the book's only instrument to its sessions that have none.
 */
export async function updateBook(db, userId, id, { name, instruments, markOlder }) {
  const fields = [name === undefined ? null : checkName(name), instruments === undefined ? null : checkInstruments(instruments)];
  return db.transaction(async (tx) => {
    await lockPerson(tx, userId);
    const [row] = await tx.query(`
      UPDATE books SET name = COALESCE($1, name), instruments = COALESCE($2, instruments)
      WHERE id = $3 AND user_id = $4 RETURNING *
    `, [...fields, id, userId]);
    if (!row) throw noBook();
    if (markOlder === true) {
      if (row.instruments.length !== 1) throw new HttpError(400, 'Choose exactly one instrument to mark the older sessions with.');
      await tx.query(`UPDATE sessions SET instrument = $1 WHERE user_id = $2 AND instrument IS NULL AND ${BOOK_OF_SESSION} = $3`,
        [row.instruments[0], userId, id]);
    }
    return toJson(row);
  });
}

export async function deleteBook(db, userId, id) {
  await db.transaction(async (tx) => {
    await lockPerson(tx, userId);
    const books = await listBooks(tx, userId);
    if (!books.some((b) => b.id === Number(id))) throw noBook();
    if (books.length === 1) throw new HttpError(409, 'This is your only journal, so it can’t be deleted.');
    const [used] = await tx.query(`SELECT 1 FROM sessions WHERE user_id = $1 AND ${BOOK_OF_SESSION} = $2 LIMIT 1`, [userId, id]);
    if (used) throw new HttpError(409, 'This journal has sessions, so it can’t be deleted.');
    await tx.query('DELETE FROM books WHERE id = $1 AND user_id = $2', [id, userId]);
  });
}

// A session with no book is in the person's first one.
export const BOOK_OF_SESSION =
  'COALESCE(sessions.book_id, (SELECT min(books.id) FROM books WHERE books.user_id = sessions.user_id))';

/**
 * Makes one person's requests take turns until the transaction ends. Whatever
 * puts a session in a book or deletes a book needs it first.
 */
export const lockPerson = (tx, userId) => tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);

/**
 * Works out the book and instrument a session gets from what was sent. `current`
 * is the session being edited, if there is one: it supplies what wasn't sent, and
 * may keep an instrument that has since been taken out of its book.
 */
export async function chooseBook(tx, userId, { bookId, instrument }, current) {
  const books = await listBooks(tx, userId);
  const wanted = bookId === undefined ? (current?.bookId ?? books[0].id) : bookId;
  const book = books.find((b) => b.id === wanted);
  if (!book) throw noBook();

  const name = instrument === undefined ? (current?.instrument ?? null) : instrument;
  if (name === null) return { bookId: book.id, instrument: null };
  if (typeof name !== 'string') throw new HttpError(400, 'Choose an instrument from the journal, or none.');
  const kept = current?.bookId === book.id && current.instrument ? [current.instrument] : [];
  const match = [...book.instruments, ...kept].find((i) => same(i, tidy(name)));
  if (!match) throw new HttpError(400, 'That instrument isn’t in this journal. Choose one that is, or none.');
  return { bookId: book.id, instrument: match };
}

// Someone else's book looks the same as one that doesn't exist.
export const noBook = () => new HttpError(404, 'That journal no longer exists.');

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// Postgres can't store NUL characters.
export const tidy = (text) => text.replaceAll('\0', '').toWellFormed().normalize('NFC').replace(/\s+/g, ' ').trim();

// A name needs a character that can be seen. The rest may stay: some emoji and scripts
// need invisible ones. The form checks the same, in public/js/instruments.js.
export const VISIBLE = /[^\p{Cc}\p{Cf}\p{Z}\p{Default_Ignorable_Code_Point}\u2800]/u;

function checkName(name) {
  const tidied = typeof name === 'string' ? tidy(name) : '';
  if (!VISIBLE.test(tidied)) throw new HttpError(400, 'Give the journal a name.');
  if (tidied.length > NAME_MAX) throw new HttpError(400, `A journal’s name can be up to ${NAME_MAX} characters.`);
  return tidied;
}

function checkInstruments(instruments) {
  if (!Array.isArray(instruments) || instruments.some((i) => typeof i !== 'string' || !VISIBLE.test(tidy(i)))) {
    throw new HttpError(400, 'Give every instrument a name.');
  }
  if (instruments.length > INSTRUMENTS_MAX) {
    throw new HttpError(400, `A journal can have up to ${INSTRUMENTS_MAX} instruments.`);
  }
  const tidied = instruments.map(tidy);
  if (tidied.some((i) => i.length > INSTRUMENT_MAX)) {
    throw new HttpError(400, `An instrument’s name can be up to ${INSTRUMENT_MAX} characters.`);
  }
  const twice = tidied.find((name, i) => tidied.slice(0, i).some((earlier) => same(earlier, name)));
  if (twice) throw new HttpError(400, `“${twice}” is in the list twice.`);
  return tidied;
}

const toJson = (row) => ({ id: row.id, name: row.name, instruments: row.instruments, createdAt: row.created_at });
