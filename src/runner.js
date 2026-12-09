// Street Ball — Dribble Run engine v2 (pure, no DOM). Units: metres and seconds.
// Lanes x = -1, 0, 1. Player at z = 0; the world scrolls toward the player.
(function (root) {
  "use strict";
  const P = {
    V0: 11, V_ADD: 13, V_TAU: 80,
    GAP0: 1.25, GAP_MIN: 0.6, GAP_TAU: 100,
    SPAWN_Z: 80, LANE_TIME: 0.13, AIR: 0.6, FLICK_CD: 0.12,
    BODY: 0.45, HALF_W: 0.55,
    LEN: { okada: 1.8, keke: 2.6, gutter: 1.8, defender: 0.9, blocker: 1.1, stall: 5.5, keeper: 0.6 },
    BONUS: { defender: 25, gutter: 8, goal: 150, near: 6, perfect: 10 },
    GOAL_EVERY: 650, SHOT_V: 34, SHOOT_MIN: 6, SHOOT_MAX: 26,
    COMBO_STEP: 3, COMBO_MAX: 5, COMBO_DECAY: 7,
    WATER: 3.0, CROWD: 7, SHIELD_IFRAMES: 0.8,
  };
  const FLICKABLE = { gutter: true, defender: true };
  const HARD = { okada: true, keke: true, blocker: true, stall: true };
  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const speedAt = (t) => P.V0 + P.V_ADD * (1 - Math.exp(-t / P.V_TAU));
  const gapAt = (t) => P.GAP_MIN + (P.GAP0 - P.GAP_MIN) * Math.exp(-t / P.GAP_TAU);

  const DEFAULT_SQUAD = [
    { name: "Tunde", rating: 62 }, { name: "Emeka", rating: 70 }, { name: "Musa", rating: 74 },
    { name: "Segun", rating: 66 }, { name: "Ibrahim", rating: 80 }, { name: "Chidi", rating: 58 },
  ];

  // perks: { water: lvl, crowd: lvl, magnet: lvl, pads: lvl } (0-5), bought with coins
  function create(seed, squad, perks) {
    const pk = Object.assign({ water: 0, crowd: 0, magnet: 0, pads: 0 }, perks || {});
    return {
      rand: rng(seed || 1), t: 0, dist: 0, speed: P.V0, lane: 0, x: 0, air: 0, cd: 0, laneAt: -9,
      obs: [], nextRow: 22, nextGoal: P.GOAL_EVERY, score: 0, over: false, cause: null,
      combo: 1, comboPts: 0, comboIdle: 0, shield: pk.pads >= 3, iframes: 0, water: 0, crowd: 0,
      perks: pk, coins: 0, shot: null, inGoal: false,
      stats: { nutmegs: 0, perfect: 0, goals: 0, shots: 0, near: 0, gutters: 0, coins: 0, powerups: 0, maxCombo: 1, blocked: 0 },
      squad: squad && squad.length ? squad : DEFAULT_SQUAD, events: [], rows: 0,
    };
  }
  function emit(s, type, d) { s.events.push(Object.assign({ type, t: s.t }, d || {})); }
  const mult = (s) => s.combo * (s.crowd > 0 ? 2 : 1);

  function addCombo(s, pts) {
    s.comboPts += pts; s.comboIdle = 0;
    while (s.comboPts >= P.COMBO_STEP && s.combo < P.COMBO_MAX) { s.comboPts -= P.COMBO_STEP; s.combo++; emit(s, "comboUp", { combo: s.combo }); }
    if (s.combo >= P.COMBO_MAX) s.comboPts = Math.min(s.comboPts, P.COMBO_STEP);
    s.stats.maxCombo = Math.max(s.stats.maxCombo, s.combo);
  }
  function bonus(s, n) { s.score += n * mult(s); }

  function input(s, action) {
    if (s.over) return;
    if (action === "left" && s.lane > -1) { s.lane--; s.laneAt = s.t; emit(s, "lane", { dir: -1 }); }
    else if (action === "right" && s.lane < 1) { s.lane++; s.laneAt = s.t; emit(s, "lane", { dir: 1 }); }
    else if (action === "flick") {
      // in a goal section with the goal in range, flick = shoot
      const g = s.obs.find((o) => o.kind === "goal" && !o.done);
      if (g && !s.shot && g.z <= P.SHOOT_MAX && g.z >= P.SHOOT_MIN) {
        s.shot = { lane: s.lane, x: s.x, z: 0, h: 0, target: g, t: 0 };
        s.stats.shots++;
        emit(s, "shoot", {});
        return;
      }
      if (s.air <= 0 && s.cd <= 0) { s.air = P.AIR; s.airStart = s.t; emit(s, "flick", {}); }
    }
  }

  const pick = (s, arr) => arr[Math.floor(s.rand() * arr.length)];
  function defender(s, lane, z) {
    const m = pick(s, s.squad), r = clamp(m.rating || 65, 50, 95);
    return { kind: "defender", lane, x: lane, z, len: P.LEN.defender, name: m.name, rating: r,
      slides: s.rand() < 0.25 + (r - 55) / 35 * 0.45, slid: false, passed: false };
  }
  function vehicle(s, lane, z, weave) {
    const k = s.rand() < 0.55 ? "okada" : "keke";
    const o = { kind: k, lane, x: lane, z, len: P.LEN[k], passed: false, tint: Math.floor(s.rand() * 4) };
    if (k === "okada" && weave) { const to = lane === 0 ? (s.rand() < 0.5 ? -1 : 1) : 0; o.weaveTo = to; o.weaving = false; }
    return o;
  }
  function coinLine(s, lane, z, n, arcOver) {
    for (let i = 0; i < n; i++) {
      const zz = z + i * 2.2;
      let h = 0;
      if (arcOver != null) { const c = (i - (n - 1) / 2) / ((n - 1) / 2 || 1); h = 1.4 * (1 - c * c); }
      s.obs.push({ kind: "coin", lane, x: lane, z: zz, len: 0.4, h, passed: false });
    }
  }

  // Fairness: a new row plus anything hard still close ahead must leave a reachable free lane.
  function hardLanes(o) { const L = new Set(); if (HARD[o.kind]) { L.add(Math.round(o.lane)); if (o.weaveTo != null) L.add(o.weaveTo); } return L; }
  function spawnRow(s, z) {
    const before = s.obs.length;
    spawnRowRaw(s, z);
    const fresh = s.obs.slice(before);
    const near = s.obs.slice(0, before).filter((o) => HARD[o.kind] && !o.passed && z - (o.z + o.len) < s.speed * 0.95 && o.z + o.len > z - s.speed * 1.6);
    const blocked = new Set();
    for (const o of near.concat(fresh)) for (const L of hardLanes(o)) blocked.add(L);
    if (blocked.size >= 3) {
      // drop the fresh hard obstacles until a lane opens
      for (const o of fresh.filter((o) => HARD[o.kind])) {
        s.obs.splice(s.obs.indexOf(o), 1);
        const b2 = new Set(); for (const q of s.obs.filter((q) => HARD[q.kind] && !q.passed && Math.abs(q.z - z) < s.speed * 0.95)) for (const L of hardLanes(q)) b2.add(L);
        if (b2.size < 3) break;
      }
    }
  }
  function spawnRowRaw(s, z) {
    const t = s.t, r = s.rand(), late = clamp(t / 70, 0, 1);
    const lanes = [-1, 0, 1].sort(() => s.rand() - 0.5);
    const add = (o) => s.obs.push(o);
    s.rows++;
    if (s.rows <= 2) { add(vehicle(s, lanes[0], z)); coinLine(s, lanes[1], z - 6, 5); return; }
    // free lane gets coins sometimes
    const coinChance = 0.45;
    if (r < 0.16) { add(vehicle(s, lanes[0], z, late > 0.15 && s.rand() < 0.5)); if (s.rand() < coinChance) coinLine(s, lanes[1], z - 4, 5); }
    else if (r < 0.32) { add(vehicle(s, lanes[0], z)); add(vehicle(s, lanes[1], z + s.rand() * 1.5)); if (s.rand() < coinChance) coinLine(s, lanes[2], z - 3, 4); }
    else if (r < 0.46) {
      const n = t < 15 ? 1 : s.rand() < 0.3 + late * 0.35 ? 3 : s.rand() < 0.5 ? 2 : 1;
      for (let i = 0; i < n; i++) add({ kind: "gutter", lane: lanes[i], x: lanes[i], z, len: P.LEN.gutter, passed: false });
      if (s.rand() < 0.55) coinLine(s, lanes[0], z - 4.5, 5, true);
    }
    else if (r < 0.6) add(defender(s, lanes[0], z));
    else if (r < 0.68 && t > 12) { add(defender(s, lanes[0], z)); add(defender(s, lanes[1], z + 0.3)); }
    else if (r < 0.76 && t > 18) { const b = defender(s, lanes[0], z); b.kind = "blocker"; b.len = P.LEN.blocker; b.slides = false; add(b); if (s.rand() < 0.5) add(defender(s, lanes[1], z + 4)); }
    else if (r < 0.84 && t > 25) { add({ kind: "stall", lane: lanes[0], x: lanes[0], z, len: P.LEN.stall, passed: false, tint: Math.floor(s.rand() * 4) }); if (s.rand() < 0.6) add({ kind: "stall", lane: lanes[1], x: lanes[1], z: z + 7, len: P.LEN.stall, passed: false, tint: Math.floor(s.rand() * 4) }); coinLine(s, lanes[2], z, 6); }
    else if (r < 0.9) { const pw = s.rand(); add({ kind: "power", type: pw < 0.4 ? "pads" : pw < 0.72 ? "water" : "crowd", lane: lanes[0], x: lanes[0], z, len: 0.6, h: 0.6, passed: false }); add(vehicle(s, lanes[1], z + 3)); }
    else { add(vehicle(s, lanes[0], z, late > 0.2)); add(defender(s, lanes[1], z + 0.5)); if (late > 0.5 && s.rand() < 0.4) add({ kind: "gutter", lane: lanes[2], x: lanes[2], z, len: P.LEN.gutter, passed: false }); }
  }

  function spawnGoal(s) {
    const m = pick(s, s.squad);
    s.obs.push({ kind: "goal", lane: 0, x: 0, z: P.SPAWN_Z, len: 0.3, done: false, passed: false,
      keeper: { x: 0, target: 0, name: m.name, rating: clamp(m.rating || 65, 50, 95), shuffle: 0, dive: null } });
    s.inGoal = true;
    emit(s, "goalAhead", { name: m.name });
  }

  function hurt(s, o) {
    if (s.water > 0) { o.passed = true; s.stats.blocked++; emit(s, "smash", { kind: o.kind }); bonus(s, 5); return; }
    if (s.iframes > 0) { o.passed = true; return; }
    if (s.shield) { s.shield = false; s.iframes = P.SHIELD_IFRAMES; o.passed = true; s.combo = 1; s.comboPts = 0; emit(s, "shieldBreak", { kind: o.kind }); return; }
    s.over = true; s.cause = o; emit(s, "crash", { kind: o.kind, name: o.name });
  }

  function step(s, dt) {
    if (s.over) return;
    s.t += dt;
    const boost = s.water > 0 ? 1.35 : 1;
    s.speed = speedAt(s.t) * (s.inGoal ? 0.8 : 1) * boost;
    const dz = s.speed * dt;
    s.dist += dz;
    s.score += dz * mult(s);
    const dx = s.lane - s.x, mv = dt / P.LANE_TIME;
    s.x = Math.abs(dx) <= mv ? s.lane : s.x + Math.sign(dx) * mv;
    if (s.air > 0) { s.air -= dt; if (s.air <= 0) { s.air = 0; s.cd = P.FLICK_CD; emit(s, "land", {}); } }
    else if (s.cd > 0) s.cd -= dt;
    if (s.water > 0) s.water -= dt;
    if (s.crowd > 0) s.crowd -= dt;
    if (s.iframes > 0) s.iframes -= dt;
    s.comboIdle += dt;
    if (s.comboIdle > P.COMBO_DECAY && s.combo > 1) { s.combo--; s.comboPts = 0; s.comboIdle = 0; emit(s, "comboDown", { combo: s.combo }); }

    // spawning: goal sections replace normal rows
    if (!s.inGoal && s.dist >= s.nextGoal) { spawnGoal(s); s.nextGoal += P.GOAL_EVERY; s.nextRow = s.speed * 3.2; }
    s.nextRow -= dz;
    if (s.nextRow <= 0 && !s.inGoal) { spawnRow(s, P.SPAWN_Z); s.nextRow = s.speed * gapAt(s.t); }
    else if (s.nextRow <= 0) s.nextRow = s.speed * 0.5;

    const magnet = s.perks.magnet > 0 ? 0.55 + s.perks.magnet * 0.25 : 0;
    for (const o of s.obs) {
      o.z -= dz;
      if (o.kind === "defender") {
        const tta = o.z / s.speed;
        if (o.slides && !o.slid && tta < 0.8 && tta > 0.25 && Math.abs(s.lane - o.lane) === 1) { o.slid = true; o.lane = s.lane; emit(s, "slide", { name: o.name }); }
      }
      if (o.weaveTo != null) {
        const tta = o.z / s.speed;
        if (!o.weaving && tta < 1.0) { o.weaving = true; o.lane = o.weaveTo; }
      }
      if (o.x !== o.lane) { const d = o.lane - o.x, m = dt / (o.kind === "okada" ? 0.42 : 0.22); o.x = Math.abs(d) <= m ? o.lane : o.x + Math.sign(d) * m; }

      if (o.kind === "goal") { goalTick(s, o, dt); continue; }
      if (o.passed) continue;
      const zOverlap = o.z < P.BODY && o.z + o.len > -P.BODY;
      if (o.kind === "coin") {
        const reach = P.HALF_W + magnet;
        if (zOverlap && Math.abs(o.x - s.x) < reach && (o.h < 0.5 || s.air > 0)) { o.passed = true; s.coins++; s.stats.coins++; bonus(s, 1); emit(s, "coin", {}); }
        else if (o.z + o.len < -P.BODY) o.passed = true;
        continue;
      }
      if (o.kind === "power") {
        if (zOverlap && Math.abs(o.x - s.x) < P.HALF_W + 0.1) {
          o.passed = true; s.stats.powerups++;
          if (o.type === "pads") s.shield = true;
          else if (o.type === "water") s.water = P.WATER + s.perks.water * 0.5;
          else s.crowd = P.CROWD + s.perks.crowd * 1.5;
          emit(s, "power", { kind: o.type });
        } else if (o.z + o.len < -P.BODY) o.passed = true;
        continue;
      }
      if (zOverlap && Math.abs(o.x - s.x) < P.HALF_W + (o.kind === "keke" || o.kind === "blocker" ? 0.15 : 0)) {
        if (FLICKABLE[o.kind] && s.air > 0) {
          o.passed = true;
          const tight = s.t - s.airStart > P.AIR * 0.45; // flicked late = perfect
          if (o.kind === "defender") { s.stats.nutmegs++; bonus(s, P.BONUS.defender); addCombo(s, tight ? 2 : 1); }
          else { s.stats.gutters++; bonus(s, P.BONUS.gutter); addCombo(s, tight ? 1 : 0.5); }
          if (tight) { s.stats.perfect++; bonus(s, P.BONUS.perfect); }
          emit(s, o.kind === "defender" ? "beat" : "clear", { name: o.name, perfect: tight });
        } else hurt(s, o);
        if (s.over) break;
        continue;
      }
      if (o.z + o.len < -P.BODY) {
        o.passed = true;
        if (HARD[o.kind] && Math.abs(o.x - s.x) < 1.15 && s.t - s.laneAt < 0.6) { s.stats.near++; bonus(s, P.BONUS.near); addCombo(s, 0.5); emit(s, "near", { kind: o.kind }); }
      }
    }
    s.obs = s.obs.filter((o) => o.z + o.len > -6);
  }

  function goalTick(s, g, dt) {
    const k = g.keeper;
    // keeper shuffles across the goal while you approach; better keepers read your lane
    if (!s.shot && !g.done) {
      k.shuffle -= dt;
      if (k.shuffle <= 0) {
        const read = (k.rating - 50) / 45 * 0.6;
        k.target = s.rand() < read ? s.lane : [-1, 0, 1][Math.floor(s.rand() * 3)];
        k.shuffle = 0.55 + s.rand() * 0.35;
      }
    }
    if (s.shot && !g.done) {
      const sh = s.shot;
      sh.t += dt; sh.z += P.SHOT_V * dt;
      sh.h = Math.sin(Math.min(1, sh.z / Math.max(1, g.z)) * Math.PI) * 1.1;
      // keeper reacts after a delay that shrinks with rating
      if (!k.dive && sh.t > 0.34 - (k.rating - 50) / 45 * 0.12) { k.dive = { to: sh.lane }; k.target = sh.lane; }
      if (sh.z >= g.z) {
        g.done = true;
        const saved = Math.abs(k.x - sh.lane) < 0.45;
        s.shot = null;
        if (saved) { emit(s, "saved", { name: k.name }); s.combo = Math.max(1, s.combo - 1); }
        else { s.stats.goals++; bonus(s, P.BONUS.goal); addCombo(s, 3); emit(s, "goal", { name: k.name }); }
      }
    }
    const spd = k.dive ? 4.2 : 2.6, d = k.target - k.x;
    k.x = Math.abs(d) <= spd * dt ? k.target : k.x + Math.sign(d) * spd * dt;
    if (g.z < -1 && !g.passed) {
      g.passed = true; s.inGoal = false;
      if (!g.done) { g.done = true; emit(s, "noShot", {}); }
    }
  }

  const api = { P, create, step, input, speedAt, gapAt, rng, DEFAULT_SQUAD };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Runner = api;
})(typeof window !== "undefined" ? window : globalThis);
