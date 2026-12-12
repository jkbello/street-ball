// A session night in the game, run like the real thing: teams of seven,
// 90-second matches, winner stays on, the next team comes in.
import { create, step, rng, SIDE } from "./engine5.js";

export const TEAM_COLORS = ["#c8ff2e", "#ff5470", "#36e3ff", "#ffcc33"];
export const NIGHT_MATCHES = 5; // matches your team plays in one night

const FILLER = ["Musa", "Chidi", "Seyi", "Ibrahim", "Tobi", "Emeka", "Yusuf", "Femi", "Sani", "Kunle", "Bayo", "Uche", "Dayo", "Ahmed", "Obi", "Jide", "Garba", "Nnamdi", "Lanre", "Aliyu", "Ifeanyi"];

/** Split a roster into balanced teams of seven; fill gaps with guest players around 60. */
export function buildTeams(roster, seed = 1) {
  const { n, me, pool } = draftPool(roster, seed);
  const teams = Array.from({ length: n }, (_, i) => ({ id: i, label: `I${i + 1}`, color: TEAM_COLORS[i], players: [] }));
  if (me) teams[0].players.push(me);
  // Strongest players first, each to the team with the lowest total so far.
  const sum = (t) => t.players.reduce((s, p) => s + p.ovr, 0);
  for (const p of pool.sort((a, b) => b.ovr - a.ovr)) {
    const open = teams.filter((t) => t.players.length < SIDE);
    open.sort((a, b) => sum(a) - sum(b) || a.players.length - b.players.length);
    open[0].players.push(p);
  }
  for (const tm of teams) tm.ovr = Math.round(tm.players.reduce((s, p) => s + p.ovr, 0) / tm.players.length);
  return teams;
}

/** Everyone playing tonight: you, the most active players, and guests to fill the gaps. */
export function draftPool(roster, seed = 1) {
  const r = rng(seed);
  const players = roster.map((m) => ({ ...m, ovr: m.card?.overall ?? 60 }));
  const me = players.find((p) => p.is_me);
  // Most active players first when there are more than 20.
  let pool = players.filter((p) => !p.is_me).sort((a, b) => (b.card?.days ?? 0) - (a.card?.days ?? 0));
  const n = Math.max(2, Math.min(4, Math.floor((players.length) / SIDE) || 2));
  pool = pool.slice(0, n * SIDE - (me ? 1 : 0));
  let f = 0;
  while (pool.length + (me ? 1 : 0) < n * SIDE) {
    const o = 57 + Math.floor(r() * 6);
    pool.push({ id: `guest-${f}`, name: `${FILLER[f % FILLER.length]} (guest)`, guest: true, ovr: o, card: { overall: o, pace: o, shooting: o - 2, passing: o, defence: o + 1, stamina: o, form: 60 } });
    f++;
  }
  return { n, me, pool };
}

/** Start a night: your team (0) plays first against the next team; the rest wait in order. */
export function startNight(teams) {
  return {
    teams, pitch: [0, 1], queue: teams.slice(2).map((t) => t.id), onSince: { 0: 0, 1: 1 }, seq: 2,
    results: [], yourPlayed: 0, yourPoints: 0, yourGoals: 0, streak: 0, bestStreak: 0, over: false,
  };
}

/** Record a result and rotate: winner stays; on a draw the team on longest goes off. */
export function record(n, scoreA, scoreB, meta = {}) {
  const [a, b] = n.pitch;
  const res = { a, b, sa: scoreA, sb: scoreB, ...meta };
  n.results.push(res);
  const yours = a === 0 || b === 0;
  if (yours) {
    const mine = a === 0 ? scoreA : scoreB, theirs = a === 0 ? scoreB : scoreA;
    n.yourPlayed++; n.yourGoals += meta.userGoals || 0;
    n.yourPoints += mine > theirs ? 3 : mine === theirs ? 1 : 0;
    if (mine > theirs) { n.streak++; n.bestStreak = Math.max(n.bestStreak, n.streak); } else n.streak = 0;
  }
  let off;
  if (scoreA > scoreB) off = b; else if (scoreB > scoreA) off = a;
  else off = n.onSince[a] <= n.onSince[b] ? a : b;
  const stay = off === a ? b : a;
  let next = off;
  if (n.queue.length) { next = n.queue.shift(); n.queue.push(off); }
  n.pitch = [stay, next];
  n.onSince[next] = n.seq++;
  if (n.yourPlayed >= NIGHT_MATCHES || n.results.length >= NIGHT_MATCHES * 3) n.over = true;
  return res;
}

export const yourTeamOn = (n) => n.pitch.includes(0);

/** Play a match between two computer teams, start to finish, for the results board. */
export function simulate(n, seed) {
  const [a, b] = n.pitch;
  const s = create(seed, n.teams[a].players.map((p) => ({ ...p, is_me: false })), n.teams[b].players, { aiOnly: true });
  while (!s.over) step(s, 1 / 30);
  return record(n, s.score[0], s.score[1], { simulated: true });
}
