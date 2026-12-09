// Balance check: AI v AI matches with different card strengths.
import { create, step } from "./engine5.js";
import { buildTeams, startNight, simulate, record, yourTeamOn } from "./night.js";
const team = (o, tag) => Array.from({ length: 5 }, (_, i) => ({ id: `${tag}${i}`, name: `${tag}${i}`, card: { overall: o, pace: o, shooting: o, passing: o, defence: o, stamina: o, form: 60 } }));
function run(oa, ob, N = 60) {
  let ga = 0, gb = 0, wa = 0, wb = 0, d = 0, shots = 0, passes = 0, tackles = 0, saves = 0;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const s = create(1000 + i, team(oa, "A"), team(ob, "B"), { aiOnly: true });
    while (!s.over) step(s, 1 / 30);
    ga += s.score[0]; gb += s.score[1];
    if (s.score[0] > s.score[1]) wa++; else if (s.score[1] > s.score[0]) wb++; else d++;
    for (const e of s.events) { if (e.type === "shot") shots++; if (e.type === "pass") passes++; if (e.type === "tackle") tackles++; if (e.type === "save") saves++; }
  }
  console.log(`${oa} v ${ob}: goals/match ${((ga + gb) / N).toFixed(2)} (${(ga / N).toFixed(2)}-${(gb / N).toFixed(2)}) W/D/L ${wa}/${d}/${wb} shots ${(shots / N).toFixed(1)} passes ${(passes / N).toFixed(1)} tackles ${(tackles / N).toFixed(1)} saves ${(saves / N).toFixed(1)} ${(Date.now() - t0) / N | 0}ms/match`);
}
// runs
const roster = Array.from({ length: 13 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, is_me: i === 0, card: { overall: 55 + i * 2, pace: 60, shooting: 60 + i, passing: 60, defence: 60, stamina: 60, form: 60, days: i } }));
const teams = buildTeams(roster, 3);
console.log(teams.map((t) => `${t.label} ovr ${t.ovr} n=${t.players.length} ${t.players.map((p) => p.name).join(",")}`).join("\n"));
const n = startNight(teams);
let k = 0;
while (!n.over && k < 30) { if (yourTeamOn(n)) record(n, 1, 0, {}); else simulate(n, 7 + k); k++; }
console.log("night", n.results.map((r) => `${r.a}-${r.b} ${r.sa}:${r.sb}${r.simulated ? "*" : ""}`).join(" "), "points", n.yourPoints);
