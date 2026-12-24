import { barChart, dataTable, pencil, typeTable, withTooltip, yearMap } from '../charts.js';
import { h } from '../dom.js';
import { day as formatDay, duration, plural } from '../format.js';
import {
  addDays, buckets, calendarYear, currentStreak, localDay, longestStreak, monthsIn, pastYear, periodSummary, sumBetween, totalsByDay,
  typesIn, typeTotals, weekStart, yearsToChoose,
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

  // Nothing to split for someone who only logs practice.
  const typeSplit = (types) => (onlyPractice || !types.length ? [] : [typeTable(types.map((t) => ({ ...t, name: TYPES[t.type].name })))]);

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
    byType.replaceChildren(...typeSplit(typeTotals(sessions, Object.keys(TYPES), range, count, today)));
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
    lookBack(sessions, totals, today, typeSplit)));
  return { el, leave: stop };
}

/** The past year, or a calendar year picked from those with sessions. */
function lookBack(sessions, totals, today, typeSplit) {
  const years = yearsToChoose(sessions, today);
  if (!years.length) return h('section', {}, h('h2', {}, 'The past year'), yearMap(totals, pastYear(today), 'the past year', true));

  // A session started further east can be dated tomorrow. It counts in its year.
  const last = sessions.reduce((day, s) => (s.day > day ? s.day : day), today);
  const title = h('h2');
  const body = h('div');
  const choices = [['', 'Past year'], ...years.map((year) => [year, year])];
  const buttons = h('div', { class: choices.length > 4 ? 'segments many' : 'segments', role: 'group', 'aria-label': 'Year to look back at' },
    choices.map(([year, text]) => h('button', { type: 'button', 'data-year': year, onclick: () => draw(year) }, text)));

  function draw(year) {
    const period = year ? calendarYear(year, last) : pastYear(today);
    const { ms, count, days } = periodSummary(sessions, period);
    title.textContent = year || 'The past year';
    for (const button of buttons.children) button.setAttribute('aria-pressed', String(button.dataset.year === year));
    body.replaceChildren(
      h('p', { class: 'year-total' }, h('span', { class: 'tile-value' }, duration(ms)), ' ',
        h('span', { class: 'tile-note' }, `${plural(count, 'session')} on ${plural(days, 'day')}`)),
      yearMap(totals, period, year || 'the past year', !year || year >= today.slice(0, 4)),
      ...(year ? monthBars(period, year) : []),
      ...typeSplit(typesIn(sessions, Object.keys(TYPES), period)));
  }

  // Not for the past year: the chart above has 12 months, and this would start partway through one.
  function monthBars(period, year) {
    const data = monthsIn(totals, period).map(({ from, ms }) =>
      ({ ms, label: longLabel('month', from), short: formatDay(from, { month: 'short' }) }));
    return [h('h3', {}, 'Time each month'), barChart(data, `Time each month of ${year}`), dataTable(data, 'Month')];
  }

  draw('');
  return h('section', { class: 'look-back' }, h('div', { class: 'section-head' }, title, buttons), body);
}

function longLabel(unit, from) {
  if (unit === 'day') return formatDay(from, { weekday: 'short', day: 'numeric', month: 'short' });
  if (unit === 'month') return formatDay(from, { month: 'long', year: 'numeric' });
  const short = { day: 'numeric', month: 'short' };
  return `${formatDay(from, short)} – ${formatDay(addDays(from, 6), short)}`;
}
