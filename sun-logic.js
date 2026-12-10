// Daylight — pure logic, no DOM. The page and the suite both import this file.
//
// Sun times are NOAA's solar-position equations (the ones behind NOAA's solar calculator
// spreadsheet), with sunrise and sunset when the sun's upper edge crosses the horizon
// after refraction: a zenith of 90.833°. Each event is re-solved three times with the sun's
// position at the previous answer's instant, which settles it to under a tenth of a second:
// the page prints the change since yesterday in seconds. The equations themselves are good
// to about a minute below the polar circles.

const RAD = Math.PI / 180, DEG = 180 / Math.PI;
const DAY = 86400e3;
export const ZENITH = 90.833;

// Julian day of 0h UTC on a calendar date.
export function jd0(y, m, d) { return Date.UTC(y, m - 1, d) / DAY + 2440587.5; }

// The sun at an instant (Julian day): declination (deg) and equation of time (minutes).
export function solar(jd) {
  const T = (jd - 2451545) / 36525;
  const L0 = (((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360) + 360) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T))
    + Math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * RAD) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * RAD);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * RAD);
  const decl = Math.asin(Math.sin(eps * RAD) * Math.sin(lambda * RAD)) * DEG;
  const y = Math.tan((eps / 2) * RAD) ** 2;
  const eot = 4 * DEG * (y * Math.sin(2 * L0 * RAD) - 2 * e * Math.sin(M * RAD)
    + 4 * e * y * Math.sin(M * RAD) * Math.cos(2 * L0 * RAD)
    - 0.5 * y * y * Math.sin(4 * L0 * RAD) - 1.25 * e * e * Math.sin(2 * M * RAD));
  return { decl, eot };
}

// cos of the hour angle at which the sun is at `zenith`; outside [-1, 1] it never gets there.
function cosH(lat, decl, zenith) {
  return Math.cos(zenith * RAD) / (Math.cos(lat * RAD) * Math.cos(decl * RAD)) - Math.tan(lat * RAD) * Math.tan(decl * RAD);
}

// The solar day around the local noon of calendar date y-m-d at longitude `lon` (east +).
// Returns instants in ms UTC. `polar` is 'day' when the sun never sets, 'night' when it
// never rises; rise and set are then null and `length` is 24 h or 0.
export function sunDay(y, m, d, lat, lon, zenith = ZENITH) {
  const base = jd0(y, m, d);
  let noonMin = 720 - 4 * lon;
  for (let i = 0; i < 2; i++) noonMin = 720 - 4 * lon - solar(base + noonMin / 1440).eot;
  const atNoon = solar(base + noonMin / 1440);
  const c = cosH(lat, atNoon.decl, zenith);
  const noon = Date.UTC(y, m - 1, d) + noonMin * 60e3;
  if (c > 1) return { noon, rise: null, set: null, length: 0, polar: 'night' };
  if (c < -1) return { noon, rise: null, set: null, length: DAY, polar: 'day' };
  const event = (sign) => {
    let t = noonMin + sign * 4 * Math.acos(c) * DEG;
    for (let i = 0; i < 3; i++) {
      const s = solar(base + t / 1440);
      const cc = Math.max(-1, Math.min(1, cosH(lat, s.decl, zenith)));
      t = 720 - 4 * lon - s.eot + sign * 4 * Math.acos(cc) * DEG;
    }
    return Date.UTC(y, m - 1, d) + t * 60e3;
  };
  const rise = event(-1), set = event(1);
  return { noon, rise, set, length: set - rise, polar: null };
}

// ---- calendar dates in a time zone ---------------------------------------------------

const ymdFmt = new Map();
// The calendar date an instant falls on in IANA zone `tz`, as [y, m, d].
export function ymdIn(ms, tz) {
  if (!ymdFmt.has(tz)) ymdFmt.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }));
  const [y, m, d] = ymdFmt.get(tz).format(new Date(ms)).split('-').map(Number);
  return [y, m, d];
}

export function addDays([y, m, d], n) {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
}

const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const same = (a, b) => cmp(a, b) === 0;

// The sun on a calendar date as the town keeps it. Where a zone sits far from its
// longitude's solar time (Samoa is UTC+13 at 172°W), the solar day computed for a date
// can have its noon on the next or previous local date; step to the one whose noon is on
// the date asked for.
export function sunOn(date, place, zenith = ZENITH) {
  let k = date;
  for (let i = 0; i < 3; i++) {
    const s = sunDay(k[0], k[1], k[2], place.lat, place.lon, zenith);
    const local = ymdIn(s.noon, place.tz);
    if (same(local, date)) return s;
    k = addDays(k, cmp(local, date) < 0 ? 1 : -1);
  }
  return sunDay(date[0], date[1], date[2], place.lat, place.lon, zenith);
}

// Civil twilight: the sun 6° below the horizon, when it is light enough to see outdoors
// without lamps. `first` and `last` are first and last light; `polar` 'day' here means it
// never gets dark (a white night: Anchorage, Trondheim and Tampere in June), and
// 'night' means it never gets that light.
export const CIVIL = 96;
export function lightOn(date, place) {
  const s = sunOn(date, place, CIVIL);
  return { first: s.rise, last: s.set, polar: s.polar };
}

// What the sun's own line leaves out: 'white' when the sun sets but it never gets dark,
// 'twilight' when the sun never rises but the day still gets light. Otherwise null.
export function lightKind(sun, light) {
  if (light.polar === 'day' && !sun.polar) return 'white';
  if (sun.polar === 'night' && !light.polar) return 'twilight';
  return null;
}

// Golden hour: the sun's centre between 6° above and 4° below the horizon, the low warm
// light photographers wait for. Geometric altitude, no refraction: the band is a convention,
// not an observation. `kind` is 'two' (a morning and an evening band), 'night' (the sun
// never sinks 4° below, so the evening band runs on through the night: `end` is when this
// morning's golden light, carried over from last night, ends; `start` is when tonight's
// begins), 'day' (the sun never climbs past
// 6°, so the whole lit day is golden), 'all' (both), 'high' (it never gets that low) or
// 'dark' (it never gets that high).
export const GOLD_HIGH = 84, GOLD_LOW = 94;
export function goldenOn(date, place) { return bandOn(date, place, GOLD_HIGH, GOLD_LOW); }

// Blue hour: the sun's centre between 4° and 6° below the horizon, the deep-blue band right
// after golden hour ends in the evening (and before it starts in the morning). Same kinds as
// goldenOn, read the same way: 'night' means the sun never sinks 6° below, so the evening's
// blue runs on until morning; 'day' means it never climbs above 4° below, so the only blue
// is around noon; 'high' and 'dark' mean there is none.
export const BLUE_HIGH = 94, BLUE_LOW = 96;
export function blueOn(date, place) { return bandOn(date, place, BLUE_HIGH, BLUE_LOW); }

// When the sun's centre is between zenith angles `high` and `low` (degrees, high < low).
function bandOn(date, place, high, low) {
  const hi = sunOn(date, place, high), lo = sunOn(date, place, low);
  if (hi.polar === 'day') return { kind: 'high' };
  if (lo.polar === 'night') return { kind: 'dark' };
  if (hi.polar === 'night') return lo.polar === 'day' ? { kind: 'all' } : { kind: 'day', start: lo.rise, end: lo.set };
  if (lo.polar === 'day') return { kind: 'night', start: hi.set, end: hi.rise };
  return { kind: 'two', morning: [lo.rise, hi.rise], evening: [hi.set, lo.set] };
}

// Where the sun is at an instant: the geometric altitude of its centre (no refraction) and
// its azimuth, degrees clockwise from north. The same two numbers as USNO's celnav Hc and Zn.
export function sunAt(ms, lat, lon) {
  const { decl, eot } = solar(ms / DAY + 2440587.5);
  const ha = (((((ms % DAY) + DAY) % DAY) / 60e3 + eot + 4 * lon) / 4 - 180) * RAD;
  const p = lat * RAD, d = decl * RAD;
  const alt = Math.asin(Math.max(-1, Math.min(1, Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(ha)))) * DEG;
  const az = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(p) - Math.tan(d) * Math.cos(p)) * DEG + 540) % 360;
  return { alt, az };
}

// Which way the sun rises and sets, and how high it gets at noon. Under the midnight sun
// `low` is how low it gets tonight (around the solar midnight after noon); otherwise null.
export function skyOn(date, place) {
  const s = sunOn(date, place), at = (ms) => sunAt(ms, place.lat, place.lon);
  return {
    rise: s.rise == null ? null : at(s.rise).az,
    set: s.set == null ? null : at(s.set).az,
    high: at(s.noon),
    low: s.polar === 'day' ? at(s.noon + DAY / 2) : null,
  };
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (az) => POINTS[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];
// "Sunrise in the ESE (115°), sunset in the WSW (245°) · at noon the sun is 42° up, in the south"
export function skyWords(k) {
  // Rounded, 360 is 0: due north. Without the wrap, a sun rising a shade west of north
  // prints "N (360°)" — 14 real place-days in the shipped data do (Vorkuta 2026-07-14).
  const way = (az) => `${compass(az)}${NB}(${Math.round(az) % 360}°)`;
  const side = (p) => (p.az > 90 && p.az < 270 ? 'south' : 'north');
  const deg = (a) => `${Math.round(Math.abs(a))}°`;
  const noon = k.high.alt >= 89.5 ? 'at noon the sun is straight overhead'
    : k.high.alt >= 0 ? `at noon the sun is ${deg(k.high.alt)} up, in the ${side(k.high)}`
    : `at noon the sun is still ${deg(k.high.alt)} below the horizon, in the ${side(k.high)}`;
  if (k.low) return `The sun circles the sky: ${deg(k.high.alt)} up at noon, in the ${side(k.high)}, and ${Math.round(k.low.alt) > 0 ? deg(k.low.alt) : 'just clear of the horizon'} at its lowest, in the ${side(k.low)}, around midnight`;
  if (k.rise == null) return noon[0].toUpperCase() + noon.slice(1);
  return `Sunrise in the ${way(k.rise)}, sunset in the ${way(k.set)} · ${noon}`;
}

// Day length for every day of a year in the town's calendar, in ms.
export function yearLengths(year, place) {
  const out = [];
  for (let k = [year, 1, 1]; k[0] === year; k = addDays(k, 1)) out.push(sunOn(k, place).length);
  return out;
}

// Sunrise and sunset for every day of a year on the town's own clock, for the sun-times
// chart: { rise, set } in minutes past that date's local midnight, or { polar } when the sun
// stays up or down. Near the midnight sun a sunset can fall after midnight (set > 1440) and a
// sunrise before it (rise < 0); the clock change shows as an hour's step.
export function yearClock(year, place) {
  const out = [];
  const at = (ms, k) => wall(ms, place.tz).minute + 1440 * Math.sign(cmp(ymdIn(ms, place.tz), k));
  for (let k = [year, 1, 1]; k[0] === year; k = addDays(k, 1)) {
    const s = sunOn(k, place);
    out.push(s.polar ? { polar: s.polar } : { rise: at(s.rise, k), set: at(s.set, k) });
  }
  return out;
}

// Every day of one month in the town's calendar, for the month table: { k, wd, rise, set,
// length, polar, change, clocks }. `change` is the day length against the day before (null
// when both days are the same polar day or night, as the card leaves it out); `clocks` is
// { dir: 'forward' | 'back', min } on the first day whose noon is on a new UTC offset, the
// day a reader sees sunrise jump by an hour.
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function monthDays(year, month, place) {
  const out = [];
  let k = [year, month, 1], prev = sunOn(addDays(k, -1), place), off = wall(prev.noon, place.tz).offset;
  for (; k[1] === month; k = addDays(k, 1)) {
    const s = sunOn(k, place), o = wall(s.noon, place.tz).offset;
    out.push({
      k, wd: WD[new Date(Date.UTC(k[0], k[1] - 1, k[2])).getUTCDay()],
      rise: s.rise, set: s.set, length: s.length, polar: s.polar,
      change: s.polar && prev.polar === s.polar ? null : s.length - prev.length,
      clocks: o === off ? null : { dir: o > off ? 'forward' : 'back', min: Math.abs(o - off) },
    });
    prev = s; off = o;
  }
  return out;
}

// The month table's change column, narrow enough for a phone: "−3:55", "+0:04", "±0:00"
// (minutes and seconds, as delta() gives them in words).
export function mss(ms) {
  const s = Math.round(ms / 1000), a = Math.abs(s);
  return `${s > 0 ? '+' : s < 0 ? '−' : '±'}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
}

// How many days after `date` (on the town's calendar) the instant falls: 1 for Tromsø's
// sunset at 00:03 on 17 May against the 16th, which the table marks "+1" as a timetable would.
export function dayOffset(ms, date, tz) {
  const k = ymdIn(ms, tz);
  return Math.round((Date.UTC(k[0], k[1] - 1, k[2]) - Date.UTC(date[0], date[1] - 1, date[2])) / DAY);
}

// "The clocks go forward an hour", "…back 30 min" (Lord Howe Island).
export function clocksWords(c) {
  return `The clocks go ${c.dir} ${c.min === 60 ? 'an hour' : `${c.min}${NB}min`}`;
}

// The longest and shortest days of a year: index into yearLengths and the length.
export function extremes(lengths) {
  let lo = 0, hi = 0;
  lengths.forEach((v, i) => { if (v > lengths[hi]) hi = i; if (v < lengths[lo]) lo = i; });
  return { longest: hi, shortest: lo };
}

// The midnight-sun and polar-night spells of a year: [{ kind: 'day' | 'night', first, last,
// days }] in order, first/last as [y, m, d], a spell crossing New Year cut at the year's edge.
// Where these exist, "the longest day" is the first of 69 tied ones (Tromsø: 18 May), which
// reads as if 18 May were special; the card names the spell instead.
export function polarSpells(year, place) {
  const kinds = [];
  for (let k = [year, 1, 1]; k[0] === year; k = addDays(k, 1)) kinds.push(sunOn(k, place).polar || null);
  return spellRuns(kinds, year);
}
// The runs of one kind in `kinds` (one per day from 1 January, null for a day with a
// sunrise or sunset). Split out so its edges can be tested on made-up days.
export function spellRuns(kinds, year) {
  const out = [];
  kinds.forEach((kind, i) => {
    if (!kind) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind && last.end === i - 1) { last.end = i; last.days++; } else out.push({ kind, start: i, end: i, days: 1 });
  });
  return out.map(({ kind, start, end, days }) => ({ kind, first: dayOfYear(year, start), last: dayOfYear(year, end), days, edge: [start === 0, end === kinds.length - 1] }));
}

// "Midnight sun: 18 May – 25 July (69 days)." / "Polar night: until 14 January and from
// 28 November (48 days in 2026)." Empty when the year has no spell of that kind.
export function spellWords(spells, kind, year) {
  const runs = spells.filter((s) => s.kind === kind);
  if (!runs.length) return '';
  const label = kind === 'day' ? 'Midnight sun' : 'Polar night';
  const n = runs.reduce((a, s) => a + s.days, 0);
  if (runs.length === 1 && runs[0].edge[0] && runs[0].edge[1]) return `${label}: all ${year}.`;
  const span = (s) => s.edge[0] ? `until ${dateWords(s.last)}` : s.edge[1] ? `from ${dateWords(s.first)}` : spanWords(s.first, s.last);
  const cut = runs.some((s) => s.edge[0] || s.edge[1]);
  return `${label}: ${runs.map(span).join(' and ')} (${n}${NB}day${n === 1 ? '' : 's'}${cut ? ` in ${year}` : ''}).`;
}

// The wall clock in zone `tz` at an instant rounded to the minute, as the page shows it:
// minutes past local midnight, and the zone's offset from UTC in minutes.
const wallFmt = new Map();
export function wall(ms, tz) {
  if (!wallFmt.has(tz)) wallFmt.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  const at = Math.round(ms / 60e3) * 60e3;
  const p = Object.fromEntries(wallFmt.get(tz).formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]));
  return { minute: p.hour * 60 + p.minute, offset: (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - at) / 60e3 };
}

// The earliest sunset and latest sunrise of a year on the town's clock. Neither is the
// shortest day: across the 400 biggest towns within 60° (measured 2026-10-30) each falls
// a median of 19 days from it, and where clocks change the latest sunrise is often the
// last morning before they go back (Palo Alto: 7:33 on 31 October, against 7:23 in
// January). The minute holds for about a week, so each is the run of days that share it:
// { first, last, ms, clocks }, with first/last as [y, m, d]. clocks is { dir: 'back' |
// 'forward', when: 'before' | 'after' } when the run ends the day before the clocks change
// or starts the day after, else null.
// A run that crosses New Year is cut at the year's edge. Null when the sun never sets.
export function clockExtremes(year, place) {
  const days = [];
  for (let k = [year, 1, 1]; k[0] === year; k = addDays(k, 1)) {
    const s = sunOn(k, place);
    const d = { k, polar: !!s.polar, off: wall(s.noon, place.tz).offset, ms: {}, min: {} };
    if (!s.polar) for (const key of ['set', 'rise']) { d.ms[key] = s[key]; d.min[key] = wall(s[key], place.tz).minute; }
    days.push(d);
  }
  const set = clockRun(days, 'set', (v, m) => v < m), rise = clockRun(days, 'rise', (v, m) => v > m);
  return set && rise ? { set, rise } : null;
}
// The run of `days` (in order, one per calendar day: { k, polar, off, ms: { set, rise },
// min: { set, rise } } with min the wall-clock minute) that holds the `better` minute for
// `key`, as clockExtremes returns it. Split out so its edges can be tested on made-up days.
export function clockRun(days, key, better) {
  // Near the midnight sun a sunset can fall after midnight, which is late, not early;
  // and a sunrise before midnight is early.
  const at = days.map((d) => {
    if (d.polar) return null;
    const m0 = d.min[key];
    return key === 'set' && m0 < 360 ? m0 + 1440 : key === 'rise' && m0 >= 1080 ? m0 - 1440 : m0;
  });
  let best = -1, m = null;
  at.forEach((v, i) => { if (v !== null && (best < 0 || better(v, m))) { best = i; m = v; } });
  if (best < 0) return null;
  // `best` is already the first day of a tie; widen forward only.
  const a = best;
  let b = best;
  while (b < days.length - 1 && at[b + 1] === m) b++;
  const turn = (i, j) => ({ dir: days[j].off > days[i].off ? 'forward' : 'back', when: i === b ? 'before' : 'after' });
  const clocks = b + 1 < days.length && days[b + 1].off !== days[b].off ? turn(b, b + 1)
    : a > 0 && days[a - 1].off !== days[a].off ? turn(a - 1, a) : null;
  return { first: days[a].k, last: days[b].k, ms: days[a].ms[key], clocks };
}

// ---- words ------------------------------------------------------------------------------

// A line may break anywhere but between a number and its unit (unit-wrap-sweep: on both a
// 320px and a 390px phone, "53" ended one line and "min" began the next).
export const NB = '\u00a0';

export function hm(ms) {
  const min = Math.round(ms / 60e3);
  return `${Math.floor(min / 60)}${NB}h ${String(min % 60).padStart(2, '0')}${NB}min`;
}

// "+2 min 31 s" / "−1 min 4 s": the change since yesterday, which is seconds near a solstice.
export function delta(ms) {
  const s = Math.round(ms / 1000), a = Math.abs(s);
  const sign = s > 0 ? '+' : s < 0 ? '−' : '±';
  return a >= 60 ? `${sign}${Math.floor(a / 60)}${NB}min ${a % 60}${NB}s` : `${sign}${a}${NB}s`;
}

const timeFmt = new Map();
export function clock(ms, tz, locale) {
  const key = `${tz}|${locale || ''}`;
  if (!timeFmt.has(key)) timeFmt.set(key, new Intl.DateTimeFormat(locale, { timeZone: tz, hour: 'numeric', minute: '2-digit' }));
  // To the nearest minute, as almanacs give it: Intl alone drops the seconds, so 6:42:49
  // would read 6:42.
  return timeFmt.get(key).format(new Date(Math.round(ms / 60e3) * 60e3));
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function dateWords([y, m, d]) { return `${d} ${MONTHS[m - 1]}`; }
export function dayOfYear(year, i) { return addDays([year, 1, 1], i); }

// "3–9 December", "28 November – 2 December", "31 October".
export function spanWords(a, b) {
  if (same(a, b)) return dateWords(a);
  return a[1] === b[1] ? `${a[2]}–${dateWords(b)}` : `${dateWords(a)} – ${dateWords(b)}`;
}

// "Earliest sunset: 4:50 PM, 3–9 December. Latest sunrise: 7:33 AM, 31 October, the last
// morning before the clocks go back."
export function clockExtremeWords(ex, t) {
  if (!ex) return '';
  const one = (label, e, noun) => {
    const c = e.clocks;
    const single = same(e.first, e.last);
    const tail = !c ? '' : c.when === 'before' ? (single ? `, the last ${noun} before the clocks go ${c.dir}` : `, until the clocks go ${c.dir}`)
      : (single ? `, the first ${noun} after the clocks go ${c.dir}` : `, from when the clocks go ${c.dir}`);
    return `${label}: ${t(e.ms)}, ${spanWords(e.first, e.last)}${tail}.`;
  };
  return `${one('Earliest sunset', ex.set, 'evening')} ${one('Latest sunrise', ex.rise, 'morning')}`;
}

// The readout under the year chart, for the day its marker is on: "sunrise 6:03 AM · sunset
// 8:08 PM · 14 h 05 min". On a phone the day's card is scrolled away when the chart is tapped.
// A time on the town's clock, dated when it is not on the day shown: in Tromsø on 16 May the
// sun sets at 00:03 on the 17th, and a bare "12:03 AM" read as a sunset before the 1:32 sunrise.
export function clockOn(ms, date, tz, t) {
  if (ms == null) return t(ms);
  const k = ymdIn(ms, tz);
  return same(k, date) ? t(ms) : `${t(ms)} on ${dateWords(k).replace(' ', NB)}${k[0] === date[0] ? '' : `${NB}${k[0]}`}`;
}

// The day a compared town's card shows. A date picked in the box is the same calendar day in
// both towns; "today" is each town's own today, since at 3:20 PM in Palo Alto it is already
// 00:20 tomorrow in Tromsø, and Tromsø's yesterday would hide its now line (a 9 h gap is a
// stale card 9 hours a day; Palo Alto and Tokyo, 17).
export function vsDate(picked, ms, tz) { return picked || ymdIn(ms, tz); }

// ", a day ahead of Palo Alto" on the compared card's date line when its today is not the
// main town's; '' when they match. A gap reaches 2 days only across 24+ hours of offset.
export function aheadWords(date, ref, refName) {
  const n = Math.round((Date.UTC(date[0], date[1] - 1, date[2]) - Date.UTC(ref[0], ref[1] - 1, ref[2])) / 864e5);
  if (!n) return '';
  const days = Math.abs(n) === 1 ? 'a day' : `${Math.abs(n)} days`;
  return `, ${days} ${n > 0 ? 'ahead of' : 'behind'} ${refName}`;
}

// The sun right now: is it up, when did it last rise or set, and when will it next. Read
// from the sun's own altitude rather than the day-by-day times, because those pair each
// sunset with the solar day it belongs to and so drop one event where the midnight sun
// starts and ends: at Tromsø on 17 May 2026 the sun sets at 22:28 UTC and is back up at
// 22:53 (USNO), but 18 May is a midnight-sun day with no sunrise of its own.
// Up means the centre is above -0.833°, the same horizon as ZENITH.
export const NOW_DAYS = 200, NOW_STEP = 2 * 60e3;
const upAt = (ms, place) => sunAt(ms, place.lat, place.lon).alt > 90 - ZENITH;
// the first moment in (from, from + dir * span] at which up/down differs from `from`, to the second
function flip(from, dir, span, place) {
  const was = upAt(from, place);
  for (let a = from, b = from + dir * NOW_STEP; Math.abs(a - from) < span; a = b, b += dir * NOW_STEP) {
    if (upAt(b, place) === was) continue;
    while (Math.abs(b - a) > 1e3) { const m = (a + b) / 2; if (upAt(m, place) === was) a = m; else b = m; }
    return b;
  }
  return null;
}
// the card's own time for a crossing where it has one (they agree to within a second, but a
// second either side of :30 rounds to another minute), else the crossing itself
function snap(x, kind, place) {
  if (x == null) return null;
  for (let n = -1; n <= 1; n++) {
    const t = sunOn(addDays(ymdIn(x, place.tz), n), place)[kind];
    if (t != null && Math.abs(t - x) < 60e3) return { kind, ms: t };
  }
  return { kind, ms: x };
}
export function sunNow(ms, place) {
  const up = upAt(ms, place), d0 = ymdIn(ms, place.tz);
  let next = flip(ms, 1, 2 * DAY, place);
  // midnight sun or polar night: skip to the day before the first ordinary one and look there
  for (let n = 1; next == null && n <= NOW_DAYS; n++) {
    if (sunOn(addDays(d0, n), place).polar) continue;
    const from = Math.max(ms, sunOn(addDays(d0, n - 1), place).noon - DAY);
    if (upAt(from, place) === up) next = flip(from, 1, 3 * DAY, place);
    break;
  }
  const last = flip(ms, -1, 1.5 * DAY, place);
  return { up, last: snap(last, up ? 'rise' : 'set', place), next: snap(next, up ? 'set' : 'rise', place) };
}

// "in 42 min", "in 12 h 19 min", "in 54 days": how far off an event is, for the now line.
export function awayWords(ms) {
  const min = Math.floor(ms / 60e3);
  if (min < 1) return 'under a minute';
  if (min < 60) return `${min}${NB}min`;
  if (ms < 2 * DAY) return `${Math.floor(min / 60)}${NB}h ${min % 60}${NB}min`;
  return `${Math.round(ms / DAY)}${NB}days`;
}

// "Now 6:51 PM: the sun set 2 h 1 min ago and rises in 12 h 19 min, at 7:10 AM tomorrow."
// `t` formats a time on the town's clock and `date` is today there, so a next event on
// another day carries its date ("at 12:03 AM on 26 July").
// Gaps are between the minutes shown, so "set 4:50 PM" and "Now 6:51 PM" read "2 h 1 min ago".
// Event times round to the nearest minute, as on the card; the clock now is the minute that
// has begun, as any clock shows it (4:01:40 is "4:01", not "4:02").
const toMin = (ms) => Math.round(ms / 60e3) * 60e3;
export function nowWords(n, now, date, tz, t) {
  const ms = Math.floor(now / 60e3) * 60e3;
  // tomorrow's sunrise says "tomorrow"; one further off names its date
  const soon = n.next && same(ymdIn(n.next.ms, tz), addDays(date, 1)) ? `${t(n.next.ms)} tomorrow` : n.next && clockOn(n.next.ms, date, tz, t);
  const when = n.next ? `, at ${soon}` : '';
  const go = n.next ? `${n.next.kind === 'rise' ? 'rises' : 'sets'} in ${awayWords(toMin(n.next.ms) - ms)}${when}` : null;
  const head = `Now ${t(ms)}: `;
  if (!n.last) {
    const state = n.up ? 'the sun is up all day and night (midnight sun)' : 'the sun stays below the horizon (polar night)';
    return `${head}${state}${go ? `; it next ${go}` : ''}.`;
  }
  const was = `the sun ${n.last.kind === 'rise' ? 'rose' : 'set'} ${awayWords(ms - toMin(n.last.ms))} ago`;
  return `${head}${was}${go ? ` and ${go}` : ''}.`;
}

export function readoutWords(s, t) {
  if (s.polar === 'day') return 'midnight sun: the sun does not set';
  if (s.polar === 'night') return 'polar night: the sun does not rise';
  return `sunrise ${t(s.rise)} · sunset ${t(s.set)} · ${hm(s.length)}`;
}

// Names for the readout's rows: the town alone ("Palo Alto"), unless both rows would then
// read the same (Portland, Oregon against Portland, Maine), when the full labels are kept.
export function readoutNames(a, b) {
  const short = (l) => l.split(', ')[0];
  if (b == null) return [short(a)];
  return short(a) === short(b) ? [a, b] : [short(a), short(b)];
}

// ---- places: [name, admin1, country, lat, lon, pop, tzIndex, near?], most populous first --
// `near` is there only when a bigger town already has this label (two Hayes in England):
// build.py names the nearest town, so every label, and every ?at= link, is one town.

export const P = { NAME: 0, A1: 1, CC: 2, LAT: 3, LON: 4, POP: 5, TZ: 6, NEAR: 7 };

// Letters NFD does not take apart: "tromso" has to find the slashed o of Tromso, "lodz" the barred l of Lodz.
const LETTERS = { '\u00f8': 'o', '\u00e6': 'ae', '\u0153': 'oe', '\u00df': 'ss', '\u0142': 'l', '\u0111': 'd', '\u00f0': 'd', '\u00fe': 'th', '\u0131': 'i', '\u0127': 'h' };
export function fold(s) {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[\u00f8\u00e6\u0153\u00df\u0142\u0111\u00f0\u00fe\u0131\u0127]/g, (c) => LETTERS[c]).replace(/[^a-z0-9]+/g, ' ').trim();
}

export function placeLabel(p) {
  const parts = [p[P.NEAR] ? `${p[P.NAME]} (near ${p[P.NEAR]})` : p[P.NAME]];
  if (p[P.A1] && p[P.A1] !== p[P.NAME]) parts.push(p[P.A1]);
  parts.push(p[P.CC]);
  return parts.join(', ');
}

// Same rules as Shaken's box: the part before the first comma starts the name; each later
// part starts the region or the country. Whole-name matches first, then the list's order.
export function matchPlaces(places, q, limit = 8) {
  const [head, ...rest] = String(q).split(',').map(fold);
  if (!head) return [];
  const exact = [], prefix = [];
  for (const p of places) {
    const n = fold(p[P.NAME]);
    if (!n.startsWith(head)) continue;
    if (rest.some((r) => r && !(fold(p[P.A1]).startsWith(r) || fold(p[P.CC]).startsWith(r)))) continue;
    (n === head ? exact : prefix).push(p);
    if (exact.length >= limit) break;
  }
  return exact.concat(prefix).slice(0, limit);
}

export function placeByLabel(places, label) {
  const f = fold(label);
  return places.find((p) => fold(placeLabel(p)) === f) || null;
}

// A link written by hand ("?at=london", "?at=Palo Alto"): the full label first, else the
// biggest town whose whole name is the part before the first comma (later parts narrow the
// region or country, as in the search box). A name that only starts a town's name is not
// enough: "?at=Lon" opening London would hide the typo.
export function placeForLink(places, label) {
  if (!label) return null;
  const p = placeByLabel(places, label);
  if (p) return p;
  const m = matchPlaces(places, label, 1)[0];
  return m && fold(m[P.NAME]) === fold(String(label).split(',')[0]) ? m : null;
}

// The biggest town in a time zone: where the page starts when nothing else says.
export function biggestIn(places, zones, tz) {
  const i = zones.indexOf(tz);
  return i < 0 ? null : places.find((p) => p[P.TZ] === i) || null;
}

// The listed town closest to a point, by great-circle distance: [place, km], or null for an
// empty list. Longitude wraps, so a point just east of 180° finds a town just west of it.
export function nearest(places, lat, lon) {
  let best = null, bestH = Infinity;
  const c = Math.cos(lat * RAD);
  for (const p of places) {
    const dLat = (p[P.LAT] - lat) * RAD / 2, dLon = (p[P.LON] - lon) * RAD / 2;
    const h = Math.sin(dLat) ** 2 + c * Math.cos(p[P.LAT] * RAD) * Math.sin(dLon) ** 2;
    if (h < bestH) { bestH = h; best = p; }
  }
  return best && [best, 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(bestH)))];
}

export const toPlace = (p, zones) => ({ label: placeLabel(p), lat: p[P.LAT], lon: p[P.LON], tz: zones[p[P.TZ]] });

// ---- a point, for a place too small for the list (a farm, a trailhead, McMurdo) ------------
// "-77.85, 166.67", "-77.85 166.67", "77.85 S 166.67 E", "77.85°S, 166.67°E". A letter and a
// sign together is refused rather than guessed at. Nothing ships a time-zone map, so the
// point keeps the clock of the nearest listed town, and the card says which town that is.
const COORD = /^([+\-−]?)(\d{1,3}(?:\.\d+)?) ?([NS])? ?(?:,|;| ) ?([+\-−]?)(\d{1,3}(?:\.\d+)?) ?([EW])?$/i;
export function parseCoords(s) {
  const m = COORD.exec(String(s || '').replace(/[°º]/g, ' ').replace(/\s+/g, ' ').trim());
  if (!m) return null;
  const val = (sign, n, letter, neg) => {
    if (sign === '+' && letter) return null;
    if (sign && sign !== '+' && letter) return null;
    const v = Number(n);
    return letter ? (letter.toUpperCase() === neg ? -v : v) : sign && sign !== '+' ? -v : v;
  };
  const lat = val(m[1], m[2], m[3], 'S'), lon = val(m[4], m[5], m[6], 'W');
  if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

// "77.85° S 166.67° E": no comma, so the readout's short name is the whole point.
export function coordLabel(lat, lon) {
  const r = (v) => Math.abs(v).toFixed(2);
  return `${r(lat)}° ${lat < 0 ? 'S' : 'N'} ${r(lon)}° ${lon < 0 ? 'W' : 'E'}`;
}

// The page's place for a point, rounded to 0.01° (~1 km, a few seconds of sunrise) so the
// label, the sums and a reload of the link all name the same spot. Null for an empty list.
export function placeAt(places, zones, lat, lon) {
  const k = (v) => Math.round(v * 100) / 100 || 0;
  const la = k(lat), lo = k(lon), r = nearest(places, la, lo);
  if (!r) return null;
  return { label: coordLabel(la, lo), lat: la, lon: lo, tz: zones[r[0][P.TZ]], zoneFrom: { label: placeLabel(r[0]), km: r[1] } };
}

// ?at=Palo Alto, California, United States&vs=Tromsø, Troms, Norway&d=2026-12-21
export function encodeState({ at, vs, date, today }) {
  const q = new URLSearchParams();
  if (at) q.set('at', at);
  if (vs) q.set('vs', vs);
  if (date && today && !same(date, today)) q.set('d', date.map((x, i) => String(x).padStart(i ? 2 : 4, '0')).join('-'));
  const s = q.toString();
  return s ? `?${s}` : '';
}

export function decodeState(search) {
  const q = new URLSearchParams(search || '');
  const clip = (v) => (v || '').slice(0, 120).trim() || null;
  let date = null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(q.get('d') || '');
  if (m) {
    const k = [+m[1], +m[2], +m[3]];
    if (same(addDays(k, 0), k)) date = k;
  }
  return { at: clip(q.get('at')), vs: clip(q.get('vs')), date };
}
