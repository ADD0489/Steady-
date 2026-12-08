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
function fmtKg(v) { return (Math.round(v * 10) / 10).toFixed(1); }

/* ---------- gentle messages ---------- */
function dayMessage(d, info, rec) {
  var done = 0, total = 5;
  if (rec.breakfast && rec.lunch && rec.dinner) done++;
  if (info.session && rec.training) done++; else if (!info.session) done++;
  if (ST.num(rec.steps) != null) done++;
  if (ST.num(rec.water) != null) done++;
  if (ST.num(rec.sleep) != null) done++;
  var all = ST.allMeals(rec), trained = rec.training === 'Y';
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
    h += '<div class="card hero"><h1>Phase one done</h1><p class="small" style="margin:6px 0 0">You made it to the end of the 12 weeks. Same habits from here keep you heading to your goal. Have a look at your Progress.</p></div>';
    return h;
  }
  h += '<div class="msg" id="msg">' + esc(dayMessage(cur, info, rec)) + '</div>';
  h += sessionCard(cur, info, rec) + mealsCard(rec) + numbersCard(info, rec);
  h += '<div class="card"><div class="row"><div><h2 style="margin:0">Treat day?</h2><div class="small muted">One a week, no guilt.</div></div></div><div style="margin-top:8px">' + seg('treat', rec.treat, 'Yes, treat day', 'Not today') + '</div></div>';
  h += checkinCard(cur);
  return h;
}

function sessionCard(d, info, rec) {
  var s = info.session;
  if (!s) return '<div class="card"><h2>Rest day</h2><p class="small muted" style="margin:0">No session today. Just your steps and a good sleep. Rest is part of the plan.</p></div>';
  var opt = s.kind === 'optional', h = '<div class="card"><div class="row"><h2 style="margin:0">' + (opt ? 'Optional: ' : '') + esc(opt ? s.title.replace(/^Optional /, '') : s.title) + '</h2>' + (s.note ? '<span class="pill sun">' + esc(s.note) + '</span>' : '') + '</div>';
  h += '<div class="small muted" style="margin:2px 0 8px">' + (s.kind === 'strength' ? '20 to 30 minutes. Stop each set feeling you could do 2 or 3 more.' : 'Easy pace, you should be able to chat.') + '</div>';
  if (rec.training !== 'Y') h += '<ul class="clean small" style="margin-bottom:10px">' + s.ex.map(function (e) { return '<li><b>' + esc(e.name) + '</b>: ' + esc(e.sets) + ' x ' + esc(e.reps) + ', ' + esc(e.load) + (e.rest && e.rest !== 'none' ? ', rest ' + esc(e.rest) : '') + '</li>'; }).join('') + '</ul>';
  h += seg('train', rec.training, opt ? 'Did it' : 'Done', opt ? 'Skipped' : 'Not today');
  if (rec.training === 'Y') {
    var log = ST.session(rec);
    h += '<p class="small muted" style="margin:10px 0 2px">Filled in from the plan. Change anything you did differently.</p>';
    h += log.map(function (e, i) { return '<div class="ex"><div class="nm">' + esc(e.n) + '</div><div class="pl">Plan: ' + esc(s.ex[i] ? s.ex[i].sets + ' x ' + s.ex[i].reps + ', ' + s.ex[i].load : '') + '</div><div class="grid3">' +
      '<label class="f">Sets<input type="text" inputmode="numeric" data-ex="' + i + '" data-f="s" value="' + esc(e.s) + '"></label>' +
      '<label class="f">Reps<input type="text" data-ex="' + i + '" data-f="r" value="' + esc(e.r) + '"></label>' +
      '<label class="f">Weight or time<input type="text" data-ex="' + i + '" data-f="l" value="' + esc(e.l) + '"></label></div></div>'; }).join('');
  }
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
  var h = '<div class="card"><h2>Steps</h2><label class="f" style="margin:0"><span class="small">Steps today (target ' + tgt.toLocaleString('en-NZ') + ')</span><input type="number" inputmode="numeric" min="0" max="99999" id="steps" placeholder="From your phone" value="' + (steps == null ? '' : steps) + '"></label>' +
    '<div class="bar"><i id="stepbar" style="width:' + pct + '%"></i></div><div class="small muted" id="steptxt" style="margin-top:4px">' + stepText(steps, tgt) + '</div></div>';
  h += '<div class="card"><h2>Water</h2><div class="stepper"><button data-act="water-" aria-label="One less glass">&minus;</button><div class="v">' + (water == null ? 0 : water) + '<small>glasses, about 8 a day</small></div><button data-act="water+" aria-label="One more glass">+</button></div></div>';
  h += '<div class="card"><h2>Sleep</h2><div class="stepper"><button data-act="sleep-" aria-label="Half an hour less">&minus;</button><div class="v">' + (sleep == null ? '-' : sleep) + '<small>hours, aim for 8 to 9</small></div><button data-act="sleep+" aria-label="Half an hour more">+</button></div></div>';
  return h;
}
function stepText(steps, tgt) {
  if (steps == null) return 'Every step counts.';
  if (steps >= tgt) return 'Target reached, nice work.';
  return Math.max(0, tgt - steps).toLocaleString('en-NZ') + ' to go. Even a short walk helps.';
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
  if (ci.n > 0) h += '<p class="tiny muted" style="margin:6px 0 0">' + (ci.waist ? 'Waist is every 2 weeks, this is one of those weeks.' : 'Waist is next week.') + '</p>';
  return h + '</div>';
}

function viewWeek() {
  var r = range(), ii = ST.info(r.max), w = ii.state === 'in' ? ii.week : (ii.state === 'after' ? P.weeks.length : 1);
  if (tabState.week == null) tabState.week = w;
  var n = tabState.week, wk = P.weeks[n - 1], st = ST.weekStats(S, n, TODAY);
  var h = '<div class="datebar"><button class="nav" data-act="wprev"' + (n <= 1 ? ' disabled' : '') + ' aria-label="Previous week">&#8249;</button><div class="t"><b>Week ' + n + '</b><span class="small muted">' + esc(wk.phase) + ' · ' + wk.steps.toLocaleString('en-NZ') + ' steps a day</span></div><button class="nav" data-act="wnext"' + (n >= P.weeks.length ? ' disabled' : '') + ' aria-label="Next week">&#8250;</button></div>';
  var bits = [];
  if (st.sessionsPlanned) bits.push(st.sessionsDone + ' of ' + st.sessionsPlanned + ' sessions');
  bits.push(st.onPlan + ' days with all 3 meals');
  if (st.stepsAvg != null) bits.push('average ' + Math.round(st.stepsAvg).toLocaleString('en-NZ') + ' steps');
  h += '<div class="msg">' + (st.logged ? bits.join(' · ') : 'Nothing logged yet this week. A fresh page.') + '</div><div class="card" style="padding:4px 12px">';
  ST.weekDates(n).forEach(function (d) {
    var rec = S.daily[d], s = P.days[d], fut = d > TODAY, ok = !fut;
    var sess = s ? (s.kind === 'optional' ? 'Optional cardio' : s.title) : 'Rest day, steps';
    var dots = '';
    if (rec && ST.hasData(rec)) {
      dots = '<div class="dots">' + [['breakfast', 'B'], ['lunch', 'L'], ['dinner', 'D']].map(function (m) { return '<span class="dot2 ' + (rec[m[0]] === 'Y' ? 'y' : rec[m[0]] === 'N' ? 'n' : '') + '">' + m[1] + '</span>'; }).join('') +
        (s ? '<span class="dot2 ' + (rec.training === 'Y' ? 'y' : rec.training === 'N' ? 'n' : '') + '">T</span>' : '') + '</div>';
    }
    h += '<button class="day' + (fut ? ' future' : '') + '" data-act="goday" data-d="' + d + '"' + (ok ? '' : ' disabled') + '><span class="d">' + ST.label(d).replace(/ \d+ .*/, '') + ' ' + ST.parse(d).getDate() + '</span><span class="s">' + esc(sess) + (rec && ST.num(rec.steps) != null ? '<br>' + (+rec.steps).toLocaleString('en-NZ') + ' steps' : '') + '</span>' + dots + '</button>';
  });
  h += '</div><p class="tiny muted" style="text-align:center">B L D meals, T training. Green means done. Tap a day to fill it in.</p>';
  return h;
}

function viewMeals() {
  var h = '<div class="card hero"><h1>The menu</h1><p class="small" style="margin:6px 0 0">Three meals a day, pick one option for each. Fill half your plate with veg at lunch and dinner. No food is banned.</p></div>';
  MEALS.forEach(function (m) {
    h += '<div class="card"><h2>' + m[1] + '</h2>' + (P.meals[m[0]] || []).map(function (o) { return '<div class="opt"><b>' + esc(o.id) + '. ' + esc(o.name) + '</b>' + esc(o.what) + '</div>'; }).join('') + '</div>';
  });
  if (P.optionalSnack) h += '<div class="card"><h2>Hungry between meals?</h2><p class="small" style="margin:0">Have ' + esc(P.optionalSnack) + '. Not needed, just fine.</p></div>';
  h += '<div class="card"><h2>Treat day</h2><p class="small" style="margin:0">' + esc(P.treat.charAt(0).toUpperCase() + P.treat.slice(1)) + '</p></div>';
  if (P.shopping.length) h += '<div class="card"><details><summary>Weekly shopping list</summary><table>' + P.shopping.map(function (i) { return '<tr><td>' + esc(i.food) + '</td><td>' + esc(i.amount) + '</td></tr>'; }).join('') + '</table></details></div>';
  return h;
}

function viewProgress() {
  var st = ST.streaks(S, TODAY), info = ST.info(TODAY > ST.end ? ST.end : (TODAY < ST.start ? ST.start : TODAY));
  var n = Math.max(0, Math.min(P.meta.weeks * 7, ST.diff(TODAY, ST.start) + 1)), wk = info.week || 1;
  var wsum = ST.weekStats(S, Math.min(wk, 12), TODAY);
  var h = '<div class="card hero"><div class="row"><h1>Your journey</h1><span class="small">Day ' + n + ' of ' + (P.meta.weeks * 7) + '</span></div><div class="bar" style="background:rgba(255,255,255,.3)"><i style="width:' + Math.round(n / (P.meta.weeks * 7) * 100) + '%;background:#fff"></i></div></div>';
  h += '<div class="chips"><div class="chip"><b>' + st.checkin + '</b><span>days checked in</span></div><div class="chip"><b>' + st.onPlan + '</b><span>days on plan in a row</span></div><div class="chip"><b>' + wsum.sessionsDone + '/' + (wsum.sessionsPlanned || 3) + '</b><span>sessions this week</span></div></div>';
  if (st.bestOnPlan > 1) h += '<p class="tiny muted" style="margin:-4px 0 10px;text-align:center">Your best run so far: ' + st.bestOnPlan + ' days on plan.</p>';
  var wt = ST.series(S, 'weekly', 'weight'), sw = cfgN('start_weight_kg'), lo = cfgN('phase1_target_low_kg'), hi = cfgN('phase1_target_high_kg'), goal = cfgN('goal_kg');
  var pts = wt.slice(); if (sw != null && !S.weekly[ST.add(ST.start, -1)]) pts.unshift({ date: ST.add(ST.start, -1), v: sw });
  h += '<div class="card"><h2>Weight</h2>' + ST.chart(pts, { band: lo != null && hi != null ? [lo, hi] : null, goal: goal, label: 'Weight over the 12 weeks' });
  if (pts.length) { var first = pts[0].v, last = pts[pts.length - 1].v; h += '<div class="row" style="margin-top:6px"><div><b style="font-size:22px">' + fmtKg(last) + ' kg</b><div class="tiny muted">latest</div></div>' + (pts.length > 1 ? '<div style="text-align:right"><b style="font-size:22px">' + (last <= first ? '' : '+') + fmtKg(last - first) + ' kg</b><div class="tiny muted">since the start</div></div>' : '') + '</div>'; }
  if (lo != null && hi != null) h += '<p class="small muted" style="margin:8px 0 0">Phase one aim: about ' + lo + ' to ' + hi + ' kg by ' + ST.label(ST.end) + (goal != null ? '. Long-term goal: ' + goal + ' kg.' : '.') + ' The shaded band is that aim. Look at the trend over 3 to 4 weeks, not single days.</p>';
  h += '</div>';
  var wa = ST.series(S, 'waist', 'waist');
  h += '<div class="card"><h2>Waist</h2>' + (wa.length ? ST.chart(wa, { label: 'Waist over the 12 weeks' }) + '<div class="small muted">Latest ' + fmtKg(wa[wa.length - 1].v) + ' cm' + (wa.length > 1 ? ', ' + (wa[wa.length - 1].v <= wa[0].v ? 'down ' : 'up ') + fmtKg(Math.abs(wa[wa.length - 1].v - wa[0].v)) + ' cm since the first measure' : '') + '</div>' : '<div class="small muted">Measured every 2 weeks. Your first one shows up here.</div>') + '</div>';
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
  return '<div class="setup"><div class="card hero"><h1>Welcome to Steady</h1><p class="small" style="margin:6px 0 0">Your 12-week plan, one day at a time. Tick things off, log your steps and see your streaks grow.</p></div>' +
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
  var p = { training: v };
  if (v === 'Y') p.session_json = JSON.stringify(s.ex.map(function (e) { return { n: e.name, s: e.sets, r: e.reps, l: e.load }; }));
  else p.session_json = '';
  patch(cur, p);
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
  if (a === 'train') setTrain(v);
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
  if (e.target.id === 'steps') {
    var v = ST.num(e.target.value), tg = ST.info(cur).steps;
    document.getElementById('stepbar').style.width = (v == null ? 0 : Math.min(100, Math.round(v / tg * 100))) + '%';
    document.getElementById('steptxt').textContent = stepText(v, tg);
  }
});
root.addEventListener('change', function (e) {
  var t = e.target, id = t.id;
  if (id === 'steps') { var v = ST.num(t.value); patch(cur, { steps: v == null ? '' : Math.max(0, Math.round(v)) }); refreshMsg(); }
  else if (t.dataset.ex != null) {
    var rec = day(cur), log = ST.session(rec), i = +t.dataset.ex; if (!log[i]) return; log[i][t.dataset.f] = t.value.slice(0, 40); patch(cur, { session_json: JSON.stringify(log) });
  }
  else if (id === 'ci-weight' || id === 'ci-waist' || id === 'ci-note') saveCheckin();
});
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
