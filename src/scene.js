// Phaser view of a 5v5 match, played sideways: the pitch runs left to right and
// you always attack to the right. The engine works top-down (your team attacks
// toward y = 0), so every position is turned a quarter before it is drawn:
//   screen x = (pitch length - y), screen y = x.
import Phaser from "./phaser-lite.js";
import { P, step, ctrlP, ABIL } from "./engine5.js";

const PX = 30; // pixels per metre
const M = 3; // run-off around the pitch, metres
const hex = (c) => Phaser.Display.Color.HexStringToColor(c).color;
const SX = (y) => (P.L - y) * PX;
const SY = (x) => x * PX;

export function startMatch(parent, s, opts) {
  const { homeColor, awayColor, onEvent, onTick, onReplay, onLite } = opts;
  // Lite mode for slower phones: no trails, particles or trait glows, and normal resolution.
  let lite = !!opts.lite;

  class MatchScene extends Phaser.Scene {
    constructor() { super("match"); }

    create() {
      this.makeTextures();
      this.drawPitch();
      this.sprites = s.players.map((p) => this.makePlayer(p));
      this.ballShadow = this.add.image(0, 0, "shadow").setScale(0.45).setAlpha(0.35).setDepth(5);
      this.ball = this.add.image(0, 0, "ball").setDepth(30);
      this.ring = this.add.image(0, 0, "ring").setDepth(4);
      this.arrow = this.add.image(0, 0, "arrow").setDepth(29).setAlpha(0.9);
      this.label = this.add.text(0, 0, "", { fontFamily: "Lilita One, sans-serif", fontSize: "22px", color: "#ffffff", stroke: "#110b2b", strokeThickness: 6 }).setOrigin(0.5, 1).setDepth(40);
      this.sub = this.add.text(0, 0, "", { fontFamily: "Nunito, sans-serif", fontStyle: "900", fontSize: "12px", color: "#ffffff", stroke: "#110b2b", strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(40);
      // Ability effects: Lockdown zones, ball trails, a Thunder fireball.
      this.zones = this.add.graphics().setDepth(3);
      const trail = (cfg) => this.add.particles(0, 0, "glow", Object.assign({ lifespan: 280, scale: { start: 0.32, end: 0 }, alpha: { start: 0.7, end: 0 }, blendMode: "ADD", frequency: 18, emitting: false }, cfg)).setDepth(29);
      this.trail = trail({});
      this.fire = trail({ lifespan: 420, scale: { start: 0.7, end: 0.05 }, alpha: { start: 1, end: 0 }, frequency: 8, tint: [0xffe066, 0xff8a3d, 0xff5470], speed: { min: 10, max: 60 } });
      this.ghostT = 0;
      this.hist = []; this.replay = null; // the last few seconds, for goal replays
      this.confetti = this.add.particles(0, 0, "dot", {
        speed: { min: 180, max: 520 }, angle: { min: 200, max: 340 }, gravityY: 600, lifespan: 1600,
        scale: { start: 1, end: 0.4 }, quantity: 0, emitting: false, rotate: { min: 0, max: 360 },
      }).setDepth(50);
      const cam = this.cameras.main;
      cam.setBounds(-M * PX, -M * PX - 60, (P.L + 2 * M) * PX, (P.W + 2 * M) * PX + 120);
      cam.setBackgroundColor("#110b2b");
      this.fit();
      this.scale.on("resize", () => this.fit());
      this.camX = SX(P.L / 2); this.camY = SY(P.W / 2);
      cam.centerOn(this.camX, this.camY);
      this.acc = 0;
    }

    fit() {
      // Show about 20 metres top to bottom and at most 32 metres across.
      const cam = this.cameras.main, w = this.scale.width, h = this.scale.height;
      this.baseZoom = Math.max(h / (20 * PX), w / (32 * PX));
      cam.setZoom(this.baseZoom);
    }

    /** A ring that bursts out from a point, in the ability's colour. */
    shock(x, y, color, size = 5, ms = 600) {
      const r = this.add.image(x, y, "ring").setTint(color).setDepth(28).setBlendMode(Phaser.BlendModes.ADD).setScale(0.4);
      this.tweens.add({ targets: r, scale: size, alpha: 0, duration: ms, ease: "Cubic.easeOut", onComplete: () => r.destroy() });
    }

    makeTextures() {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      for (let f = 0; f < 4; f++) {
        g.clear();
        const swing = [0, 7, 0, -7][f];
        g.fillStyle(0x1b1b1b, 1);
        g.fillEllipse(24 - 7, 26 + swing, 9, 16);
        g.fillEllipse(24 + 7, 26 - swing, 9, 16);
        g.fillStyle(0xffffff, 1);
        g.fillCircle(24, 24, 15);
        g.fillStyle(0x000000, 0.18);
        g.fillCircle(24, 28, 12);
        g.fillStyle(0xffffff, 1);
        g.fillCircle(24, 22, 13);
        g.generateTexture(`pl${f}`, 48, 48);
      }
      g.clear(); g.fillStyle(0x6b4226, 1); g.fillCircle(10, 10, 8); g.fillStyle(0x1a120c, 1); g.fillEllipse(10, 7, 14, 9); g.generateTexture("head", 20, 20);
      g.clear(); g.fillStyle(0xd9b38c, 1); g.fillCircle(10, 10, 8); g.fillStyle(0x3a2a1a, 1); g.fillEllipse(10, 7, 14, 9); g.generateTexture("headL", 20, 20);
      g.clear(); g.fillStyle(0x000000, 1); g.fillEllipse(24, 12, 44, 20); g.generateTexture("shadow", 48, 24);
      g.clear(); g.fillStyle(0xffffff, 1); g.fillCircle(9, 9, 9); g.fillStyle(0x222222, 1);
      g.fillCircle(9, 9, 3); g.fillCircle(3, 6, 2); g.fillCircle(15, 6, 2); g.fillCircle(5, 15, 2); g.fillCircle(13, 15, 2);
      g.lineStyle(1.5, 0x9aa0a6, 1); g.strokeCircle(9, 9, 8.5); g.generateTexture("ball", 18, 18);
      g.clear(); g.lineStyle(4, 0xffffff, 1); g.strokeCircle(30, 30, 26); g.generateTexture("ring", 60, 60);
      g.clear(); g.fillStyle(0xffffff, 1); g.fillTriangle(10, 0, 20, 14, 0, 14); g.generateTexture("arrow", 20, 14);
      g.clear(); g.fillStyle(0xffffff, 1); g.fillRect(0, 0, 8, 5); g.generateTexture("dot", 8, 5);
      g.destroy();
      // A soft round glow for auras and trails.
      const cv = this.textures.createCanvas("glow", 96, 96), ctx = cv.getContext();
      const grd = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
      grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.35, "rgba(255,255,255,.55)"); grd.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grd; ctx.fillRect(0, 0, 96, 96); cv.refresh();
    }

    drawPitch() {
      const g = this.add.graphics().setDepth(0);
      const Lp = P.L * PX, Wp = P.W * PX; // on screen: length across, width down
      g.fillStyle(0x1a1240, 1); g.fillRect(-M * PX, -M * PX, Lp + 2 * M * PX, Wp + 2 * M * PX);
      const bands = 12, bw = Lp / bands;
      for (let i = 0; i < bands; i++) { g.fillStyle(i % 2 ? 0x2f9a4f : 0x37a95a, 1); g.fillRect(i * bw, 0, bw, Wp); }
      g.lineStyle(4, 0xf4f1ea, 0.92);
      g.strokeRect(0, 0, Lp, Wp);
      g.lineBetween(Lp / 2, 0, Lp / 2, Wp);
      g.strokeCircle(Lp / 2, Wp / 2, 5 * PX);
      g.fillStyle(0xf4f1ea, 1); g.fillCircle(Lp / 2, Wp / 2, 5);
      const boxW = (P.GOAL_W + 2 * 4) * PX, boxD = P.BOX * PX;
      g.strokeRect(0, Wp / 2 - boxW / 2, boxD, boxW);
      g.strokeRect(Lp - boxD, Wp / 2 - boxW / 2, boxD, boxW);
      g.beginPath(); g.arc(boxD, Wp / 2, 3 * PX, -Math.PI / 2, Math.PI / 2, false); g.strokePath();
      g.beginPath(); g.arc(Lp - boxD, Wp / 2, 3 * PX, Math.PI / 2, -Math.PI / 2, false); g.strokePath();
      const gw = P.GOAL_W * PX, depth = 1.4 * PX;
      for (const [x, dir] of [[0, -1], [Lp, 1]]) {
        const left = dir < 0 ? x - depth : x;
        g.fillStyle(0xffffff, 0.12); g.fillRect(left, Wp / 2 - gw / 2, depth, gw);
        g.lineStyle(1, 0xffffff, 0.35);
        for (let k = 0; k <= gw; k += 10) g.lineBetween(left, Wp / 2 - gw / 2 + k, left + depth, Wp / 2 - gw / 2 + k);
        for (let k = 0; k <= depth; k += 10) g.lineBetween(left + k, Wp / 2 - gw / 2, left + k, Wp / 2 + gw / 2);
        g.lineStyle(6, 0xffffff, 1);
        g.strokeRect(left, Wp / 2 - gw / 2, depth, gw);
      }
      g.lineStyle(4, 0x36e3ff, 0.45);
      g.strokeRoundedRect(-M * PX + 10, -M * PX + 10, Lp + 2 * M * PX - 20, Wp + 2 * M * PX - 20, 28);
      g.lineStyle(2, 0xffffff, 0.06);
      for (let y = -M * PX + 30; y < Wp + M * PX - 20; y += 22) { g.lineBetween(-M * PX + 12, y, -M * PX + 40, y); g.lineBetween(Lp + M * PX - 40, y, Lp + M * PX - 12, y); }
    }

    makePlayer(p) {
      const color = hex(p.team === 0 ? homeColor : awayColor);
      const keeperColor = p.team === 0 ? 0x3a3a3a : 0x6d4ad8;
      const shadow = this.add.image(0, 0, "shadow").setScale(0.75).setAlpha(0.28).setDepth(2);
      const body = this.add.image(0, 0, "pl0").setTint(p.gk ? keeperColor : color).setDepth(10);
      const head = this.add.image(0, 0, (p.name.length + p.idx) % 3 === 0 ? "headL" : "head").setDepth(11).setScale(1.05);
      // Players with traits carry a faint glow in their main trait's colour; On Fire burns orange.
      const tc = p.ab.traits.length ? hex(ABIL[p.ab.traits[0]].color) : p.ab.onFire ? 0xff8a3d : null;
      const aura = this.add.image(0, 0, "glow").setDepth(3).setBlendMode(Phaser.BlendModes.ADD).setVisible(tc != null).setTint(tc ?? 0xffffff);
      return { p, shadow, body, head, aura, tc, phase: Math.random() * 4 };
    }

    update(_t, dms) {
      // Watch the frame rate for the first few seconds; below about 40 fps, switch to lite.
      if (!lite && !this.fpsDone) {
        this.fpsT = (this.fpsT || 0) + dms; this.fpsN = (this.fpsN || 0) + 1;
        if (this.fpsT > 4000) { this.fpsDone = true; if (this.fpsT / this.fpsN > 25) goLite(); }
      }
      const dt0 = Math.min(0.05, dms / 1000);
      const dt = s.slow > 0 ? dt0 * 0.35 : dt0;
      this.acc += dt;
      const fixed = 1 / 60;
      let n = 0;
      while (this.acc >= fixed && n < 5) {
        step(s, fixed); this.acc -= fixed; n++;
        if (s.events.length) { for (const e of s.events.splice(0)) this.onEvent(e); }
      }
      this.draw(dt);
      onTick && onTick(s);
    }

    onEvent(e) {
      if (e.type === "goal") {
        const yours = e.team === 0;
        // Show the goal again in slow motion once the celebration has had a moment.
        const frames = this.hist.slice(-120);
        this.time.delayedCall(1500, () => {
          if (frames.length < 30) return;
          this.replay = { frames, i: 0 };
          onReplay && onReplay(true);
        });
        this.cameras.main.shake(380, 0.012);
        this.confetti.setPosition(this.ball.x, this.ball.y);
        this.confetti.setParticleTint(hex(yours ? homeColor : awayColor));
        this.confetti.explode(70);
        if (yours) this.cameras.main.flash(220, 255, 255, 255, false);
      }
      if (e.type === "shot") this.cameras.main.shake(e.thunder ? 260 : 90, e.thunder ? 0.012 : 0.003);
      if (e.type === "super") {
        const c = hex(ABIL[e.key].color), x = SX(e.y), y = SY(e.x), cam = this.cameras.main;
        this.shock(x, y, c, 7, 700); this.time.delayedCall(120, () => this.shock(x, y, 0xffffff, 4, 500));
        const col = Phaser.Display.Color.IntegerToColor(c);
        cam.flash(260, col.red, col.green, col.blue, false);
        cam.zoomTo(this.baseZoom * 1.22, 260, "Cubic.easeOut");
        this.time.delayedCall(900, () => cam.zoomTo(this.baseZoom, 500, "Cubic.easeInOut"));
      }
      if (e.type === "tackle" && (e.wall || e.lockdown)) this.shock(SX(e.y), SY(e.x), hex(ABIL.defence.color), e.lockdown ? 3.5 : 2, 400);
      if (e.type === "save" && e.cat) this.shock(this.ball.x, this.ball.y, 0xffffff, 2.2, 380);
      onEvent && onEvent(e);
    }

    draw(dt) {
      const b = s.ball;
      if (this.replay) {
        // Replay: pose everyone from the saved frames (the match is paused while it plays).
        const R = this.replay, f = R.frames[Math.min(R.frames.length - 1, Math.floor(R.i))];
        s.players.forEach((p, k) => { const q = f.p[k]; p.x = q[0]; p.y = q[1]; p.fx = q[2]; p.fy = q[3]; p.vx = q[4]; p.vy = q[5]; });
        b.x = f.b[0]; b.y = f.b[1]; b.z = f.b[2]; b.vx = f.b[3]; b.vy = f.b[4]; b.owner = null;
        R.i += 0.6;
        if (R.i >= R.frames.length) { this.replay = null; onReplay && onReplay(false); s.pause = Math.min(s.pause, 0.25); }
      } else if (s.pause <= 0) {
        this.hist.push({ p: s.players.map((p) => [p.x, p.y, p.fx, p.fy, p.vx, p.vy]), b: [b.x, b.y, b.z, b.vx, b.vy] });
        if (this.hist.length > 200) this.hist.shift();
      }
      for (const sp of this.sprites) {
        const p = sp.p, x = SX(p.y), y = SY(p.x), v = Math.hypot(p.vx, p.vy);
        sp.phase += dt * v * 2.2;
        sp.body.setTexture(`pl${v > 0.6 ? Math.floor(sp.phase) % 4 : 0}`);
        const dx = -p.fy, dy = p.fx; // facing, turned onto the screen
        sp.body.setPosition(x, y).setRotation(Math.atan2(dy, dx) + Math.PI / 2);
        sp.head.setPosition(x + dx * 2, y + dy * 2);
        sp.shadow.setPosition(x + 4, y + 6);
        sp.body.setAlpha(p.stun > 0 ? 0.6 : 1);
        sp.body.setScale(p.sprinting ? 1.06 : 1);
        // Auras: a big pulsing glow while a Super runs, a faint one for traits.
        const sup = p.sup, wind = s.wind[p.team] > 0;
        if (sup || wind) {
          const c = hex(ABIL[sup ? sup.key : "stamina"].color);
          sp.aura.setVisible(true).setTint(c).setPosition(x, y).setScale((sup ? 1.35 : 0.95) + Math.sin(s.t * 14) * 0.12).setAlpha(sup ? 0.95 : 0.55);
          if (!lite && sup && sup.key === "pace" && v > 2 && this.ghostT <= 0) {
            const gh = this.add.image(x, y, sp.body.texture.key).setRotation(sp.body.rotation).setTint(c).setAlpha(0.55).setDepth(9).setBlendMode(Phaser.BlendModes.ADD);
            this.tweens.add({ targets: gh, alpha: 0, scale: 0.8, duration: 260, onComplete: () => gh.destroy() });
          }
        } else if (sp.tc != null && !lite) {
          sp.aura.setVisible(true).setTint(sp.tc).setPosition(x, y).setScale(0.78 + Math.sin(s.t * 3 + sp.phase) * 0.05).setAlpha(0.32);
        } else sp.aura.setVisible(false);
      }
      this.ghostT = this.ghostT <= 0 ? 0.045 : this.ghostT - dt;
      // Lockdown: a gold zone around the defender; attackers inside it slow down.
      this.zones.clear();
      for (const p of s.players) if (p.sup && p.sup.key === "defence") {
        this.zones.fillStyle(hex(ABIL.defence.color), 0.12 + Math.sin(s.t * 10) * 0.04).fillCircle(SX(p.y), SY(p.x), 5 * PX);
        this.zones.lineStyle(3, hex(ABIL.defence.color), 0.7).strokeCircle(SX(p.y), SY(p.x), 5 * PX);
      }
      const z = b.z || 0;
      this.ball.setPosition(SX(b.y), SY(b.x) - z * PX * 0.9).setScale(1 + z * 0.12);
      this.ball.rotation += Math.hypot(b.vx, b.vy) * dt * 0.6;
      this.ballShadow.setPosition(SX(b.y) + 3, SY(b.x) + 5).setScale(0.45 + z * 0.05).setAlpha(Math.max(0.12, 0.35 - z * 0.05));
      // Ball trails: fire for a Thunder shot, the passer's colour for Vision and Maestro balls, white for anything fast.
      const bsp = Math.hypot(b.vx, b.vy), thunder = b.shot && b.shot.thunder;
      this.fire.setPosition(this.ball.x, this.ball.y); this.fire.emitting = !lite && !!thunder && !b.owner;
      this.trail.setPosition(this.ball.x, this.ball.y);
      const tcol = s.vision ? hex(ABIL.passing.color) : b.shot ? 0xffffff : b.last && b.last.has && b.last.has("passing") ? hex(ABIL.passing.color) : 0xffffff;
      this.trail.setParticleTint(tcol);
      this.trail.emitting = !lite && !thunder && !b.owner && bsp > 13;

      const me = ctrlP(s);
      if (me) {
        const x = SX(me.y), y = SY(me.x), dx = -me.fy, dy = me.fx;
        this.ring.setVisible(true).setPosition(x, y).setScale(0.75 + Math.sin(s.t * 8) * 0.04);
        this.ring.setTint(b.owner === me ? 0xc8ff2e : 0x36e3ff);
        this.label.setVisible(true).setText(me.name.split(" ")[0]).setPosition(x, y - 42);
        const tr = me.ab.traits.map((k) => ABIL[k].trait.toUpperCase()).join(" · ");
        this.sub.setVisible(!!tr).setText(tr).setColor(me.ab.traits.length ? ABIL[me.ab.traits[0]].color : "#fff").setPosition(x, y - 26);
        this.arrow.setVisible(true).setPosition(x + dx * 36, y + dy * 36).setRotation(Math.atan2(dy, dx) + Math.PI / 2);
      } else { this.ring.setVisible(false); this.label.setVisible(false); this.sub.setVisible(false); this.arrow.setVisible(false); }

      // Follow the ball, looking ahead in the direction of play.
      const cam = this.cameras.main;
      const look = b.owner ? (b.owner.team === 0 ? 1 : -1) * 4 * PX : 0;
      const tx = SX(b.y) - b.vy * PX * 0.15 + look, ty = SY(b.x) + 30 / cam.zoom;
      const k = Math.min(1, dt * 3.5);
      this.camX += (tx - this.camX) * k; this.camY += (ty - this.camY) * k;
      cam.centerOn(this.camX, this.camY);
    }
  }

  // Sized by hand from the parent's layout box (not its on-screen box), so the match is
  // drawn correctly even when the screen is turned a quarter for an upright phone.
  let dpr = lite ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
  const dims = () => [Math.max(1, parent.offsetWidth), Math.max(1, parent.offsetHeight)];
  const [w0, h0] = dims();
  const game = new Phaser.Game({
    type: Phaser.AUTO, parent, backgroundColor: "#110b2b",
    scale: { mode: Phaser.Scale.NONE, width: w0 * dpr, height: h0 * dpr, zoom: 1 / dpr },
    render: { antialias: true, pixelArt: false, powerPreference: "high-performance" },
    fps: { target: 60, smoothStep: true },
    audio: { noAudio: true },
    banner: false,
    scene: [MatchScene],
  });
  function goLite() {
    lite = true; s.lite = true; onLite && onLite();
    if (dpr !== 1) { dpr = 1; try { const [w, h] = dims(); game.scale.resize(w, h); game.scale.setZoom(1); } catch (_) {} }
  }
  if (lite) s.lite = true;
  return {
    pause() { game.scene.pause("match"); },
    skipReplay() { const sc = game.scene.getScene("match"); if (sc && sc.replay) sc.replay.i = sc.replay.frames.length; },
    resume() { game.scene.resume("match"); },
    refresh() { try { const [w, h] = dims(); game.scale.resize(w * dpr, h * dpr); game.scale.setZoom(1 / dpr); } catch (_) {} },
    destroy() { game.destroy(true); },
  };
}

/** Joystick and keys are read on the screen; the engine wants them on its own axes. */
export const toEngine = (sx, sy) => ({ jx: sy, jy: -sx });
