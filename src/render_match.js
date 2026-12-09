// Street Ball — 3-a-side top-down renderer
export function createMatchView(M) {
  const P = M.P;
  let ppm = 13, ox = 0, oy = 80, H = 760;
  function setSize(h) {
    H = h;
    const availH = H - 70 - 190;
    ppm = Math.min((400 - 36) / P.W, availH / (P.L + 3));
    ox = (400 - P.W * ppm) / 2; oy = 70 + ppm * 1.5;
  }
  const X = (x) => ox + x * ppm, Y = (y) => oy + y * ppm;
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  function pitch(c) {
    c.fillStyle = "#1b2a22"; c.fillRect(0, 0, 400, H);
    // cage frame
    c.fillStyle = "#2c3a33"; rr(c, X(0) - 10, Y(0) - 10, P.W * ppm + 20, P.L * ppm + 20, 10); c.fill();
    for (let i = 0; i < 10; i++) { c.fillStyle = i % 2 ? "#2f9e4f" : "#34a956"; c.fillRect(X(0), Y((P.L / 10) * i), P.W * ppm, (P.L / 10) * ppm + 1); }
    c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = 2;
    c.strokeRect(X(0) + 1, Y(0) + 1, P.W * ppm - 2, P.L * ppm - 2);
    c.beginPath(); c.moveTo(X(0), Y(P.L / 2)); c.lineTo(X(P.W), Y(P.L / 2)); c.stroke();
    c.beginPath(); c.arc(X(P.W / 2), Y(P.L / 2), 3.5 * ppm, 0, 7); c.stroke();
    for (const gy of [0, P.L]) {
      const dir = gy === 0 ? 1 : -1;
      c.strokeRect(X(P.W / 2 - 4.5), gy === 0 ? Y(0) : Y(P.L - 5), 9 * ppm, 5 * ppm);
      // goal net
      c.fillStyle = "rgba(255,255,255,.18)"; c.fillRect(X(P.W / 2 - P.GOAL_W / 2), gy === 0 ? Y(0) - 1.3 * ppm : Y(P.L), P.GOAL_W * ppm, 1.3 * ppm);
      c.strokeStyle = "#fff"; c.lineWidth = 3; c.strokeRect(X(P.W / 2 - P.GOAL_W / 2), gy === 0 ? Y(0) - 1.3 * ppm : Y(P.L), P.GOAL_W * ppm, 1.3 * ppm);
      c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 1;
      for (let i = 1; i < 8; i++) { const x = X(P.W / 2 - P.GOAL_W / 2 + (P.GOAL_W / 8) * i); c.beginPath(); c.moveTo(x, gy === 0 ? Y(0) - 1.3 * ppm : Y(P.L)); c.lineTo(x, gy === 0 ? Y(0) : Y(P.L) + 1.3 * ppm); c.stroke(); }
      c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = 2;
      void dir;
    }
    // boards
    c.font = '800 9px "Baloo 2", system-ui'; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "rgba(255,255,255,.55)";
    for (const y of [P.L * 0.25, P.L * 0.75]) { c.save(); c.translate(X(0) - 5, Y(y)); c.rotate(-Math.PI / 2); c.fillText("SESSIONS PRO", 0, 0); c.restore(); c.save(); c.translate(X(P.W) + 5, Y(y)); c.rotate(Math.PI / 2); c.fillText("SESSIONS PRO", 0, 0); c.restore(); }
  }

  function draw(c, s, t, opts) {
    pitch(c);
    const b = s.ball, me = s.players.find((p) => p.me);
    const target = opts.passTarget;
    // shadows
    for (const p of s.players) { c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(X(p.x) + 2, Y(p.y) + 3, 0.75 * ppm, 0.55 * ppm, 0, 0, 7); c.fill(); }
    for (const p of s.players) {
      const r = Math.max(8, 0.72 * ppm), px = X(p.x), py = Y(p.y);
      if (p === target) { c.strokeStyle = "rgba(255,201,60,.9)"; c.lineWidth = 2; c.setLineDash([4, 3]); c.beginPath(); c.arc(px, py, r + 6, 0, 7); c.stroke(); c.setLineDash([]); }
      if (p.ctrl) {
        c.strokeStyle = "#ffc93c"; c.lineWidth = 3; c.beginPath(); c.arc(px, py, r + 4 + Math.sin(t * 6) * 1, 0, 7); c.stroke();
        // stamina bar
        const sw = r * 2.4; c.fillStyle = "rgba(0,0,0,.45)"; c.fillRect(px - sw / 2, py - r - 11, sw, 4);
        c.fillStyle = s.stamina > 0.3 ? "#7bed9f" : "#ff6b6b"; c.fillRect(px - sw / 2, py - r - 11, sw * s.stamina, 4);
      }
      const col = p.gk ? (p.team === 0 ? "#ffd166" : "#c77dff") : p.team === 0 ? opts.kit || "#1fa45a" : "#e8553d";
      c.fillStyle = col; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill();
      c.lineWidth = 2; c.strokeStyle = p.stun > 0 ? "#999" : "#1d2433"; c.stroke();
      if (p.gk) { c.fillStyle = "#fff"; c.beginPath(); c.arc(px - r * 0.85, py, r * 0.32, 0, 7); c.arc(px + r * 0.85, py, r * 0.32, 0, 7); c.fill(); }
      c.fillStyle = "#1d2433"; c.beginPath(); c.arc(px + p.fx * r * 0.7, py + p.fy * r * 0.7, r * 0.28, 0, 7); c.fill();
      c.font = `800 ${Math.max(9, r * 0.95)}px "Baloo 2", system-ui`; c.textAlign = "center"; c.textBaseline = "top";
      const label = p.me ? "YOU" : p.gk ? "GK " + p.name : p.name;
      c.lineWidth = 3; c.strokeStyle = "rgba(0,0,0,.6)"; c.strokeText(label, px, py + r + 2); c.fillStyle = p.me ? "#ffc93c" : "#fff"; c.fillText(label, px, py + r + 2);
      if (p.stun > 0) { c.fillStyle = "#fff"; c.font = '800 12px "Baloo 2"'; c.textBaseline = "bottom"; c.fillText("~", px, py - r); }
    }
    // shot aim + charge
    const cp = s.players.find((p) => p.ctrl);
    if (cp && s.charge != null) {
      const gx = P.W / 2 + Math.max(-1, Math.min(1, s.input.jx)) * (P.GOAL_W / 2 - 0.35);
      c.strokeStyle = "rgba(255,201,60,.85)"; c.lineWidth = 3; c.setLineDash([6, 5]);
      c.beginPath(); c.moveTo(X(cp.x), Y(cp.y)); c.lineTo(X(gx), Y(0)); c.stroke(); c.setLineDash([]);
      const pw = Math.min(1, s.charge), bw = 46;
      c.fillStyle = "rgba(0,0,0,.55)"; c.fillRect(X(cp.x) - bw / 2, Y(cp.y) - 34, bw, 8);
      c.fillStyle = pw > 0.85 ? "#ff6b6b" : "#ffc93c"; c.fillRect(X(cp.x) - bw / 2, Y(cp.y) - 34, bw * pw, 8);
    }
    // ball
    const sp = Math.hypot(b.vx, b.vy);
    if (!b.owner && sp > 12) { c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 4; c.beginPath(); c.moveTo(X(b.x), Y(b.y)); c.lineTo(X(b.x - b.vx * 0.06), Y(b.y - b.vy * 0.06)); c.stroke(); }
    const br = Math.max(4.5, 0.32 * ppm);
    c.fillStyle = "rgba(0,0,0,.3)"; c.beginPath(); c.ellipse(X(b.x) + 1.5, Y(b.y) + 2, br, br * 0.7, 0, 0, 7); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(X(b.x), Y(b.y), br, 0, 7); c.fill(); c.lineWidth = 1.5; c.strokeStyle = "#1d2433"; c.stroke();
    void me;
  }
  return { setSize, draw };
}
