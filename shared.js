/* Steady: shared helpers (dates, plan lookups, storage, sync, stats, charts). Plain JS, no build step. */
(function () {
'use strict';
var ST = window.ST = {};
var P = window.PLAN;
var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
ST.DOW = DOW;

/* ---------- dates (local calendar days as yyyy-mm-dd strings) ---------- */
function pad(n) { return n < 10 ? '0' + n : '' + n; }
ST.ymd = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
ST.parse = function (s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2], 12); };
ST.add = function (s, n) { var d = ST.parse(s); d.setDate(d.getDate() + n); return ST.ymd(d); };
ST.diff = function (a, b) { return Math.round((ST.parse(a) - ST.parse(b)) / 864e5); };
ST.label = function (s) { var d = ST.parse(s); return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()]; };
ST.dow = function (s) { return ST.parse(s).getDay(); };
ST.today = function () { var m = /[?&]today=(\d{4}-\d\d-\d\d)/.exec(location.search); return m ? m[1] : ST.ymd(new Date()); };
ST.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

/* ---------- plan lookups ---------- */
ST.start = P.meta.start;
ST.end = ST.add(P.meta.start, P.meta.weeks * 7 - 1);
ST.info = function (s) {
  var n = ST.diff(s, ST.start);
  if (n < 0) return { state: 'before', days: -n };
  if (n >= P.meta.weeks * 7) return { state: 'after' };
  var w = Math.floor(n / 7) + 1, wk = P.weeks[w - 1];
  return { state: 'in', n: n + 1, week: w, phase: wk.phase, steps: wk.steps, session: P.days[s] || null };
};
/* weights for the journey come from plan.md (start, phase one aim, goal); the Sheet's Config tab is only a fallback */
ST.jn = function (cfg, k) { var j = P.journey, m = { start_weight_kg: 'start', phase1_target_low_kg: 'low', phase1_target_high_kg: 'high', goal_kg: 'goal' }; return j && j[m[k]] != null ? j[m[k]] : ST.num(cfg[k]); };
ST.checkin = function (s) { for (var i = 0; i < P.checkins.length; i++) if (P.checkins[i].date === s) return P.checkins[i]; return null; };
ST.weekDates = function (w) { var a = []; for (var i = 0; i < 7; i++) a.push(ST.add(P.weeks[w - 1].start, i)); return a; };
ST.plannedSession = function (s) { var d = P.days[s]; return !!d && (d.kind === 'strength' || d.kind === 'run'); };

/* ---------- storage ---------- */
function blank() { return { daily: {}, weekly: {}, waist: {}, dirty: {}, cfg: {}, conn: null, lastSync: 0, lastError: '' }; }
ST.open = function (key) {
  var S;
  try { S = JSON.parse(localStorage.getItem(key)) || blank(); } catch (e) { S = blank(); }
  ['daily', 'weekly', 'waist', 'dirty', 'cfg'].forEach(function (k) { if (!S[k]) S[k] = {}; });
  var api = { S: S, key: key };
  api.save = function () { try { localStorage.setItem(key, JSON.stringify(S)); } catch (e) {} };
  return api;
};

/* setup code: "<deploymentId>.<key>" or "<url>|<key>" (the second form is for testing), or a link containing ?c=code */
ST.parseCode = function (raw) {
  raw = String(raw || '').trim();
  var m = /[?&#]c=([^&\s]+)/.exec(raw); if (m) raw = decodeURIComponent(m[1]);
  var url, k, i;
  if (/^https?:\/\//.test(raw)) { i = raw.lastIndexOf('|'); if (i < 0) return null; url = raw.slice(0, i); k = raw.slice(i + 1); }
  else { i = raw.lastIndexOf('.'); if (i < 1) return null; url = 'https://script.google.com/macros/s/' + raw.slice(0, i) + '/exec'; k = raw.slice(i + 1); }
  if (!/^[A-Za-z0-9]{12,}$/.test(k)) return null;
  return { url: url, k: k };
};

/* ---------- network ---------- */
ST.call = function (conn, body) {
  body.k = conn.k;
  var ctl = window.AbortController ? new AbortController() : null;
  var t = ctl ? setTimeout(function () { ctl.abort(); }, 25000) : null;
  return fetch(conn.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow', signal: ctl ? ctl.signal : undefined })
    .then(function (r) { if (t) clearTimeout(t); return r.json(); })
    .then(function (j) { if (!j || !j.ok) throw new Error((j && j.error) || 'server error'); return j; })
    .catch(function (e) { if (t) clearTimeout(t); throw e; });
};
var KINDS = ['daily', 'weekly', 'waist'];
ST.merge = function (db, data) {
  var S = db.S;
  KINDS.forEach(function (kind) {
    (data[kind] || []).forEach(function (row) {
      var key = row.date; if (!key) return;
      row.upd = +row.upd || 0;
      var mine = S[kind][key];
      if (!mine || (row.upd > (mine.upd || 0) && !S.dirty[kind + '|' + key])) S[kind][key] = row;
    });
  });
  if (data.config) S.cfg = data.config;
};
ST.pull = function (db) {
  return ST.call(db.S.conn, { op: 'read' }).then(function (j) { ST.merge(db, j); db.S.lastSync = Date.now(); db.S.lastError = ''; db.save(); return j; });
};
var busy = null;
ST.sync = function (db) {
  var S = db.S;
  if (!S.conn) return Promise.resolve('noconn');
  if (busy) return busy;
  var payload = { op: 'sync', daily: [], weekly: [], waist: [] }, snap = {};
  Object.keys(S.dirty).forEach(function (dk) {
    var p = dk.split('|'), rec = S[p[0]] && S[p[0]][p[1]];
    if (rec) { payload[p[0]].push(rec); snap[dk] = rec.upd; } else delete S.dirty[dk];
  });
  var first = Object.keys(snap).length ? ST.call(S.conn, payload).then(function () {
    Object.keys(snap).forEach(function (dk) { var p = dk.split('|'); if (S[p[0]][p[1]] && S[p[0]][p[1]].upd === snap[dk]) delete S.dirty[dk]; });
    db.save();
  }) : Promise.resolve();
  busy = first.then(function () { return ST.pull(db); }).then(function () { busy = null; return 'ok'; })
    .catch(function (e) { busy = null; S.lastError = String(e && e.message || e); db.save(); return 'fail'; });
  return busy;
};
ST.pending = function (db) { return Object.keys(db.S.dirty).length; };

/* ---------- records ---------- */
ST.hasData = function (r) {
  if (!r) return false;
  return r.steps !== '' && r.steps != null || !!r.breakfast || !!r.lunch || !!r.dinner || !!r.training || r.water !== '' && r.water != null || r.sleep !== '' && r.sleep != null || !!r.treat;
};
ST.allMeals = function (r) { return !!r && r.breakfast === 'Y' && r.lunch === 'Y' && r.dinner === 'Y'; };
ST.session = function (r) { try { return JSON.parse(r.session_json) || []; } catch (e) { return []; } };
ST.num = function (v) { return v === '' || v == null || isNaN(+v) ? null : +v; };

/* ---------- gym or home preference: a NEW key, so the existing keys stay as they are ---------- */
ST.venue = function () { try { return localStorage.getItem('steady.venue') === 'home' ? 'home' : 'gym'; } catch (e) { return 'gym'; } };
ST.setVenue = function (v) { try { localStorage.setItem('steady.venue', v === 'home' ? 'home' : 'gym'); } catch (e) {} };

/* ---------- adjusted daily target (numbers come from activity_adjustments in the JSON, via plan.js) ----------
   Rules, exactly as implemented:
   1. Start from the base target for that day's plan: strength day 1,800 kcal, run day 1,750 kcal, rest day 1,600 kcal.
      A day with both a strength session and a run starts at 1,800. (Aaron, 9 Dec: day-based targets.)
   2. Strength session planned that day, marked "Didn't do it": minus 150.
   3. Run planned that day, marked "Didn't do it": minus 60 per planned km, rounded to the nearest 10 kcal.
   4. Steps: minus about 33 kcal per 1,000 steps short of that day's minimum (100 per 3,000), rounded to the nearest 10 kcal.
      No step cut until steps are logged.
   5. Nothing chosen counts as neither done nor missed while the day is still on. Once the day is over (the date is before
      today), a planned item with no choice counts as missed.
   6. Runs count toward steps, so on a day when the run is missed only the LARGER of the run cut and the step cut applies
      (a tie applies the run cut). On a strength day both cuts apply.
   7. Never below the floor (1,600). If the cuts would go lower, stop at the floor.
   The choice is the day's `training` field: Y = Done, N = Didn't do it, blank = not chosen. */
/* day-based base target (Aaron, 9 Dec): strength 1,800, run 1,750, rest 1,600; both strength and a run: 1,800 */
ST.DAY_BASE = { strength: 1800, run: 1750, rest: 1600 };
ST.dayType = function (d) {
  var s = P.days[d]; if (!s) return 'rest';
  if (s.kind === 'strength') return 'strength';
  if (s.kind === 'run') return 'run';
  return 'rest';
};
ST.dayBase = function (d) { return ST.DAY_BASE[ST.dayType(d)]; };
ST.dayTypeName = function (d) { var t = ST.dayType(d); return t === 'strength' ? 'strength day' : t === 'run' ? 'run day' : 'rest day'; };
ST.round10 = function (x) { return Math.round(x / 10) * 10; };
ST.fmtK = function (n) { return Math.round(n).toLocaleString('en-NZ'); };
ST.adjust = function (d, rec, today) {
  var A = P.activity && P.activity.adj; if (!A) return null;
  var info = ST.info(d); if (info.state !== 'in') return null;
  rec = rec || {};
  var base = ST.dayBase(d), floor = A.daily_floor_kcal, s = info.session, over = d < today, min = info.steps;
  var steps = ST.num(rec.steps), stepsLogged = steps != null, pending = [];
  var missed = !!s && (rec.training === 'N' || (over && rec.training !== 'Y'));
  var itemCut = 0, itemWhy = '';
  if (s && missed) {
    if (s.kind === 'run') { itemCut = ST.round10(s.run.km * A.missed_run.kcal_cut_per_planned_km); itemWhy = s.run.km.toFixed(1) + ' km run skipped'; }
    else { itemCut = A.missed_strength_session.kcal_cut; itemWhy = 'strength skipped'; }
  } else if (s && !over && rec.training !== 'Y') pending.push('session');
  var short = stepsLogged ? Math.max(0, min - steps) : 0, stepCut = stepsLogged ? ST.round10(short / A.steps_shortfall.steps * A.steps_shortfall.kcal_cut) : 0;
  if (!stepsLogged) pending.push('steps');
  var cuts = [], overlap = false;
  var stepItem = stepCut > 0 ? { kcal: stepCut, why: 'steps ' + ST.fmtK(short) + ' short', kind: 'steps' } : null;
  var sessItem = itemCut > 0 ? { kcal: itemCut, why: itemWhy, kind: s.kind } : null;
  if (sessItem && s.kind === 'run' && stepItem) { overlap = true; cuts.push(stepItem.kcal > sessItem.kcal ? stepItem : sessItem); }
  else { if (sessItem) cuts.push(sessItem); if (stepItem) cuts.push(stepItem); }
  var raw = cuts.reduce(function (a, c) { return a + c.kcal; }, 0), target = Math.max(floor, base - raw);
  return { dayType: ST.dayType(d), base: base, floor: floor, target: target, cuts: cuts, rawCut: raw, floored: base - raw < floor, atFloor: target <= floor, pending: pending, stepsLogged: stepsLogged, short: short, min: min, overlap: overlap, missed: missed, over: over, stepCut: stepCut, itemCut: itemCut };
};
/* plain-words line, shared by Today and Aaron's view, e.g. "150 less, strength skipped" */
ST.adjustWhy = function (a) {
  if (!a.cuts.length) return '';
  var t = ST.fmtK(a.rawCut) + ' less, ' + a.cuts.map(function (c) { return c.why; }).join(' and ');
  if (a.floored) t += '; stopped at the ' + ST.fmtK(a.floor) + ' floor';
  return t;
};

/* ---------- runs: a run is one entry {n:'Run', km, t, s, r, l} inside the day's session_json ---------- */
ST.parseKm = function (v) { v = String(v == null ? '' : v).trim().replace(',', '.'); if (!/^\d{0,2}(\.\d{0,2})?$/.test(v) || v === '' || v === '.') return null; var k = parseFloat(v); return k > 0 && k <= 60 ? k : null; };
ST.parseTime = function (v) {
  v = String(v == null ? '' : v).trim(); if (!v) return null;
  var p = v.split(':'); if (p.length > 3 || p.some(function (x) { return !/^\d{1,2}$/.test(x); })) return null;
  var n = p.map(Number), sec;
  if (p.length === 1) sec = n[0] * 60;
  else if (p.length === 2) { if (n[1] > 59) return null; sec = n[0] * 60 + n[1]; }
  else { if (n[1] > 59 || n[2] > 59) return null; sec = n[0] * 3600 + n[1] * 60 + n[2]; }
  return sec > 0 ? sec : null;
};
ST.fmtTime = function (sec) { sec = Math.round(sec); var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60; return (h ? h + ':' + (m < 10 ? '0' : '') + m : m) + ':' + (x < 10 ? '0' : '') + x; };
ST.pace = function (km, t) { var k = ST.parseKm(km), sec = ST.parseTime(t); if (k == null || sec == null) return null; return sec / k; };
ST.fmtPace = function (spk) { if (spk == null) return ''; var m = Math.floor(spk / 60), x = Math.round(spk % 60); if (x === 60) { m++; x = 0; } return m + ':' + (x < 10 ? '0' : '') + x + ' min/km'; };
ST.runIdx = function (log) { for (var i = 0; i < log.length; i++) if (log[i] && Object.prototype.hasOwnProperty.call(log[i], 'km')) return i; return -1; };
ST.runOf = function (rec) {
  if (!rec) return null; var log = ST.session(rec), i = ST.runIdx(log); if (i < 0) return null;
  var km = ST.parseKm(log[i].km), sec = ST.parseTime(log[i].t);
  return { km: km, sec: sec, pace: km != null && sec != null ? sec / km : null, kmRaw: log[i].km, tRaw: log[i].t };
};
ST.runs = function (D) {
  return Object.keys(D.daily).sort().map(function (d) { var r = ST.runOf(D.daily[d]); return r && (r.km != null || r.sec != null) ? { date: d, km: r.km, sec: r.sec, pace: r.pace } : null; }).filter(Boolean);
};
ST.fmtLog = function (e) {
  if (e && Object.prototype.hasOwnProperty.call(e, 'km')) { var k = ST.parseKm(e.km), sec = ST.parseTime(e.t), p = ST.pace(e.km, e.t); return 'Run ' + (k != null ? k + ' km' : 'distance not logged') + (sec != null ? ' in ' + ST.fmtTime(sec) : '') + (p != null ? ' (' + ST.fmtPace(p) + ')' : ''); }
  return e.n + ' ' + e.s + ' x ' + e.r + (e.l ? ' (' + e.l + ')' : '');
};


/* ---------- stats (pure: take a data object D = {daily, weekly, waist}) ---------- */
ST.streaks = function (D, today) {
  var d = today > ST.end ? ST.end : today;
  if (ST.diff(d, ST.start) < 0) return { checkin: 0, onPlan: 0, bestOnPlan: 0 };
  var rec = function (s) { return D.daily[s]; };
  var start = rec(d) && ST.hasData(rec(d)) ? d : ST.add(d, -1);
  var checkin = 0, s = start;
  while (ST.diff(s, ST.start) >= 0 && ST.hasData(rec(s))) { checkin++; s = ST.add(s, -1); }
  var on = 0; s = ST.allMeals(rec(d)) ? d : ST.add(d, -1);
  while (ST.diff(s, ST.start) >= 0 && ST.allMeals(rec(s))) { on++; s = ST.add(s, -1); }
  var best = 0, run = 0;
  for (s = ST.start; ST.diff(s, d) <= 0; s = ST.add(s, 1)) { if (ST.allMeals(rec(s))) { run++; if (run > best) best = run; } else if (ST.hasData(rec(s)) || ST.diff(s, d) < 0) run = 0; }
  return { checkin: checkin, onPlan: on, bestOnPlan: best };
};
ST.weekStats = function (D, w, today) {
  var wk = P.weeks[w - 1], out = { week: w, phase: wk.phase, stepTarget: wk.steps, days: 0, logged: 0, onPlan: 0, sessionsPlanned: 0, sessionsDone: 0, stepsAvg: null, stepGoalDays: 0, waterAvg: null, sleepAvg: null, treats: 0, weight: null, runKm: 0, runKmPlanned: wk.runKm || 0, runs: 0 };
  var st = [], wa = [], sl = [];
  ST.weekDates(w).forEach(function (s) {
    if (ST.diff(s, today) > 0) return;
    out.days++;
    var r = D.daily[s];
    if (ST.plannedSession(s)) out.sessionsPlanned++;
    if (!ST.hasData(r)) return;
    out.logged++;
    if (ST.allMeals(r)) out.onPlan++;
    if (ST.plannedSession(s) && r.training === 'Y') out.sessionsDone++;
    if (ST.num(r.steps) != null) { st.push(+r.steps); if (+r.steps >= wk.steps) out.stepGoalDays++; }
    if (ST.num(r.water) != null) wa.push(+r.water);
    if (ST.num(r.sleep) != null) sl.push(+r.sleep);
    if (r.treat === 'Y') out.treats++;
    var ru = ST.runOf(r); if (ru && ru.km != null) { out.runKm += ru.km; out.runs++; }
  });
  var avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; };
  out.stepsAvg = avg(st); out.waterAvg = avg(wa); out.sleepAvg = avg(sl);
  var ws = Object.keys(D.weekly).sort().filter(function (s) { return s >= wk.start && s <= wk.end && ST.num(D.weekly[s].weight) != null; });
  if (ws.length) out.weight = +D.weekly[ws[ws.length - 1]].weight;
  return out;
};
ST.series = function (D, kind, field) {
  return Object.keys(D[kind]).sort().filter(function (s) { return ST.num(D[kind][s][field]) != null; }).map(function (s) { return { date: s, v: +D[kind][s][field] }; });
};

/* ---------- chart: tiny inline SVG line chart over the plan weeks ---------- */
ST.chart = function (pts, o) {
  o = o || {};
  var W = 340, H = 170, L = 34, R = 10, T = 12, B = 24;
  var x0 = ST.diff(ST.add(ST.start, -1), ST.start), x1 = P.meta.weeks * 7;
  var vals = pts.map(function (p) { return p.v; });
  if (o.band) vals.push(o.band[0], o.band[1]);
  if (o.goal) vals.push(o.goal);
  if (!vals.length) return '<div class="muted small">Nothing here yet. Your first number shows up here.</div>';
  var lo = Math.floor(Math.min.apply(null, vals) - 1), hi = Math.ceil(Math.max.apply(null, vals) + 1);
  var X = function (s) { return L + (ST.diff(s, ST.start) - x0) / (x1 - x0) * (W - L - R); };
  var Y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
  var g = '';
  var step = hi - lo <= 6 ? 1 : (hi - lo <= 12 ? 2 : 5);
  for (var t = Math.ceil(lo / step) * step; t <= hi; t += step) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(t) + '" y2="' + Y(t) + '" class="grid"/><text x="' + (L - 5) + '" y="' + (Y(t) + 4) + '" class="ax" text-anchor="end">' + t + '</text>';
  [0, 5, 10, 15].forEach(function (w) { var xx = L + (w * 7 - x0) / (x1 - x0) * (W - L - R); g += '<text x="' + xx + '" y="' + (H - 6) + '" class="ax" text-anchor="' + (w === 15 ? 'end' : 'middle') + '">' + (w ? 'Wk ' + w : 'Start') + '</text>'; });
  var band = o.band ? '<rect x="' + L + '" y="' + Y(o.band[1]) + '" width="' + (W - L - R) + '" height="' + Math.max(2, Y(o.band[0]) - Y(o.band[1])) + '" class="band"/>' : '';
  var line = pts.length > 1 ? '<polyline class="ln" points="' + pts.map(function (p) { return X(p.date).toFixed(1) + ',' + Y(p.v).toFixed(1); }).join(' ') + '"/>' : '';
  var dots = pts.map(function (p) { return '<circle cx="' + X(p.date).toFixed(1) + '" cy="' + Y(p.v).toFixed(1) + '" r="4" class="dot"/>'; }).join('');
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart" role="img" aria-label="' + ST.esc(o.label || 'Chart') + '">' + band + g + line + dots + '</svg>';
};

/* ---------- service worker ---------- */
ST.registerSW = function () { if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); }); };
})();
