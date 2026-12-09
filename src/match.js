// Street Ball — 3-a-side cage match engine v2 (pure, top-down). Units: metres, seconds.
// Team 0 (yours) attacks toward y = 0. Team 1 attacks toward y = L.
// Each team: 3 outfield players + 1 goalkeeper (computer-controlled).
(function (root) {
  "use strict";
  const P = {
    W: 26, L: 40, GOAL_W: 5.6, CONTROL_R: 0.8, FRICTION: 6.5, BOUNCE: 0.62, ACC: 20,
    PASS_MIN: 9, PASS_MAX: 18, SHOT_MIN: 13, SHOT_MAX: 27, CHARGE_T: 0.7,
    TACKLE_R: 1.5, TACKLE_CD: 0.85, STUN: 0.6, KICK_CD: 0.3,
    SPRINT: 1.3, STAM_USE: 0.36, STAM_REGEN: 0.2,
    DUR: 120, GOAL_PAUSE: 1.8, DRIBBLE_SLOW: 0.86,
    GK_LINE: 1.1, GK_REACH: 0.95, GK_DIVE: 9,
  };
  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const len = (x, y) => Math.hypot(x, y);
  const goalY = (team) => (team === 0 ? 0 : P.L);
  const ownGoalY = (team) => (team === 0 ? P.L : 0);
  const FORM = [[0.5, 0.6], [0.22, 0.78], [0.78, 0.78]];

  // level 1..10 → AI sharpness for the opponents (your teammates stay at level 4)
  function diffK(k) {
    k = clamp(k, 0, 1);
    return { react: 0.24 - k * 0.15, aggro: 0.45 + k * 0.45, intercept: 1.1 + k * 0.5, speed: 1.02 + k * 0.08, gkReact: 0.26 - k * 0.14, aim: 1.05 - k * 0.45, smart: 0.5 + k * 0.5 };
  }
  // level 1 opponents already play properly; level 10 is ruthless
  const diff = (level) => diffK(0.25 + (clamp(level, 1, 10) - 1) / 9 * 0.75);

  function mkPlayer(team, idx, m, gk) {
    const r = clamp(m.rating || 65, 50, 95);
    return { team, idx, gk: !!gk, name: m.name, rating: r, me: false, ctrl: false, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0,
      speed: 6.5 + (r - 50) / 45 * 0.7, kickCd: 0, tackleCd: 0, stun: 0, think: 0, want: null, fx: 0, fy: team === 0 ? -1 : 1, hold: 0, dive: 0 };
  }

  function create(seed, home, away, opts) {
    opts = opts || {};
    const level = clamp(opts.level || 1, 1, 10);
    const s = { rand: rng(seed || 1), t: 0, clock: P.DUR, score: [0, 0], pause: 0, over: false, events: [], level,
      D: [diffK(0.3), diff(level)],
      ball: { x: P.W / 2, y: P.L / 2, vx: 0, vy: 0, owner: null, last: null, shot: null },
      players: [], userGoals: 0, userAssists: 0, saves: [0, 0], shots: [0, 0], lastPasser: null,
      stamina: 1, charge: null, input: { jx: 0, jy: 0, a: null, shootDown: false } };
    home.slice(0, 3).forEach((m, i) => s.players.push(mkPlayer(0, i, m)));
    away.slice(0, 3).forEach((m, i) => s.players.push(mkPlayer(1, i, m)));
    s.players.push(mkPlayer(0, 3, opts.homeKeeper || { name: "Keeper", rating: 66 }, true));
    s.players.push(mkPlayer(1, 3, opts.awayKeeper || { name: "Keeper", rating: 66 + level * 2.5 }, true));
    s.aiOnly = !!opts.aiOnly;
    s.players[0].me = true; s.players[0].ctrl = !s.aiOnly;
    for (const p of s.players) if (p.team === 1) p.speed *= s.D[1].speed;
    kickoff(s, 0);
    return s;
  }
  function emit(s, type, d) { s.events.push(Object.assign({ type, t: s.t }, d || {})); }
  const ctrlP = (s) => s.players.find((p) => p.ctrl);
  function setCtrl(s, p) { for (const q of s.players) q.ctrl = false; if (s.aiOnly) return; p.ctrl = true; s.charge = null; }

  function kickoff(s, team) {
    for (const p of s.players) {
      if (p.gk) { p.x = P.W / 2; p.y = p.team === 0 ? P.L - P.GK_LINE : P.GK_LINE; }
      else {
        const f = FORM[p.idx], fx = f[0] * P.W, fy = f[1] * P.L;
        p.x = p.team === 0 ? fx : P.W - fx; p.y = p.team === 0 ? fy : P.L - fy;
      }
      p.vx = p.vy = 0; p.stun = 0; p.kickCd = 0; p.tackleCd = 0.5; p.hold = 0; p.dive = 0;
    }
    const st = s.players.find((p) => p.team === team && p.idx === 0);
    st.x = P.W / 2; st.y = P.L / 2 + (team === 0 ? 0.8 : -0.8);
    Object.assign(s.ball, { x: P.W / 2, y: P.L / 2, vx: 0, vy: 0, owner: st, last: st, shot: null });
    setCtrl(s, s.players.find((p) => p.me));
  }

  const mates = (s, p) => s.players.filter((q) => q.team === p.team && q !== p && !q.gk);
  const opps = (s, p) => s.players.filter((q) => q.team !== p.team);
  function distLine(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1; const t = clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1); return len(px - (ax + t * dx), py - (ay + t * dy)); }
  function laneOpen(s, p, x, y, margin) { return opps(s, p).every((o) => distLine(o.x, o.y, p.x, p.y, x, y) > margin); }

  function kick(s, p, vx, vy, kind, extra) {
    const b = s.ball; b.owner = null; b.vx = vx; b.vy = vy; b.last = p; p.kickCd = P.KICK_CD;
    b.shot = kind === "shot" ? { team: p.team, by: p } : null;
    if (kind === "pass") s.lastPasser = p;
    emit(s, kind, Object.assign({ team: p.team, name: p.name, user: p.ctrl }, extra || {}));
  }
  function pass(s, p, target, lead) {
    const ld = lead == null ? 0.4 : lead;
    const tx = clamp(target.x + target.vx * ld, 0.6, P.W - 0.6), ty = clamp(target.y + target.vy * ld, 0.6, P.L - 0.6);
    const d = len(tx - p.x, ty - p.y) || 1, v = clamp(d * 1.15 + 5, P.PASS_MIN, P.PASS_MAX);
    kick(s, p, ((tx - p.x) / d) * v, ((ty - p.y) / d) * v, "pass", { to: target.name });
  }
  function shoot(s, p, aimX, power, errMul) {
    const gy = goalY(p.team), skill = (p.rating - 50) / 45;
    const ax = clamp(aimX, P.W / 2 - P.GOAL_W / 2 + 0.25, P.W / 2 + P.GOAL_W / 2 - 0.25);
    const dist = len(ax - p.x, gy - p.y);
    const press = Math.min(...opps(s, p).filter((o) => !o.gk).map((o) => len(o.x - p.x, o.y - p.y)));
    const over = power > 0.85 ? (power - 0.85) * 6 : 0;
    const err = (1 - skill * 0.35) * (0.45 + dist / 16) * (1 + over + (press < 1.6 ? 0.6 : 0)) * (errMul || 1) * (s.rand() - 0.5) * 2.4;
    const tx = ax + err, d = len(tx - p.x, gy - p.y) || 1;
    const v = P.SHOT_MIN + (P.SHOT_MAX - P.SHOT_MIN) * clamp(power, 0, 1);
    s.shots[p.team]++;
    kick(s, p, ((tx - p.x) / d) * v, ((gy - p.y) / d) * v, "shot", { power });
  }
  function tackle(s, p) {
    if (p.tackleCd > 0 || p.stun > 0) return;
    p.tackleCd = P.TACKLE_CD;
    const c = s.ball.owner;
    if (!c || c.team === p.team || len(c.x - p.x, c.y - p.y) > P.TACKLE_R) { emit(s, "whiff", { user: p.ctrl }); p.stun = 0.3; return; }
    const dirY = c.team === 0 ? -1 : 1, behind = (p.y - c.y) * dirY < -0.2;
    const chance = clamp(0.5 + (p.rating - c.rating) / 160 + (behind ? -0.18 : 0.06) + (c.ctrl ? 0.04 : 0) - (p.ctrl ? 0.02 : 0), 0.2, 0.78);
    if (s.rand() < chance) {
      const dir = p.team === 0 ? -1 : 1;
      s.ball.owner = null; s.ball.last = p; s.ball.shot = null; s.ball.vx = (s.rand() - 0.5) * 6; s.ball.vy = dir * (3 + s.rand() * 3);
      c.stun = 0.45; c.kickCd = 0.4;
      emit(s, "tackle", { name: p.name, victim: c.name, user: p.ctrl, victimUser: c.ctrl });
    } else { p.stun = P.STUN; emit(s, "missTackle", { name: p.name, victim: c.name, user: p.ctrl }); }
  }

  function aiThink(s, p) {
    const D = s.D[p.team], b = s.ball, gy = goalY(p.team), og = ownGoalY(p.team), dirY = p.team === 0 ? -1 : 1;
    p.think = D.react + (95 - p.rating) / 45 * 0.05 + s.rand() * 0.06;
    p.want = null;
    if (p.gk) return gkThink(s, p, D);
    if (b.owner === p) {
      const keeper = s.players.find((q) => q.gk && q.team !== p.team);
      const dGoal = len(P.W / 2 - p.x, gy - p.y);
      const press = Math.min(...opps(s, p).filter((o) => !o.gk).map((o) => len(o.x - p.x, o.y - p.y)));
      const far = keeper.x < P.W / 2 ? 1 : -1;
      const aim = P.W / 2 + far * (P.GOAL_W / 2 - 0.6 + (1 - D.smart) * 0.8 * (s.rand() - 0.5));
      if (dGoal < 13 && laneOpen(s, p, aim, gy, 0.9) && s.rand() < 0.55 + D.smart * 0.3) { p.want = { a: "shoot", x: aim, pow: 0.6 + s.rand() * 0.3 }; return; }
      if (dGoal < 7.5) { p.want = { a: "shoot", x: aim, pow: 0.7 }; return; }
      if (press < 2.5) {
        const prog = (m) => m.y * dirY;
        const opts = mates(s, p).filter((m) => laneOpen(s, p, m.x, m.y, 1.1));
        const fwd = opts.sort((a, c) => prog(c) - prog(a))[0];
        if (fwd && s.rand() < 0.6 + D.smart * 0.3) { p.want = { a: "pass", to: fwd }; return; }
      }
      const near = opps(s, p).filter((o) => !o.gk).sort((a, c) => len(a.x - p.x, a.y - p.y) - len(c.x - p.x, c.y - p.y))[0];
      let tx = P.W / 2 + (p.x - P.W / 2) * 0.4, ty = gy;
      if (near && len(near.x - p.x, near.y - p.y) < 4) tx = p.x + (p.x - near.x) * (1.2 + D.smart) + (s.rand() - 0.5) * 3 * D.smart;
      p.tx = clamp(tx, 1.2, P.W - 1.2); p.ty = ty; return;
    }
    const mine = b.owner && b.owner.team === p.team, theirs = b.owner && b.owner.team !== p.team;
    const outfield = s.players.filter((q) => q.team === p.team && !q.gk);
    if (!b.owner) {
      const order = outfield.slice().sort((a, c) => len(a.x - b.x, a.y - b.y) - len(c.x - b.x, c.y - b.y));
      const first = order[0] === p || (order[0].ctrl && order[1] === p && len(p.x - b.x, p.y - b.y) < 8);
      if (first) { p.tx = b.x + b.vx * 0.3; p.ty = b.y + b.vy * 0.3; }
      else { p.tx = clamp(b.x + (p.idx === 1 ? -6 : 6), 2, P.W - 2); p.ty = clamp(b.y - dirY * 5, 2, P.L - 2); }
      return;
    }
    if (mine) {
      const c = b.owner, side = p.idx === 1 ? -1 : 1;
      const runner = outfield.filter((q) => q !== c && !q.ctrl).indexOf(p) === 0;
      p.tx = clamp(c.x + side * (6 + D.smart * 2), 2, P.W - 2);
      p.ty = clamp(c.y + dirY * (runner ? 7 + D.smart * 4 : -4), 3, P.L - 3);
      return;
    }
    if (theirs) {
      const c = b.owner;
      const def = outfield.filter((q) => !q.ctrl).sort((a, q) => len(a.x - c.x, a.y - c.y) - len(q.x - c.x, q.y - c.y));
      const presser = def[0] === p;
      if (presser) {
        const dx = P.W / 2 - c.x, dy = og - c.y, dd = len(dx, dy) || 1;
        p.tx = c.x + (dx / dd) * 1.1; p.ty = c.y + (dy / dd) * 1.1;
        if (len(c.x - p.x, c.y - p.y) < P.TACKLE_R * 0.95 && p.tackleCd <= 0 && s.rand() < D.aggro) p.want = { a: "tackle" };
      } else {
        const atk = s.players.filter((q) => q.team !== p.team && !q.gk && q !== c).sort((a, q) => len(a.x - P.W / 2, a.y - og) - len(q.x - P.W / 2, q.y - og));
        const t = atk[def.indexOf(p) - 1] || atk[0];
        if (t) { const k = 0.35 + D.smart * 0.3; p.tx = t.x + (c.x - t.x) * k * 0.5 + (P.W / 2 - t.x) * 0.1; p.ty = t.y + (og - t.y) * 0.18 + (c.y - t.y) * k * 0.3; }
        else { p.tx = P.W / 2; p.ty = og + (c.y - og) * 0.4; }
      }
    }
  }

  function gkThink(s, p, D) {
    const b = s.ball, og = ownGoalY(p.team);
    p.think = 0.05;
    if (b.owner === p) {
      p.hold += 0.05;
      if (p.hold > 0.8) {
        const opts = mates(s, p).filter((m) => laneOpen(s, p, m.x, m.y, 1.4));
        const to = (opts.length ? opts : mates(s, p)).sort((a, c) => Math.abs(a.y - og) - Math.abs(c.y - og)).pop();
        if (to) pass(s, p, to, 0.2);
        p.hold = 0;
      }
      return;
    }
    const inbound = b.shot && b.shot.team !== p.team && (og === 0 ? b.vy < 0 : b.vy > 0);
    if (inbound) {
      if (p.dive <= 0) p.dive = D.gkReact + (95 - p.rating) / 45 * 0.06;
      const ty = og === 0 ? P.GK_LINE : P.L - P.GK_LINE;
      const tt = (ty - b.y) / (b.vy || 1e-6);
      p.tx = clamp(b.x + b.vx * Math.max(0, tt), P.W / 2 - P.GOAL_W / 2 - 0.3, P.W / 2 + P.GOAL_W / 2 + 0.3);
      p.ty = ty;
      return;
    }
    p.dive = 0;
    const boxY = og === 0 ? 4.5 : P.L - 4.5;
    const inBox = og === 0 ? b.y < boxY : b.y > boxY;
    if (!b.owner && inBox && Math.abs(b.x - P.W / 2) < 4.5) { p.tx = b.x; p.ty = b.y; return; }
    const off = clamp(len(b.x - P.W / 2, b.y - og) / 10, 0.4, 2.2);
    const dx = b.x - P.W / 2, dy = b.y - og, d = len(dx, dy) || 1;
    p.tx = clamp(P.W / 2 + (dx / d) * off, P.W / 2 - P.GOAL_W / 2 + 0.3, P.W / 2 + P.GOAL_W / 2 - 0.3);
    p.ty = og + (dy / d) * off + (og === 0 ? 0.6 : -0.6);
  }

  function step(s, dt) {
    if (s.over) return;
    s.t += dt;
    if (s.pause > 0) { s.pause -= dt; if (s.pause <= 0) kickoff(s, s.restartTeam); return; }
    s.clock -= dt;
    if (s.clock <= 0) { s.clock = 0; s.over = true; emit(s, "fulltime", { score: s.score.slice() }); return; }
    const b = s.ball, inp = s.input, me = ctrlP(s);

    if (s.charge != null) {
      s.charge += dt / P.CHARGE_T;
      if (b.owner !== me) s.charge = null;
      else if (!inp.shootDown || s.charge >= 1.25) {
        const pw = Math.min(1, s.charge);
        const gx = P.W / 2 + clamp(inp.jx, -1, 1) * (P.GOAL_W / 2 - 0.35);
        shoot(s, me, gx, 0.35 + pw * 0.65, 1);
        s.charge = null;
      }
    }

    for (const p of s.players) {
      p.kickCd = Math.max(0, p.kickCd - dt); p.tackleCd = Math.max(0, p.tackleCd - dt);
      if (p.stun > 0) { p.stun -= dt; p.vx *= 0.85; p.vy *= 0.85; p.x += p.vx * dt; p.y += p.vy * dt; continue; }
      let dvx, dvy, spd = p.speed * (b.owner === p ? P.DRIBBLE_SLOW : 1);
      if (p.ctrl) {
        const m = Math.min(1, len(inp.jx, inp.jy));
        const sprinting = m > 0.9 && s.stamina > 0.05;
        if (sprinting) { spd *= P.SPRINT; s.stamina = Math.max(0, s.stamina - P.STAM_USE * dt); }
        else s.stamina = Math.min(1, s.stamina + P.STAM_REGEN * dt);
        dvx = inp.jx * spd; dvy = inp.jy * spd;
        if (m > 0.15) { p.fx = inp.jx / (m || 1); p.fy = inp.jy / (m || 1); }
        const a = inp.a; inp.a = null;
        if (a === "primary") { if (b.owner === p) { const t = userPassTarget(s, p); if (t) pass(s, p, t); } else tackle(s, p); }
        else if (a === "shootStart" && b.owner === p) s.charge = 0;
        else if (a === "switch" && !(b.owner && b.owner.team === p.team)) {
          const cand = s.players.filter((q) => q.team === p.team && !q.gk && q !== p).sort((x, y) => len(x.x - b.x, x.y - b.y) - len(y.x - b.x, y.y - b.y))[0];
          if (cand) { setCtrl(s, cand); emit(s, "switch", { name: cand.name }); }
        }
      } else {
        p.think -= dt;
        if (p.think <= 0) aiThink(s, p);
        if (p.want) {
          const w = p.want; p.want = null;
          if (w.a === "shoot" && b.owner === p) shoot(s, p, w.x, w.pow, s.D[p.team].aim);
          else if (w.a === "pass" && b.owner === p) pass(s, p, w.to);
          else if (w.a === "tackle") tackle(s, p);
        }
        if (p.gk) {
          const diving = p.dive > 0 && b.shot && b.shot.team !== p.team;
          if (diving) p.dive -= dt;
          spd = b.shot && b.shot.team !== p.team && p.dive <= 0 ? P.GK_DIVE : 4.5;
        }
        const dx = p.tx - p.x, dy = p.ty - p.y, d = len(dx, dy);
        const want = d < 0.2 ? 0 : Math.min(spd, d * (p.gk ? 6 : 3));
        dvx = d ? (dx / d) * want : 0; dvy = d ? (dy / d) * want : 0;
        if (p.gk && p.dive > 0) { dvx = 0; dvy = 0; }
        if (d > 0.3) { p.fx = dx / d; p.fy = dy / d; }
      }
      const acc = p.gk ? P.ACC * 2.2 : P.ACC;
      const ax = dvx - p.vx, ay = dvy - p.vy, al = len(ax, ay), maxA = acc * dt;
      if (al > maxA) { p.vx += (ax / al) * maxA; p.vy += (ay / al) * maxA; } else { p.vx = dvx; p.vy = dvy; }
      p.x = clamp(p.x + p.vx * dt, 0.5, P.W - 0.5); p.y = clamp(p.y + p.vy * dt, 0.5, P.L - 0.5);
      if (p.gk) { const og = ownGoalY(p.team), lim = 5; p.y = og === 0 ? clamp(p.y, 0.5, lim) : clamp(p.y, P.L - lim, P.L - 0.5); p.x = clamp(p.x, P.W / 2 - 5, P.W / 2 + 5); }
    }
    for (let i = 0; i < s.players.length; i++) for (let j = i + 1; j < s.players.length; j++) {
      const a = s.players[i], c = s.players[j], dx = c.x - a.x, dy = c.y - a.y, d = len(dx, dy);
      if (d > 0 && d < 0.9) { const push = (0.9 - d) / 2; a.x -= (dx / d) * push; a.y -= (dy / d) * push; c.x += (dx / d) * push; c.y += (dy / d) * push; }
    }

    if (b.owner) {
      const p = b.owner, sp = len(p.vx, p.vy), fx = sp > 0.5 ? p.vx / sp : p.fx, fy = sp > 0.5 ? p.vy / sp : p.fy;
      b.x = p.x + fx * 0.62; b.y = p.y + fy * 0.62; b.vx = p.vx; b.vy = p.vy;
    } else {
      const sp = len(b.vx, b.vy);
      if (sp > 0) { const ns = Math.max(0, sp - P.FRICTION * dt); b.vx *= ns / sp; b.vy *= ns / sp; }
      if (sp < 7) b.shot = null;
      const px0 = b.x, py0 = b.y;
      b.x += b.vx * dt; b.y += b.vy * dt;
      // keepers first: save anything that passes within reach
      for (const k of s.players) {
        if (!k.gk || k.stun > 0 || !b.shot || b.shot.team === k.team) continue;
        const dline = distLine(k.x, k.y, px0, py0, b.x, b.y);
        const reach = P.GK_REACH + (k.rating - 60) / 100;
        if (dline < reach) {
          const sp2 = len(b.vx, b.vy);
          const hold = sp2 < 19 && s.rand() < 0.65;
          s.saves[k.team]++;
          if (hold) { b.owner = k; b.last = k; b.shot = null; k.hold = 0; emit(s, "save", { name: k.name, team: k.team, held: true }); }
          else { b.x = px0; b.y = py0; b.vx = (s.rand() - 0.5) * 14; b.vy = -b.vy * 0.35; b.last = k; b.shot = null; k.kickCd = 0.3; emit(s, "save", { name: k.name, team: k.team, held: false }); }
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
      for (const p of s.players) {
        if (p.stun > 0 || (p === b.last && p.kickCd > 0)) continue;
        if (b.shot && p.gk) continue;
        const d = len(p.x - b.x, p.y - b.y);
        let reach = P.CONTROL_R * (bs > 14 ? 0.7 : 1);
        if (!p.ctrl && b.last && b.last.team !== p.team) reach *= s.D[p.team].intercept;
        if (d < reach && d < bd) { best = p; bd = d; }
      }
      if (best) {
        const prev = b.last;
        b.owner = best; b.last = best; b.shot = null;
        if (prev && prev.team !== best.team && bs > 8) emit(s, "intercept", { name: best.name, user: best.ctrl });
        else emit(s, "control", { name: best.name, user: best.ctrl });
        if (best.team === 0 && !best.gk && !best.ctrl) setCtrl(s, best);
      }
    }
  }

  function userPassTarget(s, p) {
    const ms = mates(s, p);
    const m = len(s.input.jx, s.input.jy);
    const fx = m > 0.2 ? s.input.jx / m : p.fx, fy = m > 0.2 ? s.input.jy / m : p.fy;
    let best = null, bv = -1e9;
    for (const q of ms) {
      const dx = q.x - p.x, dy = q.y - p.y, d = len(dx, dy) || 1;
      const align = (dx * fx + dy * fy) / d;
      const v = align * 2 + (laneOpen(s, p, q.x, q.y, 1.0) ? 1 : 0) - d / 30;
      if (v > bv) { bv = v; best = q; }
    }
    return best;
  }

  function goal(s, team) {
    s.score[team]++;
    const b = s.ball, scorer = b.last;
    const own = scorer && scorer.team !== team;
    let assist = null;
    if (!own && s.lastPasser && s.lastPasser.team === team && s.lastPasser !== scorer && !s.lastPasser.gk) assist = s.lastPasser;
    const userScored = scorer && scorer.team === 0 && !own && (scorer.me || scorer.ctrl);
    if (userScored) s.userGoals++;
    if (assist && assist.team === 0 && (assist.me || assist.ctrl)) s.userAssists++;
    emit(s, "goal", { team, scorer: scorer ? scorer.name : "", own, user: userScored, assist: assist ? assist.name : null });
    b.owner = null; b.vx = b.vy = 0; b.shot = null; s.lastPasser = null;
    s.pause = P.GOAL_PAUSE; s.restartTeam = 1 - team;
  }

  const api = { P, create, step, rng, userPassTarget, diff };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Match = api;
})(typeof window !== "undefined" ? window : globalThis);
