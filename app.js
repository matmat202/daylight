// Daylight — the page. Logic lives in sun-logic.js; this file only reads and draws.
import * as L from './sun-logic.js';
import * as Moon from './moon-logic.js';
import * as Seasons from './seasons.js';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const DAY = 86400e3;
let PLACES = [], ZONES = [];
let FULL = null; // resolves to the full list of towns, which 'Use my location' searches
let MORE = null; // while the page runs on seed.json: what a search with no match says
const state = { at: null, vs: null, date: null }; // date null = today in the town's zone

const today = () => L.ymdIn(Date.now(), state.at.tz);
const theDate = () => state.date || today();
const vsDay = () => L.vsDate(state.date, Date.now(), state.vs.tz);
const iso = (k) => k.map((x, i) => String(x).padStart(i ? 2 : 4, '0')).join('-');

// The town last picked here, so a return visit without a link opens on it. Private browsing
// or a full disk can refuse storage: then the page just starts from the time zone.
const KEEP = 'daylight.at';
const saved = () => { try { return localStorage.getItem(KEEP); } catch { return null; } };
const keep = (label) => { try { localStorage.setItem(KEEP, label); } catch { /* not kept */ } };

function sync() {
  history.replaceState(null, '', location.pathname + L.encodeState({
    at: state.at.label, vs: state.vs && state.vs.label, date: state.date, today: today(),
  }));
}

function zoneName(tz, ms) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(ms))
    .find((p) => p.type === 'timeZoneName');
  return `${tz.replace(/_/g, ' ')}${part ? ` (${part.value})` : ''}`;
}

const years = new Map();
function yearOf(place, y) {
  const k = `${place.label}|${y}`;
  if (!years.has(k)) years.set(k, L.yearLengths(y, place));
  return years.get(k);
}

const spells = new Map();
function spellsOf(place, y) {
  const k = `${place.label}|${y}`;
  if (!spells.has(k)) spells.set(k, L.polarSpells(y, place));
  return spells.get(k);
}

const clocks = new Map();
function clockOf(place, y) {
  const k = `${place.label}|${y}`;
  if (!clocks.has(k)) clocks.set(k, L.clockExtremes(y, place));
  return clocks.get(k);
}

function card(prefix, place, date, ahead = '') {
  const s = L.sunOn(date, place);
  $(`${prefix}Name`).textContent = place.label;
  // a typed point has no zone of its own: it borrows the nearest listed town's, and says so
  const from = place.zoneFrom ? `, the zone of ${place.zoneFrom.label.split(', ')[0]}, the nearest listed town (${kmWords(place.zoneFrom.km)} away)` : '';
  $(`${prefix}Zone`).textContent = `${L.dateWords(date)} ${date[0]}${ahead} · times in ${zoneName(place.tz, s.noon)}${from}`;
  const t = (ms) => (ms == null ? '—' : L.clock(ms, place.tz));
  // a time on another date says which: Tromsø's sunset on 16 May is "12:03 AM on 17 May"
  const tOn = (ms) => L.clockOn(ms, date, place.tz, t);
  $(`${prefix}Rise`).textContent = tOn(s.rise);
  $(`${prefix}Set`).textContent = tOn(s.set);
  $(`${prefix}Len`).textContent = L.hm(s.length);
  $(`${prefix}Noon`).textContent = t(s.noon);
  const polar = $(`${prefix}Polar`);
  const lt = L.lightOn(date, place), kind = L.lightKind(s, lt);
  polar.hidden = !s.polar && !kind;
  polar.textContent = kind === 'white' ? 'The sun sets, but it never gets dark tonight: a white night.'
    : kind === 'twilight' ? 'The sun does not rise today (polar night), but there is twilight around noon.'
    : s.polar === 'day' ? 'The sun does not set today: midnight sun.' : s.polar === 'night' ? 'The sun does not rise today: polar night.' : '';
  $(`${prefix}Light`).textContent = lt.polar === 'day' ? 'Light enough to be outdoors without lamps all night.'
    : lt.polar === 'night' ? 'Dark all day: the sun stays more than 6° below the horizon.'
    : `First light ${tOn(lt.first)} · last light ${tOn(lt.last)} (civil twilight, sun 6° below the horizon)`;
  nowLine(prefix, place, date);
  $(`${prefix}Sky`).textContent = L.skyWords(L.skyOn(date, place));
  // a band edge past midnight names its date too: Tampere's blue light on 21 June comes back "from 12:20 AM on 22 June"
  nowrapped($(`${prefix}Gold`), goldLine(L.goldenOn(date, place), tOn) + blueLine(L.blueOn(date, place), tOn));
  $(`${prefix}Moon`).textContent = moonLine(date, place, t);
  $(`${prefix}Phases`).textContent = Moon.nextFullNew(date, place)
    .map((p, i) => `${i ? '' : 'Next '}${p.name.toLowerCase()} ${L.dateWords(p.date).replace(' ', L.NB)}${p.date[0] === date[0] ? '' : `${L.NB}${p.date[0]}`}`).join(' · ');
  // the next solstice or equinox on this town's calendar and clock (USNO's minute; none past 2100)
  const se = $(`${prefix}Seasons`);
  se.textContent = Seasons.seasonWords(Seasons.nextSeasons(date, place.tz), date, place.lat, t);
  se.hidden = !se.textContent;
  const prev = L.sunOn(L.addDays(date, -1), place);
  const yl = yearOf(place, date[0]), ex = L.extremes(yl);
  const words = (i) => `${L.dateWords(L.dayOfYear(date[0], i))} (${L.hm(yl[i])})`;
  const change = s.polar && prev.polar === s.polar ? '' : `${L.delta(s.length - prev.length)} on the day before. `;
  // under the midnight sun the "longest day" is the first of weeks of 24 h ones: name the spell instead
  const sp = spellsOf(place, date[0]);
  const longest = L.spellWords(sp, 'day', date[0]) || `Longest day in ${date[0]}: ${words(ex.longest)}.`;
  const shortest = L.spellWords(sp, 'night', date[0]) || `${sp.length ? `Shortest day in ${date[0]}` : 'Shortest'}: ${words(ex.shortest)}.`;
  $(`${prefix}More`).textContent = `${change}${longest} ${shortest} ${L.clockExtremeWords(clockOf(place, date[0]), t)}`.trim();
  return s;
}

// "Now 6:51 PM: the sun set 2 h 1 min ago and rises in 12 h 19 min", only on the town's
// today; the minute timer below keeps it current while the page stays open.
function nowLine(prefix, place, date) {
  const el = $(`${prefix}Now`), ms = Date.now();
  el.hidden = iso(date) !== iso(L.ymdIn(ms, place.tz));
  if (el.hidden) return;
  el.textContent = L.nowWords(L.sunNow(ms, place), ms, date, place.tz, (x) => L.clock(x, place.tz));
}

// Text with \u0001…\u0002 runs that must not wrap. A word joiner did not stop Chromium
// breaking "7:54 PM–8:52 PM" after its dash at 390 px; nowrap does.
function nowrapped(el, s) {
  el.replaceChildren(...s.split(/[\u0001\u0002]/).map((x, i) => {
    if (!(i % 2)) return x;
    const b = document.createElement('span'); b.className = 'nw'; b.textContent = x; return b;
  }));
}

// "Golden hour 6:30–7:25 AM and 4:20–5:16 PM", or what the band does instead near the poles.
function goldLine(g, t) {
  const span = (a, b) => `\u0001${t(a)}–${t(b)}\u0002`;  // kept on one line by nowrapped()
  return g.kind === 'two' ? `Golden hour ${span(...g.morning)} and ${span(...g.evening)} (sun from 4° below to 6° above the horizon)`
    : g.kind === 'night' ? `Golden light until ${t(g.end)} and again from ${t(g.start)}: the sun stays low but never sinks 4° below the horizon`
    : g.kind === 'day' ? `Golden light all day, ${span(g.start, g.end)}: the sun never climbs 6° above the horizon`
    : g.kind === 'all' ? 'Golden light all day and night: the sun stays between 4° below and 6° above the horizon'
    : g.kind === 'high' ? 'No golden hour: the sun stays more than 6° above the horizon all day'
    : 'No golden hour: the sun stays more than 4° below the horizon all day';
}

// " · blue hour 5:52–6:03 AM and 6:16–6:26 PM", appended to the golden line; nothing when there is none.
function blueLine(b, t) {
  const span = (a, z) => `\u0001${t(a)}–${t(z)}\u0002`;
  return b.kind === 'two' ? ` · blue hour ${span(...b.morning)} and ${span(...b.evening)} (4° to 6° below)`
    : b.kind === 'night' ? ` · blue light until ${t(b.end)} and again from ${t(b.start)}: the sun never sinks 6° below`
    : b.kind === 'day' ? ` · blue hour ${span(b.start, b.end)}, all the light the day gets above 6° below`
    : b.kind === 'all' ? ' · blue light all day and night'
    : '';
}

// "Moonset 12:49 · moonrise 22:18 · waning gibbous, 73% lit", in the order they happen.
function moonLine(date, place, t) {
  const m = Moon.moonOn(date, place), w = Moon.phaseWords(date, place);
  const ev = [['Moonrise', m.rise], ['Moonset', m.set]].filter((e) => e[1] != null).sort((a, b) => a[1] - b[1]);
  // a day without a rise (or set) says when the next one comes: "no moonrise (next 12:58 AM on 2 December)"
  const next = (kind) => {
    const n = Moon.nextAfter(date, place, kind);
    return n ? `${t(n.at)} on ${L.dateWords(n.date).replace(' ', L.NB)}${n.date[0] === date[0] ? '' : `${L.NB}${n.date[0]}`}` : null;
  };
  const after = (kind) => { const n = next(kind); return n ? ` (next ${n})` : ''; };
  const until = (words, kind) => { const n = next(kind); return n ? `${words}; it next ${kind}s ${n}` : words; };
  const times = m.up === 'all' ? until('The moon is up all day', 'set')
    : m.up === 'none' ? until('The moon stays below the horizon all day', 'rise')
    : [...ev.map(([k, ms], i) => `${i ? k.toLowerCase() : k} ${t(ms)}`), m.rise == null ? `no moonrise${after('rise')}` : m.set == null ? `no moonset${after('set')}` : null].filter(Boolean).join(' · ');
  const lit = `${Math.round(w.lit * 100)}%${L.NB}lit`;
  const phase = w.at ? `${w.name.toLowerCase()} at ${t(w.at)}` : `${w.name.toLowerCase()}, ${lit}`;
  return `${times} · ${phase}`;
}

const yearClocks = new Map();
function sunTimesOf(place, y) {
  const k = `${place.label}|${y}`;
  if (!yearClocks.has(k)) yearClocks.set(k, L.yearClock(y, place));
  return yearClocks.get(k);
}

// The year chart, in one of two views: 'times' (sunrise to sunset on the town's clock, the
// band the sun is up) or 'length' (hours of daylight). It is drawn at the width it is shown,
// so its labels stay 11px on a phone instead of shrinking with a fixed viewBox.
const VIEW = 'daylight.view';
let view = (() => { try { return localStorage.getItem(VIEW) === 'length' ? 'length' : 'times'; } catch { return 'times'; } })();
const hourFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', timeZone: 'UTC' });
const hourWord = (h) => h === 12 ? 'noon' : hourFmt.format(Date.UTC(2000, 0, 1, h));

function drawChart() {
  const date = theDate(), y = date[0];
  const W = Math.max(280, Math.round($('chart').clientWidth || 730)), H = W < 500 ? 220 : 240;
  const times = view === 'times', top = 8, bot = 22, left = times ? 46 : 30;
  const PW = W - left - 4;
  const X = (i) => left + (i / 365) * PW;
  const Y = times ? (min) => top + (1 - min / 1440) * (H - top - bot) : (ms) => top + (1 - ms / DAY) * (H - top - bot);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.dataset.view = view;
  Object.assign(svg.dataset, { left, pw: PW, w: W, y0: Y(0), yTop: Y(times ? 1440 : DAY) }); // for test/shot.cjs to read values back off the chart
  const el = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.append(e); return e; };
  el('rect', { class: 'night', x: left, y: top, width: PW, height: H - top - bot });
  const line = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  // A sun-times line, lifted wherever the sun does not rise or set that day, or the time
  // falls outside the day's 24 hours (after midnight it is the next column's business).
  const edge = (days, key) => days.map((d, i) => {
    const v = d.polar ? null : d[key];
    if (v == null || v < 0 || v > 1440) return '';
    const prev = days[i - 1], pv = prev && !prev.polar ? prev[key] : null;
    return `${pv == null || pv < 0 || pv > 1440 ? 'M' : 'L'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
  }).join('');
  const lab = (x, yy, text, anchor) => { el('text', { x, y: yy, 'text-anchor': anchor || 'start' }).textContent = text; };
  let main;
  if (times) {
    main = sunTimesOf(state.at, y);
    // One column per day: the sun's span that day, plus whatever of last night's sunset
    // ran past midnight into this date. A whole column for the midnight sun.
    const cw = PW / 365 + 0.6, spans = [];
    main.forEach((d, i) => {
      const prev = main[i - 1];
      if (d.polar === 'day') spans.push([i, 0, 1440]);
      else if (!d.polar) {
        spans.push([i, Math.max(0, d.rise), Math.min(1440, d.set)]);
        if (prev && !prev.polar && prev.set > 1440) spans.push([i, 0, prev.set - 1440]);
        if (d.rise < 0) spans.push([i, 1440 + d.rise, 1440]);
      }
    });
    const d = spans.map(([i, a, z]) => `M${X(i).toFixed(2)},${Y(z).toFixed(1)}h${cw.toFixed(2)}V${Y(a).toFixed(1)}h${(-cw).toFixed(2)}Z`).join('');
    el('path', { class: 'day', d });
    for (const h of [6, 12, 18]) {
      el('line', { class: 'grid', x1: left, x2: W - 4, y1: Y(h * 60), y2: Y(h * 60) });
      lab(left - 4, Y(h * 60) + 4, hourWord(h), 'end');
    }
    el('path', { class: 'len', d: edge(main, 'rise') });
    el('path', { class: 'len', d: edge(main, 'set') });
    if (state.vs) { const v = sunTimesOf(state.vs, y); el('path', { class: 'len vs', d: edge(v, 'rise') }); el('path', { class: 'len vs', d: edge(v, 'set') }); }
  } else {
    main = yearOf(state.at, y);
    el('path', { class: 'day', d: `${line(main)}L${X(main.length - 1).toFixed(1)},${Y(0)}L${X(0)},${Y(0)}Z` });
    for (const h of [6, 12, 18]) {
      el('line', { class: 'grid', x1: left, x2: W - 4, y1: Y(h * 3600e3), y2: Y(h * 3600e3) });
      lab(left - 4, Y(h * 3600e3) + 4, `${h} h`, 'end');
    }
    el('path', { class: 'len', d: line(main) });
    if (state.vs) el('path', { class: 'len vs', d: line(yearOf(state.vs, y)) });
  }
  for (let m = 1; m <= 12; m++) {
    const i = Math.round((Date.UTC(y, m - 1, 1) - Date.UTC(y, 0, 1)) / DAY);
    lab(X(i) + 2, H - 6, 'JFMAMJJASOND'[m - 1]);
  }
  const di = Math.round((Date.UTC(date[0], date[1] - 1, date[2]) - Date.UTC(y, 0, 1)) / DAY);
  el('line', { class: 'now', x1: X(di), x2: X(di), y1: top, y2: H - bot });
  const who = `${state.at.label}${state.vs ? ` and ${state.vs.label}` : ''}`;
  const title = times ? `Sunrise and sunset through ${y}` : `Hours of daylight through ${y}`;
  svg.setAttribute('aria-label', `${title} in ${who}${times ? ', on each town\'s own clock' : ''}`);
  svg.dataset.days = main.length;
  const c = $('chart');
  c.setAttribute('aria-label', `${svg.getAttribute('aria-label')}. Arrow keys move a day, Page Up and Page Down a week`);
  Object.entries({ 'aria-valuemin': 1, 'aria-valuemax': main.length, 'aria-valuenow': di + 1, 'aria-valuetext': `${L.dateWords(date)} ${y}` })
    .forEach(([k, v]) => c.setAttribute(k, v));
  c.replaceChildren(svg);
  readout(date);
  $('cTitle').textContent = title;
  for (const b of document.querySelectorAll('#views button')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  $('key').replaceChildren();
  for (const [p, cls] of [[state.at, ''], [state.vs, 'vs']]) {
    if (!p) continue;
    const s = document.createElement('span'); const i = document.createElement('i'); if (cls) i.className = cls;
    s.append(i, p.label); $('key').append(s);
  }
  if (times) { const s = document.createElement('span'); s.textContent = 'shaded: the sun is up'; $('key').append(s); }
}

// Under the chart, the marked day's times for each town: on a phone the cards are scrolled
// away by the time a finger is on the chart, so without this a tap only moves a line.
function readout(date) {
  const towns = [[state.at, ''], ...(state.vs ? [[state.vs, 'vs']] : [])];
  const names = L.readoutNames(state.at.label, state.vs && state.vs.label);
  const day = document.createElement('b'); day.textContent = `${L.dateWords(date)} ${date[0]}`;
  const rows = towns.map(([p, cls], k) => {
    const row = document.createElement('span'), i = document.createElement('i'); if (cls) i.className = cls;
    const t = (ms) => (ms == null ? '—' : L.clock(ms, p.tz));
    row.append(i, `${names[k]}: `, L.readoutWords(L.sunOn(date, p), (ms) => L.clockOn(ms, date, p.tz, t)));
    return row;
  });
  $('readout').replaceChildren(day, ...rows);
}

// A tap on the chart picks that day; a finger dragged along it runs through the year. The
// listeners sit on #chart, not the svg, because every step redraws the svg under the finger.
function chartDay(e) {
  const svg = $('chart').querySelector('svg'), m = svg && svg.getScreenCTM(); if (!m) return null;
  const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
  const q = p.matrixTransform(m.inverse()), d = svg.dataset;
  return Math.max(0, Math.min(d.days - 1, Math.round(((q.x - d.left) / d.pw) * 365)));
}
function scrubTo(e) {
  const i = chartDay(e); if (i == null) return;
  const k = L.dayOfYear(theDate()[0], i);
  if (iso(k) !== iso(theDate())) setDate(k);
}
function wireChart() {
  const c = $('chart'); let held = null;
  c.addEventListener('click', scrubTo);
  c.addEventListener('pointerdown', (e) => { if (e.button) return; held = e.pointerId; try { c.setPointerCapture(held); } catch { /* synthetic */ } scrubTo(e); });
  c.addEventListener('pointermove', (e) => { if (e.pointerId === held) scrubTo(e); });
  for (const ev of ['pointerup', 'pointercancel']) c.addEventListener(ev, (e) => { if (e.pointerId === held) held = null; });
  // The keyboard moves the marker too: the chart is a slider over the days of its year.
  c.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = theDate(), y = k[0];
    const to = { ArrowRight: L.addDays(k, 1), ArrowUp: L.addDays(k, 1), ArrowLeft: L.addDays(k, -1), ArrowDown: L.addDays(k, -1),
      PageUp: L.addDays(k, 7), PageDown: L.addDays(k, -7), Home: [y, 1, 1], End: [y, 12, 31] }[e.key];
    if (!to) return;
    e.preventDefault();
    if (iso(to) !== iso(k)) setDate(to);
  });
}

// Every day of the shown month for the first town: the numbers a reader planning a trip or a
// week of evening runs wants side by side, which the chart can only show as a line.
const months = new Map();
function monthOf(place, y, m) {
  const k = `${place.label}|${y}|${m}`;
  if (!months.has(k)) months.set(k, L.monthDays(y, m, place));
  return months.get(k);
}
function monthTable(date) {
  const p = state.at, rows = monthOf(p, date[0], date[1]);
  $('moTitle').textContent = `${L.dateWords([0, date[1], 1]).replace(/^1 /, '')} ${date[0]} in ${p.label.split(', ')[0]}, day by day`;
  const t = (ms) => L.clock(ms, p.tz);  // a polar row has no times, so none is ever null here
  const td = (text, cls) => { const c = document.createElement('td'); c.textContent = text; if (cls) c.className = cls; return c; };
  const out = [];
  for (const r of rows) {
    if (r.clocks) { const tr = document.createElement('tr'); tr.className = 'clk'; const c = td(`${L.clocksWords(r.clocks)} on ${L.dateWords(r.k)}.`); c.colSpan = 5; tr.append(c); out.push(tr); }
    const tr = document.createElement('tr'), b = document.createElement('button'), day = document.createElement('td');
    b.type = 'button'; b.textContent = `${r.wd} ${r.k[2]}`; b.setAttribute('aria-label', `${r.wd} ${L.dateWords(r.k)}`);
    b.addEventListener('click', () => setDate(r.k));
    day.append(b); tr.append(day);
    if (r.polar) { const c = td(r.polar === 'day' ? 'midnight sun' : 'polar night', 'p'); c.colSpan = 2; tr.append(c); }
    else tr.append(...[r.rise, r.set].map((ms) => {
      // a sunset past midnight is marked "+1", as a timetable would, and named in full for a screen reader
      const c = td(t(ms)), n = L.dayOffset(ms, r.k, p.tz);
      if (n) { const s = document.createElement('sup'); s.textContent = n > 0 ? `+${n}` : `−${-n}`; s.title = `on ${L.dateWords(L.ymdIn(ms, p.tz))}`; c.append(s); c.setAttribute('aria-label', L.clockOn(ms, r.k, p.tz, t)); }
      return c;
    }));
    tr.append(td(L.hm(r.length)), td(r.change == null ? '' : L.mss(r.change)));
    if (iso(r.k) === iso(date)) { tr.className = 'on'; tr.setAttribute('aria-current', 'date'); }
    out.push(tr);
  }
  $('moBody').replaceChildren(...out);
}

function draw() {
  const date = theDate();
  drawnToday = iso(today());
  $('date').value = iso(date);
  card('m', state.at, date);
  $('second').hidden = !state.vs;
  // the compared town's today is its own, not the main town's: 00:20 in Tromsø is tomorrow there
  if (state.vs) { const vd = vsDay(); drawnVs = iso(vd); card('v', state.vs, vd, L.aheadWords(vd, date, state.at.label.split(', ')[0])); }
  drawChart();
  monthTable(date);
  sync();
}

// Once a minute: past local midnight a page left on today moves to the new day; otherwise
// only the now lines change.
let drawnToday = null, drawnVs = null;
function tick() {
  if (!state.at) return;
  if (!state.date && drawnToday && iso(today()) !== drawnToday) return draw();
  if (state.vs && iso(vsDay()) !== drawnVs) return draw();
  nowLine('m', state.at, theDate());
  if (state.vs) nowLine('v', state.vs, vsDay());
}
setInterval(tick, 30e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

function setDate(k) {
  const t = today();
  state.date = k && iso(k) !== iso(t) ? k : null;
  draw();
}

// ---- the two town boxes -------------------------------------------------------------

function combo(boxId, listId, onPick, onClear) {
  const box = $(boxId), ul = $(listId);
  let opts = [], active = -1;
  const close = () => { opts = []; active = -1; ul.hidden = true; box.setAttribute('aria-expanded', 'false'); box.removeAttribute('aria-activedescendant'); };
  const drawOpts = () => {
    ul.replaceChildren();
    opts.forEach((p, i) => {
      const li = document.createElement('li');
      li.id = `${listId}${i}`; li.setAttribute('role', 'option'); li.dataset.i = i;
      li.setAttribute('aria-selected', String(i === active));
      li.textContent = p.point ? `${L.coordLabel(p.point.lat, p.point.lon)} (this point)` : L.placeLabel(p);
      ul.append(li);
    });
    if (!opts.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = MORE || 'No town by that name. Try a bigger place nearby, or type its latitude and longitude (37.44, -122.16).'; ul.append(li); }
    ul.hidden = false;
    box.setAttribute('aria-expanded', 'true');
    if (active >= 0) { box.setAttribute('aria-activedescendant', `${listId}${active}`); $(`${listId}${active}`).scrollIntoView({ block: 'nearest' }); }
  };
  const pick = (p) => {
    close();
    if (!p.point) { onPick(L.toPlace(p, ZONES)); return; }
    // a point's zone comes from the nearest town, so from the full list once it is in
    const go = (d) => onPick(L.placeAt(d.places, d.zones, p.point.lat, p.point.lon));
    FULL.then(go, () => go({ places: PLACES, zones: ZONES }));
  };
  box.addEventListener('input', () => {
    if (!box.value.trim()) { close(); if (onClear) onClear(); return; }
    const pt = L.parseCoords(box.value);
    opts = pt ? [{ point: pt }] : L.matchPlaces(PLACES, box.value); active = opts.length ? 0 : -1; drawOpts();
  });
  box.addEventListener('keydown', (e) => {
    if (ul.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!opts.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length; drawOpts(); e.preventDefault();
    } else if (e.key === 'Enter') { if (opts[active]) pick(opts[active]); e.preventDefault(); }
    else if (e.key === 'Escape') { close(); e.preventDefault(); }
  });
  ul.addEventListener('mousedown', (e) => e.preventDefault());
  ul.addEventListener('click', (e) => { const i = e.target.closest('li[data-i]')?.dataset.i; if (i != null && opts[i]) pick(opts[i]); });
  return { close, box };
}

function wire() {
  const a = combo('at', 'atList', (p) => { state.at = p; $('at').value = p.label; $('nearNote').textContent = ''; keep(p.label); draw(); });
  a.box.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== a.box) { a.close(); a.box.value = state.at.label; } }, 150));
  const v = combo('vs', 'vsList', (p) => { state.vs = p; $('vs').value = p.label; draw(); }, () => { state.vs = null; draw(); });
  v.box.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== v.box) { v.close(); v.box.value = state.vs ? state.vs.label : ''; } }, 150));
  $('addVs').addEventListener('click', () => { $('vsRow').hidden = false; $('addVs').hidden = true; $('vs').focus(); });
  $('dropVs').addEventListener('click', () => { state.vs = null; $('vs').value = ''; $('vsRow').hidden = true; $('addVs').hidden = false; draw(); });
  $('nearMe').addEventListener('click', nearMe);
  wireChart();
  $('prev').addEventListener('click', () => setDate(L.addDays(theDate(), -1)));
  $('next').addEventListener('click', () => setDate(L.addDays(theDate(), 1)));
  $('today').addEventListener('click', () => setDate(null));
  $('views').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]'); if (!b || b.dataset.view === view) return;
    view = b.dataset.view; try { localStorage.setItem(VIEW, view); } catch { /* not kept */ }
    drawChart();
  });
  let lastW = 0;
  new ResizeObserver(() => { const w = $('chart').clientWidth; if (state.at && w && Math.abs(w - lastW) > 1) { lastW = w; drawChart(); } }).observe($('chart'));
  $('date').addEventListener('change', () => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec($('date').value);
    if (m) setDate([+m[1], +m[2], +m[3]]);
  });
}

// The browser's position never leaves the page: it picks the nearest town in the list, and
// only 'Use my exact spot' puts the point itself (rounded) into the address.
const kmWords = (km) => (km < 10 ? `${km.toFixed(1)}${L.NB}km` : `${Math.round(km).toLocaleString('en-US')}${L.NB}km`);
function nearMe() {
  const note = $('nearNote');
  if (!navigator.geolocation) { note.textContent = 'This browser cannot share its location. Type your town instead.'; return; }
  note.textContent = 'Finding you…';
  navigator.geolocation.getCurrentPosition(async (pos) => {
    let d;
    try { d = await FULL; } catch { note.textContent = 'Could not load the full list of towns. Reload to try again.'; return; }
    const r = L.nearest(d.places, pos.coords.latitude, pos.coords.longitude);
    if (!r) return;
    state.at = L.toPlace(r[0], d.zones);
    $('at').value = state.at.label;
    keep(state.at.label);
    draw();
    note.textContent = `Nearest town of 15,000+ people: ${kmWords(r[1])} from you${r[1] > 30 ? ', so your own sunrise and sunset can be a minute or more away from these' : ''}.`;
    if (r[1] <= 30) return;
    // Only on a press does the position go into the page's address, rounded to about 1 km.
    const b = document.createElement('button'); b.type = 'button'; b.id = 'exactSpot'; b.textContent = 'Use my exact spot';
    b.addEventListener('click', () => {
      state.at = L.placeAt(d.places, d.zones, pos.coords.latitude, pos.coords.longitude);
      $('at').value = state.at.label; keep(state.at.label); draw();
      note.textContent = 'Times for your own spot, to about a kilometre. The page\'s address now holds it, so a link you share shows it too.';
    });
    note.append(' ', b);
  }, (e) => {
    note.textContent = e && e.code === 1 ? 'Location is turned off for this page. Type your town instead.'
      : 'Could not find your location. Type your town instead.';
  }, { timeout: 15000, maximumAge: 600000 });
}

// The first screen draws from data/seed.json (the biggest town in each zone plus the
// fallbacks: ~15 KB gzipped, preloaded by index.html) instead of waiting on all of places.json (~770 KB, measured
// 6.8 s before anything drew on Lighthouse's phone profile). The full list follows for
// search. A link naming a town the seed lacks waits for the full list, so a shared link
// never opens on the wrong town.
const getJSON = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
function loadPlaces(wanted) {
  // The full list starts only once the seed is in: on a slow link the two would split it.
  const seed = getJSON('data/seed.json');
  const full = seed.then(() => getJSON('data/places.json'), () => getJSON('data/places.json'));
  full.catch(() => {});
  return seed.then(
    (seed) => (wanted.some((l) => l && !L.placeByLabel(seed.places, l)) ? full.then((d) => [d, null]) : [seed, full]),
    () => full.then((d) => [d, null]));
}
// Swap the full list in when it lands: search then covers every town, and an open list redraws.
function swapIn(rest, redraw) {
  if (!rest) return;
  MORE = 'Still loading the full list of towns…';
  const reopen = () => { const a = document.activeElement; if (a && a.getAttribute('role') === 'combobox' && a.value.trim()) a.dispatchEvent(new Event('input')); };
  rest.then((d) => { PLACES = d.places; MORE = null; reopen(); if (redraw) redraw(); },
    () => { MORE = 'Could not load the full list of towns, so only big cities can be found. Reload to try again.'; reopen(); });
}

async function main() {
  const want = L.decodeState(location.search);
  let doc, rest;
  try { [doc, rest] = await loadPlaces([want.at || saved(), want.vs]); } catch (e) { $('mZone').textContent = `Could not load the list of towns (${e.message}). Reload to try again.`; return; }
  PLACES = doc.places; ZONES = doc.zones;
  FULL = rest || Promise.resolve(doc);
  const find = (label) => {
    const pt = L.parseCoords(label);
    if (pt) return L.placeAt(PLACES, ZONES, pt.lat, pt.lon);
    const p = L.placeForLink(PLACES, label); return p ? L.toPlace(p, ZONES) : null;
  };
  let mine = null;
  try { mine = L.biggestIn(PLACES, ZONES, Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { /* no zone: London */ }
  state.at = find(want.at) || find(saved()) || (mine && L.toPlace(mine, ZONES)) || find('London, England, United Kingdom');
  state.vs = find(want.vs);
  // A link naming no listed town says so, rather than opening some other town in silence.
  const lost = [];
  if (want.at && !find(want.at)) lost.push(`no town of 15,000+ people is called “${want.at}”, so this shows ${state.at.label}`);
  if (want.vs && !state.vs) lost.push(`“${want.vs}” is not a listed town, so nothing is compared`);
  if (lost.length) { const t = lost.join('; '); $('nearNote').textContent = `${t[0].toUpperCase()}${t.slice(1)}. Type a town above.`; }
  state.date = want.date;
  $('at').value = state.at.label;
  if (state.vs) { $('vs').value = state.vs.label; $('vsRow').hidden = false; $('addVs').hidden = true; }
  wire();
  // the month table opens as it was left
  try { $('month').open = localStorage.getItem('daylight.month') === 'open'; } catch { /* closed */ }
  $('month').addEventListener('toggle', () => { try { localStorage.setItem('daylight.month', $('month').open ? 'open' : 'shut'); } catch { /* not kept */ } });
  draw();
  swapIn(rest);
}
main();
