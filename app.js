/* Steady: the daughter's tracker. Plain JS, no framework. */
(function () {
'use strict';
var P = window.PLAN, esc = ST.esc, db = ST.open('steady.v1'), S = db.S;
var root = document.getElementById('app'), tabsEl = document.getElementById('tabs');
var tab = 'today', cur = null, openMeal = {}, timer = null, showCode = false;
var TODAY = ST.today();
var MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner']];

/* ---------- data helpers ---------- */
function day(d) { return S.daily[d] || { date: d }; }
function patch(d, p) {
  var r = S.daily[d] || { date: d, steps: '', breakfast: '', lunch: '', dinner: '', training: '', session_json: '', water: '', sleep: '', treat: '' };
  for (var k in p) r[k] = p[k];
  r.upd = Date.now(); S.daily[d] = r; S.dirty['daily|' + d] = 1; db.save(); queueSync();
}
function patchKind(kind, d, p) {
  var r = S[kind][d] || { date: d }; for (var k in p) r[k] = p[k];
  r.upd = Date.now(); S[kind][d] = r; S.dirty[kind + '|' + d] = 1; db.save(); queueSync();
}
function queueSync() { clearTimeout(timer); timer = setTimeout(doSync, 1500); paintSync(); }
function doSync() { if (!S.conn) return; paintSync('Syncing'); ST.sync(db).then(function () { paintSync(); }); }
function paintSync(txt) {
  var el = document.getElementById('sync'); if (!el) return;
  var n = ST.pending(db), c, t;
  if (!S.conn) { c = 'off'; t = 'Only on this phone'; }
  else if (txt) { c = 'wait'; t = txt; }
  else if (n || S.lastError) { c = 'wait'; t = n ? 'Saved, will sync' : 'Offline, saved here'; }
  else { c = 'ok'; t = 'Saved and synced'; }
  el.className = 'sync ' + c; el.querySelector('span').textContent = t;
}
function toast(t) { var e = document.createElement('div'); e.className = 'toast'; e.textContent = t; document.body.appendChild(e); setTimeout(function () { e.remove(); }, 2200); }
function cfgN(k) { return ST.num(S.cfg[k]); }

/* ---------- small html helpers ---------- */
function seg(act, val, yes, no) {
  return '<div class="seg" role="group"><button type="button" class="y' + (val === 'Y' ? ' on' : '') + '" data-act="' + act + '" data-v="Y" aria-pressed="' + (val === 'Y') + '">' + yes + '</button>' +
    '<button type="button" class="n' + (val === 'N' ? ' on' : '') + '" data-act="' + act + '" data-v="N" aria-pressed="' + (val === 'N') + '">' + no + '</button></div>';
}
function fmtKm(v) { return (Math.round(v * 10) / 10).toFixed(1); }
function fmtKg(v) { return (Math.round(v * 10) / 10).toFixed(1); }

/* ---------- gentle messages ---------- */
function dayMessage(d, info, rec) {
  var done = 0, total = 5;
  if (rec.breakfast && rec.lunch && rec.dinner) done++;
  if (info.session && rec.training) done++; else if (!info.session) done++;
  if (ST.num(rec.steps) != null) done++;
  if (ST.num(rec.water) != null) done++;
  if (ST.num(rec.sleep) != null) done++;
  var all = ST.allMeals(rec), trained = rec.training === 'Y', ru = ST.runOf(rec);
  if (ru && ru.km != null && ru.sec != null) return info.session && info.session.run && info.session.run.test ? 'You did the 5 km test. Whatever the time, that is a huge win.' : 'Run logged, ' + ru.km + ' km at ' + ST.fmtPace(ru.pace) + '. Nice work.';
  if (!ST.hasData(rec)) {
    var hello = ['Hey, good to see you. Here is today.', 'New day, fresh start. Small steps count.', 'You showed up, that is the hardest bit.', 'Today is just three meals, some steps and a good sleep. You have got this.'];
    return hello[ST.diff(d, ST.start) % hello.length < 0 ? 0 : ST.diff(d, ST.start) % hello.length];
  }
  if (all && (trained || !info.session) && ST.num(rec.steps) != null) return 'Brilliant day. Meals, movement, done. Be proud of that.';
  if (rec.breakfast === 'N' || rec.lunch === 'N' || rec.dinner === 'N') return 'That is totally fine. One meal does not change the plan, and the next one is a fresh start.';
  if (rec.training === 'N') return 'Rest is part of it too. Tomorrow is another go.';
  if (rec.treat === 'Y') return 'Enjoy your treat, no guilt at all. Back to normal tomorrow.';
  return 'Nice, you are on your way. Keep ticking things off whenever you get to them.';
}
function weighMessage(d, w) {
  var prev = Object.keys(S.weekly).sort().filter(function (s) { return s < d && ST.num(S.weekly[s].weight) != null; });
  if (!prev.length) return 'Starting point saved. Nothing to beat, just something to look back on.';
  var diff = w - (+S.weekly[prev[prev.length - 1]].weight);
  if (diff < -0.05) return 'Down ' + fmtKg(-diff) + ' kg since last time. Steady and sustainable, lovely.';
  return 'Weight bounces around with water, salt, sleep and periods. The 3 to 4 week trend is what counts, not one weigh-in.';
}

/* ---------- views ---------- */
function range() { var t = TODAY; return { min: ST.add(ST.start, -1), max: t > ST.end ? ST.end : t }; }

function viewCountdown() {
  var n = ST.diff(ST.start, TODAY), first = P.days[ST.start];
  return '<div class="card hero"><h1>' + (n === 1 ? 'Starts tomorrow' : n + ' days to go') + '</h1><p class="small" style="margin:6px 0 0">Your plan starts ' + ST.label(ST.start) + '. Nothing to do until then except get a good sleep. Your starting weigh-in is on ' + ST.label(ST.add(ST.start, -1)) + ', first thing in the morning.</p></div>' +
    '<div class="card"><h2>Your first session</h2><div class="small muted">' + ST.label(ST.start) + ': ' + esc(first ? first.title : '') + '</div><ul class="clean small">' + (first ? first.ex.map(function (e) { return '<li>' + esc(e.name) + ': ' + esc(e.sets) + ' x ' + esc(e.reps) + '</li>'; }).join('') : '') + '</ul></div>' +
    '<div class="card"><h2>Three meals a day</h2><p class="small muted" style="margin:0">Have a look at the Meals tab to see what is on the menu.</p></div>';
}

function targetCard(d, rec) {
  var a = ST.adjust(d, rec, TODAY); if (!a) return '';
  var A = P.activity.adj, h = '<div class="card target" id="targetcard"><h2>' + (d === TODAY ? 'Today' : ST.label(d)) + ': ' + ST.fmtK(a.target) + ' kcal</h2>';
  if (a.cuts.length) h += '<p class="small" style="margin:0"><b>' + esc(ST.adjustWhy(a)) + '</b></p>';
  else h += '<p class="small" style="margin:0">' + (a.pending.indexOf('steps') >= 0 ? 'Your usual target. It updates when you log your steps.' : 'No cuts, you are on track.') + '</p>';
  if (!a.cuts.length || a.pending.length) {
    if (a.pending.indexOf('session') >= 0) h += '<p class="tiny muted" style="margin:4px 0 0">Nothing comes off for your session until you tap Didn\'t do it, or the day is over.</p>';
  } else if (a.pending.indexOf('session') >= 0) h += '';
  if (a.cuts.length && a.pending.indexOf('steps') >= 0) h += '<p class="tiny muted" style="margin:4px 0 0">Steps are not logged yet, so there is no step cut yet.</p>';
  if (a.overlap) h += '<p class="tiny muted" style="margin:4px 0 0">Runs count toward steps, so only the bigger of the run cut and the step cut is used.</p>';
  if (a.atFloor && a.cuts.length) h += '<p class="small" style="margin:6px 0 0;color:var(--teal2)"><b>' + (a.dayType === 'rest' ? 'Rest day, so stay at ' + ST.fmtK(a.floor) + '. A short walk tonight or tomorrow makes up the steps.' : 'Stop at ' + ST.fmtK(a.floor) + ', add a walk tomorrow.') + '</b></p>';
  if (a.cuts.length) h += '<p class="small" style="margin:6px 0 0">Trim in this order: ' + esc(A.trim_order.join(', then ')) + '. Keep protein the same.</p>';
  h += '<details><summary>How this is worked out</summary><ul class="clean small"><li>Start at the target for the day: 1,800 kcal on a strength day, 1,750 on a run day and 1,600 on a rest day. This is a ' + ST.dayTypeName(d) + ', so start at ' + ST.fmtK(a.base) + '.</li><li>Strength session you did not do: ' + A.missed_strength_session.kcal_cut + ' less.</li><li>Run you did not do: ' + A.missed_run.kcal_cut_per_planned_km + ' less for every planned km.</li><li>Steps short of today\'s minimum: about 33 less for every 1,000 steps short, rounded to the nearest 10.</li><li>If you skip a run, only the bigger of the run cut and the step cut counts, because runs count toward your steps.</li><li>Never below ' + ST.fmtK(a.floor) + '. If the cuts would go lower, stop at ' + ST.fmtK(a.floor) + ' and add a walk tomorrow.</li><li>Nothing is taken off while Done or Didn\'t do it is not chosen. When the day is over, a planned session or run with no choice counts as skipped.</li></ul></details></div>';
  return h;
}
function viewToday() {
  var r = range();
  if (TODAY < r.min) return viewCountdown();
  if (!cur || cur < r.min || cur > r.max) cur = r.max;
  var info = ST.info(cur), rec = day(cur), h = '';
  var title = cur === TODAY ? 'Today' : ST.label(cur);
  var sub = info.state === 'in' ? (cur === TODAY ? ST.label(cur) + '<br>' : '') + 'Day ' + info.n + ' of ' + (P.meta.weeks * 7) + ' · Week ' + info.week + ' · ' + esc(info.phase.replace(/^Phase \d+: /, '')) : (info.state === 'before' ? 'Start line' : 'Phase one complete');
  h += '<div class="datebar"><button class="nav" data-act="prev" aria-label="Previous day"' + (cur <= r.min ? ' disabled' : '') + '>&#8249;</button><div class="t"><b>' + title + '</b><span class="small muted">' + sub + '</span></div><button class="nav" data-act="next" aria-label="Next day"' + (cur >= r.max ? ' disabled' : '') + '>&#8250;</button></div>';
  if (info.state === 'before') {
    h += '<div class="msg">Tomorrow we begin. Weigh yourself first thing, before eating. This is just a starting point to look back on.</div>';
    return h + checkinCard(cur);
  }
  if (info.state === 'after') {
    h += '<div class="card hero"><h1>Phase one done</h1><p class="small" style="margin:6px 0 0">You made it to the end of the 15 weeks. Same habits from here keep you heading to your goal. Have a look at your Progress.</p></div>';
    return h;
  }
  h += '<div class="msg" id="msg">' + esc(dayMessage(cur, info, rec)) + '</div>';
  h += sessionCard(cur, info, rec) + targetCard(cur, rec) + mealsCard(rec) + numbersCard(info, rec);
  h += '<div class="card"><div class="row"><div><h2 style="margin:0">Treat day?</h2><div class="small muted">One a week, no guilt.</div></div></div><div style="margin-top:8px">' + seg('treat', rec.treat, 'Yes, treat day', 'Not today') + '</div></div>';
  h += checkinCard(cur);
  return h;
}

function homeKitText() {
  var k = P.gym.kit.slice(), i = k.findIndex(function (x) { return x.indexOf('Olympic bar') === 0; });
  if (i >= 0 && k[i + 1] && k[i + 1].indexOf('plates') === 0) k.splice(i, 2, k[i] + ' with ' + k[i + 1]);
  return k.join(', ');
}
function exLi(e) { return '<li><b>' + esc(e.name) + '</b>: ' + esc(e.sets) + ' x ' + esc(e.reps) + ', ' + esc(e.load) + (e.rest && e.rest !== 'none' ? ', rest ' + esc(e.rest) : '') + '</li>'; }
function segLi(g) { var simple = g.sets === '1' && g.reps === '1'; return '<li><b>' + esc(g.name) + '</b>: ' + (simple ? esc(g.pace) : esc(g.sets) + ' x ' + esc(g.reps) + ', ' + esc(g.pace) + (g.rest && g.rest !== 'none' ? ', rest ' + esc(g.rest) : '')) + '</li>'; }
function finLine(f) { return '<li><b>Finisher (' + esc(f.minutes) + ' min): ' + esc(f.name.replace(/^Finisher: /, '')) + '</b>: ' + esc(f.detail) + '</li>'; }
function sessionCard(d, info, rec) {
  var s = info.session;
  var minLine = '<p class="small muted center" style="margin:0 0 8px">Step minimum today: <b>' + info.steps.toLocaleString('en-NZ') + '</b>. Runs and training steps count.</p>';
  if (!s) return minLine + '<div class="card"><h2>Rest day</h2><p class="small muted" style="margin:0">No session today. Rest is part of the plan, and it helps you get stronger. Your step minimum of ' + info.steps.toLocaleString('en-NZ') + ' still applies, so an easy walk is perfect.</p></div>';
  var run = s.run, h = minLine + '<div class="card"><div class="row"><h2 style="margin:0">' + esc(run && run.test ? '5 km test run' : s.title) + '</h2>' + (s.note ? '<span class="pill sun">' + esc(s.note) + '</span>' : '') + '</div>';
  if (run && run.test) h += '<p class="small" style="margin:6px 0 4px"><b>Test day.</b> Start easy, hold an even pace, and finish strong. Walking a bit is fine, finishing is the win.</p>';
  var log0 = rec.training === 'Y' ? ST.session(rec) : [], venue = s.kind === 'strength' ? (rec.training === 'Y' ? (log0[0] && log0[0].v === 'home' ? 'home' : 'gym') : ST.venue()) : '';
  var vEx = venue === 'home' && s.home ? s.home.ex : s.ex, vFin = venue === 'home' && s.home ? s.home.fin : s.fin;
  if (s.kind === 'strength') {
    if (rec.training !== 'Y') h += '<div class="seg venue" role="group" aria-label="Where are you training"><button type="button" class="y' + (venue === 'gym' ? ' on' : '') + '" data-act="venue" data-v="gym" aria-pressed="' + (venue === 'gym') + '">Gym</button><button type="button" class="y' + (venue === 'home' ? ' on' : '') + '" data-act="venue" data-v="home" aria-pressed="' + (venue === 'home') + '">Home</button></div>';
    else h += '<div class="small muted" style="margin:0 0 6px">Logged as a ' + (venue === 'home' ? 'home' : 'Club Waipa gym') + ' session.</div>';
    h += '<div class="small muted" style="margin:6px 0 8px">' + (venue === 'home' ? 'Home version, using ' + esc(homeKitText()) + '.' + (P.gym.homeRule ? '<br>' + esc(P.gym.homeRule) : '') : 'At Club Waipa gym. Start at the low end of each weight range and stop each set with 2 or 3 reps left in the tank.') + '</div>';
  } else h += '<div class="small muted" style="margin:2px 0 8px">Easy pace, you should be able to chat.</div>';
  {
    if (s.kind === 'strength') { if (rec.training !== 'Y') h += '<ul class="clean small" style="margin-bottom:10px">' + vEx.map(exLi).join('') + (vFin ? finLine(vFin) : '') + '</ul>'; }
    else {
      h += '<ul class="clean small" style="margin-bottom:6px">' + run.segs.filter(function (g) { return !g.circuit; }).map(segLi).join('') + '</ul>';
      if (run.circuit) h += '<div class="small muted">Optional light circuit afterwards:</div><ul class="clean small" style="margin-bottom:10px">' + run.segs.filter(function (g) { return g.circuit; }).map(function (g) { return segLi(Object.assign({}, g, { name: g.name.replace('Optional circuit: ', '') })); }).join('') + '</ul>';
    }
  }
  h += '<div class="small" style="font-weight:700;margin:0 0 4px">Did you do it?</div>' + seg('train', rec.training, 'Done', 'Didn\'t do it');
  if (rec.training === 'Y') {
    var log = ST.session(rec);
    if (s.kind === 'run') {
      var ri = ST.runIdx(log), re = ri >= 0 ? log[ri] : { km: '', t: '' }, pace = ST.pace(re.km, re.t);
      h += '<p class="small muted" style="margin:10px 0 6px">Log your run. Distance in km, time as mm:ss.</p><div class="grid2">' +
        '<label class="f">Distance (km)<input type="text" inputmode="decimal" id="run-km" maxlength="5" placeholder="' + esc(run.km.toFixed(1)) + '" value="' + esc(re.km) + '"></label>' +
        '<label class="f">Time (mm:ss)<input type="text" inputmode="text" id="run-t" maxlength="8" placeholder="e.g. 22:10" value="' + esc(re.t) + '"></label></div>' +
        '<div class="pace" id="pace">' + (pace != null ? 'Pace ' + esc(ST.fmtPace(pace)) : 'Your pace shows here') + '</div>';
      if (run.circuit) { var circ = log.some(function (e) { return e.n === 'Optional circuit'; }); h += '<button type="button" class="btn ' + (circ ? '' : 'alt ') + 'block" style="margin-top:10px" data-act="circuit" data-v="' + (circ ? 'N' : 'Y') + '" aria-pressed="' + circ + '">' + (circ ? 'Light circuit done (tap to undo)' : 'I also did the light circuit') + '</button>'; }
    } else {
      h += '<p class="small muted" style="margin:10px 0 2px">Filled in from the plan. Change anything you did differently.</p>';
      h += log.map(function (e, i) { var pl = vEx[i] || null; var plan = pl ? pl.sets + ' x ' + pl.reps + ', ' + pl.load + (pl.rest ? ', rest ' + pl.rest : '') : (vFin ? vFin.detail : '');
        return '<div class="ex"><div class="nm">' + esc(e.n) + '</div><div class="pl">Plan: ' + esc(plan) + '</div><div class="grid3">' +
        '<label class="f">Sets<input type="text" inputmode="numeric" data-ex="' + i + '" data-f="s" value="' + esc(e.s) + '"></label>' +
        '<label class="f">Reps<input type="text" data-ex="' + i + '" data-f="r" value="' + esc(e.r) + '"></label>' +
        '<label class="f">Weight or time<input type="text" data-ex="' + i + '" data-f="l" value="' + esc(e.l) + '"></label></div></div>'; }).join('');
    }
  }
  if (s.kind === 'strength' && P.gym && P.gym.info.length) h += '<details style="margin-top:8px"><summary>About Club Waipa and the home version</summary><ul class="clean small">' + P.gym.info.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + (P.gym.homeRule ? '<p class="small" style="margin:6px 0 0"><b>' + esc(P.gym.homeRule) + '</b></p>' : '') + '</ul></details>';
  if (s.kind === 'strength' && P.rules && P.rules.length) h += '<details style="margin-top:8px"><summary>How to progress the weights</summary><ul class="clean small">' + P.rules.slice(0, 3).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details>';
  return h + '</div>';
}

function mealsCard(rec) {
  var h = '<div class="card"><h2>Meals on plan</h2>';
  MEALS.forEach(function (m) {
    var k = m[0], opts = P.meals[k] || [];
    h += '<div class="meal"><div class="lbl"><span>' + m[1] + '</span></div>' + seg('meal-' + k, rec[k], 'On plan', 'Not this time') +
      '<details data-meal="' + k + '"' + (openMeal[k] ? ' open' : '') + '><summary>Ideas for ' + m[1].toLowerCase() + '</summary>' +
      opts.map(function (o) { return '<div class="opt"><b>' + esc(o.id) + '. ' + esc(o.name) + '</b>' + esc(o.what) + '</div>'; }).join('') + '</details></div>';
  });
  return h + '</div>';
}

function numbersCard(info, rec) {
  var steps = ST.num(rec.steps), tgt = info.steps, pct = steps == null ? 0 : Math.min(100, Math.round(steps / tgt * 100));
  var water = ST.num(rec.water), sleep = ST.num(rec.sleep);
  var h = '<div class="card"><h2>Steps</h2><label class="f" style="margin:0"><span class="small">Steps today (minimum ' + tgt.toLocaleString('en-NZ') + ')</span><input type="number" inputmode="numeric" min="0" max="99999" id="steps" placeholder="From your phone" value="' + (steps == null ? '' : steps) + '"></label>' +
    '<div class="bar"><i id="stepbar" style="width:' + pct + '%"></i></div><div class="small muted" id="steptxt" style="margin-top:4px">' + stepText(steps, tgt) + '</div></div>';
  h += '<div class="card"><h2>Water</h2><div class="stepper"><button data-act="water-" aria-label="One less glass">&minus;</button><div class="v">' + (water == null ? 0 : water) + '<small>glasses, about 8 a day</small></div><button data-act="water+" aria-label="One more glass">+</button></div></div>';
  h += '<div class="card"><h2>Sleep</h2><div class="stepper"><button data-act="sleep-" aria-label="Half an hour less">&minus;</button><div class="v">' + (sleep == null ? '-' : sleep) + '<small>hours, aim for 8 to 9</small></div><button data-act="sleep+" aria-label="Half an hour more">+</button></div></div>';
  return h;
}
function stepText(steps, tgt) {
  if (steps == null) return 'Every step counts, and runs count toward your minimum.';
  if (steps >= tgt) return 'Minimum reached, nice work. Anything more is a bonus.';
  return Math.max(0, tgt - steps).toLocaleString('en-NZ') + ' to go to reach your minimum. A walk after dinner does it.';
}

function checkinCard(d) {
  var ci = ST.checkin(d); if (!ci) return '';
  var w = S.weekly[d] || {}, wa = S.waist[d] || {};
  var h = '<div class="card" style="border-color:var(--teal)"><h2>' + (ci.n === 0 ? 'Start line check-in' : 'Week ' + ci.n + ' check-in') + '</h2><p class="small muted" style="margin-top:0">Sunday morning, after the toilet and before eating, same scales each time.</p>';
  h += '<label class="f">Weight (kg)<input type="number" inputmode="decimal" step="0.1" min="30" max="200" id="ci-weight" value="' + (ST.num(w.weight) == null ? '' : w.weight) + '"></label>';
  if (ci.waist) h += '<label class="f">Waist (cm), at the belly button, relaxed<input type="number" inputmode="decimal" step="0.5" min="30" max="200" id="ci-waist" value="' + (ST.num(wa.waist) == null ? '' : wa.waist) + '"></label>';
  h += '<div class="small muted" style="margin-bottom:4px">Energy and mood (1 low, 5 great)</div><div class="seg sm" role="group">';
  for (var i = 1; i <= 5; i++) h += '<button type="button" class="y' + (+w.energy === i ? ' on' : '') + '" data-act="energy" data-v="' + i + '">' + i + '</button>';
  h += '</div><label class="f" style="margin-top:10px">Notes (optional)<input type="text" id="ci-note" maxlength="140" value="' + esc(w.note || '') + '"></label>';
  h += '<div id="ci-msg" class="small" style="color:var(--teal2);font-weight:600">' + (ST.num(w.weight) != null ? esc(weighMessage(d, +w.weight)) : '') + '</div>';
  if (ci.n > 0) h += '<p class="tiny muted" style="margin:6px 0 0">' + (ci.waist ? 'Waist is every 2 weeks, this is one of those weeks.' : (ci.n >= P.meta.weeks ? 'Waist was measured last week, no need today.' : 'Waist is next week.')) + '</p>';
  return h + '</div>';
}

function viewWeek() {
  var r = range(), ii = ST.info(r.max), w = ii.state === 'in' ? ii.week : (ii.state === 'after' ? P.weeks.length : 1);
  if (tabState.week == null) tabState.week = w;
  var n = tabState.week, wk = P.weeks[n - 1], st = ST.weekStats(S, n, TODAY);
  var h = '<div class="datebar"><button class="nav" data-act="wprev"' + (n <= 1 ? ' disabled' : '') + ' aria-label="Previous week">&#8249;</button><div class="t"><b>Week ' + n + '</b><span class="small muted">' + esc(wk.phase) + '<br>Steps minimum ' + wk.steps.toLocaleString('en-NZ') + ' every day</span></div><button class="nav" data-act="wnext"' + (n >= P.weeks.length ? ' disabled' : '') + ' aria-label="Next week">&#8250;</button></div>';
  var bits = [];
  if (st.sessionsPlanned) bits.push(st.sessionsDone + ' of ' + st.sessionsPlanned + ' sessions');
  bits.push(st.onPlan + ' days with all 3 meals');
  if (st.runKm) bits.push(fmtKm(st.runKm) + ' of ' + fmtKm(st.runKmPlanned) + ' km run');
  if (st.stepsAvg != null) bits.push('average ' + Math.round(st.stepsAvg).toLocaleString('en-NZ') + ' steps');
  h += '<div class="msg">' + (st.logged ? bits.join(' · ') : 'Nothing logged yet this week. A fresh page.') + '</div><div class="card" style="padding:4px 12px">';
  ST.weekDates(n).forEach(function (d) {
    var rec = S.daily[d], s = P.days[d], fut = d > TODAY, ok = !fut;
    var sess = s ? s.short : 'Rest day', mn = (P.days[d] ? P.days[d].min : P.weeks[n - 1].steps);
    var dots = '';
    if (rec && ST.hasData(rec)) {
      dots = '<div class="dots">' + [['breakfast', 'B'], ['lunch', 'L'], ['dinner', 'D']].map(function (m) { return '<span class="dot2 ' + (rec[m[0]] === 'Y' ? 'y' : rec[m[0]] === 'N' ? 'n' : '') + '">' + m[1] + '</span>'; }).join('') +
        (s ? '<span class="dot2 ' + (rec.training === 'Y' ? 'y' : rec.training === 'N' ? 'n' : '') + '">T</span>' : '') + '</div>';
    }
    h += '<button class="day' + (fut ? ' future' : '') + '" data-act="goday" data-d="' + d + '"' + (ok ? '' : ' disabled') + '><span class="d">' + ST.label(d).replace(/ \d+ .*/, '') + ' ' + ST.parse(d).getDate() + '</span><span class="s">' + esc(sess) + '<br>' + (rec && ST.num(rec.steps) != null ? (+rec.steps).toLocaleString('en-NZ') + ' steps, ' : '') + 'min ' + mn.toLocaleString('en-NZ') + '</span>' + dots + '</button>';
  });
  h += '</div><p class="tiny muted" style="text-align:center">B L D meals, T training. Green means done. Tap a day to fill it in.</p>';
  return h;
}

function ingRow(x) {
  return '<div class="ing' + (x.hi ? ' hi' : '') + '"><div class="nm"><span>' + esc(x.n) + '</span><small>' + esc(x.amt) + (x.hi ? ' · oil, sauce or spread' : '') + '</small></div><div class="nu"><b>' + x.kcal + '</b> kcal<small>' + x.pro.toFixed(1) + ' g protein</small></div></div>';
}
function mealOpt(o, open) {
  return '<details class="mopt"' + (open ? ' open' : '') + '><summary><span class="t">' + esc(o.id) + '. ' + esc(o.name) + '</span><span class="k">' + o.kcal + ' kcal</span></summary>' + o.ing.map(ingRow).join('') +
    '<div class="ing tot"><div class="nm"><span>Meal total</span></div><div class="nu"><b>' + o.kcal + '</b> kcal<small>' + o.pro.toFixed(1) + ' g protein</small></div></div></details>';
}
function viewMeals() {
  var h = '<div class="card hero"><h1>The menu</h1><p class="small" style="margin:6px 0 0">Three meals a day, pick one option for each. Tap a meal to see every ingredient with its amount, calories and protein. Fill half your plate with veg at lunch and dinner. No food is banned.</p></div>';
  MEALS.forEach(function (m, mi) {
    h += '<div class="card"><h2>' + m[1] + '</h2>' + (P.meals[m[0]] || []).map(function (o, oi) { return mealOpt(o, mi === 0 && oi === 0); }).join('') + '</div>';
  });
  if (P.dayAdds) h += '<div class="card"><h2>How the day adds up</h2><table class="adds"><tr><th></th><th>kcal</th><th>Protein</th></tr>' + P.dayAdds.rows.map(function (r, i) { return '<tr' + (/total/i.test(r[0]) ? ' class="tt"' : '') + '><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td></tr>'; }).join('') + '</table>' + (P.dayAdds.note ? '<p class="small" style="margin:8px 0 0">' + esc(P.dayAdds.note) + '</p>' : '') + (P.dayAdds.reach && P.dayAdds.reach.length ? '<div id="reach">' + P.dayAdds.reach.map(function (r) { return '<div class="ey"><div class="top2"><span class="f">' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>' + (r[2] ? '<div class="sw">' + esc(r[2]) + '</div>' : '') + '</div>'; }).join('') + '</div>' : '') + (P.dayAdds.after ? '<p class="small muted" style="margin:8px 0 0">' + esc(P.dayAdds.after) + '</p>' : '') + '</div>';
  if (P.activity) {
    var ac = P.activity;
    h += '<div class="card" id="activity"><h2>Activity keeps your deficit going</h2><p class="small">' + esc(ac.intro) + '</p><ul class="clean small">' + ac.bullets.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    h += '<div class="lbl small" style="font-weight:800;margin-top:8px">Low-activity day table</div>' + ac.rows.map(function (r) { return '<div class="ey"><div class="top2"><span class="f">' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>' + (r[2] ? '<div class="sw">Trim: ' + esc(r[2]) + '</div>' : '') + '</div>'; }).join('');
    h += (ac.foot ? '<p class="small muted" style="margin:8px 0 0">' + esc(ac.foot) + '</p>' : '') + (ac.reminder ? '<p class="small" style="margin:8px 0 0;padding:8px;background:var(--teal-bg);border-radius:10px"><b>' + esc(ac.reminder) + '</b></p>' : '') + '</div>';
  }
  if (P.optionalSnack) h += '<div class="card"><h2>Hungry between meals?</h2><p class="small" style="margin:0">Have ' + esc(P.optionalSnack) + '. Not needed, just fine.</p></div>';
  if (P.eye) {
    h += '<div class="card" id="eye"><h2>Calorie eye-opener</h2><p class="small muted" style="margin:0 0 6px">' + esc(P.eye.intro) + '</p>';
    P.eye.groups.forEach(function (g, gi) {
      h += '<details class="eg"' + (gi === 0 ? ' open' : '') + '><summary>' + esc(g.title) + '</summary>' + g.rows.map(function (r) {
        return '<div class="ey"><div class="top2"><span class="f">' + esc(r.food) + '<small>' + esc(r.portion) + '</small></span><b>' + esc(r.kcal) + ' kcal</b></div>' + (r.swap ? '<div class="sw">Swap: ' + esc(r.swap) + ' (' + esc(r.swapKcal) + ' kcal)</div>' : '') + '</div>';
      }).join('') + '</details>';
    });
    h += (P.eye.sources ? '<p class="tiny muted" style="margin:8px 0 0">' + esc(P.eye.sources) + '</p>' : '') + '</div>';
  }
  h += '<div class="card"><h2>Treat day</h2><p class="small" style="margin:0">' + esc(P.treat.charAt(0).toUpperCase() + P.treat.slice(1)) + '</p></div>';
  if (P.shopping.length) h += '<div class="card"><details><summary>Weekly shopping list</summary><table>' + P.shopping.map(function (i) { return '<tr><td>' + esc(i.food) + '</td><td>' + esc(i.amount) + '</td></tr>'; }).join('') + '</table></details></div>';
  return h;
}

function viewProgress() {
  var st = ST.streaks(S, TODAY), info = ST.info(TODAY > ST.end ? ST.end : (TODAY < ST.start ? ST.start : TODAY));
  var n = Math.max(0, Math.min(P.meta.weeks * 7, ST.diff(TODAY, ST.start) + 1)), wk = info.week || 1;
  var wsum = ST.weekStats(S, Math.min(wk, P.meta.weeks), TODAY);
  var h = '<div class="card hero"><div class="row"><h1>Your journey</h1><span class="small">Day ' + n + ' of ' + (P.meta.weeks * 7) + '</span></div><div class="bar" style="background:rgba(255,255,255,.3)"><i style="width:' + Math.round(n / (P.meta.weeks * 7) * 100) + '%;background:#fff"></i></div></div>';
  h += '<div class="chips"><div class="chip"><b>' + st.checkin + '</b><span>days checked in</span></div><div class="chip"><b>' + st.onPlan + '</b><span>days on plan in a row</span></div><div class="chip"><b>' + wsum.sessionsDone + '/' + (wsum.sessionsPlanned || 3) + '</b><span>sessions this week</span></div></div>';
  var rl = ST.runs(S), longest = 0, totalKm = 0, bestPace = null; rl.forEach(function (x) { if (x.km) { totalKm += x.km; if (x.km > longest) longest = x.km; } if (x.pace && (bestPace == null || x.pace < bestPace)) bestPace = x.pace; });
  h += '<div class="card"><h2>Running</h2><div class="row small"><span>Longest run</span><b>' + fmtKm(longest) + ' km of 5</b></div><div class="bar"><i style="width:' + Math.min(100, Math.round(longest / 5 * 100)) + '%"></i></div>' +
    '<div class="row small" style="margin-top:8px"><span>Total so far</span><b>' + fmtKm(totalKm) + ' km</b></div>' + (bestPace != null ? '<div class="row small"><span>Fastest pace</span><b>' + esc(ST.fmtPace(bestPace)) + '</b></div>' : '') +
    (rl.length ? '<table style="margin-top:8px"><tr><th>Run</th><th>km</th><th>Time</th><th>Pace</th></tr>' + rl.slice(-5).reverse().map(function (x) { return '<tr><td>' + ST.label(x.date) + '</td><td>' + (x.km == null ? '-' : fmtKm(x.km)) + '</td><td>' + (x.sec == null ? '-' : ST.fmtTime(x.sec)) + '</td><td>' + (x.pace == null ? '-' : ST.fmtPace(x.pace).replace(' min/km', '')) + '</td></tr>'; }).join('') + '</table><p class="tiny muted" style="margin:4px 0 0">Pace is min/km.</p>' : '<p class="small muted" style="margin:8px 0 0">Your runs show up here once you log them.</p>') +
    (P.runGoal ? '<p class="small muted" style="margin:8px 0 0">' + esc(P.runGoal) + '</p>' : '') + '</div>';
  if (st.bestOnPlan > 1) h += '<p class="tiny muted" style="margin:-4px 0 10px;text-align:center">Your best run so far: ' + st.bestOnPlan + ' days on plan.</p>';
  var wt = ST.series(S, 'weekly', 'weight'), sw = ST.jn(S.cfg, 'start_weight_kg'), lo = ST.jn(S.cfg, 'phase1_target_low_kg'), hi = ST.jn(S.cfg, 'phase1_target_high_kg'), goal = ST.jn(S.cfg, 'goal_kg');
  var pts = wt.slice(); if (sw != null && !S.weekly[ST.add(ST.start, -1)]) pts.unshift({ date: ST.add(ST.start, -1), v: sw });
  h += '<div class="card"><h2>Weight</h2>' + ST.chart(pts, { band: lo != null && hi != null ? [lo, hi] : null, goal: goal, label: 'Weight over the 15 weeks' });
  if (pts.length) { var first = pts[0].v, last = pts[pts.length - 1].v; h += '<div class="row" style="margin-top:6px"><div><b style="font-size:22px">' + fmtKg(last) + ' kg</b><div class="tiny muted">latest</div></div>' + (pts.length > 1 ? '<div style="text-align:right"><b style="font-size:22px">' + (last <= first ? '' : '+') + fmtKg(last - first) + ' kg</b><div class="tiny muted">since the start</div></div>' : '') + '</div>'; }
  if (lo != null && hi != null) h += '<p class="small muted" style="margin:8px 0 0">Phase one aim: about ' + lo + ' to ' + hi + ' kg by ' + ST.label(ST.end) + (goal != null ? '. Long-term goal: ' + goal + ' kg.' : '.') + ' The shaded band is that aim. Look at the trend over 3 to 4 weeks, not single days.</p>';
  h += '</div>';
  var wa = ST.series(S, 'waist', 'waist');
  h += '<div class="card"><h2>Waist</h2>' + (wa.length ? ST.chart(wa, { label: 'Waist over the 15 weeks' }) + '<div class="small muted">Latest ' + fmtKg(wa[wa.length - 1].v) + ' cm' + (wa.length > 1 ? ', ' + (wa[wa.length - 1].v <= wa[0].v ? 'down ' : 'up ') + fmtKg(Math.abs(wa[wa.length - 1].v - wa[0].v)) + ' cm since the first measure' : '') + '</div>' : '<div class="small muted">Measured every 2 weeks. Your first one shows up here.</div>') + '</div>';
  h += '<div class="card"><h2>Add a weigh-in or measure</h2><p class="small muted" style="margin-top:0">For today, if you missed your check-in.</p><label class="f">Weight (kg)<input type="number" inputmode="decimal" step="0.1" id="q-weight"></label><label class="f">Waist (cm)<input type="number" inputmode="decimal" step="0.5" id="q-waist"></label><button class="btn block" data-act="qadd">Save</button></div>';
  h += '<div class="card"><h2>Look after yourself</h2><p class="small" style="margin:0">' + esc(P.safety) + '</p></div>';
  var pend = ST.pending(db);
  h += '<div class="card"><h2>Sync</h2><p class="small muted" style="margin-top:0">' + (S.conn ? (pend ? pend + ' change(s) are saved on this phone and will sync when you are online.' : 'Everything is saved and synced.') + (S.lastSync ? ' Last synced ' + new Date(S.lastSync).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' }) + '.' : '') + ' Aaron can see your entries, as agreed.' : 'This phone is not connected yet, so entries are only saved here.') + '</p>' +
    (S.lastError ? '<div class="err">Could not reach the server last time (' + esc(S.lastError) + '). It will retry.</div>' : '') +
    '<div class="row" style="gap:8px;margin-top:8px">' + (S.conn ? '<button class="btn alt sm" data-act="syncnow">Sync now</button>' : '') + '<button class="btn alt sm" data-act="code">' + (S.conn ? 'Change setup code' : 'Enter setup code') + '</button></div>' +
    (showCode ? codeForm() : '') + '</div>';
  return h;
}
function codeForm() { return '<div style="margin-top:10px"><label class="f">Setup code<input type="text" id="code-in" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste the code here"></label><button class="btn block" data-act="codesave">Connect</button><div id="code-err" class="err"></div></div>'; }

function viewSetup() {
  return '<div class="setup"><div class="card hero"><h1>Welcome to Steady</h1><p class="small" style="margin:6px 0 0">Your 15-week plan, one day at a time. Tick things off, log your steps and see your streaks grow.</p></div>' +
    '<div class="card"><h2>One quick step</h2><p class="small muted" style="margin-top:0">Paste the setup code you were sent. It connects this app so your entries are saved and shared with your dad.</p>' + codeForm() +
    '<button class="btn alt block" style="margin-top:10px" data-act="paste">Paste from clipboard</button>' +
    '<button class="btn alt block" style="margin-top:10px" data-act="skip">Skip for now</button><p class="tiny muted">You can add the code later in Progress.</p></div></div>';
}

/* ---------- render ---------- */
var tabState = {};
function render(keepScroll) {
  var y = window.scrollY;
  if (!S.conn && !S.skip) { tabsEl.style.display = 'none'; root.innerHTML = viewSetup(); return; }
  tabsEl.style.display = '';
  var v = tab === 'today' ? viewToday() : tab === 'week' ? viewWeek() : tab === 'meals' ? viewMeals() : viewProgress();
  root.innerHTML = '<div class="top"><span class="brand">Steady</span><span class="sync off" id="sync"><i></i><span></span></span></div>' + v;
  [].forEach.call(tabsEl.querySelectorAll('button'), function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
  paintSync();
  if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
}

/* ---------- events ---------- */
function setTrain(v) {
  var s = ST.info(cur).session, rec = day(cur);
  if (rec.training === v) { patch(cur, { training: '', session_json: '' }); return; }
  var p = { training: v, session_json: '' };
  if (v === 'Y') {
    if (s.kind === 'run') p.session_json = JSON.stringify([{ n: 'Run', km: '', t: '', s: '1', r: '', l: '' }]);
    else {
      var home = ST.venue() === 'home' && s.home, ex = home ? s.home.ex : s.ex, fin = home ? s.home.fin : s.fin, tag = home ? { v: 'home' } : {};
      var rows = ex.map(function (e) { return Object.assign({ n: e.name, s: e.sets, r: e.reps, l: e.load }, tag); });
      if (fin) rows.push(Object.assign({ n: fin.name, s: '1', r: fin.minutes + ' min', l: fin.detail }, tag));
      p.session_json = JSON.stringify(rows);
    }
  }
  patch(cur, p);
}
function setCircuit(v) {
  var rec = day(cur), log = ST.session(rec).filter(function (e) { return e.n !== 'Optional circuit'; });
  if (v === 'Y') log.push({ n: 'Optional circuit', s: '2', r: 'done', l: 'as planned' });
  patch(cur, { session_json: JSON.stringify(log) });
}
function bump(field, delta, min, max, first) {
  var v = ST.num(day(cur)[field]); v = v == null ? first : Math.max(min, Math.min(max, Math.round((v + delta) * 2) / 2));
  var o = {}; o[field] = field === 'water' ? Math.round(v) : v; patch(cur, o);
}
root.addEventListener('click', function (e) {
  var b = e.target.closest('[data-act]'); if (!b) return;
  var a = b.dataset.act, v = b.dataset.v;
  if (a === 'prev') { cur = ST.add(cur, -1); render(); return; }
  if (a === 'next') { cur = ST.add(cur, 1); render(); return; }
  if (a === 'wprev') { tabState.week--; render(); return; }
  if (a === 'wnext') { tabState.week++; render(); return; }
  if (a === 'goday') { cur = b.dataset.d; tab = 'today'; render(); return; }
  if (a === 'venue') ST.setVenue(v);
  else if (a === 'train') setTrain(v);
  else if (a === 'circuit') setCircuit(v);
  else if (a.indexOf('meal-') === 0) { var k = a.slice(5); var o = {}; o[k] = day(cur)[k] === v ? '' : v; patch(cur, o); }
  else if (a === 'treat') patch(cur, { treat: day(cur).treat === v ? '' : v });
  else if (a === 'water+') bump('water', 1, 0, 30, 1);
  else if (a === 'water-') bump('water', -1, 0, 30, 0);
  else if (a === 'sleep+') bump('sleep', 0.5, 0, 16, 8);
  else if (a === 'sleep-') bump('sleep', -0.5, 0, 16, 8);
  else if (a === 'energy') { patchKind('weekly', cur, { week: ST.checkin(cur).n, energy: +v }); }
  else if (a === 'qadd') { quickAdd(); return; }
  else if (a === 'syncnow') { doSync(); toast('Syncing'); return; }
  else if (a === 'code') { showCode = !showCode; render(true); return; }
  else if (a === 'codesave') { saveCode(); return; }
  else if (a === 'paste') { if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(function (t) { var i = document.getElementById('code-in'); if (i) { i.value = t; saveCode(); } }).catch(function () { toast('Could not read the clipboard, paste into the box instead'); }); else toast('Paste into the box instead'); return; }
  else if (a === 'skip') { S.skip = true; db.save(); render(); return; }
  else return;
  render(true);
});
root.addEventListener('toggle', function (e) { var d = e.target; if (d.dataset && d.dataset.meal) openMeal[d.dataset.meal] = d.open; }, true);
root.addEventListener('input', function (e) {
  if (e.target.id === 'run-km' || e.target.id === 'run-t') { var pp = ST.pace(document.getElementById('run-km').value, document.getElementById('run-t').value), pe = document.getElementById('pace'); if (pe && pp != null) pe.textContent = 'Pace ' + ST.fmtPace(pp); return; }
  if (e.target.id === 'steps') {
    var v = ST.num(e.target.value), tg = ST.info(cur).steps;
    document.getElementById('stepbar').style.width = (v == null ? 0 : Math.min(100, Math.round(v / tg * 100))) + '%';
    document.getElementById('steptxt').textContent = stepText(v, tg);
  }
});
root.addEventListener('change', function (e) {
  var t = e.target, id = t.id;
  if (id === 'steps') { var v = ST.num(t.value); patch(cur, { steps: v == null ? '' : Math.max(0, Math.round(v)) }); refreshMsg(); refreshTarget(); }
  else if (id === 'run-km' || id === 'run-t') saveRun();
  else if (t.dataset.ex != null) {
    var rec = day(cur), log = ST.session(rec), i = +t.dataset.ex; if (!log[i]) return; log[i][t.dataset.f] = t.value.slice(0, 80); patch(cur, { session_json: JSON.stringify(log) });
  }
  else if (id === 'ci-weight' || id === 'ci-waist' || id === 'ci-note') saveCheckin();
});
function saveRun() {
  var rec = day(cur), log = ST.session(rec), i = ST.runIdx(log); if (i < 0) { log.unshift({ n: 'Run', km: '', t: '', s: '1', r: '', l: '' }); i = 0; }
  var km = document.getElementById('run-km').value.trim().replace(',', '.'), t = document.getElementById('run-t').value.trim();
  var kmOk = ST.parseKm(km) != null, tOk = ST.parseTime(t) != null, p = ST.pace(km, t), el = document.getElementById('pace');
  log[i].km = kmOk ? String(ST.parseKm(km)) : ''; log[i].t = tOk ? ST.fmtTime(ST.parseTime(t)) : '';
  log[i].r = kmOk ? log[i].km + ' km' : ''; log[i].l = tOk ? log[i].t + (p != null ? ' (' + ST.fmtPace(p) + ')' : '') : '';
  patch(cur, { session_json: JSON.stringify(log) });
  if (el) el.textContent = (km && !kmOk) || (t && !tOk) ? 'Check the numbers: distance like 3.2, time like 22:10' : (p != null ? 'Pace ' + ST.fmtPace(p) : 'Your pace shows here');
  refreshMsg();
}
function refreshTarget() { var el = document.getElementById('targetcard'); if (el) { var tmp = document.createElement('div'); tmp.innerHTML = targetCard(cur, day(cur)); if (tmp.firstChild) el.replaceWith(tmp.firstChild); } }
function refreshMsg() { var m = document.getElementById('msg'); if (m) m.textContent = dayMessage(cur, ST.info(cur), day(cur)); }
function saveCheckin() {
  var ci = ST.checkin(cur); if (!ci) return;
  var w = ST.num(document.getElementById('ci-weight').value), note = document.getElementById('ci-note').value.slice(0, 140), wEl = document.getElementById('ci-waist');
  if (w != null || note) patchKind('weekly', cur, { week: ci.n, weight: w == null ? '' : Math.round(w * 10) / 10, note: note });
  if (wEl) { var x = ST.num(wEl.value); if (x != null) patchKind('waist', cur, { waist: Math.round(x * 10) / 10 }); }
  var m = document.getElementById('ci-msg'); if (m && w != null) m.textContent = weighMessage(cur, w);
  toast('Saved');
}
function quickAdd() {
  var w = ST.num(document.getElementById('q-weight').value), x = ST.num(document.getElementById('q-waist').value), d = TODAY < ST.start ? ST.add(ST.start, -1) : (TODAY > ST.end ? ST.end : TODAY);
  if (w == null && x == null) { toast('Add a number first'); return; }
  var ci = ST.checkin(d);
  if (w != null) patchKind('weekly', d, { week: ci ? ci.n : '', weight: Math.round(w * 10) / 10 });
  if (x != null) patchKind('waist', d, { waist: Math.round(x * 10) / 10 });
  toast('Saved'); render(true);
}
function saveCode() {
  var el = document.getElementById('code-in'), c = ST.parseCode(el && el.value);
  if (!c) { var er = document.getElementById('code-err'); if (er) er.textContent = 'That code does not look right. Copy the whole thing and try again.'; return; }
  S.conn = c; S.skip = false; S.lastError = ''; db.save(); showCode = false; render(); toast('Connected'); doSync();
}

/* ---------- boot ---------- */
tabsEl.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; tab = b.dataset.tab; if (tab === 'today') cur = null; render(); });
var m = /[?&]c=([^&]+)/.exec(location.search);
if (m) { var c0 = ST.parseCode(decodeURIComponent(m[1])); if (c0) { S.conn = c0; db.save(); } try { history.replaceState(null, '', location.pathname + location.search.replace(/[?&]c=[^&]+/, '').replace(/^&/, '?')); } catch (e) {} }
render();
window.addEventListener('online', doSync);
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { TODAY = ST.today(); doSync(); } });
setInterval(function () { if (document.visibilityState === 'visible' && S.conn && (ST.pending(db) || Date.now() - S.lastSync > 120000)) doSync(); }, 60000);
if (S.conn) doSync();
ST.registerSW();
window.__steady = { db: db, render: render, setTab: function (t) { tab = t; render(); }, goto: function (d) { cur = d; tab = 'today'; render(); } };
})();
