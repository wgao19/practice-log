const MIN = 60_000;

export function duration(ms) {
  const minutes = Math.floor(ms / MIN);
  if (minutes === 0) return ms >= 1000 ? 'under 1 min' : '0 min';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
}

export function clock(ms) {
  const s = Math.floor(ms / 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

export const plural = (n, word, many = `${word}s`) => `${n.toLocaleString()} ${n === 1 ? word : many}`;

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
export const time = (ms) => timeFormat.format(ms);
export const timeRange = (from, to) => `${time(from)} – ${time(to)}`;

// Days are plain dates, so they are formatted in UTC to come out unchanged.
export const day = (value, options) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options }).format(new Date(value));
