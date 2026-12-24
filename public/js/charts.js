import { h } from './dom.js';
import { day as formatDay, duration, plural } from './format.js';
import { mapDays } from './stats.js';

const MIN = 60_000;

/** Shows `data-tip` / `data-tip-value` of whichever mark the pointer is on. */
export function withTooltip(el) {
  const value = h('strong');
  const label = h('span');
  const tip = h('div', { class: 'tooltip', hidden: true, 'aria-hidden': 'true' }, value, label);
  document.body.append(tip);

  const show = (e) => {
    const mark = e.target.closest('[data-tip]');
    tip.hidden = !mark;
    if (!mark) return;
    value.textContent = mark.dataset.tipValue;
    label.textContent = mark.dataset.tip;
    const box = mark.getBoundingClientRect();
    const half = tip.offsetWidth / 2;
    const x = Math.min(Math.max(box.left + box.width / 2, half + 8), document.documentElement.clientWidth - half - 8);
    const top = (mark.querySelector('.bar') ?? mark).getBoundingClientRect().top;
    tip.style.left = `${x}px`;
    tip.style.top = `${top - 8}px`;
  };
  const hide = () => { tip.hidden = true; };
  el.addEventListener('pointerover', show);
  el.addEventListener('pointerdown', show);
  el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  window.addEventListener('scroll', hide, { passive: true });
  return { el, stop() { window.removeEventListener('scroll', hide); tip.remove(); } };
}

/**
 * A pencil as long as the time it stands for: yellow for practice, eraser for
 * time taken off. `fullMs` fills the width. A longer time does too, with a cut
 * through the pencil to show that it isn't drawn to scale.
 */
export function pencil(ms, offMs, fullMs) {
  const total = ms + offMs;
  const width = Math.max(fullMs, total);
  const part = (cls, value) => h('span', { class: cls, style: { 'flex-basis': `${(value / width) * 100}%` } });
  return h('div', { class: total > fullMs ? 'pencil pencil-cut' : 'pencil', 'aria-hidden': 'true' }, h('div', { class: 'pencil-body' },
    offMs >= MIN && part('pencil-off', offMs), part('pencil-on', ms)));
}

/** `data` is [{ label, short, ms }]; `short` is the axis label, blank to skip it. */
export function barChart(data, title) {
  const top = Math.max(...data.map((d) => d.ms));
  const step = [10, 15, 30, 60, 120, 300, 600, 1200, 3000, 6000].map((m) => m * MIN).find((s) => top / s <= 4) ?? 12000 * MIN;
  const max = Math.max(1, Math.ceil(top / step)) * step;
  const percent = (ms) => `${(ms / max) * 100}%`;
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);

  return h('div', { class: 'bar-chart', role: 'img', 'aria-label': `${title}. The same figures are in the table below.` },
    h('div', { class: 'plot' },
      ticks.map((t) => h('div', { class: 'tick', style: { bottom: percent(t) } },
        h('span', {}, t ? duration(t) : '0'))),
      h('div', { class: 'bars' }, data.map((d) =>
        h('div', { class: 'slot', 'data-tip': d.label, 'data-tip-value': duration(d.ms) },
          h('div', { class: 'bar', style: { height: percent(d.ms) } }))))),
    h('div', { class: 'x-axis' }, data.map((d) => h('div', {}, h('span', {}, d.short)))));
}

export function dataTable(data, heading) {
  return h('details', { class: 'table-view' },
    h('summary', {}, 'Show as a table'),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, heading), h('th', { scope: 'col' }, 'Time'))),
      h('tbody', {}, data.toReversed().map((d) =>
        h('tr', {}, h('th', { scope: 'row' }, d.label), h('td', {}, duration(d.ms)))))));
}

/** How a period splits between session types. `data` is [{ name, ms, count }], none of them empty. */
export function typeTable(data) {
  const all = data.reduce((sum, d) => sum + d.ms, 0);
  return h('table', { class: 'by-type' },
    h('caption', {}, 'By type'),
    h('thead', {}, h('tr', {}, ['Type', 'Sessions', 'Time'].map((text) => h('th', { scope: 'col' }, text)))),
    h('tbody', {}, data.map((d) => h('tr', {},
      h('th', { scope: 'row' }, d.name,
        h('div', { class: 'share', 'aria-hidden': 'true' }, h('div', { style: { width: `${(d.ms / all) * 100}%` } }))),
      h('td', {}, d.count.toLocaleString()),
      h('td', {}, duration(d.ms))))));
}

const LEVELS = [30, 60, 120, 180];
const level = (ms) => (ms ? 1 + LEVELS.filter((min) => ms >= min * MIN).length : 0);

/**
 * A year of days, one column per week, darker for more time. `period` is from
 * `pastYear` or `calendarYear`, and `name` is what to call it: 'the past year'. Where
 * it's too wide for the screen, `fromEnd` starts it at the last day.
 */
export function yearMap(totals, period, name, fromEnd) {
  const { weeks, days, months } = mapDays(period);
  const cells = days.map((day) => {
    if (!day) return h('div');
    const ms = totals.get(day) ?? 0;
    return h('div', {
      class: 'cell', 'data-level': level(ms),
      'data-tip': formatDay(day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
      'data-tip-value': ms ? duration(ms) : 'No time logged',
    });
  });
  // One in the last columns wouldn't fit.
  const labels = months.filter(({ column }) => column < 52).map(({ day, column }) =>
    h('span', { style: { 'grid-column': String(column) } }, formatDay(day, { month: 'short' })));
  const active = days.filter((day) => totals.get(day)).length;
  const scroller = h('div', { class: 'year-scroll' },
    h('div', { class: 'year', style: { '--weeks': String(weeks) }, role: 'img', 'aria-label': `Time on each day of ${name}: ${plural(active, 'day')} played. The journal lists every session.` },
      h('div', { class: 'year-months' }, labels),
      h('div', { class: 'year-cells' }, cells)));
  if (fromEnd) requestAnimationFrame(() => {
    scroller.scrollLeft += cells.at(-1).getBoundingClientRect().right - scroller.getBoundingClientRect().right;
  });

  const key = ['None', 'Under 30 min', '30 min+', '1 h+', '2 h+', '3 h+'];
  return h('div', {}, scroller, h('div', { class: 'year-key' }, key.map((text, i) =>
    h('span', {}, h('i', { class: 'cell', 'data-level': i }), text))));
}
