const M = require("./match.js");
const sq = (n, b) => Array.from({ length: 3 }, (_, i) => ({ name: n + i, rating: b }));
for (const lvl of [1, 5, 10]) {
  let tot = 0, stuck = 0, shots = 0, saves = 0, passes = 0, tackles = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const s = M.create(seed, sq("H", 66), sq("A", 66), { level: lvl, aiOnly: true });
    let still = 0;
    while (!s.over) {
      M.step(s, 1 / 60);
      for (const e of s.events) { if (e.type === "shot") shots++; if (e.type === "save") saves++; if (e.type === "pass") passes++; if (e.type === "tackle") tackles++; }
      s.events.length = 0;
      const b = s.ball; still = (!b.owner && Math.hypot(b.vx, b.vy) < 0.05 && s.pause <= 0) ? still + 1 / 60 : 0;
      if (still > 4) { stuck++; break; }
    }
    tot += s.score[0] + s.score[1];
  }
  console.log(`AI v AI level ${lvl}: goals/match ${(tot / 120).toFixed(1)} shots ${(shots / 120).toFixed(1)} saves ${(saves / 120).toFixed(1)} passes ${(passes / 120).toFixed(0)} tackles ${(tackles / 120).toFixed(1)} stuck ${stuck}`);
}
