import { h } from './dom.js';
import { day as formatDay } from './format.js';
import { addDays, addMonths, localDay, monthWeeks, sameDayIn } from './stats.js';
import { now } from './store.js';

const FIRST = '1970-01-01'; // the server takes nothing earlier
const WEEK = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays('2024-01-01', n)); // a Monday to a Sunday
const MONTH = { month: 'long', year: 'numeric' };
let fields = 0;

/**
 * A date, picked from a calendar: the browser's own can't be given the app's colors.
 * `max` is the last day that can be picked. Returns `el`, to put on the page; `input`,
 * a hidden field with the value, which gets an `input` event when a day is picked;
 * `button`, to focus or describe; and `show()`, to call after setting `input.value`.
 */
export function dateField(label, { max, ...props }) {
  const id = `date-${++fields}`;
  const input = h('input', { type: 'hidden', ...props });
  const text = h('span', { id: `${id}-value` });
  const button = h('button', {
    class: 'date-button', type: 'button', popovertarget: id, 'aria-haspopup': 'dialog', 'aria-labelledby': `${id}-label ${id}-value`,
  }, text);

  let cursor; // the day that has the focus, or would
  let byMonth = false; // choosing a month instead of a day
  const title = h('button', { class: 'calendar-title', type: 'button', onclick: () => { byMonth = !byMonth; draw(true); } });
  const turn = (n, to) => h('button', { class: `calendar-turn ${to}`, type: 'button', onclick: () => { move(n * (byMonth ? 12 : 1)); draw(); } });
  const back = turn(-1, 'is-back');
  const on = turn(1, 'is-on');
  const body = h('div', { onkeydown: onKey });
  const calendar = h('div', {
    class: 'calendar', id, popover: 'auto', role: 'dialog', 'aria-labelledby': `${id}-label`,
    onbeforetoggle: (e) => {
      if (e.newState !== 'open') return;
      cursor = clamp(input.value || max);
      byMonth = false;
      calendar.style.visibility = 'hidden'; // until it's in place
      draw();
    },
    ontoggle: (e) => {
      if (e.newState !== 'open') return window.removeEventListener('resize', place);
      window.addEventListener('resize', place);
      place();
      calendar.style.visibility = '';
      calendar.scrollIntoView({ block: 'nearest' });
      focusCursor();
    },
    // Tabbing on to the next field closes it, so it doesn't cover what has the focus.
    onfocusout: ({ relatedTarget: to }) => {
      if (to && to !== button && !calendar.contains(to)) calendar.hidePopover();
    },
  }, h('div', { class: 'calendar-head' }, back, title, on), body);

  const clamp = (day) => (day > max ? max : day < FIRST ? FIRST : day);
  const move = (months) => { cursor = clamp(sameDayIn(cursor, months)); };
  const focusCursor = () => body.querySelector('[tabindex="0"]').focus({ preventScroll: true });

  /** Under the field, or above it if there's only room there. */
  function place() {
    if (!button.isConnected) return window.removeEventListener('resize', place);
    const at = button.getBoundingClientRect();
    const gap = 8;
    const { offsetWidth: width, offsetHeight: height } = calendar;
    const room = document.documentElement.clientWidth - width;
    const above = at.bottom + gap + height > window.innerHeight && at.top > height + gap;
    calendar.style.left = `${Math.max(0, Math.min(at.left, room - gap)) + window.scrollX}px`;
    calendar.style.top = `${(above ? at.top - gap - height : at.bottom + gap) + window.scrollY}px`;
  }

  function choice(day, words, name, { picked, current, disabled }, onclick) {
    return h('button', {
      type: 'button', disabled, tabindex: day === cursor ? 0 : -1, 'aria-label': name, 'aria-pressed': String(picked), 'aria-current': current, onclick,
    }, words);
  }

  function days() {
    const today = localDay(now());
    return h('table', {},
      h('thead', {}, h('tr', {}, WEEK.map((day) => h('th', { scope: 'col', abbr: formatDay(day, { weekday: 'long' }) }, formatDay(day, { weekday: 'short' }))))),
      h('tbody', {}, monthWeeks(cursor).map((week) => h('tr', {}, week.map((day) => h('td', {}, day && choice(
        day, String(Number(day.slice(8))), formatDay(day, { weekday: 'long', day: 'numeric', ...MONTH }),
        { picked: day === input.value, current: day === today && 'date', disabled: day > max || day < FIRST },
        () => pick(day))))))));
  }

  function months() {
    return h('div', { class: 'calendar-months' }, Array.from({ length: 12 }, (_, i) => {
      const first = addMonths(`${cursor.slice(0, 4)}-01-01`, i);
      const here = first.slice(0, 7) === cursor.slice(0, 7);
      return choice(here ? cursor : first, formatDay(first, { month: 'short' }), formatDay(first, MONTH),
        { picked: first.slice(0, 7) === input.value.slice(0, 7), disabled: first > max },
        () => { cursor = clamp(sameDayIn(cursor, i + 1 - Number(cursor.slice(5, 7)))); byMonth = false; draw(true); });
    }));
  }

  function draw(focus) {
    title.textContent = formatDay(cursor, byMonth ? { year: 'numeric' } : MONTH);
    title.setAttribute('aria-label', byMonth ? `${title.textContent}, back to days` : `${title.textContent}, choose a month`);
    title.setAttribute('aria-expanded', String(byMonth));
    const unit = byMonth ? 4 : 7; // how much of a day is compared: its year, or its month
    back.setAttribute('aria-label', byMonth ? 'Previous year' : 'Previous month');
    on.setAttribute('aria-label', byMonth ? 'Next year' : 'Next month');
    const had = document.activeElement;
    back.disabled = cursor.slice(0, unit) <= FIRST.slice(0, unit);
    on.disabled = cursor.slice(0, unit) >= max.slice(0, unit);
    if ((had === back && back.disabled) || (had === on && on.disabled)) title.focus();
    body.replaceChildren(byMonth ? months() : days());
    if (focus) focusCursor();
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = (n) => { if (byMonth) move(n); else cursor = clamp(addDays(cursor, n)); };
    const weekday = (new Date(cursor).getUTCDay() + 6) % 7;
    const keys = {
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      ArrowUp: () => step(byMonth ? -3 : -7),
      ArrowDown: () => step(byMonth ? 3 : 7),
      Home: () => !byMonth && step(-weekday),
      End: () => !byMonth && step(6 - weekday),
      PageUp: () => move(byMonth || e.shiftKey ? -12 : -1),
      PageDown: () => move(byMonth || e.shiftKey ? 12 : 1),
    };
    if (!Object.hasOwn(keys, e.key)) return;
    e.preventDefault();
    keys[e.key]();
    draw(true);
  }

  function pick(day) {
    input.value = day;
    show();
    calendar.hidePopover(); // gives the focus back to the button
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function show() {
    const words = input.value ? formatDay(input.value, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Choose a date';
    if (text.textContent !== words) text.textContent = words;
  }

  show();
  return { el: h('div', { class: 'date-field' }, h('span', { class: 'field-label', id: `${id}-label` }, label), input, button, calendar), input, button, show };
}
