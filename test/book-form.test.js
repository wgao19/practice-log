import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changes, newDraft } from '../public/js/views/book-form.js';

test('an instrument added to a journal’s form is a change to save', () => {
  for (const instruments of [[], ['Viola']]) {
    const draft = newDraft({ id: 1, name: 'My journal', instruments });
    assert.deepEqual(changes(draft), {});
    draft.ticked.push('Theorbo');
    assert.deepEqual(changes(draft), { instruments: [...instruments, 'Theorbo'] });
  }
});
