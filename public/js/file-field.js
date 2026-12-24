import { h } from './dom.js';

/**
 * A field for choosing a file or dropping one on it. The browser's own input lies over
 * it, unseen, and does the work. Returns `el`; `input`; and `show(name)`, which says
 * what was chosen, or that nothing is.
 */
export function fileField(label, props) {
  const action = h('span', { class: 'file-action' });
  const chosen = h('span', { class: 'file-name' });
  const over = (is) => () => box.classList.toggle('is-over', is);
  const input = h('input', { type: 'file', ...props, ondragenter: over(true), ondragleave: over(false), ondrop: over(false) });
  const box = h('span', { class: 'file-box' }, action, chosen, input);

  function show(name) {
    action.textContent = name ? 'Choose another' : 'Choose a file';
    // The styles show one of the two: a touch screen has nothing to drop.
    chosen.replaceChildren(...(name ? [name]
      : [h('span', { class: 'file-drop' }, 'or drop it here'), h('span', { class: 'file-none' }, 'No file chosen')]));
    box.classList.toggle('has-file', Boolean(name));
  }

  show();
  return { el: h('label', {}, label, box), input, show };
}
