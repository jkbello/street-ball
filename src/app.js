import { createClient } from "@supabase/supabase-js";
import Runner from "./runner.js";
import { createRunnerView } from "./render_runner.js";
import Match from "./match.js";
import { createMatchView } from "./render_match.js";

const SUPABASE_URL = "https://jstpnamvgeeacxncyuic.supabase.co";
const SUPABASE_KEY = "sb_publishable_JRMG_gg0CsudrGN5WIJjiQ_gMHjm8Ba";
const $ = (id) => document.getElementById(id);

// ---------- storage ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem("sb:" + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem("sb:" + k, JSON.stringify(v)); } catch (_) {} },
};
let supa = null;
try { supa = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: "pkce" } }); } catch (_) { supa = null; }

const q = new URLSearchParams(location.search);
const state = {
  user: null, name: store.get("name", ""), sessions: [], sessionId: q.get("s") || store.get("session", null),
  squad: [], record: null, kit: store.get("kit", "street"), bestRun: store.get("bestRun", 0), period: "week",
  played: store.get("played", 0),
};

// ---------- kits (earned in real Sessions Pro football) ----------
const KITS = [
  { id: "street", name: "Street", color: "#f4f1ea", need: () => true, how: "Everyone" },
  { id: "session", name: "Session", color: "#1fa45a", need: (r, u) => !!u, how: "Sign in" },
  { id: "scorer", name: "Scorer", color: "#2e86de", need: (r) => r && r.real_goals >= 5, how: "5 real goals" },
  { id: "boot", name: "Golden Boot", color: "#f2c230", need: (r) => r && r.golden_boots >= 1, how: "Top-score a gameday" },
  { id: "legend", name: "Legend", color: "#1d2433", need: (r) => r && r.real_goals >= 20, how: "20 real goals" },
];
const kitColor = () => (KITS.find((k) => k.id === state.kit) || KITS[0]).color;

// ---------- audio ----------
let ac = null, master = null, noiseBuf = null, muted = store.get("muted", false);
function audio() {
  if (ac) { if (ac.state === "suspended") ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = muted ? 0 : 0.7; master.connect(ac.destination); } catch (_) { ac = null; }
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
  lane() { noise(0.12, 0.18, 900, 1.2, 0, 2200); },
  flick() { tone("sine", 160, 60, 0.12, 0.8); tone("triangle", 500, 900, 0.14, 0.15, 0.02); },
  beat() { [523, 659, 784].forEach((f, i) => tone("triangle", f, f, 0.14, 0.22, i * 0.06)); noise(0.8, 0.2, 1000, 0.6, 0.05); },
  clear() { tone("triangle", 660, 880, 0.1, 0.15); },
  close() { noise(0.25, 0.12, 400, 1, 0, 1400); },
  horn() { tone("square", 420, 410, 0.18, 0.12); tone("square", 520, 510, 0.18, 0.1, 0.02); },
  crash() { tone("sine", 120, 40, 0.4, 0.9); noise(0.3, 0.5, 300, 0.8); noise(1.1, 0.18, 700, 0.6, 0.12, 300); },
};
const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };


// ---------- progression: coins, level, missions, shop (stored on this phone) ----------
const PERKS = [
  { id: "pads", name: "Shin pads", desc: (l) => l >= 3 ? "Start every run with pads on" : `Level 3 = start every run with pads (now ${l}/5)`, icon: "🛡" },
  { id: "water", name: "Pure water", desc: (l) => `Boost lasts ${(3 + l * 0.5).toFixed(1)}s`, icon: "💧" },
  { id: "crowd", name: "Crowd x2", desc: (l) => `Double points for ${(7 + l * 1.5).toFixed(1)}s`, icon: "📣" },
  { id: "magnet", name: "Wide touch", desc: (l) => l ? `Grab coins from ${l >= 3 ? "every" : "the next"} lane` : "Grab coins from the next lane", icon: "🧲" },
];
const COST = [60, 150, 300, 550, 900];
const prog = Object.assign({ xp: 0, coins: 0, perks: {}, missions: [], done: 0 }, store.get("prog", {}));
const saveProg = () => store.set("prog", prog);
const levelOf = (xp) => { let l = 1, need = 100, x = xp; while (x >= need) { x -= need; l++; need = 100 + (l - 1) * 40; } return { level: l, into: x, need }; };
const MISSIONS = [
  { k: "nutmegs", txt: (n) => `Nutmeg ${n} session-mates in one run`, base: 2, step: 1 },
  { k: "goals", txt: (n) => `Score ${n} goal${n > 1 ? "s" : ""} past the keeper in one run`, base: 1, step: 0.5 },
  { k: "coins", txt: (n) => `Collect ₦${n} in one run`, base: 25, step: 12 },
  { k: "maxCombo", txt: (n) => `Reach a x${n} combo`, base: 2, step: 0.5, max: 5 },
  { k: "dist", txt: (n) => `Run ${n} m in one go`, base: 400, step: 150 },
  { k: "perfect", txt: (n) => `Land ${n} PERFECT flicks in one run`, base: 2, step: 1 },
  { k: "near", txt: (n) => `Get ${n} close shaves past okadas and kekes`, base: 3, step: 1.5 },
  { k: "powerups", txt: (n) => `Grab ${n} power-ups in one run`, base: 2, step: 0.7 },
];
function newMission(exclude) {
  const lvl = levelOf(prog.xp).level;
  const pool = MISSIONS.filter((m) => !exclude.includes(m.k));
  const m = pool[Math.floor(Math.random() * pool.length)];
  let n = Math.round(m.base + m.step * (lvl - 1)); if (m.max) n = Math.min(m.max, n);
  return { k: m.k, n, reward: 20 + lvl * 8, xp: 40 + lvl * 10 };
}
function fillMissions() { while (prog.missions.length < 3) prog.missions.push(newMission(prog.missions.map((m) => m.k))); saveProg(); }
fillMissions();
const misText = (m) => MISSIONS.find((x) => x.k === m.k).txt(m.n);
function renderProg() {
  const L = levelOf(prog.xp);
  $("lvlBadge").textContent = L.level; $("lvlTitle").textContent = `Level ${L.level}`;
  $("xpFill").style.width = `${Math.round((L.into / L.need) * 100)}%`;
  $("wallet").textContent = `₦${prog.coins}`;
  $("missions").innerHTML = prog.missions.map((m) => `<div class="mis"><span class="tick"></span><span class="grow">${esc(misText(m))}</span><span class="rw">+₦${m.reward}</span></div>`).join("");
}
function renderShop() {
  $("wallet2").textContent = `₦${prog.coins}`;
  $("shopList").innerHTML = PERKS.map((p) => {
    const l = prog.perks[p.id] || 0, cost = COST[l];
    return `<div class="shopi"><div style="font-size:26px">${p.icon}</div><div class="grow"><b>${p.name}</b><div class="small">${p.desc(l)}</div><div class="lv">${[0, 1, 2, 3, 4].map((i) => `<i class="${i < l ? "on" : ""}"></i>`).join("")}</div></div>
      <button data-p="${p.id}" ${l >= 5 || prog.coins < cost ? "disabled" : ""}>${l >= 5 ? "MAX" : "₦" + cost}</button></div>`;
  }).join("");
  $("shopList").querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => {
    const id = b.dataset.p, l = prog.perks[id] || 0, cost = COST[l];
    if (l >= 5 || prog.coins < cost) return;
    prog.coins -= cost; prog.perks[id] = l + 1; saveProg(); sfx.beat(); renderShop(); renderProg();
  }));
}
$("openShop").onclick = () => { renderShop(); openSheet("shop"); };
$("closeShop").onclick = () => closeSheet("shop");

// ---------- data ----------
async function loadUser() {
  if (!supa) return;
  const { data } = await supa.auth.getSession();
  state.user = data.session ? data.session.user : null;
  if (!state.user) return renderHome();
  const [sess, rec] = await Promise.all([supa.rpc("sb_my_sessions"), supa.rpc("sb_my_record")]);
  state.sessions = sess.data || [];
  state.record = (rec.data && rec.data[0]) || null;
  if (state.record && state.record.name) { state.name = state.record.name; store.set("name", state.name); }
  if (!state.sessions.find((s) => s.id === state.sessionId)) state.sessionId = state.sessions[0] ? state.sessions[0].id : null;
  store.set("session", state.sessionId);
  await loadSquad();
  renderHome();
}
async function loadSquad() {
  state.squad = [];
  if (!supa || !state.user || !state.sessionId) return;
  const { data } = await supa.rpc("sb_session_squad", { _s: state.sessionId });
  const rows = data || [];
  const me = rows.find((p) => p.is_me);
  state.myRating = me ? me.rating : 68;
  state.squad = rows.filter((p) => !p.is_me).map((p) => ({ name: (p.name || "Player").split(" ")[0].slice(0, 12), rating: p.rating }));
  loadBoard($("homeBoard"));
}
async function loadBoard(el, mode = "dribble") {
  if (!supa || !state.user || !state.sessionId) { el.innerHTML = ""; return []; }
  const { data, error } = await supa.rpc("sb_board", { _s: state.sessionId, _mode: mode, _period: mode === "match" ? "week" : state.period });
  if (error) { el.innerHTML = `<p class="small">Board unavailable right now.</p>`; return []; }
  const rows = data || [];
  el.innerHTML = rows.length ? rows.slice(0, 8).map((r, i) => `<div class="brow ${r.is_me ? "me" : ""}"><span class="rk">${i + 1}</span><span class="nm">${esc(r.name)}${r.crown ? ' <span class="crown" title="Top scorer at the last gameday">♛</span>' : ""}</span><b>${r.score}${mode === "match" ? " pts" : ""}</b></div>`).join("")
    : `<p class="small">Nobody from this session has played ${state.period === "week" ? "this week" : "yet"}. Be the first.</p>`;
  return rows;
}
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- home ----------
function renderHome() {
  const a = $("acct");
  if (!state.user) {
    a.innerHTML = `<div class="row"><div class="grow"><b>Play with your session</b><div class="small">Sign in with your Sessions Pro account to get your real session-mates as defenders, kits from your real goals, and your session's leaderboard.</div></div></div>
      <button class="btn primary block" id="openSignin" style="margin-top:10px">Sign in with Sessions Pro</button>
      <div class="small" style="text-align:center;margin-top:6px">Or just tap Dribble Run to play as a guest.</div>`;
    $("openSignin").onclick = () => openSheet("signin");
    $("boardCard").style.display = "none";
  } else {
    const r = state.record || { real_goals: 0, real_assists: 0, gamedays: 0, golden_boots: 0 };
    const chips = state.sessions.map((s) => `<button class="chip ${s.id === state.sessionId ? "on" : ""}" data-s="${s.id}">${esc(s.name)}</button>`).join("");
    a.innerHTML = `<div class="row"><b class="grow">Hi ${esc(state.name || "baller")}</b><button class="linkish" id="signOut" style="padding:0">Sign out</button></div>
      <div class="row" style="margin:8px 0">
        <div class="stat"><b>${r.real_goals}</b><span class="small">Real goals</span></div>
        <div class="stat"><b>${r.real_assists}</b><span class="small">Assists</span></div>
        <div class="stat"><b>${r.golden_boots}</b><span class="small">Golden Boots</span></div></div>
      ${state.sessions.length ? `<div class="small" style="margin-bottom:4px">Playing for</div><div class="chips">${chips}</div>` : `<div class="small">Join a session on Sessions Pro to get session-mates and a leaderboard.</div>`}`;
    a.querySelectorAll("[data-s]").forEach((b) => (b.onclick = async () => { state.sessionId = b.dataset.s; store.set("session", state.sessionId); renderHome(); await loadSquad(); }));
    $("signOut").onclick = async () => { await supa.auth.signOut(); state.user = null; state.sessions = []; state.record = null; renderHome(); };
    const sn = state.sessions.find((s) => s.id === state.sessionId);
    $("boardCard").style.display = sn ? "block" : "none";
    if (sn) $("boardTitle").textContent = sn.name;
  }
  $("runMeta").textContent = state.bestRun ? `Best ${state.bestRun}` : "New";
  renderProg();
  if ($("matchMeta")) $("matchMeta").textContent = `Level ${prog.mlevel || 1}`;
  renderKits();
}
function renderKits() {
  const el = $("kits"); el.innerHTML = "";
  for (const k of KITS) {
    const open = k.need(state.record, state.user);
    if (!open && state.kit === k.id) state.kit = "street";
    const b = document.createElement("button");
    b.className = "kit" + (state.kit === k.id ? " on" : ""); b.disabled = !open;
    b.innerHTML = `<i style="background:${k.color};border:2px solid rgba(29,36,51,.25)"></i>${k.name}<br><span class="small" style="font-size:10px">${open ? "&nbsp;" : k.how}</span>`;
    b.onclick = () => { state.kit = k.id; store.set("kit", k.id); renderKits(); };
    el.appendChild(b);
  }
  $("kitHint").textContent = "Unlocked by your real goals";
}
$("bWeek").onclick = () => { state.period = "week"; $("bWeek").classList.add("on"); $("bAll").classList.remove("on"); loadBoard($("homeBoard")); };
$("bAll").onclick = () => { state.period = "all"; $("bAll").classList.add("on"); $("bWeek").classList.remove("on"); loadBoard($("homeBoard")); };

// ---------- sign in ----------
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

// ---------- play ----------
const cv = $("cv"), ctx = cv.getContext("2d");
const view = createRunnerView();
let dpr = 1, scale = 1, offX = 0, worldH = 760, run = null, phase = "idle", acc = 0, last = 0, toastT = 0, hintT = 0, shake = 0, lastCombo = 1;

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const colW = Math.min(w, h * 0.62);
  scale = colW / 400; offX = (w - colW) / 2; worldH = h / scale;
  view.setSize(worldH);
}
window.addEventListener("resize", resize);

function show(id) { document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("on", s.id === id)); }
function startRun() {
  audio(); resize();
  run = Runner.create((Date.now() ^ (Math.random() * 1e9)) >>> 0, state.squad.length ? state.squad : null, prog.perks);
  lastCombo = 1;
  phase = "play"; acc = 0; shake = 0; show("play"); closeSheet("over"); closeSheet("paused");
  hintT = state.played < 3 ? 4.5 : 1.8; $("hint").style.opacity = 1;
}
$("goRun").onclick = startRun;
$("again").onclick = startRun;
$("toHome").onclick = () => { closeSheet("over"); show("home"); phase = "idle"; renderHome(); loadBoard($("homeBoard")); };
$("pauseBtn").onclick = () => { if (phase === "play") { phase = "paused"; openSheet("paused"); } };
$("resume").onclick = () => { closeSheet("paused"); phase = "play"; last = performance.now(); };
$("quit").onclick = () => { closeSheet("paused"); run.over = true; run.cause = null; phase = "play"; endRun(); };
document.addEventListener("visibilitychange", () => { if (document.hidden && phase === "play") { phase = "paused"; openSheet("paused"); } });

function act(a) {
  if (phase !== "play" || !run || run.over) return;
  Runner.input(run, a);
  const pad = { left: "pL", right: "pR", flick: "pF" }[a];
  const el = $(pad); el.classList.add("hit"); setTimeout(() => el.classList.remove("hit"), 110);
}
$("play").addEventListener("pointerdown", (e) => {
  if (e.target.closest(".pause")) return;
  e.preventDefault(); audio();
  const x = e.clientX / window.innerWidth;
  act(x < 0.34 ? "left" : x > 0.66 ? "right" : "flick");
}, { passive: false });
window.addEventListener("keydown", (e) => {
  if (phase !== "play") { if ((e.key === "Enter" || e.key === " ") && $("over").classList.contains("on")) startRun(); return; }
  const k = { ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right", ArrowUp: "flick", " ": "flick", w: "flick" }[e.key];
  if (k) { e.preventDefault(); act(k); }
});
["touchmove", "gesturestart", "dblclick"].forEach((t) => $("play").addEventListener(t, (e) => e.preventDefault(), { passive: false }));

function toast(text, sub, secs = 1) { $("toast").innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ""}`; $("toast").classList.add("on"); toastT = secs; }
const NUT = ["NUTMEG!", "RAINBOW FLICK!", "SKINNED HIM!", "WAKA PASS!", "OLÉ!"];
const POWER = { pads: ["SHIN PADS!", "One hit won't stop you"], water: ["PURE WATER!", "Fresh legs: smash through"], crowd: ["CROWD x2!", "Double points"] };
function handle(ev) {
  for (const e of ev) {
    if (e.type === "lane") sfx.lane();
    else if (e.type === "flick") { sfx.flick(); buzz(10); }
    else if (e.type === "beat") { sfx.beat(); buzz(20); toast(e.perfect ? "PERFECT " + NUT[run.stats.nutmegs % NUT.length] : NUT[run.stats.nutmegs % NUT.length], `${e.name}`); }
    else if (e.type === "clear") { sfx.clear(); if (e.perfect) toast("PERFECT", "", 0.6); }
    else if (e.type === "near") { sfx.close(); toast("CLOSE ONE!", "", 0.6); }
    else if (e.type === "close") { sfx.close(); }
    else if (e.type === "coin") { tone("square", 1320, 1760, 0.06, 0.05); }
    else if (e.type === "power") { sfx.beat(); buzz(15); const pw = POWER[e.kind]; if (pw) toast(pw[0], pw[1], 1.1); }
    else if (e.type === "comboUp") { tone("triangle", 600 + e.combo * 120, 900 + e.combo * 140, 0.18, 0.2); $("combo").classList.add("hot"); setTimeout(() => $("combo").classList.remove("hot"), 250); toast(`COMBO x${e.combo}`, "", 0.8); }
    else if (e.type === "comboDown") { tone("sine", 400, 250, 0.15, 0.15); }
    else if (e.type === "goalAhead") { sfx.horn(); toast("GOAL CHANCE!", `Keeper: ${e.name}. Pick a lane, tap the middle to shoot`, 2.2); }
    else if (e.type === "shoot") { sfx.flick(); buzz(15); }
    else if (e.type === "goal") { sfx.beat(); sfx.beat(); buzz(60); toast("GOAAAL!", `Past ${e.name}`, 1.4); }
    else if (e.type === "saved") { sfx.crash(); toast("SAVED!", `${e.name} read it`, 1.2); }
    else if (e.type === "noShot") toast("NO SHOT?", "Shoot when the goal is close", 1);
    else if (e.type === "shieldBreak") { sfx.crash(); buzz(40); shake = 8; toast("PADS SAVED YOU", "", 1); }
    else if (e.type === "smash") { sfx.slap ? sfx.slap() : sfx.crash(); toast("SMASH!", "", 0.5); }
    else if (e.type === "crash") { sfx.crash(); buzz(60); shake = 14; setTimeout(endRun, 650); }
  }
  ev.length = 0;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (phase === "idle" || !run) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  if (phase === "play" && !run.over) { acc += dt; while (acc >= 1 / 120) { Runner.step(run, 1 / 120); acc -= 1 / 120; } }
  handle(run.events);
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $("toast").classList.remove("on"); }
  if (hintT > 0) { hintT -= dt; if (hintT <= 0) $("hint").style.opacity = 0; }
  shake = Math.max(0, shake - dt * 40);
  // learning aid for the first runs: light up FLICK when it's the right moment
  if (state.played < 5 && !run.over) {
    const due = run.obs.some((o) => !o.passed && (o.kind === "gutter" || o.kind === "defender") && Math.abs(o.x - run.x) < 0.6 && o.z / run.speed > 0.1 && o.z / run.speed < 0.38);
    $("pF").classList.toggle("due", due && run.air <= 0);
  } else $("pF").classList.remove("due");
  $("hudScore").textContent = Math.floor(run.score);
  if (run.combo !== lastCombo || Math.random() < 0.2) {
    lastCombo = run.combo;
    $("comboX").textContent = "x" + run.combo * (run.crowd > 0 ? 2 : 1);
    $("comboPips").innerHTML = run.combo >= 5 ? "" : [0, 1, 2].map((i) => `<i class="${i < Math.floor(run.comboPts) ? "on" : ""}"></i>`).join("");
  }
  $("coinN").textContent = run.coins;
  const pw = []; if (run.shield) pw.push("🛡"); if (run.water > 0) pw.push(`💧 ${run.water.toFixed(1)}`); if (run.crowd > 0) pw.push(`📣 x2 ${Math.ceil(run.crowd)}`);
  const pwh = pw.map((x) => `<span>${x}</span>`).join(""); if ($("pwBar").innerHTML !== pwh) $("pwBar").innerHTML = pwh;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#1d2433"; ctx.fillRect(0, 0, cv.width, cv.height);
  const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (offX + sx), dpr * sy);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 400, worldH); ctx.clip();
  view.draw(ctx, run, now / 1000, { kit: kitColor(), num: state.record ? String(Math.min(99, state.record.real_goals || 10)) : "10" });
  ctx.restore();
}

const CAUSE = { okada: "Okada knock you!", keke: "Keke block you!", gutter: "You enter gutter!", stall: "You crash into mama's stall!" };
async function endRun() {
  if (phase === "over") return;
  phase = "over";
  const s = run, score = Math.floor(s.score), st = Object.assign({}, s.stats, { dist: Math.floor(s.dist) });
  state.played++; store.set("played", state.played);
  const old = state.bestRun;
  if (score > state.bestRun) { state.bestRun = score; store.set("bestRun", score); }
  // coins, xp, missions
  const before = levelOf(prog.xp).level;
  prog.coins += s.coins;
  prog.xp += Math.floor(s.dist / 40) + st.nutmegs * 3 + st.goals * 10;
  const lines = [];
  prog.missions = prog.missions.map((m) => {
    const v = st[m.k] || 0;
    if (v >= m.n) { prog.coins += m.reward; prog.xp += m.xp; prog.done++; lines.push(`<div class="mis done"><span class="tick">✓</span><span class="grow">${esc(misText(m))}</span><span class="rw">+₦${m.reward}</span></div>`); return null; }
    lines.push(`<div class="mis"><span class="tick"></span><span class="grow">${esc(misText(m))}<div class="pr">${Math.min(v, m.n)} / ${m.n}</div></span><span class="rw">+₦${m.reward}</span></div>`);
    return m;
  }).filter(Boolean);
  fillMissions();
  const after = levelOf(prog.xp).level;
  saveProg();
  $("overMissions").innerHTML = (after > before ? `<div class="kicker" style="color:var(--green-d);margin-top:8px">Level up! You're level ${after}</div>` : "") + lines.join("");
  $("cause").textContent = s.cause ? (s.cause.kind === "defender" ? `${s.cause.name} tackled you!` : s.cause.kind === "blocker" ? `Big ${s.cause.name} stopped you!` : CAUSE[s.cause.kind]) : "Run ended";
  $("overScore").textContent = score;
  $("overSub").textContent = score > old && old > 0 ? "New best!" : `points · ${st.dist} m`;
  $("stBest").textContent = state.bestRun; $("stBeat").textContent = st.nutmegs; $("stRank").textContent = "–";
  $("stGoals").textContent = st.goals; $("stCombo").textContent = "x" + st.maxCombo; $("stCoins").textContent = "₦" + s.coins;
  $("stRankL").textContent = state.user && state.sessionId ? "Session rank" : "Sign in for rank";
  const sn = state.sessions.find((x) => x.id === state.sessionId);
  const link = location.origin + location.pathname + (state.sessionId ? `?s=${state.sessionId}` : "");
  const msg = `I scored ${score} in Street Ball: ${st.nutmegs} nutmegs, ${st.goals} goals${sn ? ` (${sn.name})` : ""}. Beat me: ${link}`;
  $("share").href = "https://wa.me/?text=" + encodeURIComponent(msg);
  $("overBoard").innerHTML = "";
  openSheet("over");
  if (supa && state.user) {
    try {
      const { data } = await supa.rpc("sb_submit", { _s: state.sessionId, _mode: "dribble", _score: score, _duration: Math.round(s.t * 10) / 10, _meta: st });
      if (data && data[0] && state.sessionId) $("stRank").textContent = "#" + data[0].rank_in_session;
      if (state.sessionId) await loadBoard($("overBoard"));
    } catch (_) {}
  }
}

// ---------- boot ----------
resize(); renderHome(); loadUser();
requestAnimationFrame((n) => { last = n; requestAnimationFrame(frame); });
window.__sb = { get run() { return run; }, get phase() { return phase; }, startRun, act, state };


// ================= 3-a-side =================
const cv2 = $("cv2"), ctx2 = cv2.getContext("2d");
const mview = createMatchView(Match);
let mt = null, mphase = "idle", macc = 0, mlast = 0, toast2T = 0, hint2T = 0, lineup = null;
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };

function resize2() {
  const w = window.innerWidth, h = window.innerHeight;
  cv2.width = Math.round(w * dpr); cv2.height = Math.round(h * dpr);
  const colW = Math.min(w, h * 0.62);
  m2.scale = colW / 400; m2.offX = (w - colW) / 2; m2.worldH = h / m2.scale;
  mview.setSize(m2.worldH);
}
const m2 = { scale: 1, offX: 0, worldH: 760 };
window.addEventListener("resize", () => { if (mphase !== "idle") resize2(); });

const DEFAULT_PEOPLE = Runner.DEFAULT_SQUAD;
function pickTeams() {
  const all = (state.squad.length >= 5 ? state.squad : DEFAULT_PEOPLE).slice().sort(() => Math.random() - 0.5);
  const pool = all.slice(0, 5), keepers = all.slice(5, 7);
  const me = { name: state.name || "You", rating: state.myRating || 68 };
  let best = null;
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
    const mates = [pool[i], pool[j]], opp = pool.filter((_, k) => k !== i && k !== j);
    const diff = Math.abs(me.rating + mates[0].rating + mates[1].rating - opp.reduce((a, b) => a + b.rating, 0)) + Math.random() * 6;
    if (!best || diff < best.diff) best = { mates, opp, diff };
  }
  return { home: [me, ...best.mates], away: best.opp, hk: keepers[0] || { name: "Keeper", rating: 66 }, ak: keepers[1] || null };
}
function startMatchFlow() {
  audio(); resize(); resize2();
  lineup = pickTeams();
  const li = (m) => `<div class="brow"><span class="nm">${esc(m.name)}</span><b>${m.rating}</b></div>`;
  $("luHome").innerHTML = lineup.home.map((m, i) => i === 0 ? `<div class="brow me"><span class="nm">You</span><b>${m.rating}</b></div>` : li(m)).join("");
  $("luAway").innerHTML = lineup.away.map(li).join("");
  const lv = prog.mlevel || 1;
  $("luLevel").textContent = `3-a-side · Level ${lv} of 10 · 2 minutes`;
  openSheet("lineup");
}
$("goMatch").onclick = startMatchFlow;
$("kickoff").onclick = () => {
  closeSheet("lineup"); closeSheet("ft");
  mt = Match.create((Date.now() ^ (Math.random() * 1e9)) >>> 0, lineup.home, lineup.away, { level: prog.mlevel || 1, homeKeeper: lineup.hk, awayKeeper: lineup.ak ? { name: lineup.ak.name, rating: Math.max(lineup.ak.rating, 66 + (prog.mlevel || 1) * 2.5) } : null });
  $("oppName").textContent = (lineup.away[0].name || "THEM").toUpperCase();
  $("kitDot").style.background = kitColor();
  show("match"); mphase = "play"; macc = 0; mlast = performance.now();
  hint2T = state.played < 6 ? 4 : 0; $("hint2").style.opacity = hint2T ? 1 : 0;
};
$("rematch").onclick = startMatchFlow;
$("toHome2").onclick = () => { closeSheet("ft"); show("home"); mphase = "idle"; renderHome(); };
$("pauseBtn2").onclick = () => { if (mphase === "play") { mphase = "paused"; openSheet("paused"); } };
const _resume = $("resume").onclick, _quit = $("quit").onclick;
$("resume").onclick = () => { if (mphase === "paused") { closeSheet("paused"); mphase = "play"; mlast = performance.now(); } else _resume(); };
$("quit").onclick = () => { if (mphase === "paused") { closeSheet("paused"); mphase = "idle"; show("home"); renderHome(); } else _quit(); };
document.addEventListener("visibilitychange", () => { if (document.hidden && mphase === "play") { mphase = "paused"; openSheet("paused"); } });

// joystick: any touch on the left half; buttons on the right
const stickEl = $("stick"), knob = $("knob");
function setKnob(dx, dy) { knob.style.transform = `translate(${dx}px, ${dy}px)`; }
$("match").addEventListener("pointerdown", (e) => {
  if (e.target.closest(".mb") || e.target.closest(".pause")) return;
  if (e.clientX > window.innerWidth * 0.55) return;
  e.preventDefault(); audio();
  joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = joy.y = 0;
  const r = stickEl.getBoundingClientRect();
  stickEl.style.left = `${e.clientX - r.width / 2}px`; stickEl.style.top = `${e.clientY - r.height / 2}px`; stickEl.style.bottom = "auto";
}, { passive: false });
window.addEventListener("pointermove", (e) => {
  if (e.pointerId !== joy.id) return;
  let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const d = Math.hypot(dx, dy), R = 48;
  if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
  joy.x = dx / R; joy.y = dy / R; setKnob(dx, dy);
});
const endJoy = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; setKnob(0, 0); stickEl.style.left = ""; stickEl.style.top = ""; stickEl.style.bottom = ""; };
window.addEventListener("pointerup", endJoy); window.addEventListener("pointercancel", endJoy);
const press = (a) => (e) => { e.preventDefault(); audio(); if (mt && mphase === "play") mt.input.a = a; };
$("bPrim").addEventListener("pointerdown", press("primary"));
$("bShoot").addEventListener("pointerdown", (e) => {
  e.preventDefault(); audio(); if (!mt || mphase !== "play") return;
  const me = mt.players.find((p) => p.ctrl);
  if (me && mt.ball.owner === me) { mt.input.a = "shootStart"; mt.input.shootDown = true; }
  else mt.input.a = "switch";
});
const upShoot = () => { if (mt) mt.input.shootDown = false; };
$("bShoot").addEventListener("pointerup", upShoot); $("bShoot").addEventListener("pointercancel", upShoot); $("bShoot").addEventListener("pointerleave", upShoot);
["touchmove", "gesturestart", "dblclick"].forEach((t) => $("match").addEventListener(t, (e) => e.preventDefault(), { passive: false }));
const keys = new Set();
window.addEventListener("keydown", (e) => {
  if (mphase !== "play") return;
  keys.add(e.key.toLowerCase());
  if (e.key === "j" || e.key === " ") { e.preventDefault(); mt.input.a = "primary"; }
  if (e.key === "k") { const me = mt.players.find((p) => p.ctrl); if (me && mt.ball.owner === me) { mt.input.a = "shootStart"; mt.input.shootDown = true; } else mt.input.a = "switch"; }
});
window.addEventListener("keyup", (e) => { keys.delete(e.key.toLowerCase()); if (e.key === "k" && mt) mt.input.shootDown = false; });

function toast2(text, sub, secs = 1.2) { $("toast2").innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ""}`; $("toast2").classList.add("on"); toast2T = secs; }
function handle2(ev) {
  for (const e of ev) {
    if (e.type === "pass") sfx.lane();
    else if (e.type === "shot") { sfx.flick(); buzz(12); }
    else if (e.type === "tackle") { sfx.clear(); if (e.user) toast2("WON IT!", `off ${e.victim}`, 0.9); else if (e.victimUser) toast2("ROBBED", `by ${e.name}`, 0.9); }
    else if (e.type === "missTackle" && e.user) toast2("MISSED", `${e.victim} skinned you`, 0.8);
    else if (e.type === "intercept" && e.user) toast2("INTERCEPTED!", "", 0.7);
    else if (e.type === "wall") sfx.close();
    else if (e.type === "save") { sfx.slapish ? 0 : tone("sine", 260, 120, 0.12, 0.5); toast2(e.team === 0 ? "GREAT SAVE" : "SAVED!", `${e.name}${e.held ? " holds it" : " parries"}`, 0.9); }
    else if (e.type === "switch") tone("triangle", 700, 900, 0.06, 0.1);
    else if (e.type === "goal") {
      if (e.team === 0) { sfx.beat(); buzz(40); toast2(e.user ? "YOU SCORE!" : "GOAL!", e.own ? "Own goal" : `${e.user ? "You" : e.scorer}${e.assist ? ` · assist ${e.assist === (state.name || "You") ? "you" : e.assist}` : ""}`, 1.5); }
      else { sfx.crash(); toast2("CONCEDED", e.own ? "Own goal" : e.scorer, 1.3); }
    }
    else if (e.type === "fulltime") setTimeout(endMatch, 600);
  }
  ev.length = 0;
}

function mframe(now) {
  requestAnimationFrame(mframe);
  if (mphase === "idle" || !mt) return;
  const dt = Math.min(0.05, (now - mlast) / 1000 || 0); mlast = now;
  // keyboard → stick
  if (joy.id == null) {
    const kx = (keys.has("arrowright") || keys.has("d") ? 1 : 0) - (keys.has("arrowleft") || keys.has("a") ? 1 : 0);
    const ky = (keys.has("arrowdown") || keys.has("s") ? 1 : 0) - (keys.has("arrowup") || keys.has("w") ? 1 : 0);
    const l = Math.hypot(kx, ky) || 1; mt.input.jx = kx / l; mt.input.jy = ky / l;
  } else { mt.input.jx = joy.x; mt.input.jy = joy.y; }
  if (mphase === "play") { macc += dt; while (macc >= 1 / 60) { Match.step(mt, 1 / 60); macc -= 1 / 60; } }
  handle2(mt.events);
  if (toast2T > 0) { toast2T -= dt; if (toast2T <= 0) $("toast2").classList.remove("on"); }
  if (hint2T > 0) { hint2T -= dt; if (hint2T <= 0) $("hint2").style.opacity = 0; }
  const me = mt.players.find((p) => p.ctrl) || mt.players[0], hasBall = mt.ball.owner === me;
  const pb = $("bPrim"); pb.textContent = hasBall ? "PASS" : "TACKLE"; pb.classList.toggle("tackle", !hasBall);
  const sb = $("bShoot"); sb.textContent = hasBall ? (mt.charge != null ? "RELEASE" : "SHOOT") : "SWITCH"; sb.classList.toggle("sw", !hasBall);
  $("sc0").textContent = mt.score[0]; $("sc1").textContent = mt.score[1];
  const c = Math.ceil(mt.clock); $("clock").textContent = `${Math.floor(c / 60)}:${String(c % 60).padStart(2, "0")}`;
  ctx2.setTransform(1, 0, 0, 1, 0, 0); ctx2.fillStyle = "#1b2a22"; ctx2.fillRect(0, 0, cv2.width, cv2.height);
  ctx2.setTransform(dpr * m2.scale, 0, 0, dpr * m2.scale, dpr * m2.offX, 0);
  mview.draw(ctx2, mt, now / 1000, { kit: kitColor(), passTarget: hasBall ? Match.userPassTarget(mt, me) : null });
}
requestAnimationFrame((n) => { mlast = n; requestAnimationFrame(mframe); });

async function endMatch() {
  if (mphase !== "play" && mphase !== "paused") return;
  mphase = "over";
  const [a, b] = mt.score, res = a > b ? "WIN" : a === b ? "DRAW" : "LOSS", pts = a > b ? 3 : a === b ? 1 : 0;
  const lvBefore = prog.mlevel || 1;
  prog.mlevel = Math.max(1, Math.min(10, lvBefore + (res === "WIN" ? 1 : res === "LOSS" ? -1 : 0)));
  prog.coins += res === "WIN" ? 15 + lvBefore * 5 : res === "DRAW" ? 8 : 3;
  prog.xp += 20 + mt.userGoals * 10 + (res === "WIN" ? 30 : 0);
  saveProg();
  state.played++; store.set("played", state.played);
  $("ftRes").textContent = res === "WIN" ? "You won!" : res === "DRAW" ? "Draw" : "You lost";
  $("ftRes").style.color = res === "WIN" ? "var(--green-d)" : res === "DRAW" ? "var(--ink)" : "var(--red)";
  $("ftScore").textContent = `${a}–${b}`;
  $("ftSub").textContent = prog.mlevel > lvBefore ? `Up to level ${prog.mlevel}` : prog.mlevel < lvBefore ? `Down to level ${prog.mlevel}` : `Level ${prog.mlevel}`;
  $("ftG").textContent = mt.userGoals; $("ftA").textContent = mt.userAssists; $("ftPts").textContent = state.user && state.sessionId ? "…" : `+${pts}`;
  $("ftPtsL").textContent = state.user && state.sessionId ? "League pts (week)" : "Points";
  const sn = state.sessions.find((x) => x.id === state.sessionId);
  const link = location.origin + location.pathname + (state.sessionId ? `?s=${state.sessionId}` : "");
  $("share2").href = "https://wa.me/?text=" + encodeURIComponent(`${res === "WIN" ? "Won" : res === "DRAW" ? "Drew" : "Lost"} ${a}-${b} in Street Ball 3-a-side${mt.userGoals ? ` and scored ${mt.userGoals}` : ""}${sn ? ` (${sn.name})` : ""}. Play me: ${link}`);
  $("ftBoard").innerHTML = "";
  openSheet("ft");
  if (supa && state.user) {
    try {
      const { data } = await supa.rpc("sb_submit", { _s: state.sessionId, _mode: "match", _score: pts, _duration: Math.round(Match.P.DUR), _meta: { gf: a, ga: b, gd: a - b, goals: mt.userGoals, assists: mt.userAssists } });
      if (data && data[0]) $("ftPts").textContent = data[0].best;
      if (state.sessionId) await loadBoard($("ftBoard"), "match");
    } catch (_) {}
  }
}
window.__mt = { get m() { return mt; }, get phase() { return mphase; }, joy };
