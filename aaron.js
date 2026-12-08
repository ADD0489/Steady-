/* Steady: Aaron's read-only view. Reads with his own key; can never write. */
(function () {
'use strict';
var P = window.PLAN, esc = ST.esc, db = ST.open('steady.aaron.v1'), S = db.S, root = document.getElementById('app');
var TODAY = ST.today(), week = null, busy = false;
function fmt(v, d) { return v == null ? '-' : (Math.round(v * Math.pow(10, d || 0)) / Math.pow(10, d || 0)).toLocaleString('en-NZ'); }
function yn(v) { return v === 'Y' ? '<b style="color:var(--teal2)">Y</b>' : v === 'N' ? '<span class="muted">n</span>' : '<span class="muted">.</span>'; }

function view() {
  if (!S.conn) return '<div class="setup"><div class="card hero"><h1>Steady, Aaron view</h1><p class="small" style="margin:6px 0 0">Read only. Paste your view code to connect.</p></div><div class="card"><label class="f">View code<input type="text" id="code-in" autocapitalize="off" autocorrect="off" spellcheck="false"></label><button class="btn block" data-act="save">Connect</button><div class="err" id="err"></div></div></div>';
  var D = S, ii = ST.info(TODAY > ST.end ? ST.end : TODAY), cw = ii.state === 'in' ? ii.week : (ii.state === 'after' ? P.meta.weeks : 1);
  if (week == null) week = cw;
  var st = ST.weekStats(D, week, TODAY), sk = ST.streaks(D, TODAY), h = '';
  h += '<div class="top"><span class="brand">Steady, Aaron view</span><button class="btn alt sm" data-act="refresh">' + (busy ? 'Updating' : 'Refresh') + '</button></div>';
  h += '<p class="tiny muted" style="margin:0 0 8px">Read only. ' + (S.lastSync ? 'Updated ' + new Date(S.lastSync).toLocaleString('en-NZ', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + '.' : 'Not updated yet.') + (S.lastError ? ' <span class="err">Could not refresh (' + esc(S.lastError) + '), showing saved data.</span>' : '') + '</p>';
  if (ii.state === 'before') h += '<div class="msg">Plan starts ' + ST.label(ST.start) + ' (' + ST.diff(ST.start, TODAY) + ' days). Nothing to show yet.</div>';
  var lastLogged = null; Object.keys(D.daily).sort().forEach(function (s) { if (ST.hasData(D.daily[s])) lastLogged = s; });
  if (ii.state === 'in' && TODAY <= ST.end) {
    var gap = lastLogged ? ST.diff(TODAY, lastLogged) : ST.diff(TODAY, ST.start) + 1;
    if (gap >= 2) h += '<div class="msg">Last entry was ' + (lastLogged ? ST.label(lastLogged) : 'none yet') + '. A friendly nudge might help.</div>';
  }
  h += '<div class="chips"><div class="chip"><b>' + sk.checkin + '</b><span>days checked in in a row</span></div><div class="chip"><b>' + sk.onPlan + '</b><span>days on plan in a row</span></div><div class="chip"><b>' + sk.bestOnPlan + '</b><span>best on-plan run</span></div></div>';
  /* weekly summary with picker */
  var wk = P.weeks[week - 1];
  h += '<div class="card"><div class="datebar" style="margin:0 0 6px"><button class="nav" data-act="wprev"' + (week <= 1 ? ' disabled' : '') + '>&#8249;</button><div class="t"><b style="font-size:17px">Week ' + week + ' summary</b><span class="small muted">' + ST.label(wk.start) + ' to ' + ST.label(wk.end) + '</span></div><button class="nav" data-act="wnext"' + (week >= 12 ? ' disabled' : '') + '>&#8250;</button></div>';
  h += '<table><tr><td>Days logged</td><td><b>' + st.logged + ' of ' + st.days + '</b></td></tr><tr><td>Days with all 3 meals on plan</td><td><b>' + st.onPlan + '</b></td></tr><tr><td>Run distance (plan ' + fmt(st.runKmPlanned, 1) + ' km)</td><td><b>' + fmt(st.runKm, 1) + ' km</b></td></tr><tr><td>Sessions done</td><td><b>' + st.sessionsDone + ' of ' + st.sessionsPlanned + '</b></td></tr><tr><td>Average steps (minimum ' + wk.steps.toLocaleString('en-NZ') + ')</td><td><b>' + fmt(st.stepsAvg) + '</b></td></tr><tr><td>Days at step minimum</td><td><b>' + st.stepGoalDays + '</b></td></tr><tr><td>Average water (glasses)</td><td><b>' + fmt(st.waterAvg, 1) + '</b></td></tr><tr><td>Average sleep (hours)</td><td><b>' + fmt(st.sleepAvg, 1) + '</b></td></tr><tr><td>Treat days</td><td><b>' + st.treats + '</b></td></tr><tr><td>Weigh-in</td><td><b>' + (st.weight == null ? '-' : fmt(st.weight, 1) + ' kg') + '</b></td></tr></table></div>';
  /* weight and waist */
  var sw = ST.jn(S.cfg, 'start_weight_kg'), lo = ST.jn(S.cfg, 'phase1_target_low_kg'), hi = ST.jn(S.cfg, 'phase1_target_high_kg'), goal = ST.jn(S.cfg, 'goal_kg');
  var wt = ST.series(D, 'weekly', 'weight'), pts = wt.slice(); if (sw != null && !D.weekly[ST.add(ST.start, -1)]) pts.unshift({ date: ST.add(ST.start, -1), v: sw });
  h += '<div class="card"><h2>Weight trend</h2>' + ST.chart(pts, { band: lo != null && hi != null ? [lo, hi] : null, goal: goal, label: 'Weight' });
  if (pts.length) h += '<div class="small muted" style="margin-top:6px">Latest ' + fmt(pts[pts.length - 1].v, 1) + ' kg' + (pts.length > 1 ? ', ' + (pts[pts.length - 1].v <= pts[0].v ? 'down ' : 'up ') + fmt(Math.abs(pts[pts.length - 1].v - pts[0].v), 1) + ' kg since the start' : '') + (lo != null ? '. Phase one aim ' + lo + ' to ' + hi + ' kg.' : '') + '</div>';
  var wa = ST.series(D, 'waist', 'waist');
  h += '</div><div class="card"><h2>Waist</h2>' + (wa.length ? ST.chart(wa, { label: 'Waist' }) + '<div class="small muted">Latest ' + fmt(wa[wa.length - 1].v, 1) + ' cm</div>' : '<div class="small muted">No measures yet.</div>') + '</div>';
  var rl = ST.runs(D), tk = 0, lg = 0, bp = null; rl.forEach(function (x) { if (x.km) { tk += x.km; if (x.km > lg) lg = x.km; } if (x.pace && (bp == null || x.pace < bp)) bp = x.pace; });
  h += '<div class="card"><h2>Runs</h2>' + (rl.length ? '<div class="small muted" style="margin-bottom:6px">' + rl.length + ' logged, ' + fmt(tk, 1) + ' km total, longest ' + fmt(lg, 1) + ' km of the 5 km goal' + (bp != null ? ', fastest ' + esc(ST.fmtPace(bp)) : '') + '</div><table><tr><th>Date</th><th>km</th><th>Time</th><th>Pace</th></tr>' + rl.slice(-8).reverse().map(function (x) { return '<tr><td>' + ST.label(x.date) + '</td><td>' + (x.km == null ? '-' : fmt(x.km, 1)) + '</td><td>' + (x.sec == null ? '-' : ST.fmtTime(x.sec)) + '</td><td>' + (x.pace == null ? '-' : ST.fmtPace(x.pace).replace(' min/km', '')) + '</td></tr>'; }).join('') + '</table><p class="tiny muted" style="margin:4px 0 0">Pace is min/km.</p>' : '<div class="small muted">No runs logged yet.</div>') + '</div>';
  /* recent days */
  var days = []; for (var s = TODAY > ST.end ? ST.end : TODAY, n = 0; n < 14 && ST.diff(s, ST.start) >= -1; n++, s = ST.add(s, -1)) days.push(s);
  h += '<div class="card"><h2>Last 14 days</h2><table><tr><th>Day</th><th>Steps</th><th>B</th><th>L</th><th>D</th><th>T</th><th>Wtr</th><th>Slp</th></tr>';
  days.forEach(function (d) {
    var r = D.daily[d]; if (!r) { h += '<tr class="muted"><td>' + ST.label(d).replace(/^\w+ /, '') + '</td><td colspan="7">no entry</td></tr>'; return; }
    var info = ST.info(d), tr = P.days[d] ? yn(r.training) : '<span class="muted">rest</span>';
    h += '<tr><td>' + ST.label(d).replace(/^\w+ /, '') + (r.treat === 'Y' ? ' *' : '') + '</td><td>' + (ST.num(r.steps) == null ? '-' : (+r.steps).toLocaleString('en-NZ')) + '</td><td>' + yn(r.breakfast) + '</td><td>' + yn(r.lunch) + '</td><td>' + yn(r.dinner) + '</td><td>' + tr + '</td><td>' + fmt(ST.num(r.water)) + '</td><td>' + fmt(ST.num(r.sleep), 1) + '</td></tr>';
    var log = r.training === 'Y' ? ST.session(r) : [];
    var adj = ST.adjust(d, r, TODAY);
    if (adj) { var why = adj.cuts.length ? ST.adjustWhy(adj) : (adj.stepsLogged ? 'no cuts' : 'steps not logged yet'), sess = P.days[d] ? (r.training === 'Y' ? 'done' : r.training === 'N' ? 'skipped' : (adj.over ? 'no answer, counted as skipped' : 'not marked yet')) : ''; h += '<tr><td colspan="8" style="text-align:left;font-size:12px;padding-bottom:2px"><b>Target ' + ST.fmtK(adj.target) + ' kcal</b> <span style="color:var(--mut)">(' + esc(ST.dayTypeName(d) + ', starts at ' + ST.fmtK(adj.base) + (why ? '; ' + why : '')) + (sess && !adj.cuts.length ? '; session ' + sess : '') + (adj.overlap ? '; run and steps overlap, bigger cut used' : '') + ')</span></td></tr>'; }
    if (log.length) h += '<tr><td colspan="8" style="text-align:left;font-size:12px;color:var(--mut);padding-bottom:8px">' + (log[0] && log[0].v === 'home' ? 'Home session: ' : '') + log.map(function (e) { return esc(ST.fmtLog(e)); }).join('; ') + '</td></tr>';
  });
  h += '</table><p class="tiny muted">B L D meals on plan, T training, Wtr glasses, Slp hours. * treat day. Y yes, n not this time.</p></div>';
  /* all weeks */
  h += '<div class="card"><h2>All weeks</h2><table><tr><th>Wk</th><th>Sess</th><th>On plan</th><th>Avg steps</th><th>Kg</th></tr>';
  for (var w = 1; w <= P.meta.weeks; w++) { if (ST.diff(P.weeks[w - 1].start, TODAY) > 0) break; var x = ST.weekStats(D, w, TODAY); h += '<tr><td>' + w + '</td><td>' + x.sessionsDone + '/' + x.sessionsPlanned + '</td><td>' + x.onPlan + '/' + x.days + '</td><td>' + fmt(x.stepsAvg) + '</td><td>' + (x.weight == null ? '-' : fmt(x.weight, 1)) + '</td></tr>'; }
  h += '</table></div>';
  h += '<p class="tiny muted" style="text-align:center"><button class="btn alt sm" data-act="reset">Disconnect this phone</button></p>';
  return h;
}
function render() { var y = window.scrollY; root.innerHTML = '<div style="padding-bottom:20px">' + view() + '</div>'; window.scrollTo(0, y); }
function refresh() { if (!S.conn || busy) return; busy = true; render(); ST.pull(db).catch(function (e) { S.lastError = String(e && e.message || e); db.save(); }).then(function () { busy = false; render(); }); }
root.addEventListener('click', function (e) {
  var b = e.target.closest('[data-act]'); if (!b) return; var a = b.dataset.act;
  if (a === 'wprev') { week--; render(); } else if (a === 'wnext') { week++; render(); }
  else if (a === 'refresh') refresh();
  else if (a === 'reset') { S.conn = null; db.save(); render(); }
  else if (a === 'save') { var c = ST.parseCode(document.getElementById('code-in').value); if (!c) { document.getElementById('err').textContent = 'That code does not look right.'; return; } S.conn = c; db.save(); render(); refresh(); }
});
var m = /[?&]c=([^&]+)/.exec(location.search);
if (m) { var c0 = ST.parseCode(decodeURIComponent(m[1])); if (c0) { S.conn = c0; db.save(); } try { history.replaceState(null, '', location.pathname); } catch (e) {} }
render(); refresh();
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { TODAY = ST.today(); refresh(); } });
ST.registerSW();
})();
