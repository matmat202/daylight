// Daylight — equinoxes and solstices. Pure logic, no DOM; the page and the suite import it.
//
// The instants are the US Naval Observatory's own, to its minute, for 1900–2100
// (seasons-data.js, built by build_seasons.py). What this file adds is the town: the local
// date and clock of each one. The December 2026 solstice is 20:50 UT, which is 21 December
// at 2:50 PM in Monterrey but 22 December at 5:50 AM in Tokyo.

import { FIRST, MINUTES } from './seasons-data.js';
import { ymdIn } from './sun-logic.js';

export const KEYS = ['march', 'june', 'september', 'december'];
const DAY = 86400e3;

// The four instants of a year (ms UT, March first), or null outside the table.
export function seasonsOf(year) {
  const row = MINUTES[year - FIRST];
  if (!row || year < FIRST) return null;
  return row.map((min, i) => ({ key: KEYS[i], ms: Date.UTC(year, 0, 1) + min * 60e3 }));
}

// The next `n` of them on or after local date `date` in zone `tz`, each with its local date.
// Fewer, or none, past the end of the table.
export function nextSeasons(date, tz, n = 2) {
  const out = [];
  for (let y = date[0]; y <= date[0] + 1 && out.length < n; y++) {
    for (const s of seasonsOf(y) || []) {
      const d = ymdIn(s.ms, tz);
      if (dayGap(date, d) >= 0 && out.length < n) out.push({ ...s, date: d });
    }
  }
  return out;
}

// Whole days from local date a to local date b.
export function dayGap(a, b) { return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / DAY); }

// Inside the tropics the summer/winter names describe nothing about the weather, so the
// event keeps its month: "December solstice". Outside, the hemisphere decides.
export const TROPIC = 23.44;
const NORTH = { march: 'spring equinox', june: 'summer solstice', september: 'autumn equinox', december: 'winter solstice' };
const SOUTH = { march: 'autumn equinox', june: 'winter solstice', september: 'spring equinox', december: 'summer solstice' };
export function seasonName(key, lat) {
  if (Math.abs(lat) < TROPIC) return `${key[0].toUpperCase()}${key.slice(1)} ${key === 'march' || key === 'september' ? 'equinox' : 'solstice'}`;
  return (lat > 0 ? NORTH : SOUTH)[key];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const on = (d, year) => `${d[2]} ${MONTHS[d[1] - 1]}${d[0] === year ? '' : ` ${d[0]}`}`;

// "Winter solstice in 9 days, 21 December at 2:50 PM · then spring equinox 20 March 2027 at
// 8:46 AM". `t(ms)` is the town's clock. Empty when the table has nothing left.
export function seasonWords(list, date, lat, t) {
  return list.map((s, i) => {
    const name = seasonName(s.key, lat), gap = dayGap(date, s.date);
    if (i) return `then ${name} ${on(s.date, date[0])} at ${t(s.ms)}`;
    const when = gap === 0 ? `today at ${t(s.ms)}` : gap === 1 ? `tomorrow, ${on(s.date, date[0])} at ${t(s.ms)}`
      : `in ${gap} days, ${on(s.date, date[0])} at ${t(s.ms)}`;
    return `${name[0].toUpperCase()}${name.slice(1)} ${when}`;
  }).join(' · ');
}
