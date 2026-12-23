import { onWidth, svg, h } from './dom.js';

const MIN = 60_000;
const TOP = 10, GAP = 9, BOTTOM = TOP + GAP * 4;

/**
 * A session written on a staff. Practised time is inked, pauses are rests, and
 * a barline falls every few minutes. `getState` returns { startedAt, end, pauses, live }.
 */
export function staff(getState) {
  const el = h('div', { class: 'staff', 'aria-hidden': 'true' });
  let width = 0;

  function draw() {
    if (!width) return;
    const { startedAt, end, pauses, live } = getState();
    const elapsed = Math.max(0, end - startedAt);
    const bars = [5, 10, 15, 30, 60, 120, 240, 480];
    const span = live ? Math.max(30 * MIN, elapsed * 1.15) : Math.max(MIN, elapsed);
    const step = (bars.find((b) => span / (b * MIN) <= Math.max(3, width / 90)) ?? 1440) * MIN;
    const x = (ms) => (ms / span) * (width - 2) + 1;

    const lines = (from, to, cls) => to > from && svg('path', {
      class: cls,
      d: [0, 1, 2, 3, 4].map((i) => `M${x(from)} ${TOP + i * GAP}H${x(to)}`).join(''),
    });
    const nodes = [lines(0, span, 'staff-ahead')];

    let at = 0;
    for (const p of pauses) {
      const from = p.startedAt - startedAt;
      const to = (p.endedAt ?? end) - startedAt;
      nodes.push(lines(at, from, 'staff-played'));
      at = to;
      if (x(to) - x(from) >= 10) nodes.push(rest(x(from) + 3, x(to) - 3));
    }
    nodes.push(lines(at, elapsed, 'staff-played'));

    for (let t = step; t < span; t += step) {
      nodes.push(svg('path', { class: t <= elapsed ? 'staff-bar' : 'staff-bar staff-bar-ahead', d: `M${x(t)} ${TOP}V${BOTTOM}` }));
      if (x(t) < width - 26) {
        nodes.push(svg('text', { x: x(t), y: BOTTOM + 20, 'text-anchor': 'middle' }, label(t / MIN)));
      }
    }
    nodes.push(svg('path', { class: 'staff-bar', d: `M1 ${TOP}V${BOTTOM}` }));
    nodes.push(live
      ? svg('path', { class: 'staff-now', d: `M${x(elapsed)} ${TOP - 7}V${BOTTOM + 7}` })
      : svg('path', { class: 'staff-end', d: `M${width - 3} ${TOP}V${BOTTOM}` }));

    el.replaceChildren(svg('svg', { width, height: BOTTOM + 26 }, nodes));
  }

  onWidth(el, (w) => { width = w; draw(); });
  return { el, draw };
}

const label = (min) => (min >= 60 && min % 30 === 0 ? `${min / 60} h` : `${min} min`);

// The multi-bar rest: a heavy stroke between two uprights.
function rest(from, to) {
  const mid = TOP + GAP * 2;
  return svg('g', { class: 'staff-rest' },
    svg('path', { d: `M${from} ${mid - GAP}V${mid + GAP}M${to} ${mid - GAP}V${mid + GAP}`, 'stroke-width': 2 }),
    svg('path', { d: `M${from} ${mid}H${to}`, 'stroke-width': 7 }));
}
