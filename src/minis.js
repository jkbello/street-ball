// Sessions Games: quick mini sports. Each plays in about a minute against one rival,
// and your card's stats change how you play, just like football.
//   basket    Shootout: 60 seconds, five spots, hold and release in the green.
//   pens      Penalty shootout: swipe to shoot, tap a side to dive. Five each, then sudden death.
//   badminton Rally to 7: tap to hit (top half: clear or smash, bottom half: drop).
//   padel     Same rally, with a bounce and the back walls in play.

const W = 960, H = 540;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sk = (v) => clamp((v - 50) / 40, 0, 1.1);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export const MINIS = {
  basket: { name: "Basketball", short: "Shootout", tag: "60 seconds" },
  pens: { name: "Penalties", short: "Shootout", tag: "5 kicks each" },
  badminton: { name: "Badminton", short: "Rally to 7", tag: "First to 7" },
  padel: { name: "Padel", short: "Rally to 7", tag: "First to 7" },
};

/**
 * Start a mini game on a canvas. api: { me: {name, card, kit}, rival: {name, card}, sfx: {hit, bounce, cheer, groan, whistle, swish},
 * buzz, onEnd({ won, mine, theirs, line }) }. Returns { destroy }.
 */
export function startMini(kind, cv, api) {
  const g = cv.getContext("2d");
  let dpr = 1, sc = 1, ox = 0, oy = 0, raf = 0, last = performance.now(), dead = false;
  function fit() {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = window.innerWidth, h = window.innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + "px"; cv.style.height = h + "px";
    sc = Math.min(w / W, h / H); ox = (w - W * sc) / 2; oy = (h - H * sc) / 2;
  }
  fit();
  window.addEventListener("resize", fit);
  const toGame = (e) => ({ x: (e.clientX - ox) / sc, y: (e.clientY - oy) / sc });

  const game = { basket: basketGame, pens: pensGame, badminton: (a) => rallyGame(a, false), padel: (a) => rallyGame(a, true) }[kind](api);
  const down = (e) => { e.preventDefault(); game.down && game.down(toGame(e)); };
  const move = (e) => { game.move && game.move(toGame(e)); };
  const up = (e) => { game.up && game.up(toGame(e)); };
  cv.addEventListener("pointerdown", down); window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);

  function frame(now) {
    if (dead) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    game.update(dt);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = game.bg || "#110b2b"; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * ox, dpr * oy);
    game.draw(g);
    if (game.done && !game.reported) { game.reported = true; setTimeout(() => api.onEnd(game.done), 1400); }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return {
    game, // for tests
    destroy() {
      dead = true; cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit); cv.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
    },
  };
}

// ── shared drawing ──
function txt(g, s, x, y, size, color = "#fff", align = "center", font = "Lilita One") {
  g.font = `${font === "Lilita One" ? "" : "900 "}${size}px "${font}", sans-serif`; g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(s, x, y);
}
function rr(g, x, y, w, h, r, fill) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); }
function hud(g, left, right, mid, kit, rivalCol = "#ff5470") {
  rr(g, W / 2 - 230, 12, 460, 48, 14, "rgba(17,11,43,.85)");
  rr(g, W / 2 - 230, 12, 150, 48, 14, kit);
  rr(g, W / 2 + 80, 12, 150, 48, 14, rivalCol);
  txt(g, left[0], W / 2 - 155, 30, 15, "#110b2b", "center", "Nunito"); txt(g, String(left[1]), W / 2 - 155, 48, 18, "#110b2b");
  txt(g, right[0], W / 2 + 155, 30, 15, "#fff", "center", "Nunito"); txt(g, String(right[1]), W / 2 + 155, 48, 18, "#fff");
  txt(g, mid, W / 2, 37, 26, "#fff");
}
function banner(g, t, sub, color = "#c8ff2e", a = 1) {
  g.save(); g.globalAlpha = a;
  g.fillStyle = "rgba(17,11,43,.82)"; g.fillRect(0, H / 2 - 62, W, 124);
  txt(g, t, W / 2, H / 2 - 12, 58, color); if (sub) txt(g, sub, W / 2, H / 2 + 36, 18, "#fff", "center", "Nunito");
  g.restore();
}
function person(g, x, y, kit, s = 1, face = 1) {
  g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(x, y + 4, 22 * s, 7 * s, 0, 0, 7); g.fill();
  g.fillStyle = kit; g.beginPath(); g.roundRect(x - 15 * s, y - 52 * s, 30 * s, 40 * s, 10 * s); g.fill();
  g.fillStyle = "#3a2417"; g.fillRect(x - 11 * s, y - 14 * s, 8 * s, 16 * s); g.fillRect(x + 3 * s, y - 14 * s, 8 * s, 16 * s);
  g.fillStyle = "#6b4226"; g.beginPath(); g.arc(x + 2 * face * s, y - 64 * s, 13 * s, 0, 7); g.fill();
}

// ── Basketball shootout ──
function basketGame(api) {
  const shoot = sk(api.me.card.shooting ?? 60);
  const HOOP = { x: 800, y: 210 };
  const SPOTS = [{ x: 300, v: 3 }, { x: 430, v: 2 }, { x: 250, v: 3 }, { x: 470, v: 2 }, { x: 330, v: 3 }];
  // Your rival's score: what a shooter of their level usually gets.
  const rs = sk(api.rival.card.shooting ?? 60);
  const target = Math.round(clamp(10 + rs * 16 + rnd(-3, 3), 8, 34));
  const st = { t: 60, pts: 0, spot: 0, ball: 0, hold: null, meter: 0, fly: null, streak: 0, fire: false, msg: null, msgT: 0, net: 0, started: false, startT: 1.6 };
  const green = () => 0.09 + shoot * 0.07 + (st.fire ? 0.04 : 0); // shooting stat widens the green
  const say = (m, c) => { st.msg = [m, c]; st.msgT = 1.1; };
  function release() {
    const q = st.meter, gw = green(), d = Math.abs(q - 0.78); // green sits near the top of the meter
    const spot = SPOTS[st.spot], money = st.ball === 2;
    let res;
    if (d < gw * 0.35) res = "swish"; else if (d < gw / 2) res = "make"; else if (d < gw) res = Math.random() < 0.45 ? "rim-in" : "rim-out"; else res = d > 0.35 ? "air" : "miss";
    const made = res === "swish" || res === "make" || res === "rim-in";
    const pts = made ? spot.v * (money ? 2 : 1) * (st.fire ? 2 : 1) : 0;
    st.fly = { t: 0, dur: 0.85, x0: spot.x + 20, y0: 330, res, made, pts, short: res === "air" ? (q < 0.78 ? -70 : 50) : res === "miss" ? (q < 0.78 ? -22 : 22) : 0 };
    api.sfx.hit();
  }
  function settle() {
    const f = st.fly; st.fly = null;
    if (f.made) {
      st.pts += f.pts; st.streak++; st.net = 0.6;
      if (f.res === "swish") api.sfx.swish(); else api.sfx.bounce();
      if (st.streak === 3 && !st.fire) { st.fire = true; say("ON FIRE!", "#ff8a3d"); api.sfx.cheer(); api.buzz([30, 30, 60]); }
      else say(f.res === "swish" ? `SWISH +${f.pts}` : `+${f.pts}`, "#c8ff2e");
    } else { st.streak = 0; if (st.fire) say("Fire's out", "#ff5470"); else say(f.res === "air" ? "AIRBALL!" : "Rim out", "#ff5470"); st.fire = false; api.sfx.bounce(); }
    st.ball++;
    if (st.ball >= 3) { st.ball = 0; st.spot = (st.spot + 1) % SPOTS.length; }
  }
  return {
    dbg: st,
    bg: "#1a1240",
    down() { if (!st.started || st.done || st.fly || st.t <= 0) return; st.hold = 0; },
    up() { if (st.hold == null) return; st.hold = null; release(); },
    update(dt) {
      if (!st.started) { st.startT -= dt; if (st.startT <= 0) { st.started = true; api.sfx.whistle(); } return; }
      if (st.hold != null) { st.hold += dt; const p = (st.hold / 0.95) % 2; st.meter = p < 1 ? p : 2 - p; }
      if (st.fly) { st.fly.t += dt; if (st.fly.t >= st.fly.dur) settle(); }
      st.net = Math.max(0, st.net - dt); st.msgT = Math.max(0, st.msgT - dt);
      if (!this.done) {
        st.t -= dt;
        if (st.t <= 0 && !st.fly) {
          st.t = 0; const won = st.pts > target;
          this.done = { won, mine: st.pts, theirs: target, line: won ? `You beat ${api.rival.name}'s ${target}` : st.pts === target ? `Level with ${api.rival.name}` : `${api.rival.name}'s ${target} stands`, xp: 20 + Math.round(st.pts / 2) + (won ? 25 : 0) };
          api.sfx.whistle(); won ? api.sfx.cheer() : api.sfx.groan();
        }
      }
    },
    draw(g) {
      // court
      const fl = g.createLinearGradient(0, 300, 0, H); fl.addColorStop(0, "#c98b4f"); fl.addColorStop(1, "#a86a34"); g.fillStyle = fl; g.fillRect(-600, 300, W + 1200, H);
      g.fillStyle = "#24195a"; g.fillRect(-600, -300, W + 1200, 600);
      for (let i = -6; i < 15; i++) { g.fillStyle = `rgba(255,255,255,${0.03 + (((i % 3) + 3) % 3) * 0.015})`; g.fillRect(i * 110, 70, 90, 200); }
      g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 4; g.beginPath(); g.ellipse(HOOP.x + 40, 380, 520, 95, 0, Math.PI * 0.5, Math.PI * 1.5); g.stroke();
      g.fillStyle = "rgba(200,60,40,.25)"; g.fillRect(HOOP.x - 120, 330, 200, 140);
      // hoop
      g.fillStyle = "#555"; g.fillRect(HOOP.x + 80, 150, 10, 330);
      rr(g, HOOP.x + 30, 120, 18, 130, 4, "#fff"); g.strokeStyle = "#ff5470"; g.lineWidth = 3; g.strokeRect(HOOP.x + 32, 165, 14, 40);
      g.strokeStyle = "#ff7a1a"; g.lineWidth = 6; g.beginPath(); g.moveTo(HOOP.x - 34, HOOP.y); g.lineTo(HOOP.x + 32, HOOP.y); g.stroke();
      const sway = Math.sin(st.net * 30) * st.net * 8;
      g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 2;
      for (let i = 0; i <= 5; i++) { const x = HOOP.x - 32 + i * 12.8; g.beginPath(); g.moveTo(x, HOOP.y); g.lineTo(HOOP.x - 14 + i * 5.6 + sway, HOOP.y + 44); g.stroke(); }
      // shooter
      const spot = SPOTS[st.spot];
      person(g, spot.x, 420, api.me.kit, 1.25, 1);
      if (st.fire) { g.fillStyle = "rgba(255,138,61,.25)"; g.beginPath(); g.arc(spot.x, 360, 60 + Math.sin(performance.now() / 80) * 5, 0, 7); g.fill(); }
      // ball
      let bx = spot.x + 22, by = 330;
      if (st.fly) {
        const f = st.fly, k = clamp(f.t / f.dur, 0, 1), tx = HOOP.x + f.short, ty = HOOP.y - 6;
        bx = f.x0 + (tx - f.x0) * k; by = f.y0 + (ty - f.y0) * k - Math.sin(k * Math.PI) * 230;
        if (k > 0.92 && f.res === "rim-out") { bx += (k - 0.92) * 500; by -= (k - 0.92) * 300; }
        if (k > 0.85 && f.made) by += (k - 0.85) * 300;
      }
      if (!st.fly && st.t <= 0) by = 460;
      g.fillStyle = st.fire ? "#ff5a1a" : "#ff8a3d"; g.beginPath(); g.arc(bx, by, 15, 0, 7); g.fill();
      g.strokeStyle = "#5a2208"; g.lineWidth = 2; g.beginPath(); g.moveTo(bx - 15, by); g.lineTo(bx + 15, by); g.moveTo(bx, by - 15); g.lineTo(bx, by + 15); g.stroke();
      // rack: balls left at this spot, the last one is the money ball
      for (let i = 0; i < 3; i++) { g.fillStyle = i < st.ball ? "rgba(255,255,255,.15)" : i === 2 ? "#ffd84a" : "#ff8a3d"; g.beginPath(); g.arc(60 + i * 34, 490, 13, 0, 7); g.fill(); }
      txt(g, `SPOT ${st.spot + 1} · ${spot.v}PT${st.ball === 2 ? " · MONEY BALL x2" : ""}`, 170, 460, 15, "#fff", "left", "Nunito");
      // meter
      const mx = 80, my = 120, mh = 260;
      rr(g, mx - 16, my - 10, 32, mh + 20, 16, "rgba(17,11,43,.75)");
      const gw = green(), gc = my + mh * (1 - 0.78);
      g.fillStyle = "#2f7a3b"; g.fillRect(mx - 10, gc - (gw * mh) / 2, 20, gw * mh);
      g.fillStyle = "#c8ff2e"; g.fillRect(mx - 10, gc - (gw * mh * 0.35) / 2, 20, gw * mh * 0.35);
      if (st.hold != null) { const y = my + mh * (1 - st.meter); g.fillStyle = "#fff"; g.fillRect(mx - 16, y - 3, 32, 6); }
      txt(g, "HOLD", mx, my + mh + 30, 14, "#fff", "center", "Nunito");
      hud(g, ["YOU", st.pts], [api.rival.name.toUpperCase().slice(0, 9), target], `0:${String(Math.ceil(st.t)).padStart(2, "0")}`, api.me.kit);
      if (st.msgT > 0 && st.msg) txt(g, st.msg[0], W / 2, 120, 44, st.msg[1]);
      if (!st.started) banner(g, "SHOOTOUT", `Beat ${api.rival.name}'s ${target}. Hold anywhere, release in the green.`);
      if (this.done) banner(g, this.done.won ? "YOU WIN!" : "FULL TIME", this.done.line, this.done.won ? "#c8ff2e" : "#ff5470");
    },
  };
}

// ── Penalty shootout ──
function pensGame(api) {
  const myS = sk(api.me.card.shooting ?? 60), myD = sk(api.me.card.defence ?? 60);
  const rS = sk(api.rival.card.shooting ?? 60), rD = sk(api.rival.card.defence ?? 60);
  const GOAL = { x: 280, y: 110, w: 400, h: 170 };
  const st = { turn: 0, kicks: [[], []], phase: "intro", t: 1.6, swipe: null, ball: null, keeper: { x: 0.5, y: 1, dive: 0, dir: 0 }, dive: null, msg: null, msgT: 0, done: null };
  const score = (k) => st.kicks[k].filter(Boolean).length;
  const say = (m, c) => { st.msg = [m, c]; st.msgT = 1.3; };
  function decided() {
    const n0 = st.kicks[0].length, n1 = st.kicks[1].length, a = score(0), b = score(1);
    if (n0 <= 5 && n1 <= 5) {
      if (a + (5 - n0) < b) return true; if (b + (5 - n1) < a) return true;
      return n0 === 5 && n1 === 5 && a !== b;
    }
    return n0 === n1 && a !== b; // sudden death
  }
  function nextKick() {
    if (decided()) {
      const a = score(0), b = score(1), won = a > b;
      st.done = { won, mine: a, theirs: b, line: won ? `You win the shootout ${a}-${b}` : `${api.rival.name} wins it ${b}-${a}`, xp: 25 + a * 5 + (won ? 30 : 0) };
      won ? api.sfx.cheer() : api.sfx.groan(); st.phase = "over"; return;
    }
    st.turn = st.kicks[0].length > st.kicks[1].length ? 1 : 0;
    st.phase = st.turn === 0 ? "aim" : "runup"; st.t = st.turn === 0 ? 0 : 1.3; st.ball = null; st.dive = null;
    st.keeper = { x: 0.5, y: 1, dive: 0, dir: 0 };
  }
  // A shot: where it crosses the goal line (0..1 across, 0..1 up), and how hard.
  function strike(team, gx, gy, power) {
    const shooterS = team === 0 ? myS : rS, keeperD = team === 0 ? rD : myD;
    const err = (0.13 - shooterS * 0.08) * (0.6 + power * 0.8);
    gx += rnd(-err, err); gy += rnd(-err, err) * 0.8 + (power > 0.92 ? (power - 0.92) * 3 : 0);
    let dive;
    if (team === 0) {
      // The keeper guesses a third; a better keeper reads you more often.
      const third = gx < 0.36 ? 0 : gx > 0.64 ? 2 : 1;
      const guess = Math.random() < 0.3 + keeperD * 0.25 ? third : Math.floor(Math.random() * 3);
      dive = [0.2, 0.5, 0.8][guess];
    } else dive = st.dive ?? 0.5;
    st.keeper.dir = dive - 0.5; st.keeper.dive = 0;
    st.ball = { t: 0, dur: 0.55 - power * 0.2, gx, gy, power, team, dive, reach: 0.17 + keeperD * 0.07 - power * 0.06 };
    api.sfx.hit();
  }
  function resolve() {
    const b = st.ball, inGoal = b.gx > 0.02 && b.gx < 0.98 && b.gy > 0 && b.gy < 0.97;
    const corner = (b.gx < 0.12 || b.gx > 0.88) && b.gy > 0.65;
    const saved = inGoal && Math.abs(b.gx - b.dive) < b.reach * (corner ? 0.55 : 1) && b.gy < 0.95;
    const scored = inGoal && !saved;
    st.kicks[b.team].push(scored);
    if (b.team === 0) say(scored ? pick(["GOAL!", "Na goal o!", "Back of the net!"]) : saved ? "SAVED!" : b.gy >= 0.97 ? "Over the bar!" : "Wide!", scored ? "#c8ff2e" : "#ff5470");
    else say(scored ? "They score" : saved ? pick(["WHAT A SAVE!", "Keeper say no!"]) : "They miss!", scored ? "#ff5470" : "#c8ff2e");
    if (scored === (b.team === 0)) api.sfx.cheer(); else api.sfx.groan();
    api.buzz(scored ? 30 : [20, 20, 20]);
    st.phase = "after"; st.t = 1.4;
  }
  return {
    dbg: st,
    get done() { return st.done; },
    bg: "#14361c",
    down(p) {
      if (st.phase === "aim") st.swipe = { x0: p.x, y0: p.y, x: p.x, y: p.y, t: performance.now() };
      else if (st.phase === "runup" && st.dive == null) { st.dive = clamp((p.x - GOAL.x) / GOAL.w, 0.15, 0.85); st.dive = st.dive < 0.38 ? 0.2 : st.dive > 0.62 ? 0.8 : 0.5; }
    },
    move(p) { if (st.swipe) { st.swipe.x = p.x; st.swipe.y = p.y; } },
    up() {
      const s = st.swipe; st.swipe = null;
      if (!s || st.phase !== "aim") return;
      const dx = s.x - s.x0, dy = s.y - s.y0, d = Math.hypot(dx, dy), ms = Math.max(60, performance.now() - s.t);
      if (dy > -40 || d < 50) return; // swipe up towards the goal
      // Direction picks where it goes; the swipe's speed is the power.
      const power = clamp((d / ms) / 2.6, 0.25, 1.1);
      const gx = clamp(0.5 + (dx / -dy) * 0.9, -0.3, 1.3);
      const gy = clamp(((-dy - 40) / 320) * 0.9 + power * 0.25, 0, 1.4);
      strike(0, gx, gy, power); st.phase = "flight";
    },
    update(dt) {
      st.msgT = Math.max(0, st.msgT - dt);
      if (st.phase === "intro") { st.t -= dt; if (st.t <= 0) { api.sfx.whistle(); nextKick(); } return; }
      if (st.phase === "runup") {
        st.t -= dt;
        if (st.t <= 0) {
          // Their kicker: mostly corners, sometimes down the middle, sometimes it goes wrong.
          const gx = pick([0.15, 0.22, 0.5, 0.78, 0.85]), gy = rnd(0.1, 0.8), power = rnd(0.55, 0.95) + (1 - rS) * 0.12;
          strike(1, gx, gy, power); st.phase = "flight";
        }
      }
      if (st.ball) {
        st.ball.t += dt; st.keeper.dive = clamp(st.ball.t / (st.ball.dur * 0.9), 0, 1);
        if (st.phase === "flight" && st.ball.t >= st.ball.dur) resolve();
      }
      if (st.phase === "after") { st.t -= dt; if (st.t <= 0) nextKick(); }
    },
    draw(g) {
      // pitch, crowd, goal
      g.fillStyle = "#1d2b55"; g.fillRect(-600, -300, W + 1200, 400);
      for (let i = 0; i < 150; i++) { g.fillStyle = ["#ff5470", "#c8ff2e", "#36e3ff", "#fff", "#ffcc33"][i % 5]; g.globalAlpha = 0.5; g.beginPath(); g.arc(((i * 137) % (W + 800)) - 400, 20 + ((i * 53) % 70), 6, 0, 7); g.fill(); }
      g.globalAlpha = 1;
      for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? "#2f8a3e" : "#35963f"; g.fillRect(-600, 100 + i * 55, W + 1200, 55); }
      g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 4;
      g.beginPath(); g.moveTo(-600, GOAL.y + GOAL.h + 6); g.lineTo(W + 600, GOAL.y + GOAL.h + 6); g.stroke();
      g.strokeRect(GOAL.x - 120, GOAL.y + GOAL.h + 6, GOAL.w + 240, 140);
      g.fillStyle = "#fff"; g.beginPath(); g.arc(W / 2, 470, 5, 0, 7); g.fill();
      g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(GOAL.x, GOAL.y, GOAL.w, GOAL.h);
      g.strokeStyle = "rgba(255,255,255,.25)"; g.lineWidth = 1;
      for (let x = GOAL.x; x <= GOAL.x + GOAL.w; x += 20) { g.beginPath(); g.moveTo(x, GOAL.y); g.lineTo(x, GOAL.y + GOAL.h); g.stroke(); }
      for (let y = GOAL.y; y <= GOAL.y + GOAL.h; y += 20) { g.beginPath(); g.moveTo(GOAL.x, y); g.lineTo(GOAL.x + GOAL.w, y); g.stroke(); }
      g.strokeStyle = "#fff"; g.lineWidth = 8; g.beginPath(); g.moveTo(GOAL.x, GOAL.y + GOAL.h + 6); g.lineTo(GOAL.x, GOAL.y); g.lineTo(GOAL.x + GOAL.w, GOAL.y); g.lineTo(GOAL.x + GOAL.w, GOAL.y + GOAL.h + 6); g.stroke();
      // keeper: you (your kit) when they shoot, them when you shoot
      const kp = st.keeper, kx = GOAL.x + GOAL.w * (0.5 + kp.dir * kp.dive), ky = GOAL.y + GOAL.h - 4 - kp.dive * Math.abs(kp.dir) * 40;
      const kKit = st.turn === 1 ? api.me.kit : "#ff5470";
      g.save(); g.translate(kx, ky); g.rotate(kp.dir * kp.dive * 1.2); person(g, 0, 0, kKit, 1.15, 0); g.fillStyle = "#ffe9a6"; g.fillRect(-30, -56, 12, 12); g.fillRect(18, -56, 12, 12); g.restore();
      // ball
      let bx = W / 2, by = 470, br = 15;
      if (st.ball) {
        const b = st.ball, k = clamp(b.t / b.dur, 0, 1);
        const tx = GOAL.x + GOAL.w * b.gx, ty = GOAL.y + GOAL.h * (1 - Math.min(b.gy, 1.3));
        bx = W / 2 + (tx - W / 2) * k; by = 470 + (ty - 470) * k - Math.sin(k * Math.PI) * 30; br = 15 - k * 6;
      }
      if (st.turn === 1 && (st.phase === "runup" || st.phase === "flight")) {
        const run = st.phase === "runup" ? 1 - st.t / 1.3 : 1;
        person(g, W / 2 - 90 + run * 70, 520, "#ff5470", 1.1, 1);
      }
      g.fillStyle = "#fff"; g.beginPath(); g.arc(bx, by, br, 0, 7); g.fill(); g.fillStyle = "#110b2b"; g.beginPath(); g.arc(bx, by, br * 0.35, 0, 7); g.fill();
      if (st.swipe) { g.strokeStyle = "rgba(200,255,46,.9)"; g.lineWidth = 6; g.beginPath(); g.moveTo(st.swipe.x0, st.swipe.y0); g.lineTo(st.swipe.x, st.swipe.y); g.stroke(); }
      // kick dots
      const dots = (k, y, col) => { for (let i = 0; i < Math.max(5, st.kicks[k].length); i++) { const v = st.kicks[k][i]; g.fillStyle = v == null ? "rgba(255,255,255,.18)" : v ? col : "#110b2b"; g.beginPath(); g.arc(30 + i * 24, y, 8, 0, 7); g.fill(); if (v === false) { g.strokeStyle = "#ff5470"; g.lineWidth = 3; g.stroke(); } } };
      txt(g, "YOU", 30, 130, 13, "#fff", "left", "Nunito"); dots(0, 150, "#c8ff2e");
      txt(g, api.rival.name.toUpperCase(), 30, 185, 13, "#fff", "left", "Nunito"); dots(1, 205, "#ff5470");
      hud(g, ["YOU", score(0)], [api.rival.name.toUpperCase().slice(0, 9), score(1)], st.kicks[0].length >= 5 && st.kicks[1].length >= 5 ? "SUDDEN" : "PENS", api.me.kit);
      if (st.phase === "aim") txt(g, "SWIPE UP FROM THE BALL TO SHOOT", W / 2, 520, 16, "#fff", "center", "Nunito");
      if (st.phase === "runup") txt(g, st.dive == null ? "TAP LEFT, MIDDLE OR RIGHT OF THE GOAL TO DIVE" : "READY…", W / 2, 320, 18, "#ffcc33", "center", "Nunito");
      if (st.msgT > 0 && st.msg) txt(g, st.msg[0], W / 2, 330, 52, st.msg[1]);
      if (st.phase === "intro") banner(g, "PENALTIES", `You v ${api.rival.name}. Five each, then sudden death.`);
      if (st.done) banner(g, st.done.won ? "YOU WIN!" : "UNLUCKY", st.done.line, st.done.won ? "#c8ff2e" : "#ff5470");
    },
  };
}

// ── Rally: badminton and padel ──
// Side view: you on the left, your rival on the right. Your player moves on their own;
// you time the hit. Tap the top half for a deep clear (or a smash when the shuttle is high
// and close), the bottom half for a short drop.
function rallyGame(api, padel) {
  const FLOOR = 470, NET = W / 2, NETH = padel ? FLOOR - 60 : FLOOR - 130, L = 70, R = W - 70;
  const G = padel ? 900 : 760, DRAG = padel ? 0.04 : 0.9;
  const me = { side: 0, x: 220, y: FLOOR, sp: 260 + sk(api.me.card.pace ?? 60) * 160, reach: 70, cd: 0, swing: 0, pow: sk(api.me.card.shooting ?? 60), acc: sk(api.me.card.passing ?? 60) };
  const op = { side: 1, x: W - 220, y: FLOOR, sp: 240 + sk(api.rival.card.pace ?? 60) * 160, reach: 70, cd: 0, swing: 0, pow: sk(api.rival.card.shooting ?? 60), acc: sk(api.rival.card.passing ?? 60), skill: sk(api.rival.card.overall ?? 60) };
  const st = { a: 0, b: 0, serve: 0, ball: null, phase: "intro", t: 1.6, lastHit: null, bounces: 0, wallHit: false, msg: null, msgT: 0, done: null, rally: 0 };
  const TO = 7;
  const say = (m, c) => { st.msg = [m, c]; st.msgT = 1.1; };
  function serve() {
    st.phase = "serve"; st.t = st.serve === 0 ? 0 : 0.9; st.bounces = 0; st.wallHit = false; st.rally = 0;
    me.x = 220; op.x = W - 220;
    const s = st.serve === 0 ? me : op;
    st.ball = { x: s.x + (s.side === 0 ? 30 : -30), y: FLOOR - 90, vx: 0, vy: 0, live: false };
  }
  function hit(p, kind, q = 0.8) {
    const b = st.ball, dir = p.side === 0 ? 1 : -1;
    // Mistakes end real rallies: a mistimed hit (low q), a weaker passer and a long rally all
    // raise the chance this one goes into the net or long.
    const accS = p === me ? me.acc : op.acc;
    const fault = Math.random() < 0.06 + (1 - q) * 0.28 + (1 - accS) * 0.06 + Math.min(0.22, st.rally * 0.016);
    // Where it lands: a clear goes deep, a drop just over the net, a smash steep and fast.
    let tx, flight;
    const acc = p === me ? me.acc : op.acc, err = (1 - acc) * 70;
    if (kind === "smash") { tx = NET + dir * rnd(120, 300); flight = 0.42 - p.pow * 0.12; }
    else if (kind === "drop") { tx = NET + dir * rnd(50, 120); flight = 0.95; }
    else { tx = NET + dir * rnd(260, 380); flight = padel ? 1.05 : 1.25; }
    tx += rnd(-err, err);
    let faultKind = null;
    if (fault) { faultKind = Math.random() < 0.5 ? "net" : "long"; if (faultKind === "long") tx = dir > 0 ? R + rnd(30, 90) : L - rnd(30, 90); }
    // An arc from the racket to (tx, floor) in `flight` seconds, allowing for air drag.
    // If that arc would clip the net, it's lifted (a longer, higher flight) until it clears.
    const k = DRAG;
    let T = flight;
    for (let i = 0; i < 14; i++) {
      b.vx = k > 0.01 ? ((tx - b.x) * k) / (1 - Math.exp(-k * T)) : (tx - b.x) / T;
      b.vy = (FLOOR - b.y - 0.5 * G * T * T) / T;
      if (faultKind === "net" || netClear(b) > 18) break;
      T += 0.07;
    }
    if (faultKind === "net") { b.vy = Math.max(b.vy, -120); b.vx = (NET + dir * 30 - b.x) / 0.5; }
    b.q = kind === "smash" ? q * (0.6 + p.pow * 0.4) : q; b.kind = kind;
    b.live = true; st.lastHit = p.side; st.bounces = 0; st.wallHit = false; st.rally++;
    p.swing = 0.25; p.cd = 0.3;
    api.sfx.hit(kind === "smash" ? 1.4 : 1);
    if (kind === "smash" && p === me) say("SMASH!", "#ff8a3d");
  }
  function point(winner, why) {
    if (st.phase === "point" || st.phase === "over") return;
    if (winner === 0) st.a++; else st.b++;
    st.serve = winner; st.phase = "point"; st.t = 1.2;
    say(winner === 0 ? why || "Your point" : why || `${api.rival.name}'s point`, winner === 0 ? "#c8ff2e" : "#ff5470");
    if (winner === 0) api.sfx.cheer(); else api.sfx.groan();
    api.buzz(winner === 0 ? 25 : [15, 15, 15]);
    if (st.a >= TO || st.b >= TO) {
      const won = st.a > st.b;
      st.done = { won, mine: st.a, theirs: st.b, line: won ? `You win ${st.a}-${st.b}` : `${api.rival.name} wins ${st.b}-${st.a}`, xp: 20 + st.a * 3 + (won ? 25 : 0) };
      st.phase = "over";
    }
  }
  /** How far above the net tape a ball with this velocity passes (negative: it hits the net). */
  function netClear(b) {
    let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
    for (let i = 0; i < 400; i++) {
      const px = x; vy += G / 120; vx *= 1 - DRAG / 120; x += vx / 120; y += vy / 120;
      if ((px - NET) * (x - NET) <= 0) return NETH - y;
      if (y >= FLOOR) return -99;
    }
    return -99;
  }
  /** Where the ball would first touch the floor if nothing played it (walls ignored). */
  function landX(b) {
    let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
    for (let i = 0; i < 400 && y < FLOOR; i++) { vy += G / 120; vx *= 1 - DRAG / 120; x += vx / 120; y += vy / 120; }
    return x;
  }
  // Where will the ball be when it gets low enough to hit on this side?
  function predictX(side) {
    const b = st.ball; if (!b || !b.live) return side === 0 ? 220 : W - 220;
    let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
    for (let i = 0; i < 160; i++) {
      vy += G / 60; vx *= 1 - DRAG / 60; x += vx / 60; y += vy / 60;
      if (padel && (x < L || x > R)) vx = -vx * 0.7;
      if ((side === 0 ? x < NET : x > NET) && y > FLOOR - 120 && vy > 0) return x;
      if (y >= FLOOR) return x;
    }
    return x;
  }
  function tryHit(p, kind, q) {
    const b = st.ball; if (!b || p.cd > 0) return false;
    const d = Math.hypot(b.x - p.x, b.y - (p.y - 70));
    if (d > p.reach + 30) { p.swing = 0.2; p.cd = 0.35; return false; }
    // Your timing: the closer the ball is to the racket when you tap, the cleaner the shot.
    if (q == null) q = clamp(1.15 - d / (p.reach + 30), 0, 1);
    if (padel && b.live && st.lastHit !== p.side && st.bounces === 0 && b.y > FLOOR - 40) return false;
    if (kind === "clear" && b.y < FLOOR - 170 && Math.abs(b.x - NET) < 260) kind = "smash";
    hit(p, kind, q); return true;
  }
  return {
    dbg: { st, me, op },
    get done() { return st.done; },
    bg: padel ? "#0f3b4a" : "#183a2a",
    down(p) {
      if (st.phase === "serve" && st.serve === 0) { hit(me, p.y < H / 2 ? "clear" : "drop"); st.phase = "play"; return; }
      if (st.phase !== "play") return;
      tryHit(me, p.y < H / 2 ? "clear" : "drop");
    },
    update(dt) {
      st.msgT = Math.max(0, st.msgT - dt);
      for (const p of [me, op]) { p.cd = Math.max(0, p.cd - dt); p.swing = Math.max(0, p.swing - dt); }
      if (st.phase === "intro") { st.t -= dt; if (st.t <= 0) { api.sfx.whistle(); serve(); } return; }
      if (st.phase === "point") { st.t -= dt; if (st.t <= 0) serve(); return; }
      if (st.phase === "over") return;
      if (st.phase === "serve") {
        if (st.serve === 1) { st.t -= dt; if (st.t <= 0) { hit(op, Math.random() < 0.7 ? "clear" : "drop"); st.phase = "play"; } }
        return;
      }
      const b = st.ball;
      // players run to where the ball is coming down
      for (const p of [me, op]) {
        const mine = p.side === 0 ? b.x < NET + 40 || b.vx < 0 : b.x > NET - 40 || b.vx > 0;
        const tx = mine && st.lastHit !== p.side ? predictX(p.side) - (p.side === 0 ? 10 : -10) : p.side === 0 ? 240 : W - 240;
        const lo = p.side === 0 ? L + 20 : NET + 40, hi = p.side === 0 ? NET - 40 : R - 20;
        const target = clamp(tx, lo, hi), d = target - p.x;
        p.x += clamp(d, -p.sp * dt, p.sp * dt);
      }
      // the rival hits when the ball reaches them, and sometimes gets it wrong
      if (st.lastHit === 0 && b.x > NET && op.cd <= 0) {
        const d = Math.hypot(b.x - op.x, b.y - (op.y - 70));
        // Going long? Leave it: it's out (or off the wall on the full in padel).
        const leave = st.bounces === 0 && landX(b) > R + 8 && Math.random() < 0.85;
        if (!leave && d < op.reach + 12 && (!padel || st.bounces === 1 || b.y < FLOOR - 70)) {
          // A clean smash or drop from you is a winner more often; their rating decides the rest.
          const hard = (b.kind === "smash" ? 0.42 : b.kind === "drop" ? 0.16 : 0.02) * (b.q ?? 0.8);
          if (Math.random() < 0.03 + (1 - op.skill) * 0.08 + hard) { op.cd = 0.5; op.swing = 0.2; }
          else tryHit(op, b.y < FLOOR - 150 && Math.random() < 0.35 + op.pow * 0.3 ? "clear" : Math.random() < 0.3 ? "drop" : "clear", clamp(0.55 + op.skill * 0.35 + rnd(-0.25, 0.15), 0, 1));
        }
      }
      // physics
      b.vy += G * dt; b.vx *= 1 - DRAG * dt; const px = b.x; b.x += b.vx * dt; b.y += b.vy * dt;
      const hitter = st.lastHit, other = 1 - hitter;
      // the net
      if ((px - NET) * (b.x - NET) <= 0 && b.y > NETH) { b.x = px; b.vx = -b.vx * 0.2; return point(other, "Into the net!"); }
      if (padel) {
        // back walls: off the wall is fine after a bounce; straight onto their wall is out
        if (b.x < L || b.x > R) {
          const side = b.x < L ? 0 : 1;
          if (side === hitter) { b.x = clamp(b.x, L, R); b.vx = -b.vx * 0.7; }
          else if (st.bounces === 0) return point(side, "Out, off the wall!");
          else { b.x = clamp(b.x, L, R); b.vx = -b.vx * 0.7; }
        }
        if (b.y >= FLOOR) {
          b.y = FLOOR; b.vy = -Math.abs(b.vy) * 0.62; st.bounces++;
          api.sfx.bounce();
          const side = b.x < NET ? 0 : 1;
          if (side === hitter) return point(other, "Didn't clear the net");
          if (st.bounces >= 2) return point(hitter, side === 0 ? "Two bounces" : undefined);
        }
      } else {
        if (b.y >= FLOOR) {
          b.y = FLOOR; const side = b.x < NET ? 0 : 1;
          api.sfx.bounce();
          if (b.x < L - 10 || b.x > R + 10) return point(side, "Out!");
          return point(1 - side, side === 0 ? "It's down" : undefined);
        }
      }
    },
    draw(g) {
      g.fillStyle = padel ? "#1a5c70" : "#245c3c"; g.fillRect(-600, -300, W + 1200, H + 600);
      g.fillStyle = "rgba(255,255,255,.05)"; for (let i = -7; i < 19; i++) g.fillRect(i * 90, -300, 45, FLOOR + 300);
      if (padel) { g.fillStyle = "rgba(180,230,255,.18)"; g.fillRect(L - 30, FLOOR - 230, 30, 230); g.fillRect(R, FLOOR - 230, 30, 230); g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 2; g.strokeRect(L - 30, FLOOR - 230, 30, 230); g.strokeRect(R, FLOOR - 230, 30, 230); }
      g.fillStyle = padel ? "#2b7fa0" : "#2f7a4f"; g.fillRect(-600, FLOOR, W + 1200, H);
      g.strokeStyle = "#fff"; g.lineWidth = 4; g.beginPath(); g.moveTo(L, FLOOR); g.lineTo(R, FLOOR); g.stroke();
      g.fillStyle = "#ddd"; g.fillRect(NET - 3, NETH, 6, FLOOR - NETH);
      g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 1; for (let y = NETH; y < (padel ? FLOOR : NETH + 50); y += 8) { g.beginPath(); g.moveTo(NET - 8, y); g.lineTo(NET + 8, y); g.stroke(); }
      g.fillStyle = "#fff"; g.fillRect(NET - 9, NETH - 4, 18, 6);
      for (const p of [me, op]) {
        person(g, p.x, p.y, p.side === 0 ? api.me.kit : "#ff5470", 1.3, p.side === 0 ? 1 : -1);
        const dir = p.side === 0 ? 1 : -1, ang = p.swing > 0 ? -1.6 + (0.25 - p.swing) * 10 : -0.6;
        g.save(); g.translate(p.x + dir * 14, p.y - 70); g.rotate(dir * ang); g.strokeStyle = "#222"; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -34); g.stroke();
        g.fillStyle = padel ? "#111" : "rgba(255,255,255,.15)"; g.strokeStyle = "#111"; g.lineWidth = 3; g.beginPath(); g.ellipse(0, -50, padel ? 13 : 12, padel ? 17 : 18, 0, 0, 7); g.fill(); g.stroke(); g.restore();
      }
      const b = st.ball;
      if (b) {
        if (padel) { g.fillStyle = "#e8ff3a"; g.beginPath(); g.arc(b.x, b.y, 9, 0, 7); g.fill(); }
        else { const a = Math.atan2(b.vy, b.vx); g.save(); g.translate(b.x, b.y); g.rotate(a); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(-14, -7); g.lineTo(-14, 7); g.lineTo(2, 4); g.lineTo(2, -4); g.fill(); g.fillStyle = "#c8ff2e"; g.beginPath(); g.arc(5, 0, 6, 0, 7); g.fill(); g.restore(); }
        g.fillStyle = "rgba(0,0,0,.25)"; g.beginPath(); g.ellipse(b.x, FLOOR + 4, 10, 3, 0, 0, 7); g.fill();
      }
      hud(g, ["YOU", st.a], [api.rival.name.toUpperCase().slice(0, 9), st.b], `TO ${TO}`, api.me.kit);
      txt(g, "TOP: CLEAR / SMASH", 16, 90, 14, "rgba(255,255,255,.7)", "left", "Nunito");
      txt(g, "BOTTOM: DROP", 16, H - 30, 14, "rgba(255,255,255,.7)", "left", "Nunito");
      g.strokeStyle = "rgba(255,255,255,.08)"; g.setLineDash([8, 10]); g.beginPath(); g.moveTo(0, H / 2); g.lineTo(NET - 20, H / 2); g.stroke(); g.setLineDash([]);
      if (st.phase === "serve" && st.serve === 0) txt(g, "YOUR SERVE · TAP TO SERVE", W / 2, 120, 22, "#ffcc33", "center", "Nunito");
      if (st.msgT > 0 && st.msg) txt(g, st.msg[0], W / 2, 170, 40, st.msg[1]);
      if (st.phase === "intro") banner(g, padel ? "PADEL" : "BADMINTON", `First to ${TO}. Tap when it reaches you. Top half: clear or smash. Bottom half: drop.`);
      if (st.done) banner(g, st.done.won ? "YOU WIN!" : "UNLUCKY", st.done.line, st.done.won ? "#c8ff2e" : "#ff5470");
    },
  };
}
