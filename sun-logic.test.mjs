// node site/sun-logic.test.mjs — the sun against the US Naval Observatory, then the page's
// small logic, then the shipped places. Exit 1 on any failure.
//   test/plant.sh   # mutates a copy of the logic; each mutant must FAIL this suite
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const L = await import(process.env.LOGIC ? pathToFileURL(process.env.LOGIC).href : './sun-logic.js');
const Moon = await import(process.env.MOON ? pathToFileURL(process.env.MOON).href : './moon-logic.js');
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
// USNO gives the nearest minute; ours must round to the same minute (±1 for a :30 edge).
const atMin = (name, ms, iso) => {
  const want = Date.parse(iso + ':00Z');
  ok(name, ms != null && Math.abs(Math.round(ms / 60e3) * 60e3 - want) <= 60e3, `got ${ms == null ? ms : new Date(ms).toISOString()} want ${iso}Z`);
};

// --- against USNO ------------------------------------------------------------------------
// aa.usno.navy.mil/api/rstt/oneday, tz=0, fetched 2026-10-26. Each case is the town's own
// calendar date; where its sunrise falls on the previous UTC day, so does the expected value.
const CASES = [
  // label, local date, place, rise UTC, set UTC, noon UTC
  ['Palo Alto, June solstice', [2026, 6, 21], { lat: 37.442, lon: -122.143, tz: 'America/Los_Angeles' }, '2026-06-21T12:48', '2026-06-22T03:33', '2026-06-21T20:10'],
  ['Palo Alto, December solstice', [2026, 12, 21], { lat: 37.442, lon: -122.143, tz: 'America/Los_Angeles' }, '2026-12-21T15:19', '2026-12-22T00:54', '2026-12-21T20:07'],
  ['London, the day the clocks go forward', [2026, 3, 29], { lat: 51.5085, lon: -0.1257, tz: 'Europe/London' }, '2026-03-29T05:43', '2026-03-29T18:29', '2026-03-29T12:05'],
  ['Reykjavík, equinox', [2026, 3, 20], { lat: 64.1355, lon: -21.8954, tz: 'Atlantic/Reykjavik' }, '2026-03-20T07:28', '2026-03-20T19:43', '2026-03-20T13:35'],
  ['Sydney, rise on the previous UTC day', [2026, 10, 26], { lat: -33.8679, lon: 151.2073, tz: 'Australia/Sydney' }, '2026-10-25T19:01', '2026-10-26T08:17', '2026-10-26T01:39'],
  ['Singapore', [2026, 10, 26], { lat: 1.2897, lon: 103.8501, tz: 'Asia/Singapore' }, '2026-10-25T22:46', '2026-10-26T10:51', '2026-10-26T04:49'],
  ['Tromsø, January: the sun is back for 2.6 hours', [2026, 1, 20], { lat: 69.6496, lon: 18.956, tz: 'Europe/Oslo' }, '2026-01-20T09:36', '2026-01-20T12:15', '2026-01-20T10:55'],
  ['Apia, UTC+13 at 172°W', [2026, 10, 27], { lat: -13.8333, lon: -171.7667, tz: 'Pacific/Apia' }, '2026-10-26T16:55', '2026-10-27T05:27', '2026-10-26T23:11'],
];
for (const [label, date, place, rise, set, noon] of CASES) {
  const s = L.sunOn(date, place);
  atMin(`${label}: sunrise`, s.rise, rise);
  atMin(`${label}: sunset`, s.set, set);
  atMin(`${label}: solar noon`, s.noon, noon);
  eq(`${label}: not polar`, s.polar, null);
  eq(`${label}: noon is on the date asked`, L.ymdIn(s.noon, place.tz), date);
}
const tromso = { lat: 69.6496, lon: 18.956, tz: 'Europe/Oslo' };
const mid = L.sunOn([2026, 6, 21], tromso), dark = L.sunOn([2026, 12, 21], tromso);
eq('Tromsø, June: midnight sun (USNO: no rise or set, sun up all day)', [mid.polar, mid.rise, mid.length], ['day', null, 86400e3]);
eq('Tromsø, December: polar night (USNO: no rise or set)', [dark.polar, dark.set, dark.length], ['night', null, 0]);
atMin('Tromsø, polar night still has a noon', dark.noon, '2026-12-21T10:42');
// USNO, fetched 2026-10-27: the days the polar night and the midnight sun begin and end.
// The last and first sunrises are 22 and 50 minutes long, the hardest days to get right.
const edges = [];
for (let k = [2026, 1, 1], prev = 'night'; k[0] === 2026; k = L.addDays(k, 1)) {
  const s = L.sunOn(k, tromso); if (s.polar !== prev) edges.push(`${k[1]}-${k[2]} ${s.polar}`); prev = s.polar;
}
eq('Tromsø 2026: polar night ends 15 Jan, midnight sun 18 May-25 Jul, polar night from 28 Nov (USNO)', edges, ['1-15 null', '5-18 day', '7-26 null', '11-28 night']);
const jan15 = L.sunOn([2026, 1, 15], tromso), nov27 = L.sunOn([2026, 11, 27], tromso);
atMin('Tromsø, 15 Jan: the first sunrise', jan15.rise, '2026-01-15T10:29');
atMin('Tromsø, 15 Jan: and its sunset', jan15.set, '2026-01-15T11:19');
atMin('Tromsø, 27 Nov: the last sunrise', nov27.rise, '2026-11-27T10:20');
atMin('Tromsø, 27 Nov: and its sunset', nov27.set, '2026-11-27T10:42');
// Without the step to the right solar day, Apia's 27 October would be its 28th.
const naive = L.sunDay(2026, 10, 27, -13.8333, -171.7667);
ok('Apia: the naive solar day is the wrong local date', JSON.stringify(L.ymdIn(naive.noon, 'Pacific/Apia')) === '[2026,10,28]');

// --- the solar equations, against NOAA's own code --------------------------------------
// gml.noaa.gov/grad/solcalc/main.js, fetched 2026-10-27: calcSunDeclination and
// calcEquationOfTime at these instants (y, m, d, hour UTC). Across 1950-2100 at weekly steps
// ours agreed to 1e-13; USNO's minutes above cannot see a wrong coefficient that moves the
// sun by seconds, and the page prints the change since yesterday to the second.
const NOAA = [[[1950, 1, 1, 0], -23.070776202, -3.245631473], [[2000, 1, 1, 12], -23.032515938, -3.301258802],
  [[2026, 3, 20, 14.5], -0.002124227, -7.40214195], [[2026, 6, 21, 20], 23.437318513, -1.896727833],
  [[2026, 10, 27, 3], -12.752696686, 16.141681392], [[2026, 12, 21, 20], -23.437833655, 1.757763975],
  [[2050, 9, 23, 6], -0.169559248, 7.575862579], [[2099, 7, 4, 18], 22.781760546, -4.733078292]];
for (const [[y, m, d, hr], decl, eot] of NOAA) {
  const s = L.solar(L.jd0(y, m, d) + hr / 24);
  ok(`NOAA ${y}-${m}-${d} ${hr}h: declination and equation of time`, Math.abs(s.decl - decl) < 1e-8 && Math.abs(s.eot - eot) < 1e-8, JSON.stringify([s.decl, s.eot]));
}
// Each time sunDay returns is the instant the equations put the sun there, not an
// approximation to it: put the sun's position AT that instant back in and the same instant
// comes out, to 0.1 s. Two refinement passes left up to 1.25 s here (and a wrong second in
// "since yesterday" on 3 of 2,184 town-days); three leave 0.05 s.
const fixedPoint = (lat, lon, [y, m, d], zenith = L.ZENITH) => {
  const s = L.sunDay(y, m, d, lat, lon, zenith), base = L.jd0(y, m, d), u = Date.UTC(y, m - 1, d);
  const at = (ms) => L.solar(base + (ms - u) / 864e5);
  const ha = (ms) => { const x = at(ms), R = Math.PI / 180;
    return Math.acos(Math.max(-1, Math.min(1, Math.cos(zenith * R) / (Math.cos(lat * R) * Math.cos(x.decl * R)) - Math.tan(lat * R) * Math.tan(x.decl * R)))) * 180 / Math.PI; };
  const solarNoon = (ms) => u + (720 - 4 * lon - at(ms).eot) * 60e3;
  const noonErr = Math.abs(solarNoon(s.noon) - s.noon);
  const errs = [noonErr];
  if (!s.polar) errs.push(Math.abs(solarNoon(s.rise) - 4 * ha(s.rise) * 60e3 - s.rise), Math.abs(solarNoon(s.set) + 4 * ha(s.set) * 60e3 - s.set));
  return [Math.max(...errs), noonErr];
};
// Measured 2026-11-19 on these six sites: events 2.1 ms worst, noon 0.05 ms. The bounds sit
// ~5x and ~20x above that: a wrong first guess (4 -> 5 min/deg) leaves 31 ms, and noon
// evaluated at the wrong fraction of a day (noonMin / 1441) leaves 17 ms. Not every site is
// this good: on a 3° grid the third pass still leaves up to 0.15 s at 63° S in civil twilight.
let worstFix = 0, worstNoon = 0;
for (const [lat, lon] of [[37.44, -122.14], [64.13, -21.9], [-33.87, 151.2], [1.29, 103.85], [65.5, 25], [-54.8, -68.3]])
  for (let k = [2026, 1, 1]; k[0] === 2026; k = L.addDays(k, 5)) for (const z of [L.ZENITH, L.CIVIL]) {
    const [e, n] = fixedPoint(lat, lon, k, z);
    worstFix = Math.max(worstFix, e); worstNoon = Math.max(worstNoon, n);
  }
ok('every rise, set and noon is a fixed point of the equations (10 ms)', worstFix < 10, `${worstFix.toFixed(1)} ms`);
ok('every noon is a fixed point of the equations (1 ms)', worstNoon < 1, `${worstNoon.toFixed(3)} ms`);

// --- civil twilight, against USNO (sun 6° below the horizon) -------------------------
const civ = (date, place) => L.lightOn(date, place);
atMin('Palo Alto, 26 Oct: first light', civ([2026, 10, 26], { lat: 37.4419, lon: -122.143, tz: 'America/Los_Angeles' }).first, '2026-10-26T14:01');
const rey = civ([2026, 3, 20], CASES[3][2]);
atMin('Reykjavík, equinox: first light', rey.first, '2026-03-20T06:41');
atMin('Reykjavík, equinox: last light', rey.last, '2026-03-20T20:31');
const tw = civ([2026, 12, 21], tromso);
atMin('Tromsø, polar night: twilight begins', tw.first, '2026-12-21T08:31');
atMin('Tromsø, polar night: twilight ends', tw.last, '2026-12-21T12:53');
eq('Tromsø, polar night: no sunrise but twilight', L.lightKind(dark, tw), 'twilight');
// USNO: St Petersburg on 21 June has civil dusk at 21:11 UTC and dawn at 22:51, so it is not a white night.
const spb = { lat: 59.9386, lon: 30.3141, tz: 'Europe/Moscow' };
eq('St Petersburg, June: dark for a while, not a white night', L.lightKind(L.sunOn([2026, 6, 21], spb), civ([2026, 6, 21], spb)), null);
const anc = { lat: 61.218, lon: -149.9, tz: 'America/Anchorage' };
eq('Anchorage, June: the sun sets and it never gets dark', [L.sunOn([2026, 6, 21], anc).polar, civ([2026, 6, 21], anc).polar, L.lightKind(L.sunOn([2026, 6, 21], anc), civ([2026, 6, 21], anc))], [null, 'day', 'white']);
eq('Tromsø, June: midnight sun is not called a white night', L.lightKind(mid, civ([2026, 6, 21], tromso)), null);

// --- golden hour, against USNO's sun altitude (centre 6° above to 4° below) ----------------
// USNO has no golden-hour table, so each boundary is checked the other way round: our time,
// to the minute, must be USNO's, and USNO's own altitude for that point (api/celnav, Hc, the
// geometric altitude of the sun's centre, fetched 2026-11-14) must be on either side of the
// band's edge one minute before and one minute after. So ours is within two minutes of
// USNO's crossing, and the fixture can't simply agree with itself.
const GOLD_TOWNS = {
  'Palo Alto': [[2026, 11, 14], CASES[0][2], 'two'],
  'London midsummer': [[2026, 6, 21], CASES[2][2], 'two'],
  'Singapore': [[2026, 10, 26], CASES[5][2], 'two'],
  'Sydney': [[2026, 10, 26], CASES[4][2], 'two'],
  'Reykjavik midsummer': [[2026, 6, 21], CASES[3][2], 'night'],
  'Tromso Jun 21': [[2026, 6, 21], tromso, 'night'],
  'Tromso Jan 20': [[2026, 1, 20], tromso, 'day'],
  'Tromso Dec 21': [[2026, 12, 21], tromso, 'day'],
};
const GOLD = [  // town, edge, USNO minute (UTC), edge altitude, USNO Hc a minute before, a minute after
  ["Palo Alto", 'm0', '2026-11-14T14:30', -4, -4.204, -3.831],
  ["Palo Alto", 'm1', '2026-11-14T15:25', 6, 5.746, 6.095],
  ["Palo Alto", 'e0', '2026-11-15T00:20', 6, 6.223, 5.875],
  ["Palo Alto", 'e1', '2026-11-15T01:16', -4, -3.882, -4.255],
  ["London midsummer", 'm0', '2026-06-21T03:15', -4, -4.085, -3.871],
  ["London midsummer", 'm1', '2026-06-21T04:37', 6, 5.822, 6.09],
  ["London midsummer", 'e0', '2026-06-21T19:27', 6, 6.175, 5.908],
  ["London midsummer", 'e1', '2026-06-21T20:50', -4, -3.91, -4.123],
  ["Singapore", 'm0', '2026-10-25T22:33', -4, -4.336, -3.848],
  ["Singapore", 'm1', '2026-10-25T23:14', 6, 5.673, 6.161],
  ["Singapore", 'e0', '2026-10-26T10:23', 6, 6.202, 5.714],
  ["Singapore", 'e1', '2026-10-26T11:04', -4, -3.801, -4.289],
  ["Reykjavik midsummer", 'start', '2026-06-21T22:07', 6, 6.045, 5.89],
  ["Reykjavik midsummer", 'end', '2026-06-21T04:52', 6, 5.904, 6.06],
  ["Tromso Jan 20", 'start', '2026-01-20T08:17', -4, -4.076, -3.972],
  ["Tromso Jan 20", 'end', '2026-01-20T13:34', -4, -3.96, -4.064],
  ["Tromso Dec 21", 'start', '2026-12-21T09:30', -4, -4.012, -3.963],
  ["Tromso Dec 21", 'end', '2026-12-21T11:55', -4, -3.977, -4.027],
  ["Tromso Jun 21", 'start', '2026-06-21T20:35', 6, 6.049, 5.962],
  ["Tromso Jun 21", 'end', '2026-06-21T00:57', 6, 5.964, 6.051],
  ["Sydney", 'm0', '2026-10-25T18:45', -4, -4.296, -3.9],
  ["Sydney", 'm1', '2026-10-25T19:35', 6, 5.758, 6.166],
  ["Sydney", 'e0', '2026-10-26T07:44', 6, 6.133, 5.726],
  ["Sydney", 'e1', '2026-10-26T08:33', -4, -3.712, -4.107],
];
const goldEdge = (g, k) => ({ m0: g.morning?.[0], m1: g.morning?.[1], e0: g.evening?.[0], e1: g.evening?.[1], start: g.start, end: g.end })[k];
for (const [town, [date, place, kind]] of Object.entries(GOLD_TOWNS)) eq(`golden hour, ${town}: ${kind}`, L.goldenOn(date, place).kind, kind);
for (const [town, k, iso, alt, before, after] of GOLD) {
  const [date, place] = GOLD_TOWNS[town];
  ok(`golden hour, ${town} ${k}: USNO crosses ${alt}° in that minute`, Math.min(before, after) <= alt && alt <= Math.max(before, after), `${before} ${after}`);
  atMin(`golden hour, ${town} ${k}`, goldEdge(L.goldenOn(date, place), k), iso);
}
ok('golden hour: all 24 USNO edges checked', GOLD.length === 24, GOLD.length);
// Longyearbyen (78.2° N): the sun stays above 6° all through 21 June and below -4° all
// through 21 December, as declination ±23.4° says it must (min 11.7°, max -11.7°).
const lyr = { lat: 78.2232, lon: 15.6267, tz: 'Arctic/Longyearbyen' };
eq('golden hour, Longyearbyen June: never that low', L.goldenOn([2026, 6, 21], lyr), { kind: 'high' });
eq('golden hour, Longyearbyen December: never that high', L.goldenOn([2026, 12, 21], lyr), { kind: 'dark' });
// At the pole the sun circles at its declination, about 0° on 20 March, so it stays in the band all day.
// --- blue hour: the sun's centre 4° to 6° below the horizon -----------------------------
// Its -4° edges are golden hour's (checked above); the -6° edges and the polar kinds are
// checked against USNO celnav Hc a minute either side, fetched 2026-11-16.
const BLUE_TOWNS = { ...GOLD_TOWNS,
  'Tampere midsummer': [[2026, 6, 21], { lat: 61.4978, lon: 23.761, tz: 'Europe/Helsinki' }],
  'Hammerfest Dec 21': [[2026, 12, 21], { lat: 70.6634, lon: 23.6821, tz: 'Europe/Oslo' }] };
const BLUE_KINDS = { 'Palo Alto': 'two', 'London midsummer': 'two', 'Singapore': 'two', 'Sydney': 'two',
  'Reykjavik midsummer': 'high', 'Tromso Jun 21': 'high', 'Tromso Jan 20': 'two', 'Tromso Dec 21': 'two',
  'Tampere midsummer': 'night', 'Hammerfest Dec 21': 'day' };
for (const [town, kind] of Object.entries(BLUE_KINDS)) eq(`blue hour, ${town}: ${kind}`, L.blueOn(...BLUE_TOWNS[town]).kind, kind);
const BLUE = [  // town, edge, USNO minute (UTC), edge altitude, USNO Hc a minute before, a minute after
  ["Palo Alto", 'm0', '2026-11-14T14:19', -6, -6.265557, -5.889266],
  ["Palo Alto", 'e1', '2026-11-15T01:26', -6, -5.753211, -6.129371],
  ["London midsummer", 'm0', '2026-06-21T02:55', -6, -6.126228, -5.92975],
  ["London midsummer", 'e1', '2026-06-21T21:09', -6, -5.867077, -6.064122],
  ["Singapore", 'm0', '2026-10-25T22:25', -6, -6.289887, -5.801415],
  ["Singapore", 'e1', '2026-10-26T11:12', -6, -5.753045, -6.241173],
  ["Sydney", 'm0', '2026-10-25T18:35', -6, -6.264135, -5.871801],
  ["Sydney", 'e1', '2026-10-26T08:44', -6, -5.875553, -6.266707],
  ["Tromso Jan 20", 'm0', '2026-01-20T07:42', -6, -6.077808, -5.95498],
  ["Tromso Jan 20", 'e1', '2026-01-20T14:09', -6, -5.93945, -6.062053],
  ["Tromso Dec 21", 'm0', '2026-12-21T08:31', -6, -6.052419, -5.965574],
  ["Tromso Dec 21", 'e1', '2026-12-21T12:53', -6, -5.947693, -6.034292],
  ["Tampere midsummer", 'start', '2026-06-21T21:20', -4, -3.970275, -4.033385],
  ["Tampere midsummer", 'end', '2026-06-20T23:34', -4, -4.017819, -3.954272],
  ["Hammerfest Dec 21", 'start', '2026-12-21T08:35', -6, -6.048609, -5.979137],
  ["Hammerfest Dec 21", 'end', '2026-12-21T12:11', -6, -5.958788, -6.027906],
];
for (const [town, k, iso, alt, before, after] of BLUE) {
  ok(`blue hour, ${town} ${k}: USNO crosses ${alt}° in that minute`, Math.min(before, after) <= alt && alt <= Math.max(before, after), `${before} ${after}`);
  atMin(`blue hour, ${town} ${k}`, goldEdge(L.blueOn(...BLUE_TOWNS[town]), k), iso);
}
ok('blue hour: all 16 USNO edges checked', BLUE.length === 16, BLUE.length);
// Where both bands come in pairs, blue hour meets golden hour at -4° exactly: the evening's
// golden ends when its blue begins, and the morning's blue ends when golden begins.
for (const town of ['Palo Alto', 'London midsummer', 'Singapore', 'Sydney']) {
  const b = L.blueOn(...GOLD_TOWNS[town]), g = L.goldenOn(...GOLD_TOWNS[town]);
  eq(`blue meets golden at -4°, ${town}`, [b.morning[1], b.evening[0]], [g.morning[0], g.evening[1]]);
}
eq('blue hour, Longyearbyen December: never that high', L.blueOn([2026, 12, 21], lyr), { kind: 'dark' });

eq('golden hour, the North Pole at the equinox: all day', L.goldenOn([2026, 3, 20], { lat: 89.99, lon: 0, tz: 'UTC' }), { kind: 'all' });

// --- where the sun is: rise and set directions, noon height, against USNO celnav ------------
// api/celnav Hc (geometric altitude of the centre) and Zn (azimuth from north), fetched
// 2026-12-05, at USNO's own rise, transit and set minutes (api/rstt, tz=0). Any instant
// tests sunAt, so the Sydney and Palo Alto rows are simply the UTC date's events.
const SKY = [  // town, place, UTC instant, USNO Hc, USNO Zn
  ['Monterrey rise', { lat: 25.6751, lon: -100.3185 }, '2026-12-05T13:14', -0.739, 114.632],
  ['Monterrey noon', { lat: 25.6751, lon: -100.3185 }, '2026-12-05T18:32', 41.89, 180.007],
  ['Monterrey set', { lat: 25.6751, lon: -100.3185 }, '2026-12-05T23:50', -0.774, 245.325],
  ['Palo Alto rise', CASES[0][2], '2026-06-21T12:48', -0.829, 59.196],
  ['Palo Alto noon', CASES[0][2], '2026-06-21T20:10', 75.995, 179.56],
  ['Palo Alto set', CASES[0][2], '2026-06-21T03:33', -0.879, 300.849],
  ['Sydney rise', CASES[4][2], '2026-10-26T19:00', -0.896, 105.906],
  ['Sydney noon, in the north', CASES[4][2], '2026-10-26T01:39', 68.526, 0.123],
  ['Sydney set', CASES[4][2], '2026-10-26T08:17', -0.731, 254.395],
  ['Singapore rise', CASES[5][2], '2026-10-26T22:46', -0.898, 102.677],
  ['Singapore noon', CASES[5][2], '2026-10-26T04:49', 76.271, 180.413],
  ['Singapore set', CASES[5][2], '2026-10-26T10:51', -0.872, 257.491],
  ['Reykjavík equinox rise', CASES[3][2], '2026-03-20T07:28', -0.88, 88.461],
  ['Reykjavík equinox noon', CASES[3][2], '2026-03-20T13:35', 25.845, 180.0],
  ['Reykjavík equinox set', CASES[3][2], '2026-03-20T19:43', -0.807, 271.853],
  ['Tromsø midsummer noon', tromso, '2026-06-21T10:46', 43.788, 180.006],
  ['Tromsø midsummer, solar midnight', tromso, '2026-06-21T22:46', 3.086, 359.979],
  ['Tromsø midsummer, 22:30', tromso, '2026-06-21T22:30', 3.131, 356.305],
  ['Tromsø polar night noon', tromso, '2026-12-21T10:43', -3.086, 180.18],
];
const angle = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
for (const [label, place, iso, hc, zn] of SKY) {
  const p = L.sunAt(Date.parse(iso + ':00Z'), place.lat, place.lon);
  ok(`sun position, ${label}: altitude within 0.05° of USNO`, Math.abs(p.alt - hc) < 0.05, `${p.alt} vs ${hc}`);
  ok(`sun position, ${label}: azimuth within 0.05° of USNO`, angle(p.az, zn) < 0.05, `${p.az} vs ${zn}`);
}
ok('sun position: all 19 USNO points checked', SKY.length === 19, SKY.length);
// The card's line, end to end through skyOn. Each angle is USNO's rounded, so a date or a
// zone step gone wrong shows: the sun moves ~0.2° a minute at the horizon.
const mty = { lat: 25.6751, lon: -100.3185, tz: 'America/Monterrey' };
eq('sky words, Monterrey 5 Dec', L.skyWords(L.skyOn([2026, 12, 5], mty)),
  `Sunrise in the ESE${L.NB}(115°), sunset in the WSW${L.NB}(245°) · at noon the sun is 42° up, in the south`);
eq('sky words, Palo Alto midsummer: north-east to north-west', L.skyWords(L.skyOn([2026, 6, 21], CASES[0][2])),
  `Sunrise in the ENE${L.NB}(59°), sunset in the WNW${L.NB}(301°) · at noon the sun is 76° up, in the south`);
eq('sky words, Sydney: the noon sun is in the north', L.skyWords(L.skyOn([2026, 10, 26], CASES[4][2])).split(' · ')[1],
  'at noon the sun is 69° up, in the north');
eq('sky words, Tromsø midsummer: midnight sun', L.skyWords(L.skyOn([2026, 6, 21], tromso)),
  'The sun circles the sky: 44° up at noon, in the south, and 3° at its lowest, in the north, around midnight');
eq('sky words, Tromsø polar night', L.skyWords(L.skyOn([2026, 12, 21], tromso)),
  'At noon the sun is still 3° below the horizon, in the south');
// Quito at the March equinox: the noon sun is within half a degree of the zenith.
eq('sky words, Quito equinox: overhead', L.skyWords(L.skyOn([2026, 3, 20], { lat: -0.2299, lon: -78.525, tz: 'America/Guayaquil' })).split(' · ')[1],
  'at noon the sun is straight overhead');
// Due north rounds to 360, and 360° is not a bearing anyone writes. Vorkuta (67.509N) on
// 14 Jul 2026 rises at azimuth 360.0000: before the wrap the page read 'N (360°)'. 14 real
// place-days in the shipped data hit this; the compass word was always right, only the number.
eq('sky words: a sun rising due north reads 0°, not 360°',
  L.skyWords(L.skyOn([2026, 7, 14], { lat: 67.509, lon: 64.067, tz: 'Europe/Moscow' })).split(',')[0],
  'Sunrise in the N\u00a0(0°)');
// The midnight sun's centre can sit a little below 0° geometrically while refraction keeps it
// up: Tromsø on 19 May is polar day by the 90.833° rule with its lowest point at -0.4° (18 May, the first, -0.6°).
const tro519 = L.skyOn([2026, 5, 19], tromso);
ok('sky, Tromsø 19 May: polar day with the centre below 0° at midnight', tro519.low && tro519.low.alt < 0 && tro519.low.alt > -0.833, JSON.stringify(tro519.low));
ok('sky words, a lowest point below 0° is not printed as above it', L.skyWords(tro519).includes('just clear of the horizon at its lowest'), L.skyWords(tro519));
eq('compass: 16 points, wrapping at north', [0, 11.2, 11.3, 90, 179, 348.7, 348.8, 359.9, -10].map(L.compass), ['N', 'N', 'NNE', 'E', 'S', 'NNW', 'N', 'N', 'N']);

// --- clocks in the town's own zone ------------------------------------------------------
const lon = L.sunOn([2026, 3, 29], CASES[2][2]);
eq('London sunrise in BST, rounded to the minute', L.clock(lon.rise, 'Europe/London', 'en-US'), '6:43 AM');
eq('the same instant in Los Angeles', L.clock(lon.rise, 'America/Los_Angeles', 'en-US'), '10:43 PM');
eq('rounding, not truncation', [L.clock(Date.UTC(2026, 0, 1, 12, 0, 29), 'UTC', 'en-GB'), L.clock(Date.UTC(2026, 0, 1, 12, 0, 31), 'UTC', 'en-GB')], ['12:00', '12:01']);
eq('ymdIn across midnight', [L.ymdIn(Date.UTC(2026, 9, 26, 23, 30), 'Asia/Tokyo'), L.ymdIn(Date.UTC(2026, 9, 26, 3), 'America/Los_Angeles')], [[2026, 10, 27], [2026, 10, 25]]);
eq('addDays across months and years', [L.addDays([2026, 1, 31], 1), L.addDays([2026, 12, 31], 1), L.addDays([2028, 3, 1], -1)], [[2026, 2, 1], [2027, 1, 1], [2028, 2, 29]]);

// --- the year ----------------------------------------------------------------------------
const pa = CASES[0][2];
const yl = L.yearLengths(2026, pa);
eq('a year of days', [yl.length, L.yearLengths(2028, pa).length], [365, 366]);
const ex = L.extremes(yl);
eq('Palo Alto: longest day 20 or 21 June, shortest 21 or 22 December', [L.dayOfYear(2026, ex.longest).slice(1), L.dayOfYear(2026, ex.shortest).slice(1)].map(([m, d]) => `${m}-${d}`).map((s) => ['6-20', '6-21', '12-21', '12-22'].includes(s)), [true, true]);
ok('Palo Alto: 14 h 45 min at most, 9 h 34 min at least', Math.abs(yl[ex.longest] - (14 * 60 + 45) * 60e3) < 120e3 && Math.abs(yl[ex.shortest] - (9 * 60 + 34) * 60e3) < 120e3, [L.hm(yl[ex.longest]), L.hm(yl[ex.shortest])]);
const ty = L.yearLengths(2026, tromso);
ok('Tromsø: weeks of 24 h and weeks of 0', ty.filter((v) => v === 86400e3).length > 50 && ty.filter((v) => v === 0).length > 40, [ty.filter((v) => v === 86400e3).length, ty.filter((v) => v === 0).length]);
// --- midnight sun and polar night as spells, not "the longest day: 18 May" ------------------
// Edges pinned to USNO rstt on the town's own clock (tz=+2 in summer): Longyearbyen is
// "continuously above the horizon" 19 April through 24 August 2026, with a sunrise on the 18th and 25th.
const lyb = { lat: 78.2232, lon: 15.6267, tz: 'Arctic/Longyearbyen' };
const lsp = L.polarSpells(2026, lyb);
const lday = lsp.filter((x) => x.kind === 'day');
eq('Longyearbyen: one midnight-sun spell, 19 April – 24 August (USNO)', lday.map((x) => [x.first, x.last, x.days]), [[[2026, 4, 19], [2026, 8, 24], 128]]);
const tsp = L.polarSpells(2026, tromso);
eq('Tromsø in words', [L.spellWords(tsp, 'day', 2026), L.spellWords(tsp, 'night', 2026)],
  ['Midnight sun: 18 May – 25 July (69\u00a0days).', 'Polar night: until 14 January and from 28 November (48\u00a0days in 2026).']);
eq('Tromsø: the spell days are the 24 h and 0 h days', [tsp.filter((x) => x.kind === 'day').reduce((a, x) => a + x.days, 0), tsp.filter((x) => x.kind === 'night').reduce((a, x) => a + x.days, 0)],
  [ty.filter((v) => v === 86400e3).length, ty.filter((v) => v === 0).length]);
eq('Palo Alto: no spells, no words', [L.polarSpells(2026, pa), L.spellWords([], 'day', 2026)], [[], '']);
const runs = L.spellRuns(['night', 'night', null, 'day', null, 'day', 'day', null, 'night'], 2026);
eq('spellRuns: a gap ends a run, both year edges flagged', runs.map((x) => [x.kind, x.first[2], x.last[2], x.days, x.edge]),
  [['night', 1, 2, 2, [true, false]], ['day', 4, 4, 1, [false, false]], ['day', 6, 7, 2, [false, false]], ['night', 9, 9, 1, [false, true]]]);
eq('spellWords: one day, two spells of a kind', L.spellWords(runs, 'day', 2026), 'Midnight sun: 4 January and 6–7 January (3\u00a0days).');
eq('spellWords: a run over the whole year', L.spellWords(L.spellRuns(['day', 'day', 'day'], 2026), 'day', 2026), 'Midnight sun: all 2026.');
eq('spellWords: a single cut day', L.spellWords(L.spellRuns([null, 'night'], 2026), 'night', 2026), 'Polar night: from 2 January (1\u00a0day in 2026).');
// `cut` is `runs.some((s) => s.edge[0] || s.edge[1])` and it decides the " in 2026" suffix.
// The case above has edge[1] set, so reading edge[0] AS edge[1] still says it. The
// complement — a spell cut at the START of the year and not the end — is the only input
// that separates the two, and no real Arctic town gives it alone: each has a spell at both
// year edges, so `.some` is true either way there (bin/mutate L286, 2026-12-09).
eq('spellWords: a spell cut at the year\'s start only still counts "in 2026"',
  L.spellWords(L.spellRuns(['night', 'night', null], 2026), 'night', 2026),
  'Polar night: until 2 January (2\u00a0days in 2026).');
const sy = L.extremes(L.yearLengths(2026, CASES[4][2]));
eq('Sydney: the longest day is in December', L.dayOfYear(2026, sy.longest)[1], 12);
// --- the sun-times chart: rise and set on the town's clock, every day -----------------------
// Each USNO case read back through yearClock: the minute past local midnight on its own date.
const usnoWall = (iso, tz, date) => {
  const ms = Date.parse(iso + ':00Z'), w = L.wall(ms, tz), k = L.ymdIn(ms, tz);
  return w.minute + 1440 * (k.join() === date.join() ? 0 : Date.UTC(k[0], k[1] - 1, k[2]) < Date.UTC(date[0], date[1] - 1, date[2]) ? -1 : 1);
};
for (const [label, date, place, rise, set] of CASES) {
  const d = L.yearClock(date[0], place)[Math.round((Date.UTC(...[date[0], date[1] - 1, date[2]]) - Date.UTC(date[0], 0, 1)) / 86400e3)];
  ok(`yearClock, ${label}: sunrise on the town's clock`, Math.abs(d.rise - usnoWall(rise, place.tz, date)) <= 1, `${d.rise} vs ${usnoWall(rise, place.tz, date)}`);
  ok(`yearClock, ${label}: sunset on the town's clock`, Math.abs(d.set - usnoWall(set, place.tz, date)) <= 1, `${d.set} vs ${usnoWall(set, place.tz, date)}`);
}
const lc = L.yearClock(2026, CASES[2][2]);  // London: 28 and 29 March, either side of the clocks going forward
ok('yearClock: London sunrise steps an hour later when the clocks go forward', lc[87].rise - lc[86].rise > 55 && lc[87].rise - lc[86].rise < 60, [lc[86].rise, lc[87].rise]);
eq('yearClock: London, 29 March, 6:43 sunrise (USNO 05:43 UTC + BST)', lc[87].rise, 6 * 60 + 43);
const tc = L.yearClock(2026, tromso);
eq('yearClock: polar days where yearLengths has 0 or 24 h', tc.map((d) => d.polar || null), ty.map((v) => v === 86400e3 ? 'day' : v === 0 ? 'night' : null));
// Tromsø, 17 May: the sun sets after midnight, so the evening runs past 24:00 of the 17th
const may17 = L.sunOn([2026, 5, 17], tromso);
eq('yearClock: a sunset after midnight counts past 1440', tc[136].set, L.wall(may17.set, 'Europe/Oslo').minute + 1440);
ok('yearClock: ...and is late, not early', tc[136].set > 1440 && tc[136].rise > 0 && tc[136].rise < 180, JSON.stringify(tc[136]));
eq('yearClock: a leap year has 366 days', L.yearClock(2028, pa).length, 366);

// Weeks of 24 h at Tromsø tie: the longest day is the first of them, and so is the shortest.
eq('extremes: the first of a tie', L.extremes([1, 1, 3, 3, 2]), { longest: 2, shortest: 0 });

// Earliest sunset and latest sunrise on the town's clock, against USNO rstt/oneday in the
// town's offset (fetched 2026-10-30). The clock minute holds for days, and a run's end can
// sit on a :30 edge, so each end may be a day off; the minute itself must match.
const near = (a, b) => Math.abs(Date.UTC(a[0], a[1] - 1, a[2]) - Date.UTC(b[0], b[1] - 1, b[2])) <= 86400e3;
const runIs = (name, e, tz, hhmm, first, last, clocks) => {
  const got = e && L.clock(e.ms, tz, 'en-GB');
  ok(name, e && got === hhmm && near(e.first, first) && near(e.last, last) && JSON.stringify(e.clocks) === JSON.stringify(clocks),
    JSON.stringify(e && { got, first: e.first, last: e.last, clocks: e.clocks }));
};
const london = { lat: 51.5085, lon: -0.1257, tz: 'Europe/London' };
const cpa = L.clockExtremes(2026, pa), cln = L.clockExtremes(2026, london), csy = L.clockExtremes(2026, CASES[4][2]), ctr = L.clockExtremes(2026, tromso);
runIs('Palo Alto: earliest sunset 16:50, 3-9 December (USNO)', cpa.set, pa.tz, '16:50', [2026, 12, 3], [2026, 12, 9], null);
runIs('Palo Alto: latest sunrise 07:33 on 31 October, the last morning before the clocks go back (USNO; January is 07:23)', cpa.rise, pa.tz, '7:33', [2026, 10, 31], [2026, 10, 31], { dir: 'back', when: 'before' });
runIs('London: earliest sunset 15:51, 11-14 December (USNO)', cln.set, london.tz, '15:51', [2026, 12, 11], [2026, 12, 14], null);
runIs('London: latest sunrise 08:06 in early January (USNO 1 and 4 January)', cln.rise, london.tz, '8:06', [2026, 1, 1], [2026, 1, 4], null);
runIs('Sydney: latest sunrise 07:09 on 4 April, until the clocks go back on the 5th (USNO 06:10)', csy.rise, CASES[4][2].tz, '7:09', [2026, 4, 4], [2026, 4, 4], { dir: 'back', when: 'before' });
runIs('Sydney: earliest sunset 16:53 in June (USNO 5 and 19 June)', csy.set, CASES[4][2].tz, '16:53', [2026, 6, 5], [2026, 6, 19], null);
runIs('Tromsø: earliest sunset 11:42 on 27 November, before polar night (USNO); not a sunset after midnight in May', ctr.set, tromso.tz, '11:42', [2026, 11, 27], [2026, 11, 27], null);
runIs('Tromsø: latest sunrise 11:29 on 15 January, the first after polar night (USNO)', ctr.rise, tromso.tz, '11:29', [2026, 1, 15], [2026, 1, 15], null);
// The run's edges on made-up days (mutwatch, 2026-11-03): the towns above cannot reach them.
eq('London\'s run starts on 1 January itself, the year\'s first day', cln.rise.first, [2026, 1, 1]);
{
  const mk = (min, off = min.map(() => 0)) => min.map((m, i) => ({ k: [2026, 1, i + 1], polar: m === null, off: off[i], ms: { set: i, rise: i }, min: { set: m, rise: m } }));
  const set = (min, off) => L.clockRun(mk(min, off), 'set', (v, m) => v < m);
  const rise = (min, off) => L.clockRun(mk(min, off), 'rise', (v, m) => v > m);
  eq('a sunset at 6:00 sharp is evening-early, not after midnight', set([360, 1000]).ms, 0);
  eq('a sunset at 5:59 is after midnight, so late', set([359, 1000]).ms, 1);
  eq('a sunrise at 18:00 is the evening before, so early', rise([1080, 500]).ms, 1);
  eq('a sunrise at 17:59 is late', rise([1079, 500]).ms, 0);
  eq('the first day can win', set([500, 600, 700]).ms, 0);
  eq('a polar day is skipped, not a winner', set([null, 600, 500]).ms, 2);
  eq('all polar, no run', set([null, null]), null);
  eq('a run reaching the last day ends on it', [set([500, 400, 400]).first, set([500, 400, 400]).last, set([500, 400, 400]).clocks], [[2026, 1, 2], [2026, 1, 3], null]);
  eq('clocks forward the day after the run', set([500, 400, 500], [0, 0, 60]).clocks, { dir: 'forward', when: 'before' });
  eq('only the very next day counts', set([500, 400, 500, 500], [0, 0, 60, 0]).clocks, { dir: 'forward', when: 'before' });
  eq('clocks back the day after', set([500, 400, 500, 500], [60, 60, 0, 0]).clocks, { dir: 'back', when: 'before' });
  eq('clocks forward the day before the run', set([500, 400, 500, 500], [0, 60, 60, 60]).clocks, { dir: 'forward', when: 'after' });
  eq('clocks back the day before', set([500, 500, 400, 500], [60, 60, 0, 0]).clocks, { dir: 'back', when: 'after' });
  eq('no change on either side', set([500, 400, 500], [60, 60, 60]).clocks, null);
}
eq('wall: minutes past midnight', L.wall(Date.UTC(2026, 0, 1, 13, 5), 'UTC').minute, 785);
eq('wall: UTC is offset 0 in every month', [0, 1, 2, 6, 7, 11].map((mo) => L.wall(Date.UTC(2026, mo, 1, 12), 'UTC').offset), [0, 0, 0, 0, 0, 0]);
eq('wall: Palo Alto in July is -420', L.wall(Date.UTC(2026, 6, 1, 20), 'America/Los_Angeles').offset, -420);
eq('a span of days in words', [L.spanWords([2026, 12, 3], [2026, 12, 9]), L.spanWords([2026, 11, 28], [2026, 12, 2]), L.spanWords([2026, 10, 31], [2026, 10, 31])], ['3–9 December', '28 November – 2 December', '31 October']);
eq('earliest sunset and latest sunrise in words', L.clockExtremeWords(cpa, (ms) => L.clock(ms, pa.tz, 'en-GB')), 'Earliest sunset: 16:50, 3–9 December. Latest sunrise: 7:33, 31 October, the last morning before the clocks go back.');
eq('a run of days before a clock change reads "until"', L.clockExtremeWords({ set: { ms: 0, first: [2026, 4, 3], last: [2026, 4, 4], clocks: { dir: 'back', when: 'before' } }, rise: { ms: 0, first: [2026, 3, 8], last: [2026, 3, 8], clocks: { dir: 'forward', when: 'after' } } }, () => 'T'),
  'Earliest sunset: T, 3–4 April, until the clocks go back. Latest sunrise: T, 8 March, the first morning after the clocks go forward.');

// The readout under the year chart: USNO's Palo Alto solstice (5:48 AM, 8:33 PM) through it,
// and Tromsø's midnight sun and polar night said in words rather than as dashes.
{
  const P = { lat: 37.442, lon: -122.143, tz: 'America/Los_Angeles' }, T = { lat: 69.6496, lon: 18.956, tz: 'Europe/Oslo' };
  const t = (tz) => (ms) => (ms == null ? '—' : L.clock(ms, tz, 'en-US'));
  eq('readout: Palo Alto, 21 June', L.readoutWords(L.sunOn([2026, 6, 21], P), t(P.tz)).replace(/[  ]/g, ' '), 'sunrise 5:48 AM · sunset 8:33 PM · 14 h 45 min');
  eq('readout: Palo Alto, 21 December', L.readoutWords(L.sunOn([2026, 12, 21], P), t(P.tz)).replace(/[  ]/g, ' '), 'sunrise 7:19 AM · sunset 4:54 PM · 9 h 35 min');
  eq('readout: Tromsø, midnight sun', L.readoutWords(L.sunOn([2026, 6, 21], T), t(T.tz)), 'midnight sun: the sun does not set');
  eq('readout: Tromsø, polar night', L.readoutWords(L.sunOn([2026, 12, 21], T), t(T.tz)), 'polar night: the sun does not rise');
  eq('readout names: one town, short', L.readoutNames('Palo Alto, California, United States'), ['Palo Alto']);
  eq('readout names: two towns, short', L.readoutNames('Palo Alto, California, United States', 'Tromsø, Troms og Finnmark, Norway'), ['Palo Alto', 'Tromsø']);
  eq('readout names: two Portlands keep their full labels', L.readoutNames('Portland, Oregon, United States', 'Portland, Maine, United States'), ['Portland, Oregon, United States', 'Portland, Maine, United States']);
  eq('readout names: a (near X) town keeps its hint', L.readoutNames('Hayes (near Southall), England, United Kingdom', 'Hayes, England, United Kingdom'), ['Hayes (near Southall)', 'Hayes']);
}

// --- words -------------------------------------------------------------------------------
eq('hours and minutes', [L.hm(53098e3), L.hm(0), L.hm(86400e3)], ['14\u00a0h 45\u00a0min', '0\u00a0h 00\u00a0min', '24\u00a0h 00\u00a0min']);
eq('change since yesterday', [L.delta(151e3), L.delta(-64e3), L.delta(4e3), L.delta(0)], ['+2\u00a0min 31\u00a0s', '−1\u00a0min 4\u00a0s', '+4\u00a0s', '±0\u00a0s']);
eq('change since yesterday at its edges', [L.delta(60e3), L.delta(59e3), L.delta(1e3), L.delta(-1e3), L.delta(1500e3)], ['+1\u00a0min 0\u00a0s', '+59\u00a0s', '+1\u00a0s', '−1\u00a0s', '+25\u00a0min 0\u00a0s']);
eq('dates in words', L.dateWords([2026, 12, 21]), '21 December');

// --- places and URL ------------------------------------------------------------------------
const pl = [
  ['Springfield', 'Missouri', 'United States', 37.2, -93.3, 170000, 0],
  ['Springfield', 'Illinois', 'United States', 39.8, -89.6, 114000, 0],
  ['Spring', 'Texas', 'United States', 30.1, -95.4, 60000, 0],
  ['Tromsø', 'Troms', 'Norway', 69.649, 18.955, 41915, 1],
];
const zones = ['America/Chicago', 'Europe/Oslo'];
eq('whole name first', L.matchPlaces(pl, 'spring').map(L.placeLabel)[0], 'Spring, Texas, United States');
eq('by region', L.matchPlaces(pl, 'springfield, ill').map(L.placeLabel), ['Springfield, Illinois, United States']);
eq('folded', L.matchPlaces(pl, 'TROMSO').length, 1);
eq('label round trip', L.placeByLabel(pl, 'tromsø, troms, norway'), pl[3]);
eq('biggest in a zone', [L.biggestIn(pl, zones, 'Europe/Oslo')[0], L.biggestIn(pl, zones, 'Asia/Tokyo')], ['Tromsø', null]);
eq('to a place', L.toPlace(pl[3], zones), { label: 'Tromsø, Troms, Norway', lat: 69.649, lon: 18.955, tz: 'Europe/Oslo' });
eq('labels skip an empty or repeated region', [L.placeLabel(['Monaco', '', 'Monaco']), L.placeLabel(['Singapore', 'Singapore', 'Singapore'])], ['Monaco, Monaco', 'Singapore, Singapore']);
eq('the first zone has a biggest town', L.biggestIn(pl, zones, 'America/Chicago')[0], 'Springfield');
// Nearest town: a flat map of degrees gets both of these wrong. At 70° N a degree of
// longitude is 38 km, so the town 1° east is nearer than the one 0.5° (56 km) north; and a
// point at 179.9° W is 22 km from a town at 179.9° E, not 359.8 degrees.
const far = [['North', '', 'X', 70.5, 20, 1, 0], ['East', '', 'X', 70, 21, 1, 0], ['Date line', '', 'X', -16, 179.9, 1, 0], ['West', '', 'X', -16, 170, 1, 0]];
eq('nearest: longitude shrinks toward the pole', L.nearest(far, 70, 20)[0][0], 'East');
eq('nearest: across the date line', L.nearest(far, -16, -179.9)[0][0], 'Date line');
ok('nearest: km at 70° N (1° of longitude = 38.1 km)', Math.abs(L.nearest(far, 70, 20)[1] - 38.03) < 0.1, L.nearest(far, 70, 20)[1]);
ok('nearest: km across the date line (0.2° at 16° S = 21.4 km)', Math.abs(L.nearest(far, -16, -179.9)[1] - 21.37) < 0.1, L.nearest(far, -16, -179.9)[1]);
eq('nearest: none in an empty list', L.nearest([], 0, 0), null);
const today = [2026, 10, 26];
eq('today is not in the URL', L.encodeState({ at: 'A', date: today, today }), '?at=A');
eq('another day, same month or same day of the month, is', [L.encodeState({ date: [2026, 10, 27], today }), L.encodeState({ date: [2026, 11, 26], today })], ['?d=2026-10-27', '?d=2026-11-26']);
eq('names are cut at 120', L.decodeState('?at=' + 'y'.repeat(130)).at.length, 120);
const st = { at: 'Palo Alto, California, United States', vs: 'Tromsø, Troms, Norway', date: [2026, 12, 21], today };
eq('round trip', L.decodeState(L.encodeState(st)), { at: st.at, vs: st.vs, date: [2026, 12, 21] });
eq('a bad date is dropped', [L.decodeState('?d=2026-02-30').date, L.decodeState('?d=junk').date], [null, null]);
// ?d= is anchored ^...$, and both anchors were unobserved: '2026-02-30' is a well-formed
// date the calendar check rejects, and 'junk' holds no date at all, so neither notices an
// anchor going missing. A REAL date with junk welded to one side is what does.
eq('a date with junk welded to it is dropped, not parsed out of the middle',
   [L.decodeState('?d=xx2026-12-26').date, L.decodeState('?d=2026-12-26xx').date], [null, null]);

// --- the moon, against USNO ----------------------------------------------------------------
// aa.usno.navy.mil/api/rstt/oneday, fetched 2026-10-30 with tz = the town's offset that day;
// converted to UTC here. null = USNO lists no such event on that local date.
const PA = { lat: 37.442, lon: -122.143, tz: 'America/Los_Angeles' };
const MOON = [
  // label, local date, place, rise UTC, set UTC, percent lit, phase words
  ['Palo Alto 30 Oct', [2026, 10, 30], PA, '2026-10-31T05:18', '2026-10-30T19:49', 73, 'Waning gibbous'],
  ['Palo Alto 2 Nov: no moonrise', [2026, 11, 2], PA, null, '2026-11-02T21:48', 39, 'Waning crescent'],
  ['Palo Alto 3 Nov: rise just after midnight', [2026, 11, 3], PA, '2026-11-03T08:53', '2026-11-03T22:15', 29, 'Waning crescent'],
  ['Sydney 30 Oct: no moonrise', [2026, 10, 30], { lat: -33.8679, lon: 151.2073, tz: 'Australia/Sydney' }, null, '2026-10-29T21:47', 80, 'Waning gibbous'],
  ['Tromsø 15 Dec', [2026, 12, 15], { lat: 69.6496, lon: 18.956, tz: 'Europe/Oslo' }, '2026-12-15T11:14', '2026-12-15T20:21', 33, 'Waxing crescent'],
  ['Singapore 9 Nov: new moon', [2026, 11, 9], { lat: 1.2897, lon: 103.8501, tz: 'Asia/Singapore' }, '2026-11-08T22:28', '2026-11-09T10:47', 0, 'New moon'],
  ['Apia 27 Oct, UTC+13', [2026, 10, 27], { lat: -13.8333, lon: -171.7667, tz: 'Pacific/Apia' }, '2026-10-27T06:27', '2026-10-26T17:12', 99, 'Waning gibbous'],
  ['Buenos Aires 15 Jul', [2026, 7, 15], { lat: -34.6037, lon: -58.3816, tz: 'America/Argentina/Buenos_Aires' }, '2026-07-15T12:04', '2026-07-15T22:37', 2, 'Waxing crescent'],
];
for (const [label, date, place, rise, set, pct, words] of MOON) {
  const m = Moon.moonOn(date, place), w = Moon.phaseWords(date, place);
  if (rise) atMin(`${label}: moonrise`, m.rise, rise); else eq(`${label}: no moonrise`, m.rise, null);
  if (set) atMin(`${label}: moonset`, m.set, set); else eq(`${label}: no moonset`, m.set, null);
  ok(`${label}: ${pct}% lit`, Math.abs(w.lit * 100 - pct) <= 1, (w.lit * 100).toFixed(1));
  eq(`${label}: phase`, w.name, words);
}
const tro = Moon.moonOn([2026, 12, 22], { lat: 69.6496, lon: 18.956, tz: 'Europe/Oslo' });
eq('Tromsø 22 Dec: the moon is up all day (USNO: continuously above the horizon)', [tro.rise, tro.set, tro.up], [null, null, 'all']);
// A day with no moonrise (or none at all, near the pole) names the next one. USNO rstt,
// fetched 2026-12-02: Palo Alto rises 00:58 PST on 2 Dec; Tromsø (CET) stays down 6-12 Dec and
// rises 13:34 on the 13th, stays up 21-25 Dec and sets 12:41 on the 26th.
const TRO = { lat: 69.6496, lon: 18.956, tz: 'Europe/Oslo' };
const NEXT = [
  ['Palo Alto 1 Dec, no moonrise: next rise', [2026, 12, 1], PA, 'rise', [2026, 12, 2], '2026-12-02T08:58'],
  ['Tromsø 6 Dec, down all day: next rise', [2026, 12, 6], TRO, 'rise', [2026, 12, 13], '2026-12-13T12:34'],
  ['Tromsø 12 Dec, its last day down: next rise', [2026, 12, 12], TRO, 'rise', [2026, 12, 13], '2026-12-13T12:34'],
  ['Tromsø 22 Dec, up all day: next set', [2026, 12, 22], TRO, 'set', [2026, 12, 26], '2026-12-26T11:41'],
];
for (const [label, date, place, kind, day, iso] of NEXT) {
  const n = Moon.nextAfter(date, place, kind);
  eq(`${label}: local date`, n && n.date, day);
  atMin(`${label}: time`, n && n.at, iso);
}
eq('Tromsø 6 Dec is down all day (USNO: continuously below the horizon)', Moon.moonOn([2026, 12, 6], TRO).up, 'none');
// aa.usno.navy.mil/api/moon/phases/date, fetched 2026-10-30 (UT, to the minute)
const ph = Moon.phasesBetween(Date.UTC(2026, 9, 1), Date.UTC(2026, 10, 12));
eq('principal phases Oct-Nov 2026: names', ph.map((p) => p.name), ['Last quarter', 'New moon', 'First quarter', 'Full moon', 'Last quarter', 'New moon']);
['2026-10-03T13:25', '2026-10-10T15:50', '2026-10-18T16:12', '2026-10-26T04:12', '2026-11-01T20:28', '2026-11-09T07:02']
  .forEach((iso, i) => atMin(`principal phase ${i + 1} at ${iso}`, ph[i] && ph[i].at, iso));
const full = Moon.phaseWords([2026, 10, 25], PA);
eq('Palo Alto 25 Oct: the full moon falls that evening, local time', [full.name, full.at && new Date(Math.round(full.at / 60e3) * 60e3).toISOString()], ['Full moon', '2026-10-26T04:12:00.000Z']);
// aa.usno.navy.mil/api/moon/phases/date?date=2026-11-13, fetched 2026-11-14 (UT): full
// 24 Nov 14:53, new 9 Dec 00:52, full 24 Dec 01:28, new 7 Jan 20:24, full 22 Jan 12:17.
const nx = (label, date, place, want) => {
  const got = Moon.nextFullNew(date, place);
  eq(`${label}: names and local dates`, got.map((p) => [p.name, p.date]), want.map((w) => [w[0], w[1]]));
  want.forEach((w, i) => { if (w[2]) atMin(`${label}: ${w[0]} at ${w[2]}`, got[i] && got[i].at, w[2]); });
};
nx('next full/new from Palo Alto 13 Nov: the new moon is still 8 Dec there', [2026, 11, 13], PA, [['Full moon', [2026, 11, 24], '2026-11-24T14:53'], ['New moon', [2026, 12, 8], '2026-12-09T00:52']]);
nx('next full/new from Sydney 13 Nov: the full moon is a day later than UT says', [2026, 11, 13], { tz: 'Australia/Sydney' }, [['Full moon', [2026, 11, 25]], ['New moon', [2026, 12, 9]]]);
nx('next full/new from Palo Alto 23 Dec: that evening\'s full moon is today, not next', [2026, 12, 23], PA, [['New moon', [2027, 1, 7], '2027-01-07T20:24'], ['Full moon', [2027, 1, 22], '2027-01-22T12:17']]);
nx('next full/new from London 24 Nov, the full moon\'s own day: the next is 24 Dec', [2026, 11, 24], { tz: 'Europe/London' }, [['New moon', [2026, 12, 9]], ['Full moon', [2026, 12, 24], '2026-12-24T01:28']]);
eq('local midnight across fall-back: 1 Nov is PDT, 2 Nov is PST', [Moon.midnight([2026, 11, 1], PA.tz), Moon.midnight([2026, 11, 2], PA.tz)].map((t) => new Date(t).toISOString()), ['2026-11-01T07:00:00.000Z', '2026-11-02T08:00:00.000Z']);
// Sydney's clocks go forward at 02:00 on 4 Oct 2026: midnight that day is still +10, but
// 00:00 UTC that day is already +11, so a single read of the offset is an hour out.
eq('local midnight on Sydney\'s DST day: 4 Oct begins at +10', new Date(Moon.midnight([2026, 10, 4], 'Australia/Sydney')).toISOString(), '2026-10-03T14:00:00.000Z');
eq('local midnight east of Greenwich: Sydney 30 Oct', new Date(Moon.midnight([2026, 10, 30], 'Australia/Sydney')).toISOString(), '2026-10-29T13:00:00.000Z');

// --- the shipped places --------------------------------------------------------------------
const f = here('./data/places.json');
if (existsSync(f)) {
  const D = JSON.parse(readFileSync(f, 'utf8'));
  ok('shipped: 31,000+ places', D.places.length > 31000, D.places.length);
  eq('shipped: every zone index resolves and Intl knows the zone', D.places.every((p) => D.zones[p[6]]) && D.zones.every((z) => { try { L.ymdIn(0, z); return true; } catch { return false; } }), true);
  const apia = L.placeByLabel(D.places, 'Apia, Tuamasaga, Samoa');
  eq('shipped: Apia keeps Samoa time', apia && D.zones[apia[6]], 'Pacific/Apia');
  eq('shipped: palo alto', L.placeLabel(L.matchPlaces(D.places, 'palo alto')[0]), 'Palo Alto, California, United States');
  eq('shipped: eight matches at most', L.matchPlaces(D.places, 'san').length, 8);
  eq('shipped: the biggest town in Los Angeles time', L.biggestIn(D.places, D.zones, 'America/Los_Angeles')[0], 'Los Angeles');
  const near = (lat, lon) => { const r = L.nearest(D.places, lat, lon); return [L.placeLabel(r[0]), Math.round(r[1] * 10) / 10]; };
  eq('shipped: nearest to Stanford\'s Main Quad', near(37.4275, -122.1697), ['Palo Alto, California, United States', 2.9]);
  eq('shipped: nearest east of the date line in Fiji', near(-16.5, -179.95)[0], 'Labasa, Northern, Fiji');
  // A point too small for the list. USNO rstt oneday, fetched 2026-12-02: Old Faithful
  // (44.46, -110.83) tz=-7 rises 07:41, sets 16:45, civil 07:08-17:17; McMurdo (-77.85,
  // 166.67) is continuously up on 2 Dec; on 20 Feb (tz=13) it rises 02:46, and the set after
  // that day's noon is the one USNO lists under 21 Feb, 01:00.
  const of = L.placeAt(D.places, D.zones, 44.4612, -110.8281);
  eq('point: rounded to 0.01 deg, labelled without a comma', [of.label, of.lat, of.lon], ['44.46\u00b0\u00a0N 110.83\u00b0\u00a0W', 44.46, -110.83]);
  eq('point: Old Faithful keeps mountain time from the nearest town', [of.tz, of.zoneFrom.label, Math.round(of.zoneFrom.km)], ['America/Boise', 'Rexburg, Idaho, United States', 104]);
  const ofs = L.sunOn([2026, 12, 2], of), ofl = L.lightOn([2026, 12, 2], of);
  atMin('point: Old Faithful sunrise', ofs.rise, '2026-12-02T14:41');
  atMin('point: Old Faithful sunset', ofs.set, '2026-12-02T23:45');
  atMin('point: Old Faithful first light', ofl.first, '2026-12-02T14:08');
  atMin('point: Old Faithful last light', ofl.last, '2026-12-03T00:17');
  eq('point: its clock reads the local time', [L.clock(ofs.rise, of.tz), L.clock(ofs.set, of.tz)].map((x) => x.replace(/[\u00a0\u202f]/g, ' ')), ['7:41 AM', '4:45 PM']);
  const mc = L.placeAt(D.places, D.zones, ...Object.values(L.parseCoords('77.85 S, 166.67 E')));
  eq('point: McMurdo keeps New Zealand time', mc.tz, 'Pacific/Auckland');
  eq('point: McMurdo has the midnight sun on 2 December', L.sunOn([2026, 12, 2], mc).polar, 'day');
  const mf = L.sunOn([2026, 2, 20], mc);
  eq('point: McMurdo on 20 February sets and rises again', mf.polar, null);
  atMin('point: McMurdo sunrise 20 Feb', mf.rise, '2026-02-19T13:46');
  atMin('point: McMurdo sunset after 20 Feb\'s noon (01:00 on the 21st)', mf.set, '2026-02-20T12:00');
  const tm = (ms) => L.clock(ms, mc.tz).replace(/[\u00a0\u202f]/g, ' ');
  eq('point: that sunset says its date', L.clockOn(mf.set, [2026, 2, 20], mc.tz, tm), '1:00 AM on 21\u00a0February');
  eq('point: a link of the label finds the same spot', L.parseCoords(mc.label), { lat: -77.85, lon: 166.67 });
  eq('point: east of the date line keeps Fiji time', L.placeAt(D.places, D.zones, -16.5, -179.95).tz, 'Pacific/Fiji');
  // Links typed by hand: the whole name finds the biggest such town; a fragment finds nothing.
  const link = (q) => { const p = L.placeForLink(D.places, q); return p && L.placeLabel(p); };
  eq('link: the full label', link('Apia, Tuamasaga, Samoa'), 'Apia, Tuamasaga, Samoa');
  eq('link: a name alone', link('Palo Alto'), 'Palo Alto, California, United States');
  eq('link: the biggest of a shared name', link('london'), 'London, England, United Kingdom');
  eq('link: folded', link('tromso'), 'Tromsø, Troms, Norway');
  // fold() strips marks and folds letters with /g, and ONE occurrence of either never
  // observes the flag. Both names below are shipped places. 'Tromsø' does not do it: it has
  // a single ø. Nor does a two-accent name whose SECOND accent is word-final ('Abéché'
  // folds to 'abeche' either way, because the orphaned mark becomes a space and trims off) —
  // the second mark has to be medial, so a dropped /g leaves a gap mid-word.
  eq('fold: every combining mark goes, not just the first', L.fold('Abū Qurqāş'), 'abu qurqas');
  eq('fold: every special letter folds, not just the first', L.fold('Głuchołazy'), 'glucholazy');
  // Same flag, third occurrence: a label has TWO separators, and the shipped-label sweep
  // below only compares folded labels to each other, so it never notices a surviving comma.
  eq('fold: every separator run collapses, not just the first',
     L.fold('Apia, Tuamasaga, Samoa'), 'apia tuamasaga samoa');
  eq('link: narrowed by region', link('London, Ontario'), 'London, Ontario, Canada');
  eq('link: narrowed by country', link('Paris, united'), 'Paris, Texas, United States');
  eq('link: the start of a name is not a town', link('Lon'), null);
  eq('link: no such town', link('Qwzxville'), null);
  eq('link: empty', link(null), null);
  // Two towns, one label (two Hayes in England): each must be its own line in the list and
  // its own link, else the second can be seen but never picked, kept or shared.
  const labels = D.places.map((p) => L.fold(L.placeLabel(p)));
  const dup = labels.filter((l, i) => labels.indexOf(l) !== i);
  eq('shipped: no two towns share a label', [dup.length, dup.slice(0, 3)], [0, []]);
  const hayes = L.matchPlaces(D.places, 'hayes, england').map(L.placeLabel);
  eq('shipped: both Hayes listed, the smaller with its neighbour', hayes.filter((l) => l.startsWith('Hayes')), ['Hayes, England, United Kingdom', 'Hayes (near Beckenham), England, United Kingdom']);
  const small = D.places.find((p) => p[0] === 'Hayes' && p[L.P.NEAR]);
  eq('link: the hinted label opens that town, not its namesake', L.placeForLink(D.places, 'Hayes (near Beckenham), England, United Kingdom'), small);
  eq('link: the bare label still opens the bigger one, as old links did', L.placeForLink(D.places, 'Hayes, England, United Kingdom')[L.P.POP], 93928);
  eq('shipped: a hint never crosses a border', D.places.every((p) => !p[7] || D.places.some((o) => o[0] === p[7] && o[2] === p[2])), true);
  // the now line and the card must name the same minute: at a town's solar noon the last
  // event is that day's sunrise and the next its sunset, on every 211th town, every 13th day
  {
    let n = 0, off = [];
    for (let i = 0; i < D.places.length; i += 211) {
      const p = L.toPlace(D.places[i], D.zones);
      for (let day = 0; day < 365; day += 13) {
        const date = L.dayOfYear(2026, day), s = L.sunOn(date, p);
        if (s.polar) continue;
        const now = L.sunNow(s.noon, p); n++;
        const same = (ev, kind, ms) => ev && ev.kind === kind && Math.round(ev.ms / 60e3) === Math.round(ms / 60e3);
        if (!same(now.last, 'rise', s.rise) || !same(now.next, 'set', s.set)) off.push(`${p.label} ${date.join('-')}`);
      }
    }
    ok(`shipped: the now line names the card's sunrise and sunset (${n} town-days)`, n > 3000 && !off.length, off.slice(0, 3).join('; '));
  }
  // ...and that loop skips every polar day (`if (s.polar) continue`), so the polar half of
  // the now line is only tested against the HAND-WRITTEN Tromsø above — { lat: 69.6496,
  // lon: 18.956 } — while the page reads places.json, where Tromsø is 69.649, 18.955. Both
  // print "12:38 AM", but at a latitude where the sun grazes the horizon the literal sits on
  // the safe side of a minute boundary: with the SHIPPED coordinates, NOW_STEP as 3 min
  // instead of 2, and the polar-skip loop's `n - 1` as `n - 2`, both move the sentence to
  // 12:37 AM, and with the literal neither changes anything. Measured 2026-12-09 over 888
  // shipped towns at |lat| >= 55 and 1,296,480 instants: NOW_STEP = 3 min moves 274 of the
  // rendered sentences. A fixture that is a near-copy of the shipped datum is not the datum.
  {
    const trom = L.toPlace(L.placeByLabel(D.places, 'Tromsø, Troms, Norway'), D.zones);
    const say = (ms) => L.nowWords(L.sunNow(ms, trom), ms, L.ymdIn(ms, trom.tz), trom.tz,
      (x) => L.clock(x, trom.tz, 'en-US')).replace(/[\u00a0\u202f]/g, ' ');
    eq('now words: the SHIPPED Tromsø, mid midnight sun', say(Date.parse('2026-06-21T10:00:00Z')),
      'Now 12:00 PM: the sun is up all day and night (midnight sun); it next sets in 35 days, at 12:38 AM on 26 July.');
    eq('now words: the SHIPPED Tromsø, the morning the midnight sun begins', say(Date.parse('2026-05-18T01:00:00Z')),
      'Now 3:00 AM: the sun rose 2 h 9 min ago and sets in 69 days, at 12:38 AM on 26 July.');
  }
  // The Komi towns — 67.5°N on Moscow time, so the clock sits well behind the sun — are
  // where `sunNow`'s remaining branches are separable on the SHIPPED path. Each case below
  // is the first witness found by a dense scan (13-minute steps, 79,920 instants over the
  // two midnight-sun shoulders and both polar-night ends) for one mutant that the suite
  // could not previously tell from the real thing; the count is how many of those instants
  // it changed. Without them the whole `sunNow` family reads as guarded when four of its
  // decisions are not (bin/mutate, 2026-12-09).
  {
    const town = (l) => L.toPlace(L.placeByLabel(D.places, l), D.zones);
    const words = (pl, iso) => { const ms = Date.parse(iso); return L.nowWords(L.sunNow(ms, pl), ms,
      L.ymdIn(ms, pl.tz), pl.tz, (x) => L.clock(x, pl.tz, 'en-US')).replace(/[\u00a0\u202f]/g, ' '); };
    const vorkuta = town('Vorkuta, Komi, Russia'), vorgashor = town('Vorgashor, Komi, Russia');
    // snap()'s upper bound `n <= 1`: the next sunrise belongs to the sunOn record of the day
    // AFTER its own local date, so dropping n = +1 reports the raw crossing and the minute
    // moves (8 of 79,920 instants).
    eq('now words: Vorgashor, a sunrise the NEXT local day\'s record holds',
      words(vorgashor, '2026-05-25T18:51:00Z'),
      'Now 9:51 PM: the sun set 1 min ago and rises in 1 h 42 min, at 11:33 PM.');
    // the `&&` in the polar-skip loop: with `||` the loop runs on an ORDINARY day too and
    // overwrites a next event that was already found — here 10 h 32 min becomes 11 days
    // (522 of 79,920).
    eq('now words: Vorkuta in polar night, the next sunrise is hours away, not days',
      words(vorkuta, '2026-12-15T21:01:00Z'),
      'Now 12:01 AM: the sun set 13 h 6 min ago and rises in 10 h 32 min, at 10:33 AM.');
    // flip()'s scan start `b = from + dir * NOW_STEP`: as `-` the window never leaves `from`,
    // and the last event collapses to the present minute (268 of 79,920).
    eq('now words: Vorkuta, the sun set four hours ago, not just now',
      words(vorkuta, '2026-05-14T21:40:00Z'),
      'Now 12:40 AM: the sun set 4 h 2 min ago and rises in 2 min, at 12:42 AM.');
    // the loop's start index `n = 1`: from 2 it skips the first candidate day and invents a
    // sunset 47 days out on a day that has one (5 of 79,920).
    eq('now words: Vorkuta on a midnight-sun day says nothing about a sunset',
      words(vorkuta, '2026-05-28T20:09:00Z'),
      'Now 11:09 PM: the sun rose 6 min ago.');
  }
} else ok('shipped: data/places.json exists (run build.py)', false);

// --- nearest's tie-break, and the links placeForLink will and will not open ------------
// Added 2026-11-19. mutwatch named `nearest` and `placeForLink` among the exports its
// equivalence sweep never reaches, and one survivor sat in each region.
{
  // [NAME, A1, CC, LAT, LON, POP, TZ]
  const pl = (name, lat, lon, a1 = 'Region', cc = 'CC', pop = 1000) => [name, a1, cc, lat, lon, pop, 0];

  // kills L331 `if (h < bestH)` -> `<=`: two towns at the SAME point tie on distance, and
  // the first listed must win. With `<=` the last one does, silently reordering every tie.
  const tied = [pl('Alpha', 1, 0), pl('Beta', 1, 0)];
  eq('nearest keeps the first of two towns at the same point', L.nearest(tied, 0, 0)[0][0], 'Alpha');
  eq('nearest keeps the first whichever order they are listed in',
     L.nearest([pl('Beta', 1, 0), pl('Alpha', 1, 0)], 0, 0)[0][0], 'Beta');

  eq('nearest of an empty list is nothing', L.nearest([], 0, 0) || null, null);
  eq('nearest picks the closer of two towns', L.nearest([pl('Far', 10, 0), pl('Near', 1, 0)], 0, 0)[0][0], 'Near');
  ok('nearest measures one degree of latitude as about 111 km',
     Math.abs(L.nearest([pl('North', 1, 0)], 0, 0)[1] - 111.19) < 0.1,
     String(L.nearest([pl('North', 1, 0)], 0, 0)[1]));
  // longitude wraps: a point just east of 180 finds a town just west of it
  ok('nearest reaches across the 180th meridian',
     L.nearest([pl('West', 0, 179.5), pl('Elsewhere', 0, 0)], 0, -179.5)[0][0] === 'West',
     JSON.stringify(L.nearest([pl('West', 0, 179.5), pl('Elsewhere', 0, 0)], 0, -179.5)));

  const places = [pl('London', 51.5, -0.13, 'England', 'United Kingdom'), pl('Londonderry', 55, -7.3, 'Ulster', 'United Kingdom')];
  eq('placeForLink opens a full label', L.placeForLink(places, 'London, England, United Kingdom')[0], 'London');
  eq('placeForLink folds case', L.placeForLink(places, 'london, england, united kingdom')[0], 'London');
  eq('placeForLink takes the whole name before the first comma', L.placeForLink(places, 'London')[0], 'London');
  // a name that only STARTS a town's name is not enough -- "?at=Lon" must not open London
  eq('placeForLink refuses a bare prefix, so a typo is visible', L.placeForLink(places, 'Lon'), null);
  eq('placeForLink of no label is nothing', [L.placeForLink(places, ''), L.placeForLink(places, null)], [null, null]);
}

// --- a time dated when it is not on the day shown ---------------------------------------------
// USNO rstt, Tromsø tz=2, fetched 2026-12-02: 16 May rises 01:32 and has NO set that date;
// 17 May lists Set 00:03 -- the sunset after 16 May's noon falls on the 17th.
{
  const tr = { lat: 69.6496, lon: 18.956, tz: 'Europe/Oslo' };
  const s = L.sunOn([2026, 5, 16], tr);
  atMin('Tromsø 16 May: sunrise', s.rise, '2026-05-15T23:32');
  atMin('Tromsø 16 May: sunset, after midnight', s.set, '2026-05-16T22:03');
  const t = (ms) => (ms == null ? '—' : L.clock(ms, tr.tz).replace(/[\u00a0\u202f]/g, ' '));
  const on = (ms, d) => L.clockOn(ms, d, tr.tz, t);
  eq('clockOn: a sunset past midnight names its date', on(s.set, [2026, 5, 16]), '12:03 AM on 17\u00a0May');
  eq('clockOn: a sunrise on the day shown is bare', on(s.rise, [2026, 5, 16]), '1:32 AM');
  eq('clockOn: a time the day before names it', on(s.rise, [2026, 5, 17]), '1:32 AM on 16\u00a0May');
  eq('clockOn: a time in another year names the year', on(Date.UTC(2027, 0, 1, 0, 30), [2026, 12, 31]), '1:30 AM on 1\u00a0January\u00a02027');
  eq('clockOn: nothing stays nothing', on(null, [2026, 5, 16]), '—');
  const rw = L.readoutWords(s, (ms) => on(ms, [2026, 5, 16])).replace(/[\u00a0\u202f]/g, ' ');
  eq('readout: the after-midnight sunset is dated', rw, 'sunrise 1:32 AM · sunset 12:03 AM on 17 May · 22 h 31 min');
}

// --- a point typed as coordinates ---------------------------------------------------------
{
  const c = (q) => L.parseCoords(q);
  eq('coords: signed, comma', c('-77.85, 166.67'), { lat: -77.85, lon: 166.67 });
  eq('coords: signed, space', c('-77.85 166.67'), { lat: -77.85, lon: 166.67 });
  eq('coords: hemisphere letters', c('77.85 S 166.67 E'), { lat: -77.85, lon: 166.67 });
  eq('coords: degree signs, no spaces', c('37.44°N, 122.16°W'), { lat: 37.44, lon: -122.16 });
  eq('coords: lower-case letters', c('33.87 s 151.21 e'), { lat: -33.87, lon: 151.21 });
  eq('coords: a typographic minus', c('\u221233.87, 151.21'), { lat: -33.87, lon: 151.21 });
  eq('coords: plus signs', c('+10, +20'), { lat: 10, lon: 20 });
  eq('coords: the edges', [c('90, 180'), c('-90, -180')], [{ lat: 90, lon: 180 }, { lat: -90, lon: -180 }]);
  eq('coords: past the edges', [c('90.01, 0'), c('0, 180.01'), c('91 S 0 E')], [null, null, null]);
  eq('coords: a sign and a letter refused', [c('-77.85 S 166.67 E'), c('77.85 N -166.67 W')], [null, null]);
  eq('coords: latitude letter in the longitude slot refused', c('77.85 E 166.67 N'), null);
  eq('coords: not a town name', [c('6th of October'), c('12'), c('London'), c(''), c(null)], [null, null, null, null, null]);
  // COORD is anchored ^...$ and BOTH anchors were unobserved: every input above is either a
  // clean coordinate or junk with no parsable coordinate inside it, so dropping an anchor
  // changed no verdict. These two carry a real coordinate WITH junk on one side, which is how
  // a paste out of a web page or a note actually arrives, and each fails on one anchor only.
  eq('coords: junk before a real coordinate is refused, not parsed out of the middle',
     [c('lat 51.5, -0.1'), c('xx12.3N, 4.5E')], [null, null]);
  eq('coords: junk after a real coordinate is refused too',
     [c('51.5, -0.1 (London)'), c('12.3N, 4.5E xx')], [null, null]);
  // The fractional part is \.\d+, not \.\d*: a trailing bare point is not a number. One such
  // input is needed PER SLOT, because latitude and longitude carry their own copy of it.
  eq('coords: a bare decimal point is not a number, in either slot',
     [c('51., -0.1'), c('51.5, -0.')], [null, null]);
  eq('coordLabel: hemispheres', [L.coordLabel(-77.85, 166.67), L.coordLabel(37.4, -122.16)], ['77.85\u00b0\u00a0S 166.67\u00b0\u00a0E', '37.40\u00b0\u00a0N 122.16\u00b0\u00a0W']);
  eq('coordLabel: the readout\'s short name is the whole point', L.readoutNames(L.coordLabel(1, 2))[0], '1.00\u00b0\u00a0N 2.00\u00b0\u00a0E');
  // Zero is NORTH and EAST, and so is anything under one degree. Added 2026-12-03: mutwatch
  // had four unjudged survivors on this one line -- `lat < 0` as `lat <= 0` or `lat < 1`, and
  // the same two on lon. Every one of them mislabels a real place (Quito and Pontianak sit on
  // the equator, Greenwich and Accra on the prime meridian), and all four survived because the
  // only test that used (0, 0) wrote `L.coordLabel(0, 0)` as its OWN expected value -- both
  // sides move together under the mutant, so it could not fail. Expected strings are literal
  // here for that reason.
  eq('coordLabel: the equator and the prime meridian are N and E, not S and W',
     [L.coordLabel(0, 0), L.coordLabel(0, 51.48), L.coordLabel(51.48, 0)],
     ['0.00\u00b0\u00a0N 0.00\u00b0\u00a0E', '0.00\u00b0\u00a0N 51.48\u00b0\u00a0E', '51.48\u00b0\u00a0N 0.00\u00b0\u00a0E']);
  eq('coordLabel: under one degree keeps its hemisphere on both sides of zero',
     [L.coordLabel(0.5, 0.5), L.coordLabel(-0.5, -0.5)],
     ['0.50\u00b0\u00a0N 0.50\u00b0\u00a0E', '0.50\u00b0\u00a0S 0.50\u00b0\u00a0W']);
  const pl2 = (name, lat, lon, tz) => [name, '', 'X', lat, lon, 1, tz];
  const pts = L.placeAt([pl2('Far', 0, 10, 0), pl2('Near', 1, 1, 1)], ['Zone/Far', 'Zone/Near'], 0.004, -0.004);
  eq('placeAt: the nearest town gives the zone', [pts.tz, pts.zoneFrom.label], ['Zone/Near', 'Near, X']);
  eq('placeAt: -0 rounds to 0, so the label says N and E', [pts.lat, pts.lon, pts.label],
     [0, 0, '0.00\u00b0\u00a0N 0.00\u00b0\u00a0E']);
  eq('placeAt: an empty list is nothing', L.placeAt([], [], 0, 0), null);
}

// --- the month table ------------------------------------------------------------------
{
  const lon = { lat: 51.5085, lon: -0.1257, tz: 'Europe/London' };
  const mar = L.monthDays(2026, 3, lon);
  eq('month: March has 31 rows, from the 1st, a Sunday', [mar.length, mar[0].k, mar[0].wd, mar[30].k], [31, [2026, 3, 1], 'Sun', [2026, 3, 31]]);
  eq('month: a leap February has 29 rows, a common one 28', [L.monthDays(2028, 2, lon).length, L.monthDays(2026, 2, lon).length], [29, 28]);
  eq('month: weekdays run Tue..Mon in December 2026', L.monthDays(2026, 12, lon).slice(0, 7).map((r) => r.wd), ['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon']);
  // USNO rstt, tz=0, fetched 2026-12-04: London 28 March rise 05:45, set 18:27; 29 March rise 05:43, set 18:29
  atMin('month: London 28 March sunrise (USNO)', mar[27].rise, '2026-03-28T05:45');
  atMin('month: London 28 March sunset (USNO)', mar[27].set, '2026-03-28T18:27');
  atMin('month: London 29 March sunrise (USNO)', mar[28].rise, '2026-03-29T05:43');
  eq('month: the clocks go forward on 29 March and on no other day', mar.map((r, i) => (r.clocks ? [i + 1, r.clocks] : null)).filter(Boolean), [[29, { dir: 'forward', min: 60 }]]);
  eq('month: and back on 25 October', L.monthDays(2026, 10, lon).map((r, i) => (r.clocks ? [i + 1, r.clocks.dir] : null)).filter(Boolean), [[25, 'back']]);
  // a change on the 1st is seen against the last day of the month before: the US goes back on Sunday 1 November 2026
  eq('month: a clock change on the 1st is caught (Palo Alto, 1 November)',
     L.monthDays(2026, 11, { lat: 37.442, lon: -122.143, tz: 'America/Los_Angeles' }).map((r, i) => (r.clocks ? [i + 1, r.clocks] : null)).filter(Boolean), [[1, { dir: 'back', min: 60 }]]);
  eq('month: Lord Howe goes back 30 min on 5 April',
     L.monthDays(2026, 4, { lat: -31.55, lon: 159.08, tz: 'Australia/Lord_Howe' }).map((r, i) => (r.clocks ? [i + 1, r.clocks] : null)).filter(Boolean), [[5, { dir: 'back', min: 30 }]]);
  eq('month: Chile goes forward on 6 September 2026',
     L.monthDays(2026, 9, { lat: -33.45, lon: -70.67, tz: 'America/Santiago' }).map((r, i) => (r.clocks ? [i + 1, r.clocks.dir] : null)).filter(Boolean), [[6, 'forward']]);
  eq('month: clocks words', [L.clocksWords({ dir: 'forward', min: 60 }), L.clocksWords({ dir: 'back', min: 30 })], ['The clocks go forward an hour', 'The clocks go back 30 min']);
  const d1 = L.monthDays(2026, 12, lon)[0], n30 = L.monthDays(2026, 11, lon)[29];
  ok('month: change on the 1st is against the last day of the month before', d1.change === d1.length - n30.length && d1.change < 0, [d1.change, n30.length]);
  ok('month: every change is length minus the row before', mar.slice(1).every((r, i) => r.change === r.length - mar[i].length));
  const tro = { lat: 69.6496, lon: 18.956, tz: 'Europe/Oslo' }, nov = L.monthDays(2026, 11, tro);
  eq('month: Tromsø polar night begins 28 November; its first night has a change, the rest none',
     nov.slice(26).map((r) => [r.k[2], r.polar, r.change === null]), [[27, null, false], [28, 'night', false], [29, 'night', true], [30, 'night', true]]);
  ok('month: the first polar night loses all of the day before', nov[27].change === -nov[26].length && nov[27].length === 0);
  eq('month: change as min:s', [L.mss(235e3), L.mss(-235e3), L.mss(4e3), L.mss(0), L.mss(-600e3), L.mss(59.6e3)], ['+3:55', '−3:55', '+0:04', '±0:00', '−10:00', '+1:00']);
  // A ONE-SECOND change is the only input that separates `s > 0` from `s > 1`, and every
  // value above picks a round number that agrees with both. Found 2026-12-04 by the equiv
  // sweep, which read `0 -> 1 @c17` as DIFFERS the moment it could reach mss at all: under
  // that mutant a one-second gain prints '±0:01', the sign the card uses for "no change".
  eq('month: a one-second change still carries its sign', [L.mss(1000), L.mss(-1000), L.mss(1999), L.mss(-1999)], ['+0:01', '−0:01', '+0:02', '−0:02']);
  // USNO rstt, Tromsø, tz=2, fetched 2026-12-04: 15 May sets 23:48; 16 May lists no sunset (it is 00:03 on the 17th)
  const may = L.monthDays(2026, 5, tro);
  atMin('month: Tromsø 15 May sunset (USNO)', may[14].set, '2026-05-15T21:48');
  eq('month: Tromsø sunset on 16 May is a day later; on the 15th it is not; sunrise never is',
     [L.dayOffset(may[15].set, may[15].k, tro.tz), L.dayOffset(may[14].set, may[14].k, tro.tz), L.dayOffset(may[15].rise, may[15].k, tro.tz)], [1, 0, 0]);
  eq('month: a day before is -1, across a month and a year', [L.dayOffset(Date.UTC(2026, 11, 31, 12), [2027, 1, 1], 'UTC'), L.dayOffset(Date.UTC(2027, 0, 1, 12), [2026, 12, 31], 'UTC')], [-1, 1]);
  const mty = L.monthDays(2026, 12, { lat: 25.6866, lon: -100.3161, tz: 'America/Monterrey' });
  // USNO rstt 2026-12-03, Monterrey, tz=-6: rise 07:12, set 17:50
  atMin('month: Monterrey 3 December sunrise (USNO)', mty[2].rise, '2026-12-03T13:12');
  atMin('month: Monterrey 3 December sunset (USNO)', mty[2].set, '2026-12-03T23:50');
}

// --- the sky line's boundaries (2026-12-05) ---------------------------------------------
// `bin/mutwatch` scored sun-logic at 373/419 with 14 survivors, and ALL of them sat inside
// sunAt / skyOn / compass / skyWords -- names the equivalence sweep never reached, so their
// `same` meant "never run", not "equivalent". With the sweep extended, nine of the fourteen
// turned out to be real gaps the cases above cannot see: every reading they use comes from
// a real sun, and a real sun never lands exactly on 90°, 270°, 0° or 89.5°. These are
// direct calls on the exported function, which is entitled to be given those numbers.
{
  const K = (alt, az, rise = 115.4, set = 244.6, low = null) => ({
    high: { alt, az }, rise, set, low: low === null ? null : { alt: low[0], az: low[1] },
  });
  const side = (alt, az) => L.skyWords(K(alt, az)).split(', in the ')[1];
  // `p.az > 90 && p.az < 270`. Exactly 90 and exactly 270 are NORTH: both comparisons are
  // strict. 90 as `>=` or 270 as `<=` would turn these two south.
  eq('sky words: an azimuth of exactly 90° is north, not south', side(42, 90), 'north');
  eq('sky words: an azimuth of exactly 270° is north, not south', side(42, 270), 'north');
  // ...and just inside the arc is south, which is what separates 90 from 91 and 270 from 271.
  eq('sky words: 90.5° is inside the southern arc', side(42, 90.5), 'south');
  eq('sky words: 269.5° is inside the southern arc', side(42, 269.5), 'south');
  eq('sky words: 270.5° is outside it again', side(42, 270.5), 'north');
  eq('sky words: 89.5° is outside it', side(42, 89.5), 'north');
  // `k.high.alt >= 89.5` -- exactly 89.5 counts as overhead.
  eq('sky words: a noon altitude of exactly 89.5° reads as straight overhead',
    L.skyWords(K(89.5, 180)).split(' · ')[1], 'at noon the sun is straight overhead');
  eq('sky words: 89.49° is not yet overhead',
    L.skyWords(K(89.49, 180)).split(' · ')[1], 'at noon the sun is 89° up, in the south');
  // `k.high.alt >= 0` -- exactly 0 is UP, not below; and anything in [0, 1) is still up,
  // which is what separates `>= 0` from `>= 1`.
  eq('sky words: a noon altitude of exactly 0° is up, not below the horizon',
    L.skyWords(K(0, 180)).split(' · ')[1], 'at noon the sun is 0° up, in the south');
  eq('sky words: 0.4° is up', L.skyWords(K(0.4, 180)).split(' · ')[1],
    'at noon the sun is 0° up, in the south');
  eq('sky words: -0.4° is below the horizon', L.skyWords(K(-0.4, 180)).split(' · ')[1],
    'at noon the sun is still 0° below the horizon, in the south');
  // `Math.round(k.low.alt) > 0` -- the midnight sun's lowest point is printed as a number
  // once it rounds to 1°, and as "just clear of the horizon" below that.
  ok('sky words: a lowest point rounding to 1° is printed as 1°',
    L.skyWords(K(44, 180, 10, 350, [0.6, 0])).includes('and 1° at its lowest'),
    L.skyWords(K(44, 180, 10, 350, [0.6, 0])));
  ok('sky words: a lowest point rounding to 0° is "just clear of the horizon"',
    L.skyWords(K(44, 180, 10, 350, [0.4, 0])).includes('just clear of the horizon at its lowest'),
    L.skyWords(K(44, 180, 10, 350, [0.4, 0])));
  // skyOn takes the midnight sun's lowest point HALF A DAY AFTER noon, not before it. The
  // two differ by a day of declination, so asserting the exact instant is what catches a
  // flipped sign -- the words alone round it away.
  const DAYMS = 86400e3;
  const noon = L.sunOn([2026, 6, 21], tromso).noon;
  const k621 = L.skyOn([2026, 6, 21], tromso);
  eq('skyOn: the midnight sun is measured half a day AFTER noon',
    [k621.low.alt, k621.low.az], [L.sunAt(noon + DAYMS / 2, tromso.lat, tromso.lon).alt,
      L.sunAt(noon + DAYMS / 2, tromso.lat, tromso.lon).az]);
  ok('skyOn: and that is not the same reading as half a day BEFORE noon',
    L.sunAt(noon - DAYMS / 2, tromso.lat, tromso.lon).alt !== k621.low.alt);
}

// --- the sun right now ---------------------------------------------------------------------
// USNO rstt (tz=0), fetched 2026-12-07. `near` is the tolerance: the minute, except on the
// nights the midnight sun starts and ends, where the sun only grazes the horizon for ~25 min
// and a hundredth of a degree moves the moment by a minute or two.
{
  const pa = { lat: 37.442, lon: -122.143, tz: 'America/Los_Angeles' };
  const tromso = { lat: 69.6496, lon: 18.956, tz: 'Europe/Oslo' };
  const sydney = { lat: -33.8679, lon: 151.2073, tz: 'Australia/Sydney' };
  const near = (name, ev, kind, iso, min = 1) => {
    const want = Date.parse(iso + ':00Z');
    ok(name, ev && ev.kind === kind && Math.abs(Math.round(ev.ms / 60e3) * 60e3 - want) <= min * 60e3,
      `got ${ev && `${ev.kind} ${new Date(ev.ms).toISOString()}`} want ${kind} ${iso}Z ±${min} min`);
  };
  const NOW = [
    // label, place, now (UTC), up, last [kind, UTC, ±min] or null, next [kind, UTC, ±min]
    ['Palo Alto, evening', pa, '2026-12-07T02:51', false, ['set', '2026-12-07T00:50'], ['rise', '2026-12-07T15:10']],
    ['Palo Alto, afternoon', pa, '2026-12-06T23:00', true, ['rise', '2026-12-06T15:09'], ['set', '2026-12-07T00:50']],
    ['Sydney, between UTC days', sydney, '2026-12-06T12:00', false, ['set', '2026-12-06T08:55'], ['rise', '2026-12-06T18:37']],
    ['Tromsø, polar night', tromso, '2026-12-21T10:00', false, null, ['rise', '2027-01-15T10:35']],
    ['Tromsø, midnight sun', tromso, '2026-06-21T10:00', true, null, ['set', '2026-07-25T22:36', 2]],
    // the night the midnight sun starts: set 22:28, up again 22:53; 18 May has no sunrise of its own
    ['Tromsø, the 25-minute night in May', tromso, '2026-05-17T22:40', false, ['set', '2026-05-17T22:28', 2], ['rise', '2026-05-17T22:53', 2]],
    ['Tromsø, the 30-minute night in July', tromso, '2026-07-25T22:50', false, ['set', '2026-07-25T22:36', 2], ['rise', '2026-07-25T23:06', 2]],
  ];
  for (const [label, place, at, up, last, next] of NOW) {
    const n = L.sunNow(Date.parse(at + ':00Z'), place);
    eq(`now, ${label}: up`, n.up, up);
    if (last) near(`now, ${label}: last`, n.last, last[0], last[1], last[2]); else eq(`now, ${label}: no event since yesterday`, n.last, null);
    near(`now, ${label}: next`, n.next, next[0], next[1], next[2]);
  }
  const H = 3600e3, M = 60e3;
  eq('away: under a minute', L.awayWords(59e3), 'under a minute');
  eq('away: one minute', L.awayWords(M), `1${L.NB}min`);
  eq('away: 59 min', L.awayWords(60 * M - 1), `59${L.NB}min`);
  eq('away: an hour', L.awayWords(H), `1${L.NB}h 0${L.NB}min`);
  eq('away: just under two days', L.awayWords(48 * H - 1), `47${L.NB}h 59${L.NB}min`);
  eq('away: two days', L.awayWords(48 * H), `2${L.NB}days`);
  eq('away: 35 days', L.awayWords(35 * 24 * H + 3 * H), `35${L.NB}days`);
  const say = (place, at) => { const ms = Date.parse(at); return L.nowWords(L.sunNow(ms, place), ms, L.ymdIn(ms, place.tz), place.tz, (x) => L.clock(x, place.tz, 'en-US')).replace(/[  ]/g, ' '); };
  eq('now words: evening', say(pa, '2026-12-07T02:51:00Z'), 'Now 6:51 PM: the sun set 2 h 1 min ago and rises in 12 h 19 min, at 7:10 AM tomorrow.');
  eq('now words: afternoon', say(pa, '2026-12-06T23:00:00Z'), 'Now 3:00 PM: the sun rose 7 h 51 min ago and sets in 1 h 50 min, at 4:50 PM.');
  // 4:01:40 PM is "Now 4:01", and the gaps are counted from it, not from 4:02
  eq('now words: the clock shows the minute begun', say(pa, '2026-12-07T00:01:40Z'), 'Now 4:01 PM: the sun rose 8 h 52 min ago and sets in 49 min, at 4:50 PM.');
  // the night the midnight sun starts in Tromsø: down for 22 minutes, back up the same night
  eq('now words: the 25-minute night', say(tromso, '2026-05-17T22:40:00Z'), 'Now 12:40 AM: the sun set 11 min ago and rises in 11 min, at 12:51 AM.');
  eq('now words: polar night', say(tromso, '2026-12-21T10:00:00Z'),
    'Now 11:00 AM: the sun stays below the horizon (polar night); it next rises in 25 days, at 11:35 AM on 15 January 2027.');
  eq('now words: midnight sun', say(tromso, '2026-06-21T10:00:00Z'),
    'Now 12:00 PM: the sun is up all day and night (midnight sun); it next sets in 35 days, at 12:38 AM on 26 July.');
}

// --- the compared card's day ----------------------------------------------------------------
// The second card follows its own today (Tromsø is past midnight while Palo Alto is mid-afternoon)
// unless a date was picked, which is the same calendar day in both. The places are the suite's
// own Palo Alto / Tromsø constants and the zones GeoNames ships for Kiritimati and Pago Pago.
{
  const at = Date.parse('2026-12-09T23:20:00Z');  // 3:20 PM in Palo Alto, 00:20 on the 10th in Tromsø
  const paDay = L.ymdIn(at, 'America/Los_Angeles');
  eq('vs day: today is the town\'s own', L.vsDate(null, at, tromso.tz), [2026, 12, 10]);
  eq('vs day: a picked date holds in both towns', L.vsDate([2026, 6, 21], at, tromso.tz), [2026, 6, 21]);
  eq('vs day: same day, no words', L.aheadWords(L.vsDate(null, Date.parse('2026-12-09T20:00:00Z'), tromso.tz), L.ymdIn(Date.parse('2026-12-09T20:00:00Z'), 'America/Los_Angeles'), 'Palo Alto'), '');
  eq('vs day: a day ahead', L.aheadWords(L.vsDate(null, at, tromso.tz), paDay, 'Palo Alto'), ', a day ahead of Palo Alto');
  eq('vs day: a day behind', L.aheadWords(paDay, L.vsDate(null, at, tromso.tz), 'Tromsø'), ', a day behind Tromsø');
  // across the month and year end, so a day-of-month subtraction cannot pass
  eq('vs day: across new year', L.aheadWords([2027, 1, 1], [2026, 12, 31], 'Honolulu'), ', a day ahead of Honolulu');
  // 25 h apart: at 10:30 UTC it is 00:30 on the 10th in Kiritimati and 23:30 on the 8th in Pago Pago
  const k = Date.parse('2026-12-09T10:30:00Z');
  eq('vs day: two days apart', L.aheadWords(L.vsDate(null, k, 'Pacific/Kiritimati'), L.ymdIn(k, 'Pacific/Pago_Pago'), 'Pago Pago'), ', 2 days ahead of Pago Pago');
}

console.log(`${fail ? 'FAILED' : 'ok'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
