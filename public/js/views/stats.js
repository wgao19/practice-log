import { barChart, dataTable, pencil, typeTable, withTooltip, yearMap } from '../charts.js';
import { h } from '../dom.js';
import { day as formatDay, duration, plural } from '../format.js';
import {
  addDays, buckets, currentStreak, localDay, longestStreak, sumBetween, totalsByDay, typeTotals, weekStart,
} from '../stats.js';
import { finished, now } from '../store.js';
import { TYPES } from '../types.js';

const RANGES = {
  day: { button: '30 days', title: 'Time each day', heading: 'Day', count: 30, every: 7 },
  week: { button: '12 weeks', title: 'Time each week', heading: 'Week', count: 12, every: 3 },
  month: { button: '12 months', title: 'Time each month', heading: 'Month', count: 12, every: 1 },
};
let range = 'day';

export function statsView() {
  const sessions = finished();
  if (!sessions.length) {
    return {
      el: h('div', { class: 'page' }, h('h1', {}, 'Stats'), h('p', { class: 'empty' },
        'Your totals and charts start with your first session. ',
        h('a', { href: '#/practice' }, 'Start a session'))),
    };
  }

  const today = localDay(now());
  const totals = totalsByDay(sessions);
  const week = weekStart(today);
  const thisWeek = sumBetween(totals, week, addDays(week, 7));
  // Compare like with like: last week only up to the same weekday.
  const lastWeek = sumBetween(totals, addDays(week, -7), addDays(today, -6));
  const longerWeek = Math.max(thisWeek, lastWeek);
  const all = [...totals.values()].reduce((a, b) => a + b, 0);
  const daysPlayed = [...totals.values()].filter(Boolean).length;
  const streak = currentStreak(totals, today);
  const onlyPractice = sessions.every((s) => s.type === 'practice');

  const tile = (label, value, note) => h('div', { class: 'tile' },
    h('dt', {}, label), h('dd', {}, h('span', { class: 'tile-value' }, value), h('span', { class: 'tile-note' }, note)));

  const chart = h('div');
  const byType = h('div');
  const title = h('h2');
  const buttons = h('div', { class: 'segments', role: 'group', 'aria-label': 'Time range' });
  function draw() {
    const { title: text, heading, count, every } = RANGES[range];
    title.textContent = text;
    const data = buckets(totals, range, count, today).map(({ from, ms }, i) => ({
      ms,
      label: longLabel(range, from),
      short: (count - 1 - i) % every === 0
        ? formatDay(from, range === 'month' ? { month: 'short' } : { day: 'numeric', month: 'short' })
        : '',
    }));
    chart.replaceChildren(barChart(data, text), dataTable(data, heading));
    const types = onlyPractice ? [] : typeTotals(sessions, Object.keys(TYPES), range, count, today);
    byType.replaceChildren(...(types.length ? [typeTable(types.map((t) => ({ ...t, name: TYPES[t.type].name })))] : []));
    buttons.replaceChildren(...Object.entries(RANGES).map(([key, r]) => h('button', {
      type: 'button', 'aria-pressed': String(key === range), 'data-key': key,
      onclick: () => {
        range = key;
        draw();
        buttons.querySelector(`[data-key=${key}]`).focus();
      },
    }, r.button)));
  }
  draw();

  const { el, stop } = withTooltip(h('div', { class: 'page wide' },
    h('h1', {}, 'Stats'),
    h('div', { class: 'week' },
      h('h2', {}, 'This week'),
      h('p', { class: 'week-value' }, duration(thisWeek)),
      thisWeek > 0 && pencil(thisWeek, 0, longerWeek),
      h('p', { class: 'tile-note' }, `${duration(lastWeek)} by this point last week`),
      lastWeek > 0 && h('div', { class: 'week-scale', 'aria-hidden': 'true' },
        h('div', { class: 'week-last', style: { width: `${(lastWeek / longerWeek) * 100}%` } }))),
    h('dl', { class: 'tiles' },
      tile('Current streak', plural(streak, 'day'), `Longest: ${plural(longestStreak(totals), 'day')}`),
      tile('Average day', duration(daysPlayed ? all / daysPlayed : 0), 'On days you played'),
      tile('All time', duration(all), `${plural(sessions.length, 'session')} on ${plural(daysPlayed, 'day')}`)),
    h('section', {}, h('div', { class: 'section-head' }, title, buttons), chart, byType),
    h('section', {}, h('h2', {}, 'The past year'), yearMap(totals, today))));
  return { el, leave: stop };
}

function longLabel(unit, from) {
  if (unit === 'day') return formatDay(from, { weekday: 'short', day: 'numeric', month: 'short' });
  if (unit === 'month') return formatDay(from, { month: 'long', year: 'numeric' });
  const short = { day: 'numeric', month: 'short' };
  return `${formatDay(from, short)} – ${formatDay(addDays(from, 6), short)}`;
}
