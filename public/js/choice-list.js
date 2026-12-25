import { h } from './dom.js';

let lists = 0;

/**
 * A button that opens a list to choose one thing from: a sheet from the bottom on phones, and
 * beside the button on wider screens. `title()` heads the list, or `label()` names it for screen
 * readers only. `rows()` gives `{ heading }` or `{ name, note, part, current, value }`. They are
 * called as it opens. `foot` is a link, as `{ text, href }`. With `end`, the list lines up with
 * the button's right edge instead of its left. Returns `button`, to fill in, and `el`, which
 * holds both.
 *
 * It's a modal dialog rather than a popover, because pressing beside a popover also presses
 * whatever is there.
 */
export function choiceList({ title, label, rows, onpick, foot, end = false, ...props }) {
  const id = `choices-${++lists}`;
  const button = h('button', { type: 'button', 'aria-haspopup': 'dialog', ...props, onclick: open });
  const list = h('dialog', {
    class: 'choices', id, 'aria-labelledby': title && `${id}-title`,
    onclick: (e) => { if (isOutside(e)) list.close(); },
    onclose: closed,
  });

  function open() {
    if (list.open) return;
    const row = ({ heading, name, note, part, current, value }) => (heading ? h('h3', {}, heading)
      : h('button', {
        type: 'button', class: part ? 'part' : 'whole', 'aria-current': current && 'true',
        onclick: () => { list.close(); onpick(value); },
      }, h('b', {}, name), note && h('span', {}, note)));
    if (label) list.setAttribute('aria-label', label());
    list.replaceChildren(
      ...(title ? [h('h2', { id: `${id}-title` }, title())] : []),
      ...rows().map(row),
      // Takes the place of the entry that open() added, so Back returns to this page.
      ...(foot ? [h('a', { class: 'link apart', href: foot.href, onclick: (e) => { e.preventDefault(); location.replace(foot.href); } }, foot.text)] : []));
    // An entry for Back to undo. Not every browser closes a dialog with it.
    if (!history.state?.choosing) history.pushState({ choosing: true }, '');
    window.addEventListener('popstate', back);
    window.addEventListener('resize', place);
    list.showModal();
    place();
    const at = list.querySelector('[aria-current]') ?? list.querySelector('button');
    at?.focus();
    at?.scrollIntoView({ block: 'nearest' });
  }

  function back() {
    if (list.isConnected) list.close();
    else tidy(); // the page changed under it
  }

  function closed() {
    tidy();
    if (history.state?.choosing) history.back();
    button.focus(); // Safari doesn't do this itself, because pressing a button there doesn't focus it
  }

  function tidy() {
    window.removeEventListener('popstate', back);
    window.removeEventListener('resize', place);
  }

  function isOutside({ target, clientX: x, clientY: y }) {
    const { left, right, top, bottom } = list.getBoundingClientRect();
    return target === list && (x < left || x > right || y < top || y > bottom);
  }

  /** Under the button, or above it if there's more room there. On phones the styles place it. */
  function place() {
    if (!list.isConnected) return tidy();
    list.style.cssText = '';
    if (getComputedStyle(list).position === 'fixed') return;
    const at = button.getBoundingClientRect();
    const gap = 8;
    const below = window.innerHeight - at.bottom - 2 * gap;
    const over = at.top - 2 * gap;
    const above = list.offsetHeight > below && over > below;
    list.style.maxHeight = `min(32rem, ${Math.max(above ? over : below, 200)}px)`;
    const { offsetWidth: width, offsetHeight: height } = list;
    const room = document.documentElement.clientWidth - width;
    list.style.left = `${Math.max(0, Math.min(end ? at.right - width : at.left, room - gap)) + window.scrollX}px`;
    list.style.top = `${(above ? at.top - gap - height : at.bottom + gap) + window.scrollY}px`;
  }

  return { button, el: h('div', { class: 'choice' }, button, list) };
}
