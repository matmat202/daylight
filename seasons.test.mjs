// node site/seasons.test.mjs — equinoxes and solstices: the table against an independent
// series, then the town's own date and clock for each, then the words. Exit 1 on any failure.
//   test/plant.sh   # mutates copies of seasons.js and seasons-data.js; each must FAIL this
import { pathToFileURL } from 'node:url';
const S = await import(process.env.SEASONS ? pathToFileURL(process.env.SEASONS).href : './seasons.js');
const D = await import(process.env.SEASONS_DATA ? pathToFileURL(process.env.SEASONS_DATA).href : './seasons-data.js');
import * as L from './sun-logic.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log(`FAIL ${name} ${extra}`); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
// the clock's own space before AM/PM is whatever Intl gives (U+202F today); the words are what is pinned
const sp = (x) => x.replace(/[\u00a0\u202f]/g, ' ');
const RAD = Math.PI / 180;

// --- the table, against Meeus ch. 27 -------------------------------------------------------
// An independent series, good to about a minute, so it cannot confirm USNO's minute; what
// it catches is a row that is the wrong event, the wrong year, a time zone, a shifted hour.
// Measured over all 804 rows on 2026-12-12: worst 1.7 min to 2050 and 2.8 min after, where
// the ΔT polynomial is a forecast (the tolerance is 3). A row shifted by an hour, a day or a
// year, or holding another event, is 60+ min off.
const MEAN = [[2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057], [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.00030],
  [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078], [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032]];
const MEAN_OLD = [[1721139.29189, 365242.13740, 0.06134, 0.00111, -0.00071], [1721233.25401, 365241.72562, -0.05323, 0.00907, 0.00025],
  [1721325.70455, 365242.49558, -0.11677, -0.00297, 0.00074], [1721414.39987, 365242.88257, -0.00769, -0.00933, -0.00006]];
const TERMS = [[485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112], [156, 73.14, 45036.886],
  [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906], [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678],
  [50, 21.02, 2281.226], [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328], [17, 288.79, 4562.452],
  [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848], [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114],
  [8, 15.45, 16859.074]];
function meeus(year, k) {
  const Y = year < 2000 ? year / 1000 : (year - 2000) / 1000, c = (year < 2000 ? MEAN_OLD : MEAN)[k];
  const j0 = c[0] + Y * (c[1] + Y * (c[2] + Y * (c[3] + Y * c[4])));
  const T = (j0 - 2451545) / 36525, W = (35999.373 * T - 2.47) * RAD;
  const dl = 1 + 0.0334 * Math.cos(W) + 0.0007 * Math.cos(2 * W);
  let s = 0;
  for (const [a, b, cc] of TERMS) s += a * Math.cos((b + cc * T) * RAD);
  return (j0 + 0.00001 * s / dl - 2440587.5) * 86400e3;  // TT, as ms
}
// ΔT (TT − UT), Espenak & Meeus' polynomials, to turn Meeus' TT into USNO's UT
function deltaT(y) {
  if (y < 1920) { const t = y - 1900; return -2.79 + 1.494119 * t - 0.0598939 * t ** 2 + 0.0061966 * t ** 3 - 0.000197 * t ** 4; }
  if (y < 1941) { const t = y - 1920; return 21.20 + 0.84493 * t - 0.076100 * t ** 2 + 0.0020936 * t ** 3; }
  if (y < 1961) { const t = y - 1950; return 29.07 + 0.407 * t - t ** 2 / 233 + t ** 3 / 2547; }
  if (y < 1986) { const t = y - 1975; return 45.45 + 1.067 * t - t ** 2 / 260 - t ** 3 / 718; }
  if (y < 2005) { const t = y - 2000; return 63.86 + 0.3345 * t - 0.060374 * t ** 2 + 0.0017275 * t ** 3 + 0.000651814 * t ** 4 + 0.00002373599 * t ** 5; }
  if (y < 2050) { const t = y - 2000; return 62.92 + 0.32217 * t + 0.005589 * t ** 2; }
  return -20 + 32 * ((y - 1820) / 100) ** 2 - 0.5628 * (2150 - y);
}
const LAST = D.FIRST + D.MINUTES.length - 1;
eq('table: 1900 to 2100, four a year', [D.FIRST, LAST, D.MINUTES.every((r) => r.length === 4)], [1900, 2100, true]);
let worst = 0, rows = 0;
for (let y = D.FIRST; y <= LAST; y++) {
  const got = S.seasonsOf(y);
  got.forEach((s, k) => {
    const off = Math.abs(s.ms + 30e3 - (meeus(y, k) - deltaT(y) * 1e3)) / 60e3;  // USNO's minute is floored: compare its middle
    worst = Math.max(worst, off); rows++;
    if (off > 3) ok(`table ${y} ${s.key} agrees with Meeus`, false, `${off.toFixed(1)} min off`);
  });
}
ok(`table: all ${rows} rows within 3 min of Meeus (worst ${worst.toFixed(2)})`, rows === 804 && worst <= 3);
eq('outside the table: nothing', [S.seasonsOf(1899), S.seasonsOf(2101)], [null, null]);

// --- USNO's own words, as the page reads them --------------------------------------------
// aa.usno.navy.mil/api/seasons?year=2026&tz=0, fetched 2026-12-12: March 20 14:46, June 21
// 08:24, September 23 00:05, December 21 20:50 (UT).
eq('2026 is USNO\'s 2026', S.seasonsOf(2026).map((s) => new Date(s.ms).toISOString().slice(5, 16)),
  ['03-20T14:46', '06-21T08:24', '09-23T00:05', '12-21T20:50']);
eq('2026 keys in order', S.seasonsOf(2026).map((s) => s.key), ['march', 'june', 'september', 'december']);

// --- the town's date and clock -------------------------------------------------------------
const towns = {
  Monterrey: { lat: 25.675, lon: -100.319, tz: 'America/Monterrey' },
  Tokyo: { lat: 35.69, lon: 139.692, tz: 'Asia/Tokyo' },
  Sydney: { lat: -33.868, lon: 151.207, tz: 'Australia/Sydney' },
  Apia: { lat: -13.833, lon: -171.767, tz: 'Pacific/Apia' },
  Honolulu: { lat: 21.307, lon: -157.858, tz: 'Pacific/Honolulu' },
  London: { lat: 51.509, lon: -0.126, tz: 'Europe/London' },
};
const line = (town, date) => {
  const p = towns[town], t = (ms) => L.clock(ms, p.tz);
  return sp(S.seasonWords(S.nextSeasons(date, p.tz), date, p.lat, t));
};
eq('Monterrey, 12 Dec 2026', line('Monterrey', [2026, 12, 12]),
  'Winter solstice in 9 days, 21 December at 2:50 PM · then spring equinox 20 March 2027 at 2:25 PM');
eq('Tokyo sees it a day later, in the morning', line('Tokyo', [2026, 12, 12]),
  'Winter solstice in 10 days, 22 December at 5:50 AM · then spring equinox 21 March 2027 at 5:25 AM');
eq('Sydney: summer, on its summer clock', line('Sydney', [2026, 12, 12]),
  'Summer solstice in 10 days, 22 December at 7:50 AM · then autumn equinox 21 March 2027 at 7:25 AM');
eq('Apia, UTC+13: the tropics keep the month', line('Apia', [2026, 12, 21]),
  'December solstice tomorrow, 22 December at 9:50 AM · then March equinox 21 March 2027 at 9:25 AM');
eq('Honolulu on the day', line('Honolulu', [2026, 12, 21]),
  'December solstice today at 10:50 AM · then March equinox 20 March 2027 at 10:25 AM');
eq('Tokyo on 21 Dec: tomorrow', line('Tokyo', [2026, 12, 21]).split(' · ')[0], 'Winter solstice tomorrow, 22 December at 5:50 AM');
eq('Monterrey on 22 Dec: it has passed', line('Monterrey', [2026, 12, 22]).split(' · ')[0], 'Spring equinox in 88 days, 20 March 2027 at 2:25 PM');
eq('London in June, on summer time', line('London', [2026, 6, 1]),
  'Summer solstice in 20 days, 21 June at 9:24 AM · then autumn equinox 23 September at 1:05 AM');
// September 2026's equinox is 00:05 UT on the 23rd: 22 September in every zone west of London
eq('September equinox, the evening before in Monterrey', line('Monterrey', [2026, 9, 22]).split(' · ')[0], 'Autumn equinox today at 6:05 PM');
eq('...and the 23rd in London', line('London', [2026, 9, 22]).split(' · ')[0], 'Autumn equinox tomorrow, 23 September at 1:05 AM');
// the end of the table
eq('the last one in the table', line('London', [2100, 12, 21]), 'Winter solstice today at 7:52 PM');
eq('past the table: nothing', line('London', [2100, 12, 22]), '');
eq('a year before the table starts finds 1900', S.nextSeasons([1899, 12, 1], 'UTC', 1).map((s) => s.date), [[1900, 3, 21]]);

// --- names ---------------------------------------------------------------------------------
eq('names: north, south, tropics', [S.seasonName('june', 40), S.seasonName('june', -40), S.seasonName('june', 10), S.seasonName('march', -10)],
  ['summer solstice', 'winter solstice', 'June solstice', 'March equinox']);
eq('names: the tropic line itself is outside', [S.seasonName('december', 23.44), S.seasonName('december', -23.44), S.seasonName('december', 23.43)],
  ['winter solstice', 'summer solstice', 'December solstice']);
eq('dayGap across a month and a year', [S.dayGap([2026, 12, 31], [2027, 1, 1]), S.dayGap([2026, 3, 1], [2026, 2, 28]), S.dayGap([2028, 2, 28], [2028, 3, 1])], [1, -1, 2]);

console.log(fail ? `FAILED: ${fail} failed, ${pass} passed` : `ok: ${pass} passed, 0 failed`);
process.exit(fail ? 1 : 0);
