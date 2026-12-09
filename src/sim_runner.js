const R = require("./runner.js");
function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const SK = { novice: { lat: 0.42, jit: 0.09, err: 0.10 }, casual: { lat: 0.34, jit: 0.06, err: 0.05 }, good: { lat: 0.27, jit: 0.04, err: 0.025 }, pro: { lat: 0.21, jit: 0.025, err: 0.01 } };
const FL = { gutter: 1, defender: 1 };
const HARDK = { okada: 1, keke: 1, blocker: 1, stall: 1 };
function play(sk, seed) {
  const k = SK[sk], r = R.rng(seed * 31 + 7), s = R.create(seed), dt = 1 / 120;
  const queue = []; let lastDecision = -1, shotPlanned = false;
  while (!s.over && s.t < 900) {
    R.step(s, dt);
    if (s.t - lastDecision > 0.08) {
      lastDecision = s.t;
      const g = s.obs.find((o) => o.kind === "goal" && !o.done);
      if (g && !shotPlanned && g.z < 14 && g.z > 8) { shotPlanned = true; const kl = Math.round(g.keeper.x); const L = [-1, 0, 1].filter(x => x !== kl).sort((a, b) => Math.abs(a - s.lane) - Math.abs(b - s.lane))[0]; const n = L - s.lane; for (let i = 0; i < Math.abs(n); i++) queue.push({ at: s.t + k.lat * 0.5 + i * 0.08, a: n < 0 ? "left" : "right" }); queue.push({ at: s.t + k.lat + Math.abs(n) * 0.1, a: "flick" }); }
      if (!g) shotPlanned = false;
      const look = s.speed * (k.lat + 0.9);
      const threats = s.obs.filter((o) => !o.passed && o.z + o.len > -0.5 && o.z < look && o.kind !== "coin" && o.kind !== "power" && o.kind !== "goal");
      const laneBlocked = (L) => threats.some((o) => Math.round(o.lane) === L || (o.weaveTo != null && !o.weaving && o.weaveTo === L));
      const mine = threats.filter((o) => Math.abs(o.x - s.lane) < 0.6 || (o.weaveTo === s.lane && !o.weaving)).sort((a, b) => a.z - b.z)[0];
      if (mine && !queue.some((q) => q.for === mine)) do {
        const opts = [-1, 0, 1].filter((L) => !laneBlocked(L));
        if (r() < k.err) { }
        else if (opts.length && !(mine.kind === "defender" && r() < 0.5)) {
          const mid = (L) => Math.abs(L - s.lane) === 2 ? 0 : null;
          const crossBad = (L) => mid(L) != null && threats.some((o) => Math.round(o.lane) === 0 && HARDK[o.kind] && o.z < s.speed * (k.lat + 0.35) && o.z + o.len > -0.5);
          const ok = opts.filter((L) => !crossBad(L));
          if (!ok.length) continue;
          const L = ok.sort((a, b) => Math.abs(a - s.lane) - Math.abs(b - s.lane))[0]; const n = L - s.lane;
          for (let i = 0; i < Math.abs(n); i++) queue.push({ at: s.t + k.lat + gauss(r) * k.jit + i * 0.08, a: n < 0 ? "left" : "right", for: mine });
        } else if (FL[mine.kind]) {
          const ideal = s.t + mine.z / s.speed - R.P.AIR * 0.5;
          queue.push({ at: Math.max(s.t + k.lat * 0.6, ideal + gauss(r) * k.jit * 1.6), a: "flick", for: mine });
        } else {
          const L = [-1, 0, 1].find((L) => !threats.some((o) => Math.round(o.lane) === L && !FL[o.kind]));
          if (L != null && L !== s.lane) queue.push({ at: s.t + k.lat, a: L < s.lane ? "left" : "right", for: mine });
        }
      } while (false);
    }
    for (let i = queue.length - 1; i >= 0; i--) if (s.t >= queue[i].at) { R.input(s, queue[i].a); queue.splice(i, 1); }
    s.events.length = 0;
  }
  return { score: Math.floor(s.score), t: s.t, cause: s.cause && s.cause.kind, st: s.stats, coins: s.coins };
}
const N = +process.argv[2] || 200;
for (const sk of Object.keys(SK)) {
  const sc = [], tt = [], causes = {}; let goals = 0, shots = 0, coins = 0, mc = 0;
  for (let i = 1; i <= N; i++) { const g = play(sk, i); sc.push(g.score); tt.push(g.t); causes[g.cause] = (causes[g.cause] || 0) + 1; goals += g.st.goals; shots += g.st.shots; coins += g.coins; mc += g.st.maxCombo; }
  sc.sort((a, b) => a - b); tt.sort((a, b) => a - b);
  const q = (a, p) => Math.round(a[Math.floor(p * (a.length - 1))]);
  console.log(sk.padEnd(7), "score med", q(sc, .5), "p90", q(sc, .9), "| secs med", q(tt, .5), "p90", q(tt, .9), "| goals/shots", goals + "/" + shots, "coins/run", (coins / N).toFixed(0), "maxCombo", (mc / N).toFixed(1), JSON.stringify(causes));
}
