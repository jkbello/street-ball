// Sessions Games — 5v5 football engine (pure, top-down). Units: metres and seconds.
// Team 0 (yours) attacks toward y = 0; team 1 attacks toward y = L.
// Each side: 4 outfield players and a keeper. Every player plays to their card:
// pace, shooting, passing, defence, stamina and form all change what they can do.
"use strict";

export const P = {
  W: 34, L: 52, GOAL_W: 6, BOX: 7, CONTROL_R: 0.85, FRICTION: 6.2, BOUNCE: 0.6, ACC: 22,
  PASS_MIN: 10, PASS_MAX: 21, SHOT_MIN: 14, CHARGE_T: 0.65,
  TACKLE_R: 1.6, TACKLE_CD: 0.8, STUN: 0.55, KICK_CD: 0.28,
  SPRINT: 1.32, STAM_REGEN: 0.16,
  DUR: 90, GOAL_PAUSE: 2.2, DRIBBLE_SLOW: 0.88,
  GK_LINE: 1.2, GK_REACH: 1.0, GK_DIVE: 9.5, SWITCH_GAP: 0.45,
};

// Formation for team 0 as fractions of the pitch: two at the back, two in front.
const FORM = [[0.3, 0.8], [0.7, 0.8], [0.34, 0.6], [0.66, 0.6]];

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const len = (x, y) => Math.hypot(x, y);
const goalY = (team) => (team === 0 ? 0 : P.L);
const ownGoalY = (team) => (team === 0 ? P.L : 0);
const sk = (v) => clamp((v - 50) / 40, 0, 1.1); // 50 → 0, 90 → 1

// How sharp the computer plays. Opponents are a bit sharper than your teammates.
const BRAIN = [
  { react: 0.17, aggro: 0.62, intercept: 1.25, smart: 0.72 },
  { react: 0.13, aggro: 0.72, intercept: 1.35, smart: 0.82 },
];

/** A card from Sessions Pro, or a filler player when a team is short. */
export function cardOf(m) {
  const c = m.card || {};
  const v = (k) => clamp(Number(c[k] ?? m[k] ?? m.rating ?? 60), 40, 99);
  return { pace: v("pace"), shooting: v("shooting"), passing: v("passing"), defence: v("defence"), stamina: v("stamina"), form: v("form"), overall: v("overall") };
}

function mkPlayer(team, idx, m, gk) {
  const c = cardOf(m);
  const f = (c.form - 60) * 0.25; // form nudges everything a little
  const a = { pac: c.pace + f, sho: c.shooting + f, pas: c.passing + f, def: c.defence + f, sta: c.stamina + f };
  return {
    team, idx, gk: !!gk, id: m.id || m.user_id || `${team}-${idx}`, name: m.name, card: c, a, me: !!m.is_me, ctrl: false,
    x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, fx: 0, fy: team === 0 ? -1 : 1,
    speed: 6.0 + sk(a.pac) * 1.5, stam: 1, drain: 0.42 * (1.35 - sk(a.sta) * 0.6),
    kickCd: 0, tackleCd: 0, stun: 0, think: 0, want: null, hold: 0, dive: 0, run: 0,
    goals: 0, assists: 0,
  };
}

/** home/away: arrays of 5 roster members; the one with is_me (if any) is yours. */
export function create(seed, home, away, opts = {}) {
  const s = {
    rand: rng(seed || 1), t: 0, clock: opts.dur || P.DUR, score: [0, 0], pause: 0, over: false, events: [],
    ball: { x: P.W / 2, y: P.L / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: null, last: null, shot: null },
    players: [], lastPasser: null, charge: null, switchT: 0, slow: 0, aiOnly: !!opts.aiOnly,
    input: { jx: 0, jy: 0, a: null, shootDown: false, sprint: false },
  };
  for (const [team, side] of [[0, home], [1, away]]) {
    const gk = pickKeeper(side);
    side.filter((m) => m !== gk).slice(0, 4).forEach((m, i) => s.players.push(mkPlayer(team, i, m)));
    s.players.push(mkPlayer(team, 4, gk, true));
  }
  const me = s.players.find((p) => p.team === 0 && p.me && !p.gk) || s.players.find((p) => p.team === 0 && !p.gk);
  me.me = true;
  kickoff(s, opts.kickoff ?? 0);
  return s;
}

/** The keeper is whoever would hurt the team least in goal: low shooting, good defence. */
export function pickKeeper(side) {
  const real = side.filter((m) => !m.is_me);
  const pool = real.length ? real : side;
  return pool.slice().sort((a, b) => score(b) - score(a))[0];
  function score(m) { const c = cardOf(m); return c.defence - c.shooting * 0.6 - c.pace * 0.2; }
}

function emit(s, type, d) { s.events.push(Object.assign({ type, t: s.t }, d || {})); }
export const ctrlP = (s) => s.players.find((p) => p.ctrl);
function setCtrl(s, p) {
  if (s.aiOnly || !p || p.ctrl) return;
  for (const q of s.players) q.ctrl = false;
  p.ctrl = true; s.charge = null; s.switchT = P.SWITCH_GAP;
  emit(s, "switch", { name: p.name });
}

function kickoff(s, team) {
  for (const p of s.players) {
    if (p.gk) { p.x = P.W / 2; p.y = p.team === 0 ? P.L - P.GK_LINE : P.GK_LINE; }
    else {
      const f = FORM[p.idx], fx = f[0] * P.W, fy = f[1] * P.L;
      p.x = p.team === 0 ? fx : P.W - fx; p.y = p.team === 0 ? fy : P.L - fy;
      p.y = p.team === 0 ? Math.max(p.y, P.L / 2 + 1.5) : Math.min(p.y, P.L / 2 - 1.5);
    }
    p.vx = p.vy = 0; p.stun = 0; p.kickCd = 0; p.tackleCd = 0.5; p.hold = 0; p.dive = 0;
  }
  const st = s.players.find((p) => p.team === team && p.idx === 2);
  st.x = P.W / 2; st.y = P.L / 2 + (team === 0 ? 0.7 : -0.7);
  Object.assign(s.ball, { x: P.W / 2, y: P.L / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: st, last: st, shot: null });
  for (const q of s.players) q.ctrl = false;
  if (!s.aiOnly) {
    const mine = s.players.find((p) => p.team === 0 && p.me);
    (team === 0 ? st : mine).ctrl = true;
  }
  s.charge = null;
}

const mates = (s, p) => s.players.filter((q) => q.team === p.team && q !== p && !q.gk);
const opps = (s, p) => s.players.filter((q) => q.team !== p.team);
function distLine(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1);
  return len(px - (ax + t * dx), py - (ay + t * dy));
}
function laneOpen(s, p, x, y, margin) { return opps(s, p).every((o) => distLine(o.x, o.y, p.x, p.y, x, y) > margin); }

function kick(s, p, vx, vy, kind, extra) {
  const b = s.ball;
  b.owner = null; b.vx = vx; b.vy = vy; b.last = p; p.kickCd = P.KICK_CD;
  b.vz = kind === "shot" ? 1.5 + s.rand() * 2.5 : kind === "pass" && len(vx, vy) > 17 ? 3 : 0;
  b.shot = kind === "shot" ? { team: p.team, by: p } : null;
  if (kind === "pass") s.lastPasser = p;
  emit(s, kind, Object.assign({ team: p.team, name: p.name, user: p.ctrl, x: p.x, y: p.y }, extra || {}));
}

function pass(s, p, target, lead = 0.4) {
  const tx = clamp(target.x + target.vx * lead, 0.6, P.W - 0.6), ty = clamp(target.y + target.vy * lead, 0.6, P.L - 0.6);
  const d = len(tx - p.x, ty - p.y) || 1;
  const v = clamp(d * 1.1 + 5, P.PASS_MIN, P.PASS_MAX);
  // Passing decides how far off the line the ball goes.
  const err = (1 - sk(p.a.pas) * 0.75) * 0.11 * (s.rand() - 0.5) * 2 * (1 + d / 25);
  const ang = Math.atan2(ty - p.y, tx - p.x) + err;
  kick(s, p, Math.cos(ang) * v, Math.sin(ang) * v, "pass", { to: target.name });
}

function shoot(s, p, aimX, power, errMul = 1) {
  const gy = goalY(p.team), skill = sk(p.a.sho);
  const ax = clamp(aimX, P.W / 2 - P.GOAL_W / 2 + 0.3, P.W / 2 + P.GOAL_W / 2 - 0.3);
  const dist = len(ax - p.x, gy - p.y);
  const press = Math.min(...opps(s, p).filter((o) => !o.gk).map((o) => len(o.x - p.x, o.y - p.y)));
  const over = power > 0.88 ? (power - 0.88) * 6 : 0;
  const err = (1 - skill * 0.5) * (0.4 + dist / 18) * (1 + over + (press < 1.6 ? 0.5 : 0)) * errMul * (s.rand() - 0.5) * 2.2;
  const tx = ax + err, d = len(tx - p.x, gy - p.y) || 1;
  const vmax = 23 + skill * 7;
  const v = P.SHOT_MIN + (vmax - P.SHOT_MIN) * clamp(power, 0, 1);
  kick(s, p, ((tx - p.x) / d) * v, ((gy - p.y) / d) * v, "shot", { power });
}

function tackle(s, p) {
  if (p.tackleCd > 0 || p.stun > 0) return;
  p.tackleCd = P.TACKLE_CD;
  const c = s.ball.owner;
  if (!c || c.team === p.team || len(c.x - p.x, c.y - p.y) > P.TACKLE_R) { emit(s, "whiff", { user: p.ctrl }); p.stun = 0.25; return; }
  const dirY = c.team === 0 ? -1 : 1, behind = (p.y - c.y) * dirY < -0.2;
  const atk = (c.a.pac + c.a.pas) / 2;
  const chance = clamp(0.5 + (p.a.def - atk) / 120 + (behind ? -0.18 : 0.06) + (c.gk ? -0.3 : 0), 0.18, 0.82);
  if (s.rand() < chance) {
    const dir = p.team === 0 ? -1 : 1;
    s.ball.owner = null; s.ball.last = p; s.ball.shot = null;
    s.ball.vx = (s.rand() - 0.5) * 6; s.ball.vy = dir * (3 + s.rand() * 3);
    c.stun = 0.45; c.kickCd = 0.4;
    emit(s, "tackle", { name: p.name, victim: c.name, user: p.ctrl, victimUser: c.ctrl, x: p.x, y: p.y });
  } else { p.stun = P.STUN; emit(s, "missTackle", { name: p.name, user: p.ctrl }); }
}

// ── computer players ──
function aiThink(s, p) {
  const D = BRAIN[p.team], b = s.ball, gy = goalY(p.team), og = ownGoalY(p.team), dirY = p.team === 0 ? -1 : 1;
  p.think = D.react + (1 - sk(p.card.overall)) * 0.06 + s.rand() * 0.06;
  p.want = null; p.run = 0;
  if (p.gk) return gkThink(s, p, D);
  const outfield = s.players.filter((q) => q.team === p.team && !q.gk);
  const back = p.idx < 2; // the two at the back hold shape

  if (b.owner === p) {
    const keeper = s.players.find((q) => q.gk && q.team !== p.team);
    const dGoal = len(P.W / 2 - p.x, gy - p.y);
    const press = Math.min(...opps(s, p).filter((o) => !o.gk).map((o) => len(o.x - p.x, o.y - p.y)));
    const far = keeper.x < P.W / 2 ? 1 : -1;
    const aim = P.W / 2 + far * (P.GOAL_W / 2 - 0.7 + (1 - D.smart) * 0.8 * (s.rand() - 0.5));
    const shootRange = 12 + sk(p.a.sho) * 6;
    if (dGoal < shootRange && laneOpen(s, p, aim, gy, 0.9) && s.rand() < 0.5 + D.smart * 0.35) { p.want = { a: "shoot", x: aim, pow: 0.62 + s.rand() * 0.3 }; return; }
    if (dGoal < 8) { p.want = { a: "shoot", x: aim, pow: 0.72 }; return; }
    const prog = (m) => m.y * dirY;
    const options = mates(s, p).filter((m) => laneOpen(s, p, m.x, m.y, 1.1) && len(m.x - p.x, m.y - p.y) > 4);
    const fwd = options.filter((m) => prog(m) > prog(p) + 2).sort((a, c) => prog(c) - prog(a))[0];
    const passer = sk(p.a.pas) * 0.4 + 0.4;
    if (press < 2.6 && options.length && s.rand() < passer + D.smart * 0.2) { p.want = { a: "pass", to: fwd || options[0] }; return; }
    if (fwd && s.rand() < 0.12 * passer) { p.want = { a: "pass", to: fwd }; return; }
    const near = opps(s, p).filter((o) => !o.gk).sort((a, c) => len(a.x - p.x, a.y - p.y) - len(c.x - p.x, c.y - p.y))[0];
    let tx = P.W / 2 + (p.x - P.W / 2) * 0.5, ty = gy;
    if (near && len(near.x - p.x, near.y - p.y) < 4.5) tx = p.x + (p.x - near.x) * (1.2 + D.smart) + (s.rand() - 0.5) * 3 * D.smart;
    p.tx = clamp(tx, 1.2, P.W - 1.2); p.ty = ty; p.run = sk(p.a.pac) > 0.5 && press > 3 ? 1 : 0;
    return;
  }

  const mine = b.owner && b.owner.team === p.team, theirs = b.owner && b.owner.team !== p.team;
  const homeX = (p.team === 0 ? FORM[p.idx][0] : 1 - FORM[p.idx][0]) * P.W;

  if (!b.owner) {
    const order = outfield.filter((q) => !q.ctrl).sort((a, c) => len(a.x - b.x, a.y - b.y) - len(c.x - b.x, c.y - b.y));
    const ctrlNear = outfield.find((q) => q.ctrl && len(q.x - b.x, q.y - b.y) < 5);
    if (order[0] === p && !ctrlNear) { p.tx = b.x + b.vx * 0.3; p.ty = b.y + b.vy * 0.3; p.run = 1; }
    else { p.tx = clamp(homeX * 0.5 + b.x * 0.5, 2, P.W - 2); p.ty = clamp(b.y - dirY * (back ? -9 : 5), 2, P.L - 2); }
    return;
  }
  if (mine) {
    const c = b.owner;
    if (back) {
      p.tx = clamp(homeX * 0.7 + c.x * 0.3, 2, P.W - 2);
      p.ty = clamp(c.y - dirY * 9, 4, P.L - 4);
    } else {
      const side = homeX < P.W / 2 ? -1 : 1;
      p.tx = clamp(c.x + side * (7 + D.smart * 2), 2, P.W - 2);
      p.ty = clamp(c.y + dirY * (8 + D.smart * 4), 3, P.L - 3);
      if (Math.abs(p.ty - p.y) > 3) p.run = 1;
    }
    return;
  }
  if (theirs) {
    const c = b.owner;
    const def = outfield.filter((q) => !q.ctrl).sort((a, q) => len(a.x - c.x, a.y - c.y) - len(q.x - c.x, q.y - c.y));
    const ctrlPressing = outfield.some((q) => q.ctrl && len(q.x - c.x, q.y - c.y) < 3);
    const presser = def[0] === p && !ctrlPressing;
    if (presser) {
      const dx = P.W / 2 - c.x, dy = og - c.y, dd = len(dx, dy) || 1;
      p.tx = c.x + (dx / dd) * 1.1; p.ty = c.y + (dy / dd) * 1.1; p.run = 1;
      if (len(c.x - p.x, c.y - p.y) < P.TACKLE_R * 0.95 && p.tackleCd <= 0 && s.rand() < D.aggro * (0.6 + sk(p.a.def) * 0.5)) p.want = { a: "tackle" };
    } else {
      // Mark the most dangerous attacker you are nearest to, staying goal-side.
      const atk = s.players.filter((q) => q.team !== p.team && !q.gk && q !== c).sort((a, q) => len(a.x - P.W / 2, a.y - og) - len(q.x - P.W / 2, q.y - og));
      const t = atk[Math.max(0, def.indexOf(p) - 1)] || atk[0];
      if (t) {
        const k = 0.3 + D.smart * 0.3;
        p.tx = t.x + (c.x - t.x) * k * 0.4 + (P.W / 2 - t.x) * 0.1;
        p.ty = t.y + (og - t.y) * (back ? 0.25 : 0.15);
      } else { p.tx = P.W / 2; p.ty = og + (c.y - og) * 0.4; }
    }
  }
}

function gkThink(s, p, D) {
  const b = s.ball, og = ownGoalY(p.team);
  p.think = 0.05;
  if (b.owner === p) {
    p.hold += 0.05;
    if (p.hold > 0.9) {
      const options = mates(s, p).filter((m) => laneOpen(s, p, m.x, m.y, 1.4));
      const to = (options.length ? options : mates(s, p)).sort((a, c) => Math.abs(a.y - og) - Math.abs(c.y - og)).pop();
      if (to) pass(s, p, to, 0.2);
      p.hold = 0;
    }
    return;
  }
  const inbound = b.shot && b.shot.team !== p.team && (og === 0 ? b.vy < 0 : b.vy > 0);
  if (inbound) {
    if (p.dive <= 0) p.dive = 0.18 - sk(p.a.def) * 0.1 + s.rand() * 0.05;
    const ty = og === 0 ? P.GK_LINE : P.L - P.GK_LINE;
    const tt = (ty - b.y) / (b.vy || 1e-6);
    p.tx = clamp(b.x + b.vx * Math.max(0, tt), P.W / 2 - P.GOAL_W / 2 - 0.4, P.W / 2 + P.GOAL_W / 2 + 0.4);
    p.ty = ty;
    return;
  }
  p.dive = 0;
  const boxY = og === 0 ? P.BOX : P.L - P.BOX;
  const inBox = og === 0 ? b.y < boxY : b.y > boxY;
  if (!b.owner && inBox && Math.abs(b.x - P.W / 2) < P.BOX) { p.tx = b.x; p.ty = b.y; return; }
  const off = clamp(len(b.x - P.W / 2, b.y - og) / 10, 0.5, 2.4);
  const dx = b.x - P.W / 2, dy = b.y - og, d = len(dx, dy) || 1;
  p.tx = clamp(P.W / 2 + (dx / d) * off, P.W / 2 - P.GOAL_W / 2 + 0.3, P.W / 2 + P.GOAL_W / 2 - 0.3);
  p.ty = og + (dy / d) * off + (og === 0 ? 0.6 : -0.6);
}

/** Who the user would pass to: the open teammate most in line with the stick. */
export function userPassTarget(s, p) {
  const m = len(s.input.jx, s.input.jy);
  const fx = m > 0.2 ? s.input.jx / m : p.fx, fy = m > 0.2 ? s.input.jy / m : p.fy;
  let best = null, bv = -1e9;
  for (const q of mates(s, p)) {
    const dx = q.x - p.x, dy = q.y - p.y, d = len(dx, dy) || 1;
    const align = (dx * fx + dy * fy) / d;
    const v = align * 2.2 + (laneOpen(s, p, q.x, q.y, 1.0) ? 1 : 0) - d / 30;
    if (v > bv) { bv = v; best = q; }
  }
  return best;
}

/** Where a user shot goes: far corner from the keeper, nudged by the stick. */
export function userShotAim(s, p) {
  const keeper = s.players.find((q) => q.gk && q.team !== p.team);
  const far = keeper.x < P.W / 2 ? 1 : -1;
  const stick = clamp(s.input.jx, -1, 1);
  const side = Math.abs(stick) > 0.35 ? Math.sign(stick) : far;
  return P.W / 2 + side * (P.GOAL_W / 2 - 0.6);
}

export function step(s, dt) {
  if (s.over) return;
  s.t += dt;
  s.slow = Math.max(0, s.slow - dt);
  if (s.pause > 0) { s.pause -= dt; if (s.pause <= 0) kickoff(s, s.restartTeam); return; }
  s.clock -= dt;
  if (s.clock <= 0) { s.clock = 0; s.over = true; emit(s, "fulltime", { score: s.score.slice() }); return; }
  s.switchT = Math.max(0, s.switchT - dt);
  const b = s.ball, inp = s.input;
  let me = ctrlP(s);

  // Defending: control jumps to your player nearest the ball.
  if (me && !s.aiOnly && !(b.owner && b.owner.team === 0) && s.switchT <= 0) {
    const cand = s.players.filter((q) => q.team === 0 && !q.gk).sort((x, y) => len(x.x - b.x, x.y - b.y) - len(y.x - b.x, y.y - b.y))[0];
    if (cand && cand !== me && len(cand.x - b.x, cand.y - b.y) + 2.5 < len(me.x - b.x, me.y - b.y)) { setCtrl(s, cand); me = cand; }
  }

  if (s.charge != null) {
    s.charge += dt / P.CHARGE_T;
    if (b.owner !== me) s.charge = null;
    else if (!inp.shootDown || s.charge >= 1.3) {
      const pw = Math.min(1, s.charge);
      shoot(s, me, userShotAim(s, me), 0.35 + pw * 0.65, 0.9);
      s.charge = null;
    }
  }

  for (const p of s.players) {
    p.kickCd = Math.max(0, p.kickCd - dt); p.tackleCd = Math.max(0, p.tackleCd - dt);
    if (p.stun > 0) { p.stun -= dt; p.vx *= 0.85; p.vy *= 0.85; p.x += p.vx * dt; p.y += p.vy * dt; continue; }
    let dvx, dvy, spd = p.speed * (b.owner === p ? P.DRIBBLE_SLOW : 1);
    let sprinting = false;
    if (p.ctrl) {
      const m = Math.min(1, len(inp.jx, inp.jy));
      sprinting = inp.sprint && m > 0.2 && p.stam > 0.04;
      if (sprinting) spd *= P.SPRINT;
      dvx = inp.jx * spd; dvy = inp.jy * spd;
      if (m > 0.15) { p.fx = inp.jx / (m || 1); p.fy = inp.jy / (m || 1); }
      const a = inp.a; inp.a = null;
      if (a === "primary") {
        if (b.owner === p) { const t = userPassTarget(s, p); if (t) pass(s, p, t); }
        else tackle(s, p);
      } else if (a === "shootStart" && b.owner === p) s.charge = 0;
    } else {
      p.think -= dt;
      if (p.think <= 0) aiThink(s, p);
      if (p.want) {
        const w = p.want; p.want = null;
        if (w.a === "shoot" && b.owner === p) shoot(s, p, w.x, w.pow);
        else if (w.a === "pass" && b.owner === p) pass(s, p, w.to);
        else if (w.a === "tackle") tackle(s, p);
      }
      if (p.gk) {
        if (p.dive > 0 && b.shot && b.shot.team !== p.team) p.dive -= dt;
        spd = b.shot && b.shot.team !== p.team && p.dive <= 0 ? P.GK_DIVE : 4.6;
      } else if (p.run && p.stam > 0.25) { sprinting = true; spd *= 1.18; }
      const dx = p.tx - p.x, dy = p.ty - p.y, d = len(dx, dy);
      const want = d < 0.2 ? 0 : Math.min(spd, d * (p.gk ? 6 : 3));
      dvx = d ? (dx / d) * want : 0; dvy = d ? (dy / d) * want : 0;
      if (p.gk && p.dive > 0) { dvx = 0; dvy = 0; }
      if (d > 0.3) { p.fx = dx / d; p.fy = dy / d; }
    }
    p.stam = sprinting ? Math.max(0, p.stam - p.drain * dt) : Math.min(1, p.stam + P.STAM_REGEN * dt * (0.7 + sk(p.a.sta) * 0.6));
    p.sprinting = sprinting;
    const acc = p.gk ? P.ACC * 2.2 : P.ACC;
    const ax = dvx - p.vx, ay = dvy - p.vy, al = len(ax, ay), maxA = acc * dt;
    if (al > maxA) { p.vx += (ax / al) * maxA; p.vy += (ay / al) * maxA; } else { p.vx = dvx; p.vy = dvy; }
    p.x = clamp(p.x + p.vx * dt, 0.5, P.W - 0.5); p.y = clamp(p.y + p.vy * dt, 0.5, P.L - 0.5);
    if (p.gk) {
      const og = ownGoalY(p.team);
      p.y = og === 0 ? clamp(p.y, 0.5, P.BOX) : clamp(p.y, P.L - P.BOX, P.L - 0.5);
      p.x = clamp(p.x, P.W / 2 - P.BOX, P.W / 2 + P.BOX);
    }
  }
  for (let i = 0; i < s.players.length; i++) for (let j = i + 1; j < s.players.length; j++) {
    const a = s.players[i], c = s.players[j], dx = c.x - a.x, dy = c.y - a.y, d = len(dx, dy);
    if (d > 0 && d < 0.9) { const push = (0.9 - d) / 2; a.x -= (dx / d) * push; a.y -= (dy / d) * push; c.x += (dx / d) * push; c.y += (dy / d) * push; }
  }

  if (b.owner) {
    const p = b.owner, sp = len(p.vx, p.vy), fx = sp > 0.5 ? p.vx / sp : p.fx, fy = sp > 0.5 ? p.vy / sp : p.fy;
    b.x = p.x + fx * 0.62; b.y = p.y + fy * 0.62; b.vx = p.vx; b.vy = p.vy; b.z = 0; b.vz = 0;
  } else {
    const sp = len(b.vx, b.vy);
    if (sp > 0) { const ns = Math.max(0, sp - P.FRICTION * dt); b.vx *= ns / sp; b.vy *= ns / sp; }
    b.vz -= 14 * dt; b.z = Math.max(0, b.z + b.vz * dt); if (b.z === 0 && b.vz < 0) b.vz = -b.vz * 0.35 > 1 ? -b.vz * 0.35 : 0;
    if (sp < 7) b.shot = null;
    const px0 = b.x, py0 = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt;
    for (const k of s.players) {
      if (!k.gk || k.stun > 0 || !b.shot || b.shot.team === k.team) continue;
      const dline = distLine(k.x, k.y, px0, py0, b.x, b.y);
      const reach = P.GK_REACH + sk(k.a.def) * 0.45;
      if (dline < reach) {
        const sp2 = len(b.vx, b.vy);
        const hold = sp2 < 19 && s.rand() < 0.6;
        if (hold) { b.owner = k; b.last = k; b.shot = null; k.hold = 0; emit(s, "save", { name: k.name, team: k.team, held: true }); }
        else { b.x = px0; b.y = py0; b.vx = (s.rand() - 0.5) * 14; b.vy = -b.vy * 0.35; b.vz = 2; b.last = k; b.shot = null; k.kickCd = 0.3; emit(s, "save", { name: k.name, team: k.team, held: false }); }
        return;
      }
    }
    const inMouth = Math.abs(b.x - P.W / 2) < P.GOAL_W / 2;
    if (b.y < 0 && inMouth) return goal(s, 0);
    if (b.y > P.L && inMouth) return goal(s, 1);
    if (b.x < 0.2) { b.x = 0.2; b.vx = Math.abs(b.vx) * P.BOUNCE; emit(s, "wall", {}); }
    if (b.x > P.W - 0.2) { b.x = P.W - 0.2; b.vx = -Math.abs(b.vx) * P.BOUNCE; emit(s, "wall", {}); }
    if (b.y < 0.2 && !inMouth) { b.y = 0.2; b.vy = Math.abs(b.vy) * P.BOUNCE; b.shot = null; emit(s, "wall", {}); }
    if (b.y > P.L - 0.2 && !inMouth) { b.y = P.L - 0.2; b.vy = -Math.abs(b.vy) * P.BOUNCE; b.shot = null; emit(s, "wall", {}); }
    let best = null, bd = 1e9;
    const bs = len(b.vx, b.vy);
    if (b.z < 1.2) for (const p of s.players) {
      if (p.stun > 0 || (p === b.last && p.kickCd > 0)) continue;
      if (b.shot && p.gk) continue;
      const d = len(p.x - b.x, p.y - b.y);
      let reach = P.CONTROL_R * (bs > 15 ? 0.7 : 1);
      if (!p.ctrl && b.last && b.last.team !== p.team) reach *= BRAIN[p.team].intercept * (0.85 + sk(p.a.def) * 0.25);
      if (d < reach && d < bd) { best = p; bd = d; }
    }
    if (best) {
      const prev = b.last;
      b.owner = best; b.last = best; b.shot = null;
      if (prev && prev.team !== best.team && bs > 8) emit(s, "intercept", { name: best.name, user: best.ctrl, team: best.team });
      else emit(s, "control", { name: best.name, user: best.ctrl, team: best.team });
      if (best.team === 0 && !best.gk && !best.ctrl) setCtrl(s, best);
    }
  }
}

function goal(s, team) {
  s.score[team]++;
  const b = s.ball, scorer = b.last;
  const own = scorer && scorer.team !== team;
  let assist = null;
  if (!own && s.lastPasser && s.lastPasser.team === team && s.lastPasser !== scorer && !s.lastPasser.gk) assist = s.lastPasser;
  if (scorer && !own) scorer.goals++;
  if (assist) assist.assists++;
  emit(s, "goal", { team, scorer: scorer ? scorer.name : "", scorerId: scorer && scorer.id, own, user: !!(scorer && scorer.team === 0 && !own && scorer.ctrl), assist: assist ? assist.name : null });
  b.owner = null; b.vx = b.vy = 0; b.shot = null; s.lastPasser = null;
  s.pause = P.GOAL_PAUSE; s.slow = 0.9; s.restartTeam = 1 - team;
}
