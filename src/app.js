import { createClient } from "@supabase/supabase-js";
import { P, ctrlP, create } from "./engine5.js";
import { buildTeams, startNight, record, simulate, yourTeamOn, NIGHT_MATCHES } from "./night.js";
import { startMatch } from "./scene.js";

const SUPABASE_URL = "https://jstpnamvgeeacxncyuic.supabase.co";
const SUPABASE_KEY = "sb_publishable_JRMG_gg0CsudrGN5WIJjiQ_gMHjm8Ba";
const $ = (id) => document.getElementById(id);
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const first = (n) => String(n || "Player").split(" ")[0].slice(0, 12);

const store = {
  get(k, d) { try { const v = localStorage.getItem("sg:" + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem("sg:" + k, JSON.stringify(v)); } catch (_) {} },
};
let supa = null;
try { supa = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: "pkce" } }); } catch (_) { supa = null; }

const q = new URLSearchParams(location.search);
const state = { user: null, sessions: [], sessionId: q.get("s") || store.get("session", null), roster: [], night: null, teams: null };

// ── sound ──
let ac = null, master = null, noiseBuf = null;
function audio() {
  if (ac) { if (ac.state === "suspended") ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = 0.7; master.connect(ac.destination); } catch (_) { ac = null; }
}
function tone(type, f0, f1, dur, vol, delay = 0) {
  if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol, f, qv = 1, delay = 0, to) {
  if (!ac) return;
  if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ac.currentTime + delay, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; fl.type = "bandpass"; fl.frequency.setValueAtTime(f, t); fl.Q.value = qv; if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.05);
}
const sfx = {
  kick(p = 1) { tone("sine", 150 * p, 55, 0.1, 0.55); noise(0.05, 0.15, 1800); },
  shot() { tone("sine", 120, 40, 0.16, 0.9); noise(0.09, 0.3, 1400, 0.8, 0, 600); },
  whistle(long) { tone("square", 2850, 2800, long ? 0.6 : 0.22, 0.05); tone("square", 2950, 2900, long ? 0.6 : 0.22, 0.04, 0.01); },
  net() { noise(0.4, 0.35, 500, 0.6, 0, 200); },
  cheer() { noise(1.8, 0.28, 900, 0.5, 0.05, 1500); noise(1.4, 0.18, 2200, 0.5, 0.2); },
  groan() { noise(1.0, 0.18, 380, 0.7, 0, 220); },
  tackle() { tone("triangle", 220, 90, 0.12, 0.35); noise(0.08, 0.2, 700); },
  save() { tone("sine", 180, 70, 0.12, 0.5); noise(0.12, 0.2, 900); },
};
const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };

// ── data ──
async function loadUser() {
  if (!supa) return renderHome();
  const { data } = await supa.auth.getSession();
  state.user = data.session ? data.session.user : null;
  if (!state.user) { state.sessions = []; return renderHome(); }
  const sess = await supa.rpc("sb_my_sessions");
  state.sessions = sess.data || [];
  if (!state.sessions.find((s) => s.id === state.sessionId)) state.sessionId = state.sessions[0] ? state.sessions[0].id : null;
  store.set("session", state.sessionId);
  await loadRoster();
  renderHome();
}
async function loadRoster() {
  state.roster = [];
  if (!supa || !state.user || !state.sessionId) return;
  const { data } = await supa.rpc("sb_session_cards", { _s: state.sessionId });
  state.roster = (data || []).map((r) => ({ id: r.user_id, name: first(r.name), is_me: r.is_me, card: r.card || { overall: 60 } }));
  loadBoard($("homeBoard"));
}
async function loadBoard(el) {
  if (!supa || !state.user || !state.sessionId) { el.innerHTML = ""; return; }
  const { data, error } = await supa.rpc("sb_board", { _s: state.sessionId, _mode: "match", _period: "week" });
  if (error) { el.innerHTML = `<p class="small">Leaderboard unavailable right now.</p>`; return; }
  const rows = data || [];
  el.innerHTML = rows.length
    ? rows.slice(0, 8).map((r, i) => `<div class="brow ${r.is_me ? "me" : ""}"><span class="rk">${i + 1}</span><span class="grow">${esc(r.name)}${r.crown ? " ♛" : ""}</span><b>${r.score} pts</b></div>`).join("")
    : `<p class="small">Nobody from this session has played this week. Be the first.</p>`;
}

/** Without an account: a demo session so anyone can try it. */
function demoRoster() {
  const names = ["You", "Musa", "Chidi", "Seyi", "Ibrahim", "Tobi", "Emeka", "Yusuf", "Femi", "Sani", "Kunle", "Bayo", "Uche", "Dayo", "Ahmed"];
  const r = (i) => 58 + ((i * 37) % 20);
  return names.map((n, i) => {
    const o = i === 0 ? 62 : r(i);
    return { id: `demo-${i}`, name: n, is_me: i === 0, card: { overall: o, pace: o + ((i * 7) % 9) - 4, shooting: o + ((i * 5) % 11) - 5, passing: o + ((i * 3) % 9) - 4, defence: o + ((i * 11) % 9) - 4, stamina: o, form: 60 } };
  });
}

const tier = (o) => (o >= 75 ? "gold" : o >= 65 ? "silver" : "bronze");
function cardHtml(m) {
  const c = m.card || {};
  const at = [["SHO", c.shooting], ["PAS", c.passing], ["PAC", c.pace], ["DEF", c.defence], ["STA", c.stamina], ["FRM", c.form]];
  return `<div class="pcard ${tier(c.overall ?? 60)}"><div class="in"><div class="ovr">${c.overall ?? 60}</div><div class="nm">${esc(m.name)}</div>
    <dl>${at.map(([k, v]) => `<div><dt>${k}</dt><dd>${v ?? 60}</dd></div>`).join("")}</dl></div></div>`;
}

// ── home ──
function renderHome() {
  const a = $("acct");
  if (!state.user) {
    a.innerHTML = `<div class="eyebrow">Play with your session</div>
      <p style="margin:6px 0 0">Sign in with Sessions Pro and your real session-mates come into the game as player cards, rated from their real goals, assists and teammate votes.</p>
      <button class="btn primary" id="openSignin" style="margin-top:14px">Sign in with Sessions Pro</button>
      <p class="small" style="text-align:center;margin:8px 0 0">Or tap Football to try it with a demo session.</p>`;
    $("openSignin").onclick = () => openSheet("signin");
    $("boardCard").style.display = "none";
    $("cardRow").style.display = "none";
    return;
  }
  const chips = state.sessions.map((s) => `<button class="chip ${s.id === state.sessionId ? "on" : ""}" data-s="${s.id}">${esc(s.name)}</button>`).join("");
  a.innerHTML = `<div class="row"><div class="eyebrow grow">Playing for</div><button class="linkish" id="signOut" style="padding:0">Sign out</button></div>
    ${state.sessions.length ? `<div class="chips" style="margin-top:8px">${chips}</div>` : `<p class="small">Join a session on Sessions Pro to play with your session-mates.</p>`}`;
  a.querySelectorAll("[data-s]").forEach((b) => (b.onclick = async () => { state.sessionId = b.dataset.s; store.set("session", state.sessionId); renderHome(); await loadRoster(); renderHome(); }));
  $("signOut").onclick = async () => { await supa.auth.signOut(); state.user = null; state.sessions = []; state.roster = []; renderHome(); };
  const sn = state.sessions.find((s) => s.id === state.sessionId);
  $("boardCard").style.display = sn ? "block" : "none";
  if (sn) $("boardTitle").textContent = sn.name;
  const me = state.roster.find((r) => r.is_me);
  if (me) {
    $("cardRow").style.display = "flex";
    $("cardRow").innerHTML = `${cardHtml(me)}<div class="grow"><div class="eyebrow">Your card</div><p class="small" style="margin:6px 0 0">From your real football in Sessions Pro. It updates every Monday. Pace and defence come from teammate ratings after each session.</p></div>`;
  } else $("cardRow").style.display = "none";
}

// ── sign in ──
function openSheet(id) { $(id).classList.add("on"); }
function closeSheet(id) { $(id).classList.remove("on"); }
const err = (m) => ($("err").textContent = m || "");
$("closeSignin").onclick = () => closeSheet("signin");
$("codeMode").onclick = () => { $("pwBox").style.display = "none"; $("codeBox").style.display = "block"; err(); };
$("google").onclick = async () => {
  err(); if (!supa) return err("Can't reach Sessions Pro right now.");
  const { error } = await supa.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname + location.search } });
  if (error) err(error.message);
};
$("pwGo").onclick = async () => {
  err(); const { error } = await supa.auth.signInWithPassword({ email: $("em").value.trim(), password: $("pw").value });
  if (error) return err(error.message === "Invalid login credentials" ? "Wrong email or password. Use the same login as Sessions Pro." : error.message);
  closeSheet("signin"); loadUser();
};
$("sendCode").onclick = async () => {
  err(); const email = $("em2").value.trim(); if (!email) return err("Enter your email.");
  const { error } = await supa.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) return err(error.message.includes("Signups") ? "No Sessions Pro account with that email." : error.message);
  $("code").style.display = "block"; $("verify").style.display = "block"; err("Check your email for the code.");
};
$("verify").onclick = async () => {
  err(); const { error } = await supa.auth.verifyOtp({ email: $("em2").value.trim(), token: $("code").value.trim(), type: "email" });
  if (error) return err("That code didn't work. Try again.");
  closeSheet("signin"); loadUser();
};
if (supa) supa.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_IN" || ev === "SIGNED_OUT") loadUser(); });

// ── screens ──
function show(id) { document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("on", s.id === id)); }

// ── a night ──
$("goFootball").onclick = () => {
  audio();
  const roster = state.user && state.roster.length ? state.roster : demoRoster();
  state.teams = buildTeams(roster, (Date.now() & 0xffff) || 7);
  renderLineup();
  show("lineup");
};
$("lineBack").onclick = () => show("home");
function teamHtml(t, mine) {
  return `<div class="team ${mine ? "mine" : ""}"><div class="hd"><span class="sw" style="background:${t.color}"></span><h3 class="grow" style="font-size:24px">${t.label}${mine ? " · your team" : ""}</h3><span class="d" style="font-size:22px">${t.ovr}</span></div>
    <ul>${t.players.map((p) => `<li class="${p.is_me ? "me" : ""}"><span>${esc(p.name)}</span><b>${p.ovr}</b></li>`).join("")}</ul></div>`;
}
function renderLineup() {
  const ts = state.teams;
  $("lineTitle").textContent = `${ts.length} teams tonight`;
  $("lineSub").textContent = `90-second matches. Winner stays on; on a draw, the team on longest goes off. You play ${NIGHT_MATCHES} matches.`;
  $("teams").innerHTML = ts.map((t, i) => teamHtml(t, i === 0)).join("");
}
$("kickoff").onclick = () => { state.night = startNight(state.teams); nextStep(); };

function nextStep() {
  const n = state.night;
  if (n.over) return endNight();
  if (yourTeamOn(n)) return playMatch();
  // Your team is waiting: the computer plays the match on the pitch.
  const res = simulate(n, (Date.now() ^ (Math.random() * 1e9)) >>> 0);
  renderBetween(res, false);
}

function renderBetween(res, yours, extra = {}) {
  const n = state.night, T = n.teams;
  const ta = T[res.a], tb = T[res.b];
  $("btScore").innerHTML = `<span style="color:${ta.color}">${res.sa}</span> – <span style="color:${tb.color}">${res.sb}</span>`;
  $("btEyebrow").textContent = `${ta.label} v ${tb.label} · full time`;
  let line;
  if (yours) {
    const mine = res.a === 0 ? res.sa : res.sb, theirs = res.a === 0 ? res.sb : res.sa;
    line = mine > theirs ? "You win — you stay on" : mine < theirs ? "You lose — you're off" : yourTeamOn(n) ? "Draw — you stay on" : "Draw — you've been on longest, you're off";
  } else {
    const w = res.sa > res.sb ? ta : res.sb > res.sa ? tb : null;
    line = w ? `${w.label} win and stay on` : "Draw";
  }
  $("btLine").textContent = line;
  $("btSub").textContent = extra.sub || (yours ? "" : "You were waiting. Here's how it went.");
  const [a, b] = n.pitch;
  const chip = (t) => `<span class="qi"><span class="sw" style="width:10px;height:10px;border-radius:3px;background:${t.color}"></span>${t.label}${t.id === 0 ? " (you)" : ""}</span>`;
  $("btNext").innerHTML = n.over ? `<span class="small">Your ${NIGHT_MATCHES} matches are done.</span>` : `<div class="queue">${chip(T[a])}<span class="small" style="align-self:center">v</span>${chip(T[b])}</div>`;
  $("btQueue").innerHTML = n.queue.map((id) => chip(T[id])).join("") || `<span class="small">Nobody — two teams tonight.</span>`;
  $("btResults").innerHTML = n.results.slice().reverse().map((r) => `<div class="res"><span class="grow">${T[r.a].label} v ${T[r.b].label}${r.simulated ? "" : " ·  you"}</span><b>${r.sa} – ${r.sb}</b></div>`).join("");
  $("btGo").textContent = n.over ? "See your night" : yourTeamOn(n) ? "Play next match" : "Watch the next result";
  show("between");
}
$("btGo").onclick = () => nextStep();

// ── a match ──
let view = null, mt = null, hudCache = {}, toastT = null;
function playMatch() {
  const n = state.night, T = n.teams;
  const opp = n.pitch[0] === 0 ? n.pitch[1] : n.pitch[0];
  const home = T[0], away = T[opp];
  mt = create((Date.now() ^ (Math.random() * 1e9)) >>> 0, home.players, away.players.map((p) => ({ ...p, is_me: false })), { kickoff: Math.random() < 0.5 ? 0 : 1, dur: Number(q.get("dur")) || undefined });
  mt.meta = { opp };
  $("hHome").textContent = home.label; $("hAway").textContent = away.label;
  $("hHomeC").style.background = home.color; $("hAwayC").style.background = away.color;
  hudCache = {};
  show("match");
  audio();
  view = startMatch($("stage"), mt, { homeColor: home.color, awayColor: away.color, onEvent, onTick });
  sfx.whistle(false);
  if (!store.get("tutorialDone", false)) {
    $("tutorial").classList.add("on");
    setTimeout(() => view && view.pause(), 60);
  }
}
$("tutorial").onclick = () => { $("tutorial").classList.remove("on"); store.set("tutorialDone", true); view && view.resume(); };

function toast(text, sub, ms = 1300) {
  $("toast").innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ""}`;
  $("toast").classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("on"), ms);
}

function onEvent(e) {
  if (e.type === "pass") sfx.kick(1.1);
  else if (e.type === "shot") sfx.shot();
  else if (e.type === "tackle") { sfx.tackle(); if (e.user) { buzz(25); toast("Won it", null, 700); } }
  else if (e.type === "save") { sfx.save(); if (e.team === 1) toast("Saved", e.name, 900); }
  else if (e.type === "goal") {
    sfx.net();
    if (e.team === 0) { sfx.cheer(); buzz([40, 40, 80]); toast(e.own ? "Own goal!" : "Goal!", e.own ? "" : `${e.scorer}${e.assist ? ` · assist ${e.assist}` : ""}`, 2000); }
    else { sfx.groan(); buzz(60); toast("Conceded", e.own ? "Own goal" : e.scorer, 1600); }
    setTimeout(() => sfx.whistle(false), 1900);
  } else if (e.type === "fulltime") {
    sfx.whistle(true);
    toast("Full time", `${mt.score[0]} – ${mt.score[1]}`, 1600);
    setTimeout(endMatch, 1700);
  }
}

function onTick(s) {
  const me = ctrlP(s);
  const sc = `${s.score[0]} – ${s.score[1]}`;
  if (hudCache.sc !== sc) { $("hScore").textContent = sc; hudCache.sc = sc; }
  const c = Math.ceil(s.clock), cl = `${Math.floor(c / 60)}:${String(c % 60).padStart(2, "0")}`;
  if (hudCache.cl !== cl) { $("hClock").textContent = cl; hudCache.cl = cl; }
  const st = me ? Math.round(me.stam * 100) : 100;
  if (hudCache.st !== st) { $("stamFill").style.width = `${st}%`; $("stamFill").style.background = st < 25 ? "#e8483b" : "var(--ink)"; hudCache.st = st; }
  const lab = me && s.ball.owner === me ? "PASS" : "TACKLE";
  if (hudCache.lab !== lab) { $("bPrim").textContent = lab; hudCache.lab = lab; }
  const ch = s.charge == null ? -1 : Math.min(1, s.charge);
  if (hudCache.ch !== ch) {
    const r = $("ring");
    if (ch < 0) r.classList.remove("on");
    else { r.classList.add("on"); r.style.background = `conic-gradient(${ch > 0.88 ? "#e8483b" : "#1fa45a"} ${ch * 360}deg, transparent 0)`; r.style.webkitMask = r.style.mask = "radial-gradient(circle, transparent 54px, #000 55px)"; }
    hudCache.ch = ch;
  }
}

async function endMatch() {
  if (!mt) return;
  const n = state.night, s = mt;
  view && view.destroy(); view = null;
  const userGoals = s.players.filter((p) => p.team === 0 && p.me).reduce((a, p) => a + p.goals, 0);
  const [a] = n.pitch;
  const sa = a === 0 ? s.score[0] : s.score[1], sb = a === 0 ? s.score[1] : s.score[0];
  const res = record(n, sa, sb, { userGoals });
  const pts = s.score[0] > s.score[1] ? 3 : s.score[0] === s.score[1] ? 1 : 0;
  mt = null;
  renderBetween(res, true, { sub: `${pts} ${pts === 1 ? "point" : "points"}${userGoals ? ` · you scored ${userGoals}` : ""}` });
  if (supa && state.user && state.sessionId) {
    try { await supa.rpc("sb_submit", { _s: state.sessionId, _mode: "match", _score: pts, _duration: P.DUR, _meta: { gf: s.score[0], ga: s.score[1], goals: userGoals, game: "football5" } }); } catch (_) {}
  }
}

function endNight() {
  const n = state.night;
  const won = n.results.filter((r) => !r.simulated && ((r.a === 0 && r.sa > r.sb) || (r.b === 0 && r.sb > r.sa))).length;
  $("noPts").textContent = `${n.yourPoints} pts`;
  $("noLine").textContent = won >= 4 ? "You ran the pitch tonight" : won >= 2 ? "Solid night" : "Tough night — go again";
  $("noW").textContent = won; $("noG").textContent = n.yourGoals; $("noS").textContent = n.bestStreak;
  if (state.user && state.sessionId) { $("noBoardCard").style.display = "block"; loadBoard($("noBoard")); } else $("noBoardCard").style.display = "none";
  show("nightover");
}
$("again").onclick = () => $("goFootball").onclick();
$("toHome").onclick = () => { show("home"); renderHome(); if (state.user) loadBoard($("homeBoard")); };

$("pauseBtn").onclick = () => { if (view) { view.pause(); openSheet("paused"); } };
$("resume").onclick = () => { closeSheet("paused"); view && view.resume(); };
$("quit").onclick = () => { closeSheet("paused"); view && view.destroy(); view = null; mt = null; state.night.over = true; endNight(); };
document.addEventListener("visibilitychange", () => { if (document.hidden && view) { view.pause(); openSheet("paused"); } });

// ── controls ──
const joy = { id: null, ox: 0, oy: 0 };
const R = 52;
function setStick(x, y, on) {
  const st = $("stick");
  if (x != null) { st.style.left = `${x}px`; st.style.top = `${y}px`; }
  st.classList.toggle("on", !!on);
}
function setKnob(dx, dy) { $("knob").style.transform = `translate(${dx}px, ${dy}px)`; }
$("joy").addEventListener("pointerdown", (e) => {
  if (!mt) return; e.preventDefault(); audio();
  joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY;
  setStick(e.clientX, e.clientY, true); setKnob(0, 0);
  try { $("joy").setPointerCapture(e.pointerId); } catch (_) {}
});
window.addEventListener("pointermove", (e) => {
  if (e.pointerId !== joy.id || !mt) return;
  let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
  const d = Math.hypot(dx, dy);
  if (d > R) { joy.ox += (dx / d) * (d - R); joy.oy += (dy / d) * (d - R); dx = (dx / d) * R; dy = (dy / d) * R; setStick(joy.ox, joy.oy, true); }
  setKnob(dx, dy);
  const m = Math.min(1, Math.hypot(dx, dy) / R);
  const dead = m < 0.12 ? 0 : (m - 0.12) / 0.88;
  const a = Math.atan2(dy, dx);
  mt.input.jx = Math.cos(a) * dead; mt.input.jy = Math.sin(a) * dead;
});
const endJoy = (e) => {
  if (e.pointerId !== joy.id) return;
  joy.id = null; setKnob(0, 0); setStick(null, null, false);
  if (mt) { mt.input.jx = 0; mt.input.jy = 0; }
};
window.addEventListener("pointerup", endJoy); window.addEventListener("pointercancel", endJoy);

function pad(id, down, up) {
  const el = $(id);
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); if (!mt) return; audio(); el.classList.add("press"); buzz(8); down(); try { el.setPointerCapture(e.pointerId); } catch (_) {} });
  const off = () => { el.classList.remove("press"); if (mt && up) up(); };
  el.addEventListener("pointerup", off); el.addEventListener("pointercancel", off);
}
pad("bPrim", () => { mt.input.a = "primary"; });
pad("bShoot", () => { mt.input.a = "shootStart"; mt.input.shootDown = true; }, () => { mt.input.shootDown = false; });
pad("bSprint", () => { mt.input.sprint = true; $("bSprint").classList.add("on"); }, () => { mt.input.sprint = false; $("bSprint").classList.remove("on"); });
["touchmove", "gesturestart", "dblclick", "contextmenu"].forEach((t) => $("match").addEventListener(t, (e) => e.preventDefault(), { passive: false }));

// Keyboard for testing on a computer: arrows or WASD, J pass/tackle, K shoot (hold), Shift sprint.
const keys = new Set();
function keyStick() {
  if (!mt) return;
  const x = (keys.has("ArrowRight") || keys.has("d") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
  const y = (keys.has("ArrowDown") || keys.has("s") ? 1 : 0) - (keys.has("ArrowUp") || keys.has("w") ? 1 : 0);
  const m = Math.hypot(x, y) || 1;
  if (joy.id == null) { mt.input.jx = x / m; mt.input.jy = y / m; }
}
window.addEventListener("keydown", (e) => {
  if (!mt || e.repeat) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.add(k); keyStick();
  if (k === "j") mt.input.a = "primary";
  if (k === "k") { mt.input.a = "shootStart"; mt.input.shootDown = true; }
  if (k === "Shift") mt.input.sprint = true;
});
window.addEventListener("keyup", (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.delete(k); keyStick();
  if (!mt) return;
  if (k === "k") mt.input.shootDown = false;
  if (k === "Shift") mt.input.sprint = false;
});

renderHome();
loadUser();
