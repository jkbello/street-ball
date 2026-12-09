const M = require("./match.js");
const sq = (n, b) => Array.from({ length: 3 }, (_, i) => ({ name: n + i, rating: b }));
function run(skill, level, N = 120) {
  let w = 0, d = 0, l = 0, ug = 0;
  for (let seed = 1; seed <= N; seed++) {
    const s = M.create(seed, sq("H", 68), sq("A", 68), { level }), r = M.rng(seed * 9);
    let nextDecide = 0, holdUntil = -1;
    while (!s.over) {
      const me = s.players.find(p => p.ctrl);
      if (s.input.shootDown && s.t >= holdUntil) s.input.shootDown = false;
      if (me && s.t >= nextDecide) {
        nextDecide = s.t + skill.react + r() * 0.1;
        const b = s.ball, gk = s.players.find(p => p.gk && p.team === 1);
        if (b.owner === me) {
          const dGoal = Math.hypot(M.P.W / 2 - me.x, me.y);
          const near = s.players.filter(p => p.team === 1 && !p.gk).map(p => Math.hypot(p.x - me.x, p.y - me.y)).sort((a, b) => a - b)[0];
          if (dGoal < skill.shootAt && s.charge == null) {
            const side = gk.x < M.P.W / 2 ? 1 : -1; // aim away from keeper
            s.input.jx = skill.aimSmart ? side * 0.9 : (r() - 0.5) * 1.6; s.input.jy = -0.4;
            s.input.a = "shootStart"; s.input.shootDown = true; holdUntil = s.t + skill.charge * M.P.CHARGE_T;
          } else if (near < 2 && r() < skill.passRate) { s.input.a = "primary"; }
          else { const ox = s.players.filter(p => p.team === 1 && !p.gk).sort((a, c) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(c.x - me.x, c.y - me.y))[0]; const sx = ox && Math.hypot(ox.x - me.x, ox.y - me.y) < 4 ? Math.sign(me.x - ox.x || 1) * 0.8 : (M.P.W / 2 - me.x) / 10; const L = Math.hypot(sx, -1); s.input.jx = sx / L; s.input.jy = -1 / L; }
        } else if (b.owner && b.owner.team === 1) {
          const c = b.owner; const dist = Math.hypot(c.x - me.x, c.y - me.y);
          const other = s.players.filter(p => p.team === 0 && !p.gk && !p.ctrl).map(p => Math.hypot(p.x - c.x, p.y - c.y)).sort((a, b) => a - b)[0];
          if (skill.switch && other < dist - 3) s.input.a = "switch";
          const tx = c.x, ty = c.y + 1.0, dx = tx - me.x, dy = ty - me.y, dd = Math.hypot(dx, dy) || 1; s.input.jx = dx / dd; s.input.jy = dy / dd;
          if (dist < 1.4 && r() < skill.tackleRate) s.input.a = "primary";
        } else {
          const dx = b.x - me.x, dy = b.y - me.y, dd = Math.hypot(dx, dy) || 1; s.input.jx = dx / dd * 0.85; s.input.jy = dy / dd * 0.85;
        }
      }
      M.step(s, 1 / 60); s.events.length = 0;
    }
    ug += s.userGoals;
    if (s.score[0] > s.score[1]) w++; else if (s.score[0] === s.score[1]) d++; else l++;
  }
  return `W${Math.round(w / N * 100)}% D${Math.round(d / N * 100)}% L${Math.round(l / N * 100)}% | your goals ${(ug / N).toFixed(2)}`;
}
const SK = {
  casual: { react: 0.3, shootAt: 11, passRate: 0.5, tackleRate: 0.5, charge: 0.5, aimSmart: false, switch: false },
  good: { react: 0.18, shootAt: 12, passRate: 0.7, tackleRate: 0.75, charge: 0.75, aimSmart: true, switch: true },
};
for (const lvl of [1, 4, 7, 10]) console.log(`level ${lvl}: casual ${run(SK.casual, lvl)} || good ${run(SK.good, lvl)}`);
