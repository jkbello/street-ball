// Street Ball — dribble run renderer (canvas 2D, pseudo-3D street). World width 400 logical px.
export function createRunnerView() {
  const D0 = 20, CAMH = 7.5, LANE_PX = 120;
  let H = 760, horizon = 230, DIFF = 400;
  const SIGNS = ["#e8553d", "#1fa45a", "#2e86de", "#ffc93c", "#8e44ad", "#16a085"];
  const WALLS = ["#f2d3a6", "#e9b88a", "#d7e3e8", "#f3e1c7", "#cfe0c3", "#f0c7b8", "#e5d4f0"];
  const SKIN = ["#5a3825", "#6b4430", "#4a2e1f", "#7a4e35"];

  function setSize(h) { H = h; horizon = Math.round(H * 0.2); DIFF = H * 0.8 - horizon; }
  const kOf = (z) => D0 / Math.max(0.6, z + D0);
  const sx = (x, z) => 200 + x * LANE_PX * kOf(z);
  const sy = (y, z) => horizon + ((CAMH - y) / CAMH) * DIFF * kOf(z);
  const m = (z) => (DIFF / CAMH) * kOf(z); // px per metre at depth z
  function quad(c, pts, fill) { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); c.fillStyle = fill; c.fill(); }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  const hash = (i) => { let h = (i * 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  function sky(c, t) {
    const g = c.createLinearGradient(0, 0, 0, horizon + 20);
    g.addColorStop(0, "#64b9ea"); g.addColorStop(1, "#ffe3b3");
    c.fillStyle = g; c.fillRect(0, 0, 400, horizon + 40);
    c.fillStyle = "rgba(255,255,255,.75)";
    for (let i = 0; i < 4; i++) { const x = ((i * 131 + t * 6) % 520) - 60, y = 40 + i * 36; c.beginPath(); c.ellipse(x, y, 40, 11, 0, 0, 7); c.ellipse(x + 22, y - 7, 22, 12, 0, 0, 7); c.fill(); }
    // distant skyline
    c.fillStyle = "#9fb6c6";
    for (let i = 0; i < 22; i++) { const w = 18 + hash(i) * 22, h = 14 + hash(i + 50) * 46; c.fillRect(i * 19 - 6, horizon - h + 2, w, h); }
  }

  function street(c, dist) {
    const ZF = 120, ZN = -3.5;
    // ground on both sides
    c.fillStyle = "#c98b5a"; c.fillRect(0, horizon, 400, H - horizon);
    // sidewalks
    quad(c, [[sx(-2.45, ZF), sy(0, ZF)], [sx(2.45, ZF), sy(0, ZF)], [sx(2.45, ZN), sy(0, ZN)], [sx(-2.45, ZN), sy(0, ZN)]], "#b9b2a6");
    // road
    quad(c, [[sx(-1.65, ZF), sy(0, ZF)], [sx(1.65, ZF), sy(0, ZF)], [sx(1.65, ZN), sy(0, ZN)], [sx(-1.65, ZN), sy(0, ZN)]], "#4a4d55");
    // kerbs + dashes
    const off = dist % 6;
    for (let i = 0; i < 22; i++) {
      const z0 = i * 6 - off, z1 = z0 + 3;
      if (z1 < ZN) continue;
      for (const side of [-1, 1]) {
        quad(c, [[sx(side * 1.65, z0), sy(0, z0)], [sx(side * 1.65, z1), sy(0, z1)], [sx(side * 1.78, z1), sy(0, z1)], [sx(side * 1.78, z0), sy(0, z0)]], i % 2 ? "#f2c230" : "#2b2b2b");
      }
      const d0 = z0, d1 = z0 + 2.4;
      for (const x of [-0.5, 0.5]) quad(c, [[sx(x - 0.03, d0), sy(0, d0)], [sx(x + 0.03, d0), sy(0, d0)], [sx(x + 0.03, d1), sy(0, d1)], [sx(x - 0.03, d1), sy(0, d1)]], "rgba(255,255,255,.75)");
    }
  }

  function buildings(c, dist) {
    const BL = 11, first = Math.floor(dist / BL) - 1;
    const list = [];
    for (let j = 13; j >= 0; j--) {
      const idx = first + j, z = idx * BL - dist;
      if (z > 125 || z + BL < -3) continue;
      for (const side of [-1, 1]) list.push({ idx, z, side });
    }
    for (const b of list) {
      const key = b.idx * 2 + (b.side > 0 ? 1 : 0), h = 3.6 + hash(key) * 5.5, x = b.side * 2.55;
      const z0 = Math.max(b.z, -3), z1 = b.z + BL - 1.2;
      const wall = WALLS[Math.floor(hash(key + 7) * WALLS.length)];
      quad(c, [[sx(x, z0), sy(0, z0)], [sx(x, z1), sy(0, z1)], [sx(x, z1), sy(h, z1)], [sx(x, z0), sy(h, z0)]], wall);
      // roof edge
      quad(c, [[sx(x, z0), sy(h, z0)], [sx(x, z1), sy(h, z1)], [sx(x, z1), sy(h + 0.25, z1)], [sx(x, z0), sy(h + 0.25, z0)]], "rgba(0,0,0,.18)");
      // shop sign band
      const sc = SIGNS[Math.floor(hash(key + 3) * SIGNS.length)];
      quad(c, [[sx(x, z0 + 0.6), sy(2.4, z0 + 0.6)], [sx(x, z1 - 0.6), sy(2.4, z1 - 0.6)], [sx(x, z1 - 0.6), sy(3.0, z1 - 0.6)], [sx(x, z0 + 0.6), sy(3.0, z0 + 0.6)]], sc);
      // door + windows
      const dz = z0 + (z1 - z0) * 0.3;
      quad(c, [[sx(x, dz), sy(0, dz)], [sx(x, dz + 1.6), sy(0, dz + 1.6)], [sx(x, dz + 1.6), sy(2.1, dz + 1.6)], [sx(x, dz), sy(2.1, dz)]], "rgba(40,40,50,.55)");
      if (h > 5) for (let w = 0; w < 3; w++) { const wz = z0 + 1 + w * 3; if (wz + 1.4 > z1) break; quad(c, [[sx(x, wz), sy(3.7, wz)], [sx(x, wz + 1.4), sy(3.7, wz + 1.4)], [sx(x, wz + 1.4), sy(4.8, wz + 1.4)], [sx(x, wz), sy(4.8, wz)]], "rgba(80,130,170,.55)"); }
    }
  }

  function shadow(c, x, z, w) { const k = kOf(z); c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(sx(x, z), sy(0, z), w * LANE_PX * k * 0.45, w * LANE_PX * k * 0.1, 0, 0, 7); c.fill(); }

  function person(c, x, z, kit, back, phase, opts) {
    const u = m(z), px = sx(x, z), base = sy(opts && opts.lift ? opts.lift : 0, z);
    const big = opts && opts.big ? 1.3 : 1;
    const legH = 0.85 * u * big, bodyH = 0.62 * u * big, w = 0.5 * u * big * (big > 1 ? 1.15 : 1), head = 0.14 * u * big;
    const crouch = opts && opts.slide ? 0.45 : 1;
    const step = Math.sin(phase) * 0.12 * u;
    c.fillStyle = (opts && opts.skin) || "#5a3825";
    if (opts && opts.slide) {
      c.save(); c.translate(px, base); c.fillStyle = (opts && opts.skin) || "#5a3825";
      c.fillRect(-w * 0.9, -0.18 * u, w * 1.8, 0.16 * u); c.restore();
    } else {
      c.fillRect(px - w * 0.36, base - legH + step, w * 0.26, legH - step);
      c.fillRect(px + w * 0.1, base - legH - step, w * 0.26, legH + step);
      c.fillStyle = "#1d1d1d"; c.fillRect(px - w * 0.4, base - 0.1 * u + step, w * 0.34, 0.1 * u); c.fillRect(px + w * 0.06, base - 0.1 * u - step, w * 0.34, 0.1 * u);
    }
    const top = base - legH * crouch - bodyH;
    c.fillStyle = "#1d2433"; c.fillRect(px - w / 2, base - legH * crouch - 0.2 * u, w, 0.24 * u);
    c.fillStyle = kit; rr(c, px - w / 2 - 0.04 * u, top, w + 0.08 * u, bodyH, 0.08 * u); c.fill();
    c.fillStyle = (opts && opts.skin) || "#5a3825";
    c.fillRect(px - w / 2 - 0.13 * u, top + 0.06 * u + (back ? -step * 0.5 : 0), 0.1 * u, 0.42 * u);
    c.fillRect(px + w / 2 + 0.03 * u, top + 0.06 * u + (back ? step * 0.5 : 0), 0.1 * u, 0.42 * u);
    c.beginPath(); c.arc(px, top - head * 0.8, head, 0, 7); c.fill();
    c.fillStyle = "#151515"; c.beginPath(); c.arc(px, top - head * 0.95, head * (back ? 1.02 : 0.95), Math.PI, 0); c.fill();
    if (back && opts && opts.num) { c.fillStyle = "rgba(255,255,255,.9)"; c.font = `800 ${Math.max(8, 0.28 * u)}px "Baloo 2", system-ui`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(opts.num, px, top + bodyH * 0.5); }
    if (!back) { c.fillStyle = "#fff"; c.fillRect(px - head * 0.45, top - head * 0.9, head * 0.25, head * 0.2); c.fillRect(px + head * 0.2, top - head * 0.9, head * 0.25, head * 0.2); }
    return { top: top - head * 2, px, u };
  }

  function ball(c, x, z, lift, rot) {
    const u = m(z), r = 0.16 * u, px = sx(x, z), py = sy(lift, z) - r;
    c.save(); c.translate(px, py); c.rotate(rot);
    c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
    c.fillStyle = "#222"; c.beginPath(); for (let i = 0; i < 5; i++) { const a = i * 1.2566; c[i ? "lineTo" : "moveTo"](Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4); } c.fill();
    c.lineWidth = Math.max(1, r * 0.12); c.strokeStyle = "#222"; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke();
    c.restore();
  }

  function okada(c, o, t) {
    const z = o.z, u = m(z), px = sx(o.x, z), base = sy(0, z);
    shadow(c, o.x, z + 0.4, 0.9);
    const cols = ["#c0392b", "#2c3e50", "#16a085", "#8e44ad"];
    c.fillStyle = "#1b1b1b"; rr(c, px - 0.09 * u, base - 0.62 * u, 0.18 * u, 0.62 * u, 0.08 * u); c.fill();
    c.fillStyle = cols[o.tint % 4]; rr(c, px - 0.32 * u, base - 1.05 * u, 0.64 * u, 0.42 * u, 0.12 * u); c.fill();
    c.fillStyle = "#ffe066"; c.beginPath(); c.arc(px, base - 0.82 * u, 0.1 * u, 0, 7); c.fill();
    c.strokeStyle = "#333"; c.lineWidth = Math.max(1, 0.05 * u); c.beginPath(); c.moveTo(px - 0.48 * u, base - 1.12 * u); c.lineTo(px + 0.48 * u, base - 1.12 * u); c.stroke();
    // rider
    c.fillStyle = "#3d5a80"; rr(c, px - 0.27 * u, base - 1.75 * u, 0.54 * u, 0.7 * u, 0.12 * u); c.fill();
    c.fillStyle = o.tint % 2 ? "#e8553d" : "#f2c230"; c.beginPath(); c.arc(px, base - 1.9 * u, 0.17 * u, 0, 7); c.fill();
    c.fillStyle = "rgba(20,20,30,.75)"; c.fillRect(px - 0.13 * u, base - 1.92 * u, 0.26 * u, 0.07 * u);
  }

  function keke(c, o) {
    const z = o.z, u = m(z), px = sx(o.x, z), base = sy(0, z), w = 1.25 * u;
    shadow(c, o.x, z + 0.6, 1.25);
    c.fillStyle = "#1b1b1b"; rr(c, px - 0.1 * u, base - 0.45 * u, 0.2 * u, 0.45 * u, 0.06 * u); c.fill();
    c.fillStyle = "#f5c518"; rr(c, px - w / 2, base - 1.25 * u, w, 0.85 * u, 0.22 * u); c.fill();
    c.fillStyle = "#1f8a4c"; c.fillRect(px - w / 2, base - 0.78 * u, w, 0.12 * u);
    c.fillStyle = "#26303d"; rr(c, px - w * 0.42, base - 1.95 * u, w * 0.84, 0.7 * u, 0.1 * u); c.fill();
    c.fillStyle = "rgba(160,200,230,.55)"; rr(c, px - w * 0.36, base - 1.88 * u, w * 0.72, 0.52 * u, 0.08 * u); c.fill();
    c.fillStyle = "#1d1d1d"; rr(c, px - w * 0.55, base - 2.12 * u, w * 1.1, 0.22 * u, 0.08 * u); c.fill();
    c.fillStyle = "#ffe066"; c.beginPath(); c.arc(px, base - 1.02 * u, 0.1 * u, 0, 7); c.fill();
    c.fillStyle = "#5a3825"; c.beginPath(); c.arc(px, base - 1.55 * u, 0.13 * u, 0, 7); c.fill();
  }

  function gutter(c, o) {
    const z0 = o.z, z1 = o.z + o.len, x0 = o.x - 0.52, x1 = o.x + 0.52;
    quad(c, [[sx(x0 - 0.04, z0 - 0.15), sy(0, z0 - 0.15)], [sx(x1 + 0.04, z0 - 0.15), sy(0, z0 - 0.15)], [sx(x1 + 0.04, z1 + 0.15), sy(0, z1 + 0.15)], [sx(x0 - 0.04, z1 + 0.15), sy(0, z1 + 0.15)]], "#9b958a");
    quad(c, [[sx(x0, z0), sy(0, z0)], [sx(x1, z0), sy(0, z0)], [sx(x1, z1), sy(0, z1)], [sx(x0, z1), sy(0, z1)]], "#1b1d1f");
    quad(c, [[sx(x0, z0), sy(0, z0)], [sx(x1, z0), sy(0, z0)], [sx(x1, z0), sy(-0.35, z0)], [sx(x0, z0), sy(-0.35, z0)]], "#3a3530");
    c.fillStyle = "rgba(80,140,120,.55)"; c.beginPath(); c.ellipse(sx(o.x, (z0 + z1) / 2), sy(0, (z0 + z1) / 2), 0.3 * LANE_PX * kOf(z0), 0.06 * LANE_PX * kOf(z0), 0, 0, 7); c.fill();
  }

  function tag(c, x, y, text, rating, u) {
    const fs = Math.max(9, Math.min(15, 0.24 * u));
    c.font = `700 ${fs}px "Baloo 2", system-ui`; c.textAlign = "center"; c.textBaseline = "middle";
    const w = c.measureText(text).width + fs * 2.3;
    c.fillStyle = "rgba(29,36,51,.85)"; rr(c, x - w / 2, y - fs * 0.85, w, fs * 1.7, fs * 0.6); c.fill();
    c.fillStyle = "#fff"; c.fillText(text, x - fs * 0.6, y + 1);
    c.fillStyle = "#ffc93c"; c.fillText(String(rating), x + w / 2 - fs * 0.9, y + 1);
  }

  function coin(c, o, t) {
    const z = o.z, u = m(z), px = sx(o.x, z), py = sy(0.55 + (o.h || 0), z), r = 0.22 * u;
    const w = Math.abs(Math.cos(t * 4 + o.z * 0.3));
    c.fillStyle = "rgba(0,0,0,.18)"; c.beginPath(); c.ellipse(px, sy(0, z), r, r * 0.3, 0, 0, 7); c.fill();
    c.fillStyle = "#e0a400"; c.beginPath(); c.ellipse(px, py, r * Math.max(0.2, w), r, 0, 0, 7); c.fill();
    c.fillStyle = "#ffd84a"; c.beginPath(); c.ellipse(px, py, r * Math.max(0.12, w) * 0.78, r * 0.78, 0, 0, 7); c.fill();
    if (w > 0.5 && r > 5) { c.fillStyle = "#b07c09"; c.font = `800 ${r * 1.1}px "Baloo 2"`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("₦", px, py + 1); }
  }
  function power(c, o, t) {
    const z = o.z, u = m(z), px = sx(o.x, z), py = sy(0.7 + Math.sin(t * 4) * 0.12, z), r = 0.34 * u;
    c.fillStyle = "rgba(0,0,0,.2)"; c.beginPath(); c.ellipse(px, sy(0, z), r, r * 0.3, 0, 0, 7); c.fill();
    const glow = c.createRadialGradient(px, py, r * 0.2, px, py, r * 1.8); glow.addColorStop(0, "rgba(255,255,255,.7)"); glow.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = glow; c.beginPath(); c.arc(px, py, r * 1.8, 0, 7); c.fill();
    if (o.type === "pads") { c.fillStyle = "#2e86de"; rr(c, px - r * 0.55, py - r, r * 1.1, r * 2, r * 0.45); c.fill(); c.fillStyle = "#fff"; c.fillRect(px - r * 0.3, py - r * 0.55, r * 0.6, r * 0.16); c.fillRect(px - r * 0.3, py - r * 0.1, r * 0.6, r * 0.16); }
    else if (o.type === "water") { c.fillStyle = "rgba(190,230,255,.95)"; rr(c, px - r * 0.8, py - r * 0.85, r * 1.6, r * 1.7, r * 0.35); c.fill(); c.fillStyle = "#2e86de"; c.fillRect(px - r * 0.8, py - r * 0.1, r * 1.6, r * 0.25); c.fillStyle = "#1fa45a"; c.fillRect(px - r * 0.8, py + r * 0.2, r * 1.6, r * 0.12); }
    else { c.fillStyle = "#e8553d"; c.beginPath(); c.moveTo(px - r * 0.8, py - r * 0.35); c.lineTo(px + r * 0.6, py - r * 0.9); c.lineTo(px + r * 0.6, py + r * 0.9); c.lineTo(px - r * 0.8, py + r * 0.35); c.closePath(); c.fill(); c.fillStyle = "#ffc93c"; c.fillRect(px - r, py - r * 0.35, r * 0.3, r * 0.7); }
  }
  function stall(c, o) {
    const z = Math.max(o.z, -2), u = m(z), px = sx(o.x, z), base = sy(0, z), w = 1.05 * u;
    shadow(c, o.x, z + 1, 1.2);
    const cols = [["#e8553d", "#fff"], ["#1fa45a", "#ffc93c"], ["#2e86de", "#fff"], ["#8e44ad", "#ffc93c"]][o.tint % 4];
    c.fillStyle = "#7a4a22"; c.fillRect(px - w / 2, base - 0.85 * u, w, 0.85 * u);
    c.fillStyle = "#5c3617"; c.fillRect(px - w / 2, base - 0.85 * u, w, 0.1 * u);
    for (let i = 0; i < 5; i++) { c.fillStyle = i % 2 ? "#d63031" : "#f39c12"; c.beginPath(); c.arc(px - w * 0.38 + i * w * 0.19, base - 0.95 * u, 0.1 * u, 0, 7); c.fill(); }
    c.fillStyle = "#333"; c.fillRect(px - 0.03 * u, base - 2.3 * u, 0.06 * u, 1.4 * u);
    for (let i = 0; i < 6; i++) { c.fillStyle = cols[i % 2]; c.beginPath(); c.moveTo(px, base - 2.6 * u); const a0 = Math.PI + (i / 6) * Math.PI, a1 = Math.PI + ((i + 1) / 6) * Math.PI; c.lineTo(px + Math.cos(a0) * 0.95 * u, base - 2.15 * u + Math.sin(a0) * 0.05 * u); c.lineTo(px + Math.cos(a1) * 0.95 * u, base - 2.15 * u + Math.sin(a1) * 0.05 * u); c.closePath(); c.fill(); }
  }
  function goalFrame(c, g, s, t) {
    const z = g.z, u = m(z), xl = sx(-1.55, z), xr = sx(1.55, z), base = sy(0, z), top = sy(2.5, z), zb = z + 1.6;
    // net
    c.fillStyle = "rgba(255,255,255,.16)"; c.beginPath(); c.moveTo(xl, top); c.lineTo(xr, top); c.lineTo(sx(1.55, zb), sy(2.2, zb)); c.lineTo(sx(1.55, zb), sy(0, zb)); c.lineTo(sx(-1.55, zb), sy(0, zb)); c.lineTo(sx(-1.55, zb), sy(2.2, zb)); c.closePath(); c.fill();
    c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 1;
    for (let i = 1; i < 10; i++) { const x = -1.55 + i * 0.31; c.beginPath(); c.moveTo(sx(x, z), top); c.lineTo(sx(x, zb), sy(2.2, zb)); c.lineTo(sx(x, zb), sy(0, zb)); c.stroke(); }
    // keeper
    const k = g.keeper, kp = person(c, k.x, z + 0.6, "#ffc93c", false, t * 6, { skin: SKIN[2] });
    if (z < 40) tag(c, kp.px, kp.top - 0.16 * kp.u, k.name, k.rating, kp.u);
    // posts
    c.fillStyle = "#fff"; const pw = Math.max(2, 0.12 * u);
    c.fillRect(xl - pw / 2, top, pw, base - top); c.fillRect(xr - pw / 2, top, pw, base - top); c.fillRect(xl - pw / 2, top - pw / 2, xr - xl + pw, pw);
    if (!g.done && z < 30 && z > 6) { c.font = `800 ${Math.max(12, 0.5 * u)}px "Baloo 2"`; c.textAlign = "center"; c.textBaseline = "bottom"; c.lineWidth = 4; c.strokeStyle = "#1d2433"; c.strokeText("TAP MIDDLE TO SHOOT", 200, top - 8); c.fillStyle = "#ffc93c"; c.fillText("TAP MIDDLE TO SHOOT", 200, top - 8); }
  }
  function blinker(c, o, s, t) {
    if (o.weaveTo == null || o.weaving) return;
    const tta = o.z / s.speed; if (tta > 2.2 || Math.floor(t * 6) % 2) return;
    const u = m(o.z), px = sx(o.x, o.z) + Math.sign(o.weaveTo - o.lane) * 0.42 * u, py = sy(1.0, o.z);
    c.fillStyle = "#ff9f1a"; c.beginPath(); c.arc(px, py, Math.max(3, 0.12 * u), 0, 7); c.fill();
  }

  function draw(c, s, t, opts) {
    sky(c, t);
    street(c, s.dist);
    buildings(c, s.dist);
    const items = s.obs.filter((o) => o.z > -3.5 && !((o.kind === "coin" || o.kind === "power") && o.passed) && !(o.kind === "defender" && o.passed && o.z < -1.5)).map((o) => ({ o, z: o.kind === "goal" ? o.z + 0.6 : o.z }));
    items.push({ hero: true, z: 0 });
    // gutters first (they're flat on the road)
    for (const it of items) if (it.o && it.o.kind === "gutter") gutter(c, it.o);
    items.sort((a, b) => b.z - a.z);
    const air = s.air > 0 ? Math.sin(Math.PI * (1 - s.air / 0.6)) : 0;
    for (const it of items) {
      if (it.hero) {
        shadow(c, s.x, 0.2, 0.7 - air * 0.25);
        const lift = air * 0.55;
        if (s.water > 0) { c.strokeStyle = "rgba(120,200,255,.55)"; c.lineWidth = 3; for (let i = 0; i < 8; i++) { const lx = 40 + ((i * 53 + t * 900) % 320), ly = sy(0, 0) - 40 - (i * 37) % 160; c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx, ly + 30); c.stroke(); } }
        person(c, s.x, 0, opts.kit || "#1fa45a", true, s.dist * 1.7, { lift, num: opts.num || "10", skin: SKIN[0] });
        if (s.shield || s.iframes > 0) { const u0 = m(0), hx = sx(s.x, 0), hy = sy(0.95 + lift, 0); c.strokeStyle = s.iframes > 0 ? `rgba(46,134,222,${0.3 + 0.3 * Math.sin(t * 30)})` : "rgba(46,134,222,.7)"; c.lineWidth = 3; c.beginPath(); c.ellipse(hx, hy, 0.6 * u0, 1.15 * u0, 0, 0, 7); c.stroke(); }
        if (!s.shot) ball(c, s.x + 0.2, 0.9, air * 2.1 + Math.abs(Math.sin(s.dist * 1.4)) * 0.14 * (1 - air), s.dist * 2.2);
        continue;
      }
      const o = it.o;
      if (o.kind === "okada") { okada(c, o, t); blinker(c, o, s, t); }
      else if (o.kind === "keke") keke(c, o);
      else if (o.kind === "coin") coin(c, o, t);
      else if (o.kind === "power") power(c, o, t);
      else if (o.kind === "stall") stall(c, o);
      else if (o.kind === "goal") goalFrame(c, o, s, t);
      else if (o.kind === "blocker") {
        shadow(c, o.x, o.z, 0.8);
        const p = person(c, o.x, o.z - 0.0001, "#2c2c34", false, t * 4, { skin: SKIN[3], big: true });
        if (o.z < 45) tag(c, p.px, p.top - 0.16 * p.u, "BIG " + o.name, o.rating, p.u);
      }
      else if (o.kind === "defender") {
        if (o.z < -1.5) continue;
        shadow(c, o.x, o.z, 0.6);
        const slideNow = o.slid && o.z < 3;
        const p = person(c, o.x, o.z, "#e8553d", false, t * 9, { slide: slideNow, skin: SKIN[(o.name || "").length % 4] });
        if (o.z < 45) tag(c, p.px, p.top - 0.16 * p.u, o.name, o.rating, p.u);
        if (o.slides && !o.slid && o.z / s.speed < 1.5 && o.z > 1) {
          const r = Math.max(8, 0.2 * p.u); c.fillStyle = "#ffc93c"; c.beginPath(); c.arc(p.px + p.u * 0.42, p.top + 0.2 * p.u, r, 0, 7); c.fill();
          c.fillStyle = "#1d2433"; c.font = `800 ${r * 1.5}px "Baloo 2"`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("!", p.px + p.u * 0.42, p.top + 0.2 * p.u + 1);
        }
      }
    }
  }

  return { setSize, draw: (c, s, t, opts) => { draw(c, s, t, opts); if (s.shot) ball(c, s.shot.x + 0.1, s.shot.z + 0.9, s.shot.h + 0.2, t * 20); }, sx, sy, kOf };
}
