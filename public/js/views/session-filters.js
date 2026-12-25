import { h } from '../dom.js';
import { TYPES } from '../types.js';

// What a search can be narrowed to, besides one type.
const ANY = { any: 'All sessions', notes: 'With notes' };

/**
 * A search through notes, and a choice of type. `matches(session)` says whether one is
 * wanted, and `onchange` is called when that changes.
 */
export function sessionFilters({ words = '', kind = 'any', onchange }) {
  const search = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', value: words, oninput: onchange });
  const only = h('select', { 'aria-label': 'Show', onchange },
    Object.entries({ ...ANY, ...Object.fromEntries(Object.entries(TYPES).map(([type, { name }]) => [type, name])) })
      .map(([value, name]) => h('option', { value }, name)));
  only.value = kind;
  return {
    el: h('div', { class: 'filters' }, search, only),
    search,
    only,
    matches: (s) => s.notes.toLowerCase().includes(search.value.trim().toLowerCase())
      && (only.value === 'any' || (only.value === 'notes' ? Boolean(s.notes) : s.type === only.value)),
    clear() { search.value = ''; only.value = 'any'; },
  };
}
