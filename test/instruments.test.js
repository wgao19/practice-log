import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OFFERED, findInstrument, listInstruments, tidyName } from '../public/js/instruments.js';

test('a typed instrument that’s already there is found in any capitals', () => {
  assert.equal(OFFERED.length, 24);
  assert.equal(findInstrument(OFFERED, 'fRENCH Horn'), 'French horn');
  assert.equal(findInstrument([...OFFERED, 'Viola d’amore'], 'viola D’AMORE'), 'Viola d’amore');
  assert.equal(findInstrument(OFFERED, 'Theorbo'), undefined);
});

test('a name is tidied, and is empty when there’s nothing to see', () => {
  assert.equal(tidyName('  Viola \n d’amore '), 'Viola d’amore');
  assert.equal(tidyName('Fu\u0308nf'), 'F\u00fcnf');
  for (const text of ['', '  ', '\u200b', '\u2060\u3164', '\u2800', '\u202e\ufeff']) assert.equal(tidyName(text), '');
  for (const text of ['二胡', '👩\u200d🎤', '7']) assert.equal(tidyName(text), text);
});

test('a list of instruments reads as one phrase, but typed ones keep their capitals', () => {
  assert.equal(listInstruments([]), '');
  assert.equal(listInstruments(['Violin', 'Viola', 'French horn', 'English horn']), 'Violin, viola, French horn, English horn');
});
