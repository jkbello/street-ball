import { createClient } from "@supabase/supabase-js";
import { P, ctrlP, create, ABIL, abilitiesOf, TRAIT_AT, SIDE } from "./engine5.js";
import { startMini, MINIS } from "./minis.js";
import { draftPool, startNight, record, simulate, yourTeamOn, NIGHT_MATCHES, TEAM_COLORS } from "./night.js";
// The match itself (Phaser and the pitch) is a separate file, fetched in the background
// once the home screen is up, so the first load on a slow connection stays small.
/* global GAME_V */
let matchLib = null;
function loadMatch() {
  if (window.SGMatch) return Promise.resolve(window.SGMatch);
  if (matchLib) return matchLib;
  matchLib = new Promise((res, rej) => {
    const sc = document.createElement("script");
    sc.src = `game.js?v=${GAME_V}`; sc.async = true;
    sc.onload = () => (window.SGMatch ? res(window.SGMatch) : rej(new Error("no match")));
    sc.onerror = () => { matchLib = null; sc.remove(); rej(new Error("load")); };
    document.head.appendChild(sc);
  });
  return matchLib;
}
/** Joystick and keys are read on the screen; the engine wants them on its own axes. */
const toEngine = (sx, sy) => ({ jx: sy, jy: -sx });

const SUPABASE_URL = "https://jstpnamvgeeacxncyuic.supabase.co";
const SUPABASE_KEY = "sb_publishable_JRMG_gg0CsudrGN5WIJjiQ_gMHjm8Ba";
const $ = (id) => document.getElementById(id);
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const first = (n) => String(n || "Player").split(" ")[0].slice(0, 12);

const store = {
  get(k, d) { try { const v = localStorage.getItem("sg:" + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem("sg:" + k, JSON.stringify(v)); } catch (_) {} },
};
let ownClient = null;
try { ownClient = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: "pkce" } }); } catch (_) { ownClient = null; }

// Opened from Sessions Pro: it passes its current access token in the #fragment so the player
// is already signed in. We take it out of the address bar at once and keep it for this tab only.
// The token lasts about an hour; opening Games from Sessions Pro again brings a fresh one.
function jwtClaims(t) {
  try { return JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch (_) { return null; }
}
function readHandoff() {
  let t = null;
  const m = /[#&]sp=([^&]+)/.exec(location.hash);
  if (m) {
    t = decodeURIComponent(m[1]);
    try { history.replaceState(null, "", location.pathname + location.search); } catch (_) {}
    try { sessionStorage.setItem("sg:sp", t); } catch (_) {}
  } else {
    try { t = sessionStorage.getItem("sg:sp"); } catch (_) {}
  }
  const c = t && jwtClaims(t);
  if (!c || !c.sub || !c.exp || c.exp * 1000 < Date.now() + 60000 || c.is_anonymous) {
    try { sessionStorage.removeItem("sg:sp"); } catch (_) {}
    return null;
  }
  return { token: t, userId: c.sub, exp: c.exp * 1000 };
}
let handoff = readHandoff();
let handoffClient = null;
if (handoff) {
  try {
    handoffClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "sg-handoff" },
      global: { headers: { Authorization: `Bearer ${handoff.token}` } },
    });
  } catch (_) { handoff = null; }
}
const handoffLive = () => handoff && handoff.exp > Date.now() + 30000;
/** The client for data calls: the hand-off from Sessions Pro while it lasts, otherwise the game's own sign-in. */
const db = () => (handoffLive() ? handoffClient : ownClient);
const supa = ownClient;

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
  ready() { tone("triangle", 520, 780, 0.12, 0.22); tone("triangle", 780, 1170, 0.16, 0.22, 0.1); },
  super(key) {
    const f = { pace: 330, shooting: 110, passing: 440, defence: 160, stamina: 260 }[key] || 300;
    tone("sawtooth", f, f * 4, 0.45, 0.2); tone("sine", f / 2, f / 4, 0.6, 0.5); noise(0.9, 0.3, 600, 0.6, 0.05, 3000); noise(1.6, 0.22, 1100, 0.5, 0.35, 1700);
  },
  ooh() { noise(1.1, 0.16, 700, 0.6, 0, 1300); },
  thunder() { tone("sine", 90, 30, 0.35, 1); noise(0.3, 0.5, 900, 0.6, 0, 300); },
};
// A crowd that hums along all match and roars when it matters.
let crowd = null;
function crowdOn() {
  if (!ac || crowd) return;
  if (!noiseBuf) noise(0.01, 0.0001, 500);
  const src = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
  src.buffer = noiseBuf; src.loop = true; fl.type = "bandpass"; fl.frequency.value = 520; fl.Q.value = 0.5;
  g.gain.value = 0.05; lfo.frequency.value = 0.17; lg.gain.value = 0.02; lfo.connect(lg); lg.connect(g.gain);
  src.connect(fl); fl.connect(g); g.connect(master); src.start(); lfo.start();
  crowd = { src, lfo, g };
}
function crowdOff() { if (!crowd) return; try { crowd.src.stop(); crowd.lfo.stop(); } catch (_) {} crowd = null; }
const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };

// ── data ──
async function loadUser() {
  if (!db()) return renderHome();
  if (handoffLive()) state.user = { id: handoff.userId, viaApp: true };
  else {
    const { data } = await supa.auth.getSession();
    state.user = data.session ? data.session.user : null;
  }
  if (!state.user) { state.sessions = []; return renderHome(); }
  const sess = await db().rpc("sb_my_sessions");
  state.sessions = sess.data || [];
  if (!state.sessions.find((s) => s.id === state.sessionId)) state.sessionId = state.sessions[0] ? state.sessions[0].id : null;
  store.set("session", state.sessionId);
  await loadRoster();
  renderHome();
}
async function loadRoster() {
  state.roster = [];
  if (!db() || !state.user || !state.sessionId) return;
  const { data } = await db().rpc("sb_session_cards", { _s: state.sessionId });
  state.roster = (data || []).map((r) => ({ id: r.user_id, name: first(r.name), is_me: r.is_me, card: r.card || { overall: 60 } }));
  loadBoard($("homeBoard"));
  loadChallenges();
}
async function loadBoard(el) {
  if (!db() || !state.user || !state.sessionId) { el.innerHTML = ""; return; }
  const { data, error } = await db().rpc("sb_board", { _s: state.sessionId, _mode: "match", _period: "week" });
  if (error) { el.innerHTML = `<p class="small">Leaderboard unavailable right now.</p>`; return; }
  const rows = data || [];
  el.innerHTML = rows.length
    ? rows.slice(0, 8).map((r, i) => `<div class="brow ${r.is_me ? "me" : ""}"><span class="rk">${i + 1}</span><span class="grow">${esc(r.name)}${r.crown ? " ♛" : ""}</span><b>${r.score} pts</b></div>`).join("")
    : `<p class="small">Nobody from this session has played this week. Be the first.</p>`;
}

// ── challenges: play a session-mate's team; they see the result next time they open Games ──
async function loadChallenges() {
  const card = $("chalCard");
  if (!db() || !state.user || !state.sessionId || state.roster.length < 2) { card.style.display = "none"; return; }
  card.style.display = "block";
  const { data } = await db().rpc("sb_my_challenges", { _s: state.sessionId });
  const list = data || [];
  const mates = state.roster.filter((r) => !r.is_me);
  const rows = list.slice(0, 6).map((c) => {
    const mine = c.incoming ? c.ga : c.gf, theirs = c.incoming ? c.gf : c.ga;
    const who = esc(first(c.incoming ? c.from_name : c.to_name));
    const res = mine > theirs ? "won" : mine < theirs ? "lost" : "drew";
    const txt = c.incoming ? `${who} played your team. You ${res} ${mine}-${theirs}` : `You played ${who}'s team. You ${res} ${mine}-${theirs}`;
    const btn = c.incoming && mine <= theirs ? `<button class="btn lime" data-rev="${c.id}" data-to="${c.from_id}">Revenge</button>` : "";
    return `<div class="chal ${c.incoming && !c.seen ? "new" : ""}"><div class="grow" style="font-weight:800;font-size:14px">${txt}</div>${btn}</div>`;
  }).join("");
  $("chals").innerHTML = `${rows || `<p class="small">Pick a session-mate and play their team. They'll see the result here next time they open Games.</p>`}
    <div class="eyebrow" style="margin-top:12px">Challenge a session-mate</div>
    <div class="chips" style="margin-top:8px">${mates.slice(0, 24).map((m) => `<button class="chip" data-ch="${m.id}">${esc(first(m.name))} · ${m.card?.overall ?? 60}</button>`).join("")}</div>`;
  $("chals").querySelectorAll("[data-ch]").forEach((b) => (b.onclick = () => startChallenge(b.dataset.ch, null)));
  $("chals").querySelectorAll("[data-rev]").forEach((b) => (b.onclick = () => startChallenge(b.dataset.to, b.dataset.rev)));
  for (const c of list) if (c.incoming && !c.seen) db().rpc("sb_challenge_seen", { _id: c.id }).then(() => {}, () => {});
}
function startChallenge(toId, replyId) {
  audio();
  if (!prog.name) return openCreate();
  const roster = state.roster.map((r) => (r.is_me ? { ...r, name: prog.name || r.name } : r));
  const mate = roster.find((r) => r.id === toId); if (!mate) return;
  const { me, pool } = draftPool(roster, (Date.now() & 0xffff) || 7);
  const meP = me || { id: "me", name: prog.name, is_me: true, card: myCard(), ovr: myCard().overall };
  const mateP = pool.find((p) => p.id === toId) || { ...mate, ovr: mate.card?.overall ?? 60 };
  // You and your session-mate captain the two teams and pick in turn from everyone else.
  const rest = pool.filter((p) => p !== mateP).sort((x, y) => (y.ovr + Math.random() * 6) - (x.ovr + Math.random() * 6));
  const A = [meP], B = [mateP];
  for (const p of rest) { if (A.length >= SIDE && B.length >= SIDE) break; (A.length <= B.length ? A : B).push(p); }
  const ovr = (t) => Math.round(t.reduce((s2, p) => s2 + (p.ovr ?? 60), 0) / t.length);
  const away = KITS.find((k) => k !== prog.kit);
  state.teams = [{ id: 0, label: "YOU", color: prog.kit, players: A, ovr: ovr(A) }, { id: 1, label: first(mate.name).toUpperCase().slice(0, 8), color: away, players: B, ovr: ovr(B) }];
  state.challenge = { to: toId, name: first(mate.name), reply: replyId };
  state.night = startNight(state.teams);
  goFull();
  turnPrompt(playMatch);
}
function challengeDone(gf, ga, xp) {
  const c = state.challenge; state.challenge = null;
  addXp(xp);
  const res = gf > ga ? `You beat ${c.name}'s team ${gf}-${ga}` : gf < ga ? `${c.name}'s team beat you ${ga}-${gf}` : `${gf}-${ga} with ${c.name}'s team`;
  $("cdTitle").textContent = res;
  $("cdEye").textContent = `Challenge · +${xp} XP`;
  $("cdSub").textContent = `${c.name} will see it next time they open Sessions Games. Tell them now so they can take their revenge.`;
  const text = gf > ga ? `I just beat your team ${gf}-${ga} on Sessions Games 😂 Revenge? https://games.sessionspro.app/` : gf < ga ? `Your team beat me ${ga}-${gf} on Sessions Games. Rematch is coming. https://games.sessionspro.app/` : `${gf}-${ga} against your team on Sessions Games. Beat that: https://games.sessionspro.app/`;
  $("cdShare").onclick = () => { location.href = `https://wa.me/?text=${encodeURIComponent(text)}`; };
  leaveFull(); show("home"); renderHome(); openSheet("chalDone");
  db() && db().rpc("sb_challenge_post", { _s: state.sessionId, _to: c.to, _gf: gf, _ga: ga, _reply: c.reply || null }).then(() => loadChallenges(), () => {});
}
$("cdHome").onclick = () => closeSheet("chalDone");

// ── your player (kept on this phone; no account needed) ──
const KITS = ["#c8ff2e", "#36e3ff", "#ff5470", "#ffcc33", "#b46bff", "#ff8a3d", "#ffffff"];
const SKILLS = [["pace", "Pace", "Faster on and off the ball"], ["shooting", "Shooting", "Harder, more accurate shots"], ["passing", "Passing", "Passes land on the boot"], ["defence", "Defence", "Win more tackles; better in goal"], ["stamina", "Stamina", "Sprint for longer"]];
const SKILL_CAP = 90;
const prog = Object.assign({ name: "", kit: KITS[0], xp: 0, points: 0, skills: { pace: 60, shooting: 60, passing: 60, defence: 60, stamina: 60 }, nights: 0, wins: 0, goals: 0, bestStreak: 0 }, store.get("prog", {}));
const saveProg = () => store.set("prog", prog);
const needFor = (lvl) => 100 + 30 * (lvl - 1);
function levelOf(xp) { let l = 1, x = xp; while (x >= needFor(l)) { x -= needFor(l); l++; } return { level: l, into: x, need: needFor(l) }; }
const overallOf = (c) => Math.max(45, Math.min(95, Math.round(0.25 * c.shooting + 0.2 * c.passing + 0.15 * c.pace + 0.15 * c.defence + 0.15 * c.stamina + 0.1 * (c.form ?? 60))));
/** The card you play with: your real Sessions Pro card when linked, otherwise the one you build here. */
function myCard() {
  const real = state.roster.find((r) => r.is_me);
  if (real) return { ...real.card, real: true };
  const c = { ...prog.skills, form: 60 };
  return { ...c, overall: overallOf(c) };
}

/** Without Sessions Pro: a street league of players around your level, so it keeps up as you improve. */
const STREET = ["Musa", "Chidi", "Seyi", "Ibrahim", "Tobi", "Emeka", "Yusuf", "Femi", "Sani", "Kunle", "Bayo", "Uche", "Dayo", "Ahmed", "Obi", "Tunde", "Bashir", "Kelechi", "Wale", "Nonso", "Jide", "Garba", "Nnamdi", "Lanre", "Aliyu", "Ifeanyi", "Shehu", "Rotimi"];
function streetRoster(seedN) {
  let a = seedN >>> 0; const r = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
  const me = myCard(), base = me.overall;
  const names = STREET.slice().sort(() => r() - 0.5).slice(0, 20); // three teams of seven
  const others = names.map((n, i) => {
    const o = Math.max(50, Math.min(92, Math.round(base - 7 + r() * 12)));
    const v = () => Math.max(45, Math.min(95, Math.round(o + (r() - 0.5) * 14)));
    return { id: `st-${i}`, name: n, card: { overall: o, pace: v(), shooting: v(), passing: v(), defence: v(), stamina: v(), form: 60 } };
  });
  return [{ id: "me", name: prog.name || "You", is_me: true, card: me }, ...others];
}

/** Little coloured tags for a card's traits, and the Super it carries. */
function abilHtml(c, withSuper = true) {
  const ab = abilitiesOf(c);
  const tags = ab.traits.map((k) => `<span class="trait" style="background:${ABIL[k].color}" title="${ABIL[k].tip}">${ABIL[k].trait.toUpperCase()}</span>`).join("");
  const sup = ABIL[ab.superKey];
  return `${tags}${ab.onFire ? `<span class="trait" style="background:#ff8a3d">ON FIRE</span>` : ""}${withSuper ? `<span class="small" style="margin-left:2px">Super: <b style="color:${sup.color}">${sup.super}</b></span>` : ""}`;
}
const abilDots = (c) => { const ab = abilitiesOf(c); return ab.traits.length ? `<i style="margin-left:auto;display:flex;gap:3px;flex:none">${ab.traits.map((k) => `<i title="${ABIL[k].trait}" style="width:9px;height:9px;border-radius:50%;background:${ABIL[k].color};box-shadow:0 0 6px ${ABIL[k].color}"></i>`).join("")}</i>` : ""; };
const tierOf = (o) => (o >= 85 ? ["#c8ff2e", "rgba(200,255,46,.45)", "Elite"] : o >= 75 ? ["#ffcc33", "rgba(255,204,51,.4)", "Gold"] : o >= 65 ? ["#b9d0ff", "rgba(185,208,255,.35)", "Silver"] : ["#ff9a52", "rgba(255,154,82,.35)", "Bronze"]);
function cardHtml(name, c, kit) {
  const [tc, glow, label] = tierOf(c.overall);
  const at = [["PAC", c.pace], ["SHO", c.shooting], ["PAS", c.passing], ["DEF", c.defence], ["STA", c.stamina], ["FRM", c.form ?? 60]];
  const init = (name || "?").slice(0, 1).toUpperCase();
  return `<div class="gcard" style="--tier:${tc};--glow:${glow}"><div class="in"><div class="ovr">${c.overall}</div><div class="pos">${label.toUpperCase()}</div>
    <div class="face" style="background:${kit}">${esc(init)}</div><div class="nm">${esc(name || "You")}</div>
    <dl>${at.map(([k, v]) => `<div><dt>${k}</dt><dd>${Math.round(v ?? 60)}</dd></div>`).join("")}</dl></div></div>`;
}

// ── home ──
function renderHome() {
  const L = levelOf(prog.xp), c = myCard();
  $("lvlTxt").textContent = `Lv ${L.level}`;
  $("hero").innerHTML = `${cardHtml(prog.name || "You", c, prog.kit)}
    <div class="grow" style="position:relative;z-index:1">
      <div class="eyebrow">${c.real ? "Your real card" : "Your card"}</div>
      <h2 style="font-size:28px;margin-top:4px">${prog.name ? esc(prog.name) : "New player"}</h2>
      <div class="small" style="margin-top:4px">Level ${L.level} · ${L.into}/${L.need} XP</div>
      <div class="xp"><b style="width:${Math.round((L.into / L.need) * 100)}%"></b></div>
      <div class="abil">${abilHtml(c)}</div>
      ${c.real ? `<div class="small" style="margin-top:8px">From your real football in Sessions Pro.</div>` : prog.points ? `<button class="btn lime" id="upgrade" style="height:44px;font-size:15px;margin-top:12px">Upgrade · ${prog.points} point${prog.points > 1 ? "s" : ""}</button>` : `<div class="small" style="margin-top:8px">Win matches to earn skill points.</div>`}
    </div>`;
  if ($("upgrade")) $("upgrade").onclick = () => openLevelUp();
  renderMissions();
  $("stN").textContent = prog.nights; $("stW").textContent = prog.wins; $("stG").textContent = prog.goals; $("stS").textContent = prog.bestStreak;

  const a = $("acct");
  if (!state.user) {
    a.innerHTML = `<div class="link"><div class="ic"><b></b></div><div class="grow"><div style="font-weight:900">Play with your real session</div>
      <div class="small">Use Sessions Pro? Link it to play with your real session-mates and their real cards, plus a weekly session leaderboard.</div></div></div>
      <button class="btn ghost" id="openSignin" style="margin-top:12px">Link Sessions Pro</button>`;
    $("openSignin").onclick = () => openSheet("signin");
    $("boardCard").style.display = "none";
    return;
  }
  const chips = state.sessions.map((x) => `<button class="chip ${x.id === state.sessionId ? "on" : ""}" data-s="${x.id}">${esc(x.name)}</button>`).join("");
  a.innerHTML = `<div class="row"><div class="eyebrow grow">Sessions Pro linked · playing with</div><button class="linkish" id="signOut" style="padding:0">Unlink</button></div>
    ${state.sessions.length ? `<div class="chips" style="margin-top:8px">${chips}</div>` : `<p class="small">You're not in a session on Sessions Pro yet, so you'll play the street league.</p>`}`;
  a.querySelectorAll("[data-s]").forEach((b) => (b.onclick = async () => { state.sessionId = b.dataset.s; store.set("session", state.sessionId); renderHome(); await loadRoster(); renderHome(); }));
  $("signOut").onclick = async () => {
    handoff = null; try { sessionStorage.removeItem("sg:sp"); } catch (_) {}
    if (supa) await supa.auth.signOut();
    state.user = null; state.sessions = []; state.roster = []; renderHome();
  };
  const sn = state.sessions.find((x) => x.id === state.sessionId);
  $("boardCard").style.display = sn ? "block" : "none";
  if (sn) $("boardTitle").textContent = sn.name;
}

// ── create your player, level up ──
let pickedKit = prog.kit;
function openCreate() {
  $("pName").value = prog.name || "";
  $("kits").innerHTML = KITS.map((k) => `<button class="kit ${k === pickedKit ? "on" : ""}" data-k="${k}" style="background:${k}" aria-label="Colour"></button>`).join("");
  $("kits").querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => { pickedKit = b.dataset.k; openCreate(); }));
  openSheet("create");
}
$("createGo").onclick = () => {
  const n = $("pName").value.trim().replace(/\s+/g, " ").slice(0, 14);
  if (!n) { $("cErr").textContent = "Give your player a name."; return; }
  prog.name = n; prog.kit = pickedKit; saveProg();
  closeSheet("create"); renderHome(); startNightFlow();
};
function openLevelUp(fresh) {
  const L = levelOf(prog.xp);
  $("luTitle").textContent = fresh ? `Level ${L.level}!` : "Skill points";
  $("luSub").textContent = `${prog.points} point${prog.points === 1 ? "" : "s"} to spend · each adds +2`;
  $("skills").innerHTML = SKILLS.map(([k, name, hint]) => {
    const v = prog.skills[k], A = ABIL[k], got = v >= TRAIT_AT;
    const tr = got ? `<span class="trait" style="background:${A.color}">${A.trait.toUpperCase()}</span>` : `<span class="small">${A.trait} at ${TRAIT_AT}</span>`;
    return `<button class="skill" data-k="${k}" ${v >= SKILL_CAP ? "disabled" : ""}><div class="grow"><div>${name} ${tr}</div><div class="small">${hint}. ${A.trait}: ${A.tip.toLowerCase()}. Super if it's your best stat: ${A.super}.</div></div><b>${v}</b></button>`;
  }).join("");
  $("skills").querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => {
    if (prog.points < 1) return;
    const k = b.dataset.k; prog.skills[k] = Math.min(SKILL_CAP, prog.skills[k] + 2); prog.points--; saveProg();
    tone("triangle", 660, 990, 0.12, 0.2);
    if (prog.points > 0) openLevelUp(false); else { closeSheet("levelup"); renderHome(); }
  }));
  openSheet("levelup");
}
$("luLater").onclick = () => { closeSheet("levelup"); renderHome(); };
function addXp(n) {
  const before = levelOf(prog.xp).level;
  prog.xp += n;
  const after = levelOf(prog.xp).level;
  if (after > before) prog.points += after - before;
  saveProg();
  return after - before;
}

// ── sign in ──
function openSheet(id) {
  if (id === "paused") gfxLabel(); $(id).classList.add("on"); }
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
if (supa) supa.auth.onAuthStateChange((ev) => { if (!handoffLive() && (ev === "SIGNED_IN" || ev === "SIGNED_OUT")) loadUser(); });

// ── screens ──
function show(id) { document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("on", s.id === id)); }

// ── a night ──
$("goFootball").onclick = () => { audio(); if (!prog.name) return openCreate(); startNightFlow(); };

// ── mini games: basketball, penalties, padel, badminton ──
// One rival each time: a real session-mate when you're linked, otherwise a street player near your level.
let miniView = null, miniKind = null, miniRival = null;
function pickRival() {
  const mates = state.user ? state.roster.filter((r) => !r.is_me) : [];
  if (mates.length) { const m = mates[Math.floor(Math.random() * mates.length)]; return { name: first(m.name), card: m.card || { overall: 60 } }; }
  const me = myCard(), o = Math.max(50, Math.min(92, Math.round(me.overall - 6 + Math.random() * 10)));
  const j = () => Math.max(45, Math.min(95, Math.round(o + (Math.random() - 0.5) * 16)));
  return { name: STREET[Math.floor(Math.random() * STREET.length)], card: { overall: o, pace: j(), shooting: j(), passing: j(), defence: j(), stamina: j() } };
}
function startMiniFlow(kind, rematch) {
  audio();
  if (!prog.name) return openCreate();
  miniKind = kind; if (!rematch || !miniRival) miniRival = pickRival();
  goFull();
  turnPrompt(() => {
    show("mini");
    miniView && miniView.destroy();
    miniView = startMini(kind, $("miniCv"), {
      me: { name: prog.name, card: myCard(), kit: prog.kit }, rival: miniRival, buzz,
      sfx: { hit: (p = 1) => sfx.kick(p), bounce: () => tone("sine", 320, 140, 0.08, 0.3), swish: () => noise(0.25, 0.25, 3000, 0.7), cheer: () => sfx.cheer(), groan: () => sfx.groan(), whistle: () => sfx.whistle(false) },
      onEnd: miniDone,
    });
  });
}
function miniDone(r) {
  miniView && miniView.destroy(); miniView = null;
  addXp(r.xp);
  if (r.won) bump("minis");
  const M = MINIS[miniKind];
  $("mdEye").textContent = `${M.name} · +${r.xp} XP`;
  $("mdTitle").textContent = r.line;
  $("mdSub").textContent = r.won ? "Rematch, or try another game." : `Run it back against ${miniRival.name}?`;
  const text = `${M.name} on Sessions Games: ${r.line} (${r.mine}-${r.theirs}). Your turn: https://games.sessionspro.app/`;
  $("mdShare").onclick = () => { location.href = `https://wa.me/?text=${encodeURIComponent(text)}`; };
  openSheet("miniDone");
}
$("mdAgain").onclick = () => { closeSheet("miniDone"); startMiniFlow(miniKind, true); };
$("mdHome").onclick = () => { closeSheet("miniDone"); leaveFull(); show("home"); renderHome(); };
$("miniQuit").onclick = () => { miniView && miniView.destroy(); miniView = null; leaveFull(); show("home"); renderHome(); };
document.querySelectorAll("[data-mini]").forEach((b) => (b.onclick = () => startMiniFlow(b.dataset.mini)));
function startNightFlow() {
  const linked = state.user && state.roster.length >= 2;
  const roster = linked ? state.roster.map((r) => (r.is_me ? { ...r, name: prog.name || r.name } : r)) : streetRoster(Date.now());
  state.linked = linked;
  startDraft(roster);
}

// ── picking teams, like a real session night ──
// Captains pick one at a time (first pick, then back the other way). Some nights you're a captain
// and choose; other nights you stand in the pool and wait to hear your name.
const BEST = { pace: "PAC", shooting: "SHO", passing: "PAS", defence: "DEF", stamina: "STA" };
let dr = null;
function startDraft(roster) {
  let a = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  const r = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
  const { n, me, pool } = draftPool(roster, a & 0xffff);
  const everyone = me ? [me, ...pool] : pool;
  const rank = everyone.slice().sort((x, y) => y.ovr - x.ovr).indexOf(me);
  const youCap = !!me && ((rank < n && r() < 0.6) || r() < 0.3);
  // The best few (give or take) captain tonight.
  const others = pool.slice().sort((x, y) => (y.ovr + r() * 8) - (x.ovr + r() * 8));
  const caps = youCap ? others.slice(0, n - 1) : others.slice(0, n);
  const yourSlot = youCap ? Math.floor(r() * n) : -1;
  if (youCap) caps.splice(yourSlot, 0, me);
  const teams = caps.map((c, i) => ({ id: i, label: `I${i + 1}`, color: TEAM_COLORS[i], players: [c], cap: c }));
  const left = everyone.filter((m) => !caps.includes(m));
  const order = [];
  for (let round = 0; order.length < left.length; round++) {
    const ids = teams.map((t) => t.id);
    for (const id of round % 2 ? ids.reverse() : ids) if (order.length < left.length) order.push(id);
  }
  dr = { n, teams, left, order, k: 0, youCap, yourSlot, timer: null, you: youCap ? yourSlot : null, r, pickNo: 0, total: left.length };
  $("drEyebrow").textContent = state.linked ? (state.sessions.find((x) => x.id === state.sessionId)?.name || "Your session") : "Street league";
  $("drTitle").textContent = youCap ? `You're captain of ${teams[yourSlot].label}` : "Captains are picking";
  $("drSub").textContent = youCap
    ? `${n} captains pick one player at a time, then back the other way. You pick ${["first", "second", "third", "fourth"][yourSlot]}. Tap a player when it's your turn.`
    : `You're in the pool tonight. ${n} captains pick one at a time. Who'll call your name?`;
  $("drSkip").textContent = "Skip to the teams";
  show("draft");
  renderDraft();
  dr.timer = setTimeout(draftNext, 900);
}
function pkHtml(m, i) {
  const c = m.card || {}, ab = abilitiesOf(c);
  const dots = ab.traits.map((k) => `<i style="width:9px;height:9px;border-radius:50%;background:${ABIL[k].color};box-shadow:0 0 6px ${ABIL[k].color}"></i>`).join("");
  const t = m.team != null ? dr.teams[m.team] : null;
  const can = dr.youCap && m.team == null && dr.order[dr.k] === dr.yourSlot && !dr.done;
  return `<button class="pk ${m.is_me ? "me" : ""} ${t ? "gone" : ""} ${can ? "can" : ""} ${m.just ? "just" : ""}" data-i="${i}" ${t ? `data-t="${t.label}" style="--tc:${t.color}"` : ""}>
    <div class="o">${m.ovr}</div><div class="n">${esc(m.is_me ? prog.name || m.name : m.name)}</div><div class="b">${BEST[ab.superKey]} ${Math.round(c[ab.superKey] ?? 60)} · ${ABIL[ab.superKey].super}</div><div class="d">${dots}</div></button>`;
}
function renderDraft() {
  const turn = dr.done ? -1 : dr.order[dr.k];
  $("caps").innerHTML = dr.teams.map((t) => `<div class="cap ${t.id === turn ? "now" : ""}" style="--tc:${t.color}"><div class="hd"><i>${t.label}</i><span>${esc(t.cap.is_me ? "You" : t.cap.name)} <span class="small">captain</span></span><span style="margin-left:auto">${t.players.length}/${SIDE}</span></div>
    <div class="ms">${t.players.slice(1).map((p) => `<span class="${p.is_me ? "me" : ""}">${esc(p.is_me ? "You" : first(p.name))}</span>`).join("")}</div></div>`).join("");
  $("pool").innerHTML = dr.left.map((m, i) => pkHtml(m, i)).join("");
  for (const m of dr.left) m.just = false;
  $("pool").querySelectorAll(".pk.can").forEach((b) => (b.onclick = () => { tone("triangle", 660, 990, 0.1, 0.2); draftPick(dr.left[Number(b.dataset.i)]); }));
  if (!dr.done && dr.youCap && turn === dr.yourSlot) $("drTitle").textContent = "Your pick";
  else if (!dr.done && dr.youCap) $("drTitle").textContent = `${dr.teams[turn].label} is picking…`;
}
/** A computer captain picks: mostly the best player left, with a bit of friendship in it. */
function cpuChoice() { return dr.left.filter((m) => m.team == null).sort((x, y) => (y.ovr + dr.r() * 7) - (x.ovr + dr.r() * 7))[0]; }
function draftPick(m) {
  clearTimeout(dr.timer);
  const t = dr.teams[dr.order[dr.k]];
  m.team = t.id; m.just = true; t.players.push(m); dr.k++; dr.pickNo++;
  sfx.kick(0.9);
  if (m.is_me) {
    dr.you = t.id;
    const last = dr.pickNo >= dr.total - 1;
    dr.underdog = last;
    pickBanner(last ? "Picked last…" : `${t.label} picked you!`, last ? "Prove them wrong: +20 XP tonight" : `Pick ${dr.pickNo} of ${dr.total} · captain ${t.cap.name}`, t.color);
    if (!last) { sfx.cheer(); buzz([30, 30, 60]); } else sfx.groan();
  }
  if (dr.k >= dr.order.length) { dr.done = true; renderDraft(); $("drSkip").textContent = "See the teams"; dr.timer = setTimeout(finishDraft, 1500); return; }
  renderDraft();
  const yourTurn = dr.youCap && dr.order[dr.k] === dr.yourSlot;
  if (!yourTurn) dr.timer = setTimeout(draftNext, dr.you != null && !dr.youCap ? 280 : 700);
}
function draftNext() {
  if (!dr || dr.done) return;
  if (dr.youCap && dr.order[dr.k] === dr.yourSlot) return renderDraft();
  draftPick(cpuChoice());
}
let banT2 = null;
function pickBanner(t, sub, color) {
  const b = $("pickBan");
  b.style.color = color; b.innerHTML = `${esc(t)}<small>${esc(sub)}</small>`;
  b.classList.add("on"); clearTimeout(banT2); banT2 = setTimeout(() => b.classList.remove("on"), 1900);
}
$("drSkip").onclick = () => {
  if (!dr) return;
  clearTimeout(dr.timer);
  while (!dr.done && dr.k < dr.order.length) draftPick(cpuChoice()); // your remaining picks: the best player left
  clearTimeout(dr.timer);
  finishDraft();
};
$("draftBack").onclick = () => { if (dr) clearTimeout(dr.timer); dr = null; show("home"); };
function finishDraft() {
  if (!dr) return;
  clearTimeout(dr.timer);
  // Your team goes first in the list (it keeps its own name); the rest follow in order.
  const mine = dr.teams.find((t) => t.players.some((p) => p.is_me)) || dr.teams[0];
  const ordered = [mine, ...dr.teams.filter((t) => t !== mine)];
  state.teams = ordered.map((t, i) => ({ id: i, label: t.label, color: t.color, cap: t.cap, players: t.players.map((p) => ({ ...p, team: undefined, just: undefined })), ovr: Math.round(t.players.reduce((s2, p) => s2 + p.ovr, 0) / t.players.length) }));
  const used = new Set([prog.kit]);
  state.teams[0].color = prog.kit;
  for (const t of state.teams.slice(1)) { if (used.has(t.color)) t.color = KITS.find((k) => !used.has(k)); used.add(t.color); }
  state.draftNote = dr.youCap ? `You captained ${mine.label}.` : dr.underdog ? "Picked last. Prove them wrong: +20 XP if you play the night." : `${mine.cap.name} picked you for ${mine.label}.`;
  state.underdog = !!dr.underdog;
  dr = null;
  renderLineup();
  show("lineup");
}
$("lineBack").onclick = () => show("home");
function teamHtml(t, mine) {
  return `<div class="team ${mine ? "mine" : ""}"><div class="hd"><span class="sw" style="background:${t.color}">${t.label}</span><h3 class="grow" style="font-size:22px">${mine ? `Your team · ${t.label}` : `Team ${t.label}`}</h3><span class="d" style="font-size:24px">${t.ovr}</span></div>
    <ul>${t.players.map((p) => `<li class="${p.is_me ? "me" : ""}"><b>${p.ovr}</b><span>${esc(p.name)}</span>${abilDots(p.card || {})}</li>`).join("")}</ul></div>`;
}
function renderLineup() {
  const ts = state.teams;
  $("lineEyebrow").textContent = state.linked ? (state.sessions.find((x) => x.id === state.sessionId)?.name || "Your session") : "Street league";
  $("lineTitle").textContent = `${ts.length} teams tonight`;
  $("lineSub").textContent = `${state.draftNote ? state.draftNote + " " : ""}90-second matches. Winner stays on; on a draw, the team on longest goes off. You play ${NIGHT_MATCHES} matches.`;
  $("teams").innerHTML = ts.map((t, i) => teamHtml(t, i === 0)).join("");
}
$("kickoff").onclick = () => { goFull(); state.night = startNight(state.teams); if (state.underdog) state.night.xp = 20; nextStep(); };

function nextStep() {
  const n = state.night;
  if (n.over) return endNight();
  if (yourTeamOn(n)) return turnPrompt(playMatch);
  // Your team is waiting: the computer plays the match on the pitch.
  const res = simulate(n, (Date.now() ^ (Math.random() * 1e9)) >>> 0);
  renderBetween(res, false);
}

/** Possession, shots, passes, tackles, and the best player on the pitch. */
function matchStats(s) {
  const st = s.stats, tp = st.poss[0] + st.poss[1] || 1;
  const won = s.score[0] > s.score[1] ? 0 : s.score[1] > s.score[0] ? 1 : -1;
  const rate = (p) => p.goals * 3 + p.assists * 2 + (p.tk || 0) * 0.6 + (p.sv || 0) * 0.8 + (p.ps || 0) * 0.08 + (p.sh || 0) * 0.3 + (p.team === won ? 1 : 0);
  const best = s.players.slice().sort((a, b) => rate(b) - rate(a))[0];
  const bits = [best.goals && `${best.goals} goal${best.goals > 1 ? "s" : ""}`, best.assists && `${best.assists} assist${best.assists > 1 ? "s" : ""}`, best.tk && `${best.tk} tackles won`, best.sv && `${best.sv} saves`].filter(Boolean);
  return { poss: [Math.round((st.poss[0] / tp) * 100), 100 - Math.round((st.poss[0] / tp) * 100)], shots: st.shots, passes: st.passes, tackles: st.tackles,
    potm: { name: best.me ? prog.name || best.name : best.name, team: best.team, me: best.me, ovr: best.card.overall, what: bits.join(" · ") || "Ran the game" } };
}
function renderBetween(res, yours, extra = {}) {
  const n = state.night, T = n.teams;
  const ta = T[res.a], tb = T[res.b];
  $("btScore").innerHTML = `<span style="color:${ta.color}">${res.sa}</span>-<span style="color:${tb.color}">${res.sb}</span>`;
  $("btEyebrow").textContent = `${ta.label} v ${tb.label} · full time`;
  let line;
  if (yours) {
    const mine = res.a === 0 ? res.sa : res.sb, theirs = res.a === 0 ? res.sb : res.sa;
    line = mine > theirs ? "You win, you stay on" : mine < theirs ? "You lose, you're off" : yourTeamOn(n) ? "Draw, you stay on" : "Draw. You've been on longest, so you're off";
  } else {
    const w = res.sa > res.sb ? ta : res.sb > res.sa ? tb : null;
    line = w ? `${w.label} win and stay on` : "Draw";
  }
  $("btLine").textContent = line;
  const S = extra.stats;
  $("btStatsP").style.display = S ? "" : "none";
  if (S) {
    const c0 = state.colors ? state.colors[0] : prog.kit, c1 = state.colors ? state.colors[1] : "#ff5470";
    const row = (lab, a, b, pct) => { const t = a + b || 1; return `<div class="statrow"><div class="lab">${lab}</div><span>${a}${pct ? "%" : ""}</span><div class="bar"><b style="width:${(a / t) * 100}%;background:${c0}"></b><b style="width:${(b / t) * 100}%;background:${c1}"></b></div><span>${b}${pct ? "%" : ""}</span></div>`; };
    $("btStats").innerHTML = row("POSSESSION", S.poss[0], S.poss[1], true) + row("SHOTS", S.shots[0], S.shots[1]) + row("PASSES", S.passes[0], S.passes[1]) + row("TACKLES WON", S.tackles[0], S.tackles[1]);
    const P2 = S.potm;
    $("btPotm").innerHTML = `<div class="potm"><div class="o" style="background:${P2.team === 0 ? c0 : c1}">${P2.ovr}</div><div class="grow"><div style="font-weight:900;font-size:17px">${esc(P2.name)}${P2.me ? " (you!)" : ""}</div><div class="small">${esc(P2.what)}</div></div></div>`;
  }
  $("btSub").textContent = extra.sub || (yours ? "" : "You were waiting. Here's how it went.");
  const [a, b] = n.pitch;
  const chip = (t) => `<span class="qi"><i style="background:${t.color}"></i>${t.id === 0 ? "You" : t.label}</span>`;
  $("btNext").innerHTML = n.over ? `<span class="small">Your ${NIGHT_MATCHES} matches are done.</span>` : `<div class="queue">${chip(T[a])}<span class="small" style="align-self:center">v</span>${chip(T[b])}</div>`;
  $("btQueue").innerHTML = n.queue.map((id) => chip(T[id])).join("") || `<span class="small">Nobody waiting. Just two teams tonight.</span>`;
  $("btResults").innerHTML = n.results.slice().reverse().map((r) => `<div class="res"><span class="grow">${T[r.a].label} v ${T[r.b].label}${r.simulated ? "" : " · you"}</span><b>${r.sa}-${r.sb}</b></div>`).join("");
  $("btGo").textContent = n.over ? "See your night" : yourTeamOn(n) ? "Play next match" : "Watch the next result";
  show("between");
}
$("btGo").onclick = () => { if (!state.night.over && yourTeamOn(state.night)) goFull(); nextStep(); };

// ── landscape ──
// Matches are drawn sideways. If the phone is held upright (or auto-rotate is off) we turn the
// match screen ourselves, so nobody has to change a phone setting: they just turn the phone.
const portrait = () => window.innerHeight > window.innerWidth;
let turned = false;
function layoutMatch() {
  const m = $("match");
  turned = portrait();
  m.classList.toggle("turned", turned);
  if (turned) { m.style.width = `${window.innerHeight}px`; m.style.height = `${window.innerWidth}px`; }
  else { m.style.width = ""; m.style.height = ""; }
  view && view.refresh && view.refresh();
}
window.addEventListener("resize", () => { if (view) layoutMatch(); });
window.addEventListener("orientationchange", () => setTimeout(() => { if (view) layoutMatch(); }, 250));
/** Pointer position inside the match screen, which may be turned a quarter. */
function local(e) {
  if (!turned) return { x: e.clientX, y: e.clientY };
  return { x: e.clientY, y: window.innerWidth - e.clientX };
}
async function goFull() {
  try {
    const standalone = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches;
    const el = document.documentElement;
    if (!standalone && !document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
  } catch (_) {}
}
function leaveFull() { try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_) {} }
/** Before a match on an upright phone: ask them to turn it, then start either way. */
function turnPrompt(go) {
  if (!portrait() || (state.night && state.night.turnShown)) return go();
  if (state.night) state.night.turnShown = true;
  const t = $("turnPrompt");
  t.classList.add("on");
  let done = false;
  const start = () => { if (done) return; done = true; t.classList.remove("on"); window.removeEventListener("resize", onTurn); go(); };
  const onTurn = () => { if (!portrait()) start(); };
  window.addEventListener("resize", onTurn);
  $("turnGo").onclick = start;
}

// ── commentary: short lines in English, Pidgin and Hausa ──
const SAY = {
  goal: ["Na goal o!", "Ball don enter net!", "Ga shi nan! GOAL!", "Who send you?! What a finish!", "E don cast!", "Madalla! Clean finish."],
  conceded: ["Wayyo! They don score.", "Haba defence!", "Kai! Na wa o.", "They don punish us."],
  own: ["Own goal! Who do this one?", "Haba! Into his own net!"],
  theirSave: ["Kai! What a save!", "Keeper say no!", "Haba keeper! Shift!"],
  ourSave: ["Our keeper na wall!", "Madalla keeper!", "Keeper don collect am!"],
  tackle: ["Chop am!", "Comot for road!", "Clean tackle!", "Collect am!"],
  start: ["Oya, make we play!", "Kick off! Winner stays on."],
  win: ["Winner stays on!", "Una still dey pitch!"], lose: ["Comot! Next team!", "Off you go. Next!"], draw: ["Level! E no easy.", "Draw. Who go comot?"],
  theirSuper: ["Watch out! Them don activate!", "Kai! Their Super is on!"],
  super: { pace: "Oya run am!", shooting: "This one go burst net!", passing: "Eye don open!", defence: "Nobody dey pass here!", stamina: "Fresh legs! Oya!" },
};
let commT = null, commAt = 0;
function say(kind, force) {
  const now = performance.now();
  if (!force && now - commAt < 1400) return;
  const L = SAY[kind]; if (!L) return;
  const line = Array.isArray(L) ? L[Math.floor(Math.random() * L.length)] : L;
  commAt = now; $("comm").textContent = line; $("comm").classList.add("on");
  clearTimeout(commT); commT = setTimeout(() => $("comm").classList.remove("on"), 2200);
}

// ── daily missions (kept on this phone; three new ones every day) ──
const MISSIONS = {
  goals: { need: 2, txt: "Score 2 goals" }, wins: { need: 2, txt: "Win 2 matches" }, supers: { need: 2, txt: "Use your Super twice" },
  tackles: { need: 5, txt: "Win 5 tackles" }, passes: { need: 20, txt: "Play 20 passes" }, intercepts: { need: 3, txt: "Make 3 interceptions" },
  clean: { need: 1, txt: "Win without conceding" }, minis: { need: 2, txt: "Win 2 mini games" }, streak: { need: 3, txt: "Win 3 in a row" },
};
const MISSION_XP = 40;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function missions() {
  let m = store.get("missions", null);
  if (!m || m.day !== today() || m.list.some((x) => !MISSIONS[x.k])) {
    let a = [...today()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    const r = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
    const keys = Object.keys(MISSIONS).sort(() => r() - 0.5).slice(0, 3);
    m = { day: today(), list: keys.map((k) => ({ k, have: 0, done: false })) };
    store.set("missions", m);
  }
  return m;
}
/** Count progress; a finished mission pays its XP at once. */
function bump(k, n = 1, setTo) {
  const m = missions();
  for (const x of m.list) {
    if (x.k !== k || x.done) continue;
    x.have = setTo != null ? Math.max(x.have, setTo) : x.have + n;
    if (x.have >= MISSIONS[k].need) { x.have = MISSIONS[k].need; x.done = true; addXp(MISSION_XP); setTimeout(() => toast("Mission done", `${MISSIONS[k].txt} · +${MISSION_XP} XP`, 1600), 300); tone("triangle", 660, 1320, 0.25, 0.2); }
  }
  store.set("missions", m);
}
function renderMissions() {
  const m = missions();
  $("missions").innerHTML = m.list.map((x) => { const M = MISSIONS[x.k]; return `<div class="ms ${x.done ? "done" : ""}"><div class="row"><span class="grow">${x.done ? "✓ " : ""}${M.txt}</span><span class="small">${x.have}/${M.need} · +${MISSION_XP} XP</span></div><div class="xp"><b style="width:${Math.round((x.have / M.need) * 100)}%"></b></div></div>`; }).join("");
  const h = 24 - new Date().getHours();
  $("msReset").textContent = `New ones in ${h}h`;
}

// ── a match ──
let view = null, mt = null, hudCache = {}, toastT = null;
async function playMatch() {
  let lib;
  try { lib = await loadMatch(); } catch (_) {
    toast("No connection", "Couldn't load the match. Check your data and try again.", 2600, true);
    return show("lineup");
  }
  const n = state.night, T = n.teams;
  const opp = n.pitch[0] === 0 ? n.pitch[1] : n.pitch[0];
  const home = T[0], away = T[opp];
  mt = create((Date.now() ^ (Math.random() * 1e9)) >>> 0, home.players, away.players.map((p) => ({ ...p, is_me: false })), { kickoff: Math.random() < 0.5 ? 0 : 1, dur: Number(q.get("dur")) || undefined });
  mt.meta = { opp };
  $("hHome").textContent = "YOU"; $("hAway").textContent = away.label;
  $("hHome").style.background = home.color; $("hAway").style.background = away.color;
  hudCache = {};
  show("match");
  layoutMatch();
  audio();
  view = lib.startMatch($("stage"), mt, { homeColor: home.color, awayColor: away.color, onEvent, onTick, onReplay: (on) => $("replayTag").classList.toggle("on", on), lite: store.get("lite", false), onLite: () => store.set("lite", true) });
  state.colors = [home.color, away.color];
  sfx.whistle(false); crowdOn(); setTimeout(() => say("start", true), 300);
  if (!store.get("tutorialDone", false)) {
    $("tutorial").classList.add("on");
    setTimeout(() => view && view.pause(), 60);
  }
}
$("tutorial").onclick = () => { $("tutorial").classList.remove("on"); store.set("tutorialDone", true); view && view.resume(); };

function toast(text, sub, ms = 1300, bad = false) {
  $("toast").classList.toggle("bad", bad);
  $("toast").innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ""}`;
  $("toast").classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => $("toast").classList.remove("on"), ms);
}

function onEvent(e) {
  if (e.type === "pass" && e.user) bump("passes");
  if (e.type === "intercept" && e.user) bump("intercepts");
  if (e.type === "tackle" && e.user) { bump("tackles"); say("tackle"); }
  if (e.type === "super") { if (e.team === 0) { bump("supers"); say("super", true); $("comm").textContent = SAY.super[e.key]; } else say("theirSuper", true); }
  if (e.type === "save") say(e.team === 0 ? "ourSave" : "theirSave");
  if (e.type === "goal") say(e.own ? "own" : e.team === 0 ? "goal" : "conceded", true);
  if (e.type === "pass") sfx.kick(1.1);
  else if (e.type === "shot" && !e.thunder) sfx.shot();
  else if (e.type === "tackle") { sfx.tackle(); if (e.user) { buzz(25); toast("Won it", null, 700); } }
  else if (e.type === "save") { sfx.save(); sfx.ooh(); if (e.team === 1) toast(e.thunder ? "What a save!" : "Saved", e.name, 900); }
  else if (e.type === "super") superBanner(e);
  else if (e.type === "hypeReady") { if (e.team === 0) { sfx.ready(); buzz(20); } }
  else if (e.type === "shot" && e.thunder) sfx.thunder();
  else if (e.type === "goal") {
    sfx.net();
    if (e.team === 0) { sfx.cheer(); buzz([40, 40, 80]); toast(e.own ? "Own goal!" : "Goal!", e.own ? "" : `${e.scorer}${e.assist ? ` · assist ${e.assist}` : ""}`, 2000); }
    else { sfx.groan(); buzz(60); toast("Conceded", e.own ? "Own goal" : e.scorer, 1600, true); }
    setTimeout(() => sfx.whistle(false), 1900);
  } else if (e.type === "fulltime") {
    sfx.whistle(true); say(mt.score[0] > mt.score[1] ? "win" : mt.score[0] < mt.score[1] ? "lose" : "draw", true);
    toast("Full time", `${mt.score[0]}-${mt.score[1]}`, 1600);
    setTimeout(endMatch, 1700);
  }
}

/** DLS-style radar: the whole pitch, you attacking to the right. */
function drawRadar(s) {
  const cv = $("radar"), g = cv.getContext("2d"), W = cv.width, H = cv.height, pad = 10;
  const X = (y) => pad + ((P.L - y) / P.L) * (W - 2 * pad), Y = (x) => pad + (x / P.W) * (H - 2 * pad);
  g.clearRect(0, 0, W, H);
  g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 2;
  g.strokeRect(pad, pad, W - 2 * pad, H - 2 * pad);
  g.beginPath(); g.moveTo(W / 2, pad); g.lineTo(W / 2, H - pad); g.stroke();
  const gy = ((P.GOAL_W / P.W) * (H - 2 * pad)) / 2;
  g.lineWidth = 4; g.beginPath(); g.moveTo(pad, H / 2 - gy); g.lineTo(pad, H / 2 + gy); g.moveTo(W - pad, H / 2 - gy); g.lineTo(W - pad, H / 2 + gy); g.stroke();
  const cols = state.colors || ["#c8ff2e", "#ff5470"];
  for (const p of s.players) {
    g.fillStyle = p.gk ? (p.team === 0 ? "#888" : "#6d4ad8") : cols[p.team];
    g.beginPath(); g.arc(X(p.y), Y(p.x), p.ctrl ? 7 : 5, 0, 7); g.fill();
    if (p.ctrl) { g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.stroke(); }
  }
  g.fillStyle = "#fff"; g.beginPath(); g.arc(X(s.ball.y), Y(s.ball.x), 4, 0, 7); g.fill();
}

let banT = null;
function superBanner(e) {
  const A = ABIL[e.key], ban = $("supBan");
  ban.style.setProperty("--sc", A.color);
  $("supBanT").textContent = A.super.toUpperCase();
  $("supBanS").textContent = `${e.team === 0 ? "" : "THEM · "}${first(e.name).toUpperCase()} · ${A.sup.toUpperCase()}`;
  ban.classList.remove("on"); void ban.offsetWidth; ban.classList.add("on");
  clearTimeout(banT); banT = setTimeout(() => ban.classList.remove("on"), 1450);
  sfx.super(e.key); buzz(e.team === 0 ? [30, 30, 90] : 50);
}

function onTick(s) {
  const me = ctrlP(s);
  const sc = `${s.score[0]}-${s.score[1]}`;
  if (hudCache.sc !== sc) { $("hScore").textContent = sc; hudCache.sc = sc; }
  const c = Math.ceil(s.clock), cl = `${Math.floor(c / 60)}:${String(c % 60).padStart(2, "0")}`;
  if (hudCache.cl !== cl) { $("hClock").textContent = cl; hudCache.cl = cl; }
  const st = me ? Math.round(me.stam * 100) : 100;
  if (hudCache.st !== st) { $("stamFill").style.width = `${st}%`; $("stamFill").style.background = st < 25 ? "#ff5470" : "var(--cyan)"; hudCache.st = st; }
  // Super button: shows your controlled player's Super, fills with the meter, glows when ready.
  const hy = Math.round(s.hype[0] * 100), skey = me ? me.ab.superKey : "pace", act = me && me.sup ? 1 : 0;
  const sk = `${hy}|${skey}|${act}`;
  if (hudCache.sk !== sk) {
    const A = ABIL[skey], b = $("bSuper");
    b.style.setProperty("--sc", A.color);
    $("supTxt").textContent = act ? "ON!" : A.super.toUpperCase();
    b.classList.toggle("ready", hy >= 100 && !act);
    $("supMeter").style.background = `conic-gradient(${A.color} ${hy * 3.6}deg, rgba(255,255,255,.12) 0)`;
    hudCache.sk = sk;
  }
  // Kick-off prompt: yours waits for you; theirs counts down so you can get set.
  const koTxt = !s.kickWait || s.pause > 0 ? "" : s.kickTeam === 0 ? "YOUR KICK-OFF · PASS OR SHOOT TO START" : s.koDelay > 0 ? `THEIR KICK-OFF · ${Math.ceil(s.koDelay)}` : "";
  if (hudCache.ko !== koTxt) { const k = $("koTip"); if (koTxt) k.textContent = koTxt; k.classList.toggle("on", !!koTxt); k.style.background = s.kickTeam === 0 ? "" : "rgba(255,84,112,.95)"; k.style.color = s.kickTeam === 0 ? "" : "#fff"; hudCache.ko = koTxt; }
  const opp = s.hype[1] >= 1;
  if (hudCache.opp !== opp) { $("oppSup").classList.toggle("on", opp); hudCache.opp = opp; }
  // SWITCH only shows when you don't have the ball.
  const sw = !(me && s.ball.owner === me);
  if (hudCache.sw !== sw) { $("bThru").classList.toggle("off", !sw); hudCache.sw = sw; }
  if (!s.lite || (hudCache.rf = (hudCache.rf || 0) + 1) % 3 === 0) drawRadar(s);
  const lab = me && s.ball.owner === me ? "PASS" : "TACKLE";
  if (hudCache.lab !== lab) { $("bPrim").textContent = lab; hudCache.lab = lab; }
  const ch = s.charge == null ? -1 : Math.min(1, s.charge);
  if (hudCache.ch !== ch) {
    const r = $("ring");
    if (ch < 0) r.classList.remove("on");
    else { r.classList.add("on"); r.style.background = `conic-gradient(${ch > 0.88 ? "#ff5470" : "#36e3ff"} ${ch * 360}deg, transparent 0)`; r.style.webkitMask = r.style.mask = "radial-gradient(circle, transparent 57px, #000 58px)"; }
    hudCache.ch = ch;
  }
}

async function endMatch() {
  if (!mt) return;
  const n = state.night, s = mt;
  view && view.destroy(); view = null; crowdOff(); $("replayTag").classList.remove("on");
  const userGoals = s.players.filter((p) => p.team === 0 && p.me).reduce((a, p) => a + p.goals, 0);
  const [a] = n.pitch;
  const sa = a === 0 ? s.score[0] : s.score[1], sb = a === 0 ? s.score[1] : s.score[0];
  const res = record(n, sa, sb, { userGoals });
  const pts = s.score[0] > s.score[1] ? 3 : s.score[0] === s.score[1] ? 1 : 0;
  const xp = (pts === 3 ? 40 : pts === 1 ? 20 : 10) + userGoals * 15;
  n.xp = (n.xp || 0) + xp;
  if (pts === 3) prog.wins++;
  prog.goals += userGoals; saveProg();
  if (userGoals) bump("goals", userGoals);
  if (pts === 3) { bump("wins"); if (s.score[1] === 0) bump("clean"); }
  bump("streak", 0, n.streak);
  mt = null;
  if (state.challenge) return challengeDone(s.score[0], s.score[1], xp);
  renderBetween(res, true, { sub: `+${xp} XP${userGoals ? ` · you scored ${userGoals}` : ""}`, stats: matchStats(s) });
  if (db() && state.user && state.sessionId && state.linked) {
    try { await db().rpc("sb_submit", { _s: state.sessionId, _mode: "match", _score: pts, _duration: P.DUR, _meta: { gf: s.score[0], ga: s.score[1], goals: userGoals, game: "football7" } }); } catch (_) {}
  }
}

function endNight() {
  const n = state.night;
  const won = n.results.filter((r) => !r.simulated && ((r.a === 0 && r.sa > r.sb) || (r.b === 0 && r.sb > r.sa))).length;
  $("noPts").textContent = `${n.yourPoints} pts`;
  $("noLine").textContent = won >= 4 ? "You ran the pitch tonight" : won >= 2 ? "Solid night" : "Tough night. Go again";
  $("noW").textContent = won; $("noG").textContent = n.yourGoals; $("noS").textContent = n.bestStreak;
  state.lastNight = { pts: n.yourPoints, won, goals: n.yourGoals, streak: n.bestStreak, line: $("noLine").textContent, note: state.draftNote ? state.draftNote.split(".")[0] : "" };
  if (n.yourPlayed > 0) {
    const bonus = 30;
    const before = levelOf(prog.xp);
    const ups = addXp((n.xp || 0) + bonus);
    prog.nights++; prog.bestStreak = Math.max(prog.bestStreak, n.bestStreak); saveProg();
    const L = levelOf(prog.xp);
    $("noXp").textContent = `+${(n.xp || 0) + bonus} XP`;
    $("noLvl").textContent = ups ? `Level ${L.level}! +${ups} skill point${ups > 1 ? "s" : ""}` : `Level ${L.level}`;
    $("noXpBar").style.width = `${Math.round((before.level === L.level ? before.into / before.need : 0) * 100)}%`;
    setTimeout(() => ($("noXpBar").style.width = `${Math.round((L.into / L.need) * 100)}%`), 250);
    if (ups && !myCard().real) setTimeout(() => openLevelUp(true), 1100);
  }
  if (state.user && state.sessionId && state.linked) { $("noBoardCard").style.display = "block"; loadBoard($("noBoard")); } else $("noBoardCard").style.display = "none";
  show("nightover");
}
$("again").onclick = () => $("goFootball").onclick();

// ── share your night: a picture card for WhatsApp status and groups ──
async function nightCard() {
  const n = state.lastNight; if (!n) return null;
  try { await document.fonts.ready; } catch (_) {}
  const W = 1080, H = 1350, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#2a1d6b"); bg.addColorStop(1, "#0d0826"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = "rgba(200,255,46,.08)"; for (let i = 0; i < 12; i++) g.fillRect(i * 96, 0, 48, H);
  const T = (txt, x, y, size, color = "#fff", font = "Lilita One", align = "left", weight = "") => { g.font = `${weight} ${size}px "${font}", sans-serif`; g.fillStyle = color; g.textAlign = align; g.fillText(txt, x, y); };
  T("SESSIONS", 80, 150, 72); T("GAMES", 80, 228, 72, "#c8ff2e");
  T(n.line, 80, 380, 58);
  T(`${n.pts} pts`, 80, 560, 190, "#c8ff2e");
  if (n.note) T(n.note, 80, 640, 34, "rgba(255,255,255,.75)", "Nunito", "left", "900");
  const box = (x, label, val) => { g.fillStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.roundRect(x, 700, 290, 200, 30); g.fill(); T(String(val), x + 145, 820, 110, "#fff", "Lilita One", "center"); T(label, x + 145, 872, 30, "rgba(255,255,255,.7)", "Nunito", "center", "900"); };
  box(80, "WON", n.won); box(395, "GOALS", n.goals); box(710, "BEST RUN", n.streak);
  const c = myCard(), ab = abilitiesOf(c);
  g.fillStyle = prog.kit; g.beginPath(); g.roundRect(80, 960, 920, 170, 34); g.fill();
  T(String(c.overall), 130, 1075, 96, "#110b2b");
  T(prog.name || "Player", 300, 1040, 56, "#110b2b");
  T(ab.traits.map((k) => ABIL[k].trait.toUpperCase()).join(" · ") || `SUPER: ${ABIL[ab.superKey].super.toUpperCase()}`, 300, 1095, 32, "#110b2b", "Nunito", "left", "900");
  T("Can you beat that? Play free:", W / 2, 1230, 36, "rgba(255,255,255,.8)", "Nunito", "center", "800");
  T("games.sessionspro.app", W / 2, 1290, 56, "#c8ff2e", "Lilita One", "center");
  return new Promise((res) => cv.toBlob(res, "image/png"));
}
$("shareNight").onclick = async () => {
  const n = state.lastNight || {};
  const text = `${n.line || "My night"}: ${n.pts ?? 0} pts, ${n.won ?? 0} wins, ${n.goals ?? 0} goals on Sessions Games. Can you beat that? https://games.sessionspro.app/`;
  try {
    const blob = await nightCard();
    const file = blob && new File([blob], "sessions-games-night.png", { type: "image/png" });
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; }
    if (blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "sessions-games-night.png"; a.click(); }
  } catch (e) { if (e && e.name === "AbortError") return; }
  location.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
};
$("toHome").onclick = () => { leaveFull(); show("home"); renderHome(); if (state.user) loadBoard($("homeBoard")); };

$("pauseBtn").onclick = () => { if (view) { view.pause(); openSheet("paused"); } };
$("resume").onclick = () => { closeSheet("paused"); view && view.resume(); };
$("quit").onclick = () => {
  closeSheet("paused"); crowdOff(); view && view.destroy(); view = null; mt = null;
  if (state.challenge) { state.challenge = null; leaveFull(); show("home"); renderHome(); return; }
  state.night.over = true; endNight();
};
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
  const p = local(e);
  joy.id = e.pointerId; joy.ox = p.x; joy.oy = p.y;
  setStick(p.x, p.y, true); setKnob(0, 0);
  try { $("joy").setPointerCapture(e.pointerId); } catch (_) {}
});
window.addEventListener("pointermove", (e) => {
  if (e.pointerId !== joy.id || !mt) return;
  const p = local(e);
  let dx = p.x - joy.ox, dy = p.y - joy.oy;
  const d = Math.hypot(dx, dy);
  if (d > R) { joy.ox += (dx / d) * (d - R); joy.oy += (dy / d) * (d - R); dx = (dx / d) * R; dy = (dy / d) * R; setStick(joy.ox, joy.oy, true); }
  setKnob(dx, dy);
  const m = Math.min(1, Math.hypot(dx, dy) / R);
  const dead = m < 0.12 ? 0 : (m - 0.12) / 0.88;
  const a = Math.atan2(dy, dx);
  Object.assign(mt.input, toEngine(Math.cos(a) * dead, Math.sin(a) * dead));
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
pad("bPrim", () => { mt.input.a = "primary"; mt.input.press = true; }, () => { mt.input.press = false; });
pad("bShoot", () => { mt.input.a = "shootStart"; mt.input.shootDown = true; }, () => { mt.input.shootDown = false; });
pad("bSuper", () => { mt.input.a = "super"; });
$("replayTag").addEventListener("pointerdown", () => view && view.skipReplay && view.skipReplay());
const gfxLabel = () => ($("gfx").textContent = `Graphics: ${store.get("lite", false) ? "Lite (faster)" : "Full"}`);
$("gfx").onclick = () => { store.set("lite", !store.get("lite", false)); gfxLabel(); toast("Graphics", "Changes from your next match", 1400); };
pad("bThru", () => { mt.input.a = "through"; });
pad("bSprint", () => { mt.input.sprint = true; $("bSprint").classList.add("on"); }, () => { mt.input.sprint = false; $("bSprint").classList.remove("on"); });
["touchmove", "gesturestart", "dblclick", "contextmenu"].forEach((t) => $("match").addEventListener(t, (e) => e.preventDefault(), { passive: false }));

// Keyboard for testing on a computer: arrows or WASD, J pass/tackle, K shoot (hold), L super, I switch, Shift sprint.
const keys = new Set();
function keyStick() {
  if (!mt) return;
  const x = (keys.has("ArrowRight") || keys.has("d") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("a") ? 1 : 0);
  const y = (keys.has("ArrowDown") || keys.has("s") ? 1 : 0) - (keys.has("ArrowUp") || keys.has("w") ? 1 : 0);
  const m = Math.hypot(x, y) || 1;
  if (joy.id == null) Object.assign(mt.input, toEngine(x / m, y / m));
}
window.addEventListener("keydown", (e) => {
  if (!mt || e.repeat) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.add(k); keyStick();
  if (k === "j") { mt.input.a = "primary"; mt.input.press = true; }
  if (k === "l") mt.input.a = "super";
  if (k === "i") mt.input.a = "through";
  if (k === "k") { mt.input.a = "shootStart"; mt.input.shootDown = true; }
  if (k === "Shift") mt.input.sprint = true;
});
window.addEventListener("keyup", (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.delete(k); keyStick();
  if (!mt) return;
  if (k === "k") mt.input.shootDown = false;
  if (k === "j") mt.input.press = false;
  if (k === "Shift") mt.input.sprint = false;
});

renderHome();
loadUser();
// Install as an app, open fast next time, and cope with a bad connection.
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
// Fetch the match in the background while they look at the home screen.
(window.requestIdleCallback || ((f) => setTimeout(f, 1200)))(() => loadMatch().catch(() => {}));
