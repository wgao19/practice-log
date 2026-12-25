import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asks, choices, describe, lastUsed, onOffer, placeOf, startIn } from '../public/js/recording.js';

const mine = { id: 1, name: 'My journal', instruments: ['Viola'], createdAt: null };
const early = { id: 2, name: 'Early music', instruments: ['Baroque violin', 'Harpsichord'], createdAt: 100 };
const plain = { id: 3, name: 'Theory', instruments: [], createdAt: 200 };
const session = (bookId, instrument, startedAt) => ({ bookId, instrument, startedAt });
const into = (bookId, instrument) => ({ bookId, instrument });

/** Each row as text, so the lists below read like the screen. */
const rows = (...args) => choices(...args).map(({ heading, name, note, part }) =>
  (heading ? `# ${heading}` : [part ? '- ' : '', name, note && ` (${note})`].filter(Boolean).join('')));

test('nothing is asked with one journal and at most one instrument', () => {
  assert.equal(asks([mine]), false);
  assert.equal(asks([plain]), false);
  assert.equal(asks([early]), true);
  assert.equal(asks([mine, plain]), true);
});

test('recording starts on the journal and instrument of the newest session', () => {
  const books = [mine, early, plain];
  assert.deepEqual(lastUsed(books, [session(2, 'Harpsichord', 300), session(1, 'Viola', 250)]), into(2, 'Harpsichord'));
  assert.deepEqual(lastUsed(books, [session(3, null, 300)]), into(3, null));
  // A single instrument is recorded even if the last session had none.
  assert.deepEqual(lastUsed([mine], [session(1, null, 300)]), into(1, 'Viola'));
  assert.deepEqual(lastUsed([mine], []), into(1, 'Viola'));
});

test('recording starts on a journal made since the newest session', () => {
  const books = [mine, early, plain];
  assert.deepEqual(lastUsed(books, [session(1, 'Viola', 150)]), into(3, null));
  assert.deepEqual(lastUsed([mine, early], [session(1, 'Viola', 50)]), into(2, 'Baroque violin'));
  assert.deepEqual(lastUsed([mine, early], []), into(2, 'Baroque violin'));
  // Made by a version that didn't say when.
  assert.deepEqual(lastUsed([mine, { ...early, createdAt: null }], [session(1, 'Viola', 50)]), into(1, 'Viola'));
});

test('recording starts on the choice made last', () => {
  const books = [mine, early, plain]; // the last one was made at 200
  const picked = (bookId, instrument, at) => ({ bookId, instrument, at });
  assert.deepEqual(lastUsed(books, [], picked(1, 'Viola', 210)), into(1, 'Viola'));
  assert.deepEqual(lastUsed(books, [session(3, null, 220)], picked(1, 'Viola', 210)), into(3, null));
  assert.deepEqual(lastUsed(books, [session(2, 'Harpsichord', 150)], picked(1, 'Viola', 190)), into(3, null));
  // The journal is gone, or the instrument is.
  assert.deepEqual(lastUsed(books, [session(2, 'Harpsichord', 205)], picked(9, 'Viola', 210)), into(2, 'Harpsichord'));
  assert.deepEqual(lastUsed(books, [session(2, 'Harpsichord', 205)], picked(2, 'Viola da gamba', 210)), into(2, 'Harpsichord'));
});

test('an instrument that has left the journal isn’t started on', () => {
  const sessions = [session(2, 'Viola da gamba', 300), session(1, 'Viola', 290), session(2, null, 280), session(2, 'harpsichord', 270)];
  assert.deepEqual(lastUsed([mine, early], sessions), into(2, 'Harpsichord'));
  assert.deepEqual(lastUsed([mine, early], sessions.slice(0, 2)), into(2, 'Baroque violin'));
});

test('a choice is said in as few words as will do', () => {
  const books = [mine, early, plain];
  assert.deepEqual(describe(books, into(1, 'Viola')), { name: 'My journal', instrument: null });
  assert.deepEqual(describe(books, into(3, null)), { name: 'Theory', instrument: null });
  assert.deepEqual(describe(books, into(2, 'Harpsichord')), { name: 'Early music', instrument: 'Harpsichord' });
  assert.deepEqual(describe(books, into(2, null)), { name: 'Early music', instrument: 'No instrument' });
  assert.deepEqual(describe([early], into(2, 'Harpsichord')), { name: 'Harpsichord', instrument: null });
  // Not what the journal's name would suggest, so it's said.
  assert.deepEqual(describe(books, into(1, null)), { name: 'My journal', instrument: 'No instrument' });
  assert.deepEqual(describe(books, into(3, 'Piano')), { name: 'Theory', instrument: 'Piano' });
  assert.equal(describe(books, into(9, 'Piano')).instrument, 'Piano');
});

test('the list has each journal, with its instruments under it if there are several', () => {
  assert.deepEqual(rows([mine, early, plain]), ['My journal (Viola)', '# Early music', '- Baroque violin', '- Harpsichord', 'Theory']);
  assert.deepEqual(rows([mine, early, plain], { none: true }),
    ['My journal (Viola)', '# Early music', '- Baroque violin', '- Harpsichord', '- No instrument', 'Theory']);
  assert.deepEqual(rows([early]), ['Baroque violin', 'Harpsichord']);
  assert.deepEqual(rows([early], { none: true }), ['Baroque violin', 'Harpsichord', 'No instrument']);
});

test('a journal named after its only instrument says the name once', () => {
  const viola = { ...mine, name: 'viola' };
  assert.deepEqual(rows([viola, plain]), ['viola', 'Theory']);
  assert.deepEqual(rows([viola, plain], { none: true }), ['viola', 'Theory']);
  assert.deepEqual(choices([viola, plain])[0].value, into(1, 'Viola'));
  // With several, each is a choice of its own.
  assert.deepEqual(rows([{ ...viola, instruments: ['Viola', 'Violin'] }, plain]), ['# viola', '- Viola', '- Violin', 'Theory']);
});

test('a saved session is always offered what it has', () => {
  const books = [mine, early, plain];
  assert.deepEqual(rows(books, { none: true, current: into(2, 'Viola da gamba') }), ['My journal (Viola)', '# Early music',
    '- Baroque violin', '- Harpsichord', '- Viola da gamba (No longer in this journal)', '- No instrument', 'Theory']);
  assert.deepEqual(rows([mine, plain], { none: true, current: into(1, null) }), ['# My journal', '- Viola', '- No instrument', 'Theory']);
  assert.deepEqual(rows([mine, plain], { none: true, current: into(3, 'Oboe') }),
    ['My journal (Viola)', '# Theory', '- Oboe (No longer in this journal)', '- No instrument']);
  for (const current of [into(1, null), into(1, 'Viola'), into(2, 'Viola da gamba'), into(2, null), into(3, null), into(3, 'Oboe')]) {
    assert.ok(onOffer(books, current, { none: true, current }), JSON.stringify(current));
  }
});

test('a choice made earlier is dropped once its journal or instrument has gone', () => {
  assert.ok(onOffer([mine, early], into(2, 'Harpsichord')));
  assert.ok(!onOffer([mine], into(2, 'Harpsichord')));
  assert.ok(!onOffer([mine, { ...early, instruments: ['Baroque violin'] }], into(2, 'Harpsichord')));
  assert.ok(!onOffer([mine, early], into(2, null)), 'Practice has no “No instrument”');
  assert.ok(onOffer([mine, early], into(2, null), { none: true }));
});

test('an entry says where it belongs only when that isn’t plain', () => {
  const books = [mine, early, plain];
  const all = (...args) => placeOf(books, into(...args), false);
  const one = (...args) => placeOf(books, into(...args), true);
  assert.deepEqual(all(1, 'Viola'), { name: 'My journal', instrument: null });
  assert.deepEqual(all(2, 'Harpsichord'), { name: 'Early music', instrument: 'Harpsichord' });
  assert.deepEqual(one(1, 'Viola'), { name: null, instrument: null });
  assert.deepEqual(one(2, 'Harpsichord'), { name: null, instrument: 'Harpsichord' });
  // Not its journal's only instrument, so it's said.
  assert.deepEqual(one(1, 'Violin'), { name: null, instrument: 'Violin' });
  assert.deepEqual(one(3, 'Oboe'), { name: null, instrument: 'Oboe' });
  assert.deepEqual(one(1, 'viola'), { name: null, instrument: null });
  // Everything logged before journals has no instrument.
  assert.deepEqual(all(2, null), { name: 'Early music', instrument: null });
  assert.deepEqual(all(9, 'Piano'), { name: 'Another journal', instrument: 'Piano' });
});

test('with one journal, an entry says at most its instrument', () => {
  assert.deepEqual(placeOf([mine], into(1, null), false), { name: null, instrument: null });
  assert.deepEqual(placeOf([mine], into(1, 'Viola'), false), { name: null, instrument: null });
  assert.deepEqual(placeOf([early], into(2, 'Harpsichord'), false), { name: null, instrument: 'Harpsichord' });
});

test('an empty journal starts on its first instrument, whatever was used last', () => {
  assert.deepEqual(startIn(early, [session(1, 'Viola', 300)]), into(2, 'Baroque violin'));
  assert.deepEqual(startIn(plain, [session(1, 'Viola', 300)]), into(3, null));
});
