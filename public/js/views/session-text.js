import { h } from '../dom.js';
import { day as formatDay, duration, timeRange } from '../format.js';

// Notes can be long, and this is also what a screen reader calls the tick box.
const brief = (text) => (text.length > 160 ? `${text.slice(0, 160).trimEnd()}…` : text);

/** What a row with a tick box says about a session: its title or notes, and when it was. `ms` is its length. */
export function sessionText({ day, startedAt, endedAt }, title, ms, more = '') {
  const date = formatDay(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return h('span', { class: 'event-text' },
    h('span', { class: 'event-title' }, brief(title)),
    h('span', { class: 'event-when' }, `${date}, ${timeRange(startedAt, endedAt)} (${duration(ms)})${more}`));
}
