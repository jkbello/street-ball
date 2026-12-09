// Phaser view of a 5v5 match: pitch, animated players, ball, camera and effects.
// The engine is the only source of truth; this file only draws it.
import Phaser from "phaser";
import { P, step, ctrlP } from "./engine5.js";

const PX = 30; // pixels per metre
const M = 3; // run-off around the pitch, metres
const hex = (c) => Phaser.Display.Color.HexStringToColor(c).color;

export function startMatch(parent, s, opts) {
  const { homeColor, awayColor, onEvent, onTick } = opts;
  let api = null;

  class MatchScene extends Phaser.Scene {
    constructor() { super("match"); }

    create() {
      this.makeTextures();
      this.drawPitch();
      this.sprites = s.players.map((p) => this.makePlayer(p));
      this.ballShadow = this.add.image(0, 0, "shadow").setScale(0.45).setAlpha(0.35).setDepth(5);
      this.ball = this.add.image(0, 0, "ball").setDepth(30);
      this.ring = this.add.image(0, 0, "ring").setDepth(4).setTint(0xffffff);
      this.arrow = this.add.image(0, 0, "arrow").setDepth(29).setAlpha(0.9);
      this.label = this.add.text(0, 0, "", { fontFamily: "Lilita One, sans-serif", fontSize: "22px", color: "#ffffff", stroke: "#110b2b", strokeThickness: 6 }).setOrigin(0.5, 1).setDepth(40);
      this.confetti = this.add.particles(0, 0, "dot", {
        speed: { min: 180, max: 520 }, angle: { min: 200, max: 340 }, gravityY: 600, lifespan: 1600,
        scale: { start: 1, end: 0.4 }, quantity: 0, emitting: false, rotate: { min: 0, max: 360 },
      }).setDepth(50);
      const cam = this.cameras.main;
      cam.setBounds(-M * PX, -M * PX - 40, (P.W + 2 * M) * PX, (P.L + 2 * M) * PX + 80);
      cam.setBackgroundColor("#110b2b");
      this.fit();
      this.scale.on("resize", () => this.fit());
      cam.centerOn((P.W / 2) * PX, (P.L / 2) * PX);
      this.camX = (P.W / 2) * PX; this.camY = (P.L / 2) * PX;
      this.acc = 0;
    }

    fit() {
      const cam = this.cameras.main, w = this.scale.width;
      // About 17 metres across on a phone, more on wider screens.
      cam.setZoom(Math.max(w / (17 * PX), this.scale.height / ((P.L + 2 * M) * PX)));
    }

    makeTextures() {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      // Player frames: two legs swinging under a round shirt, seen from above.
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
    }

    drawPitch() {
      const g = this.add.graphics().setDepth(0);
      const W = P.W * PX, L = P.L * PX;
      g.fillStyle(0x1a1240, 1); g.fillRect(-M * PX, -M * PX, W + 2 * M * PX, L + 2 * M * PX);
      const bands = 12, bh = L / bands;
      for (let i = 0; i < bands; i++) { g.fillStyle(i % 2 ? 0x2f9a4f : 0x37a95a, 1); g.fillRect(0, i * bh, W, bh); }
      g.lineStyle(4, 0xf4f1ea, 0.92);
      g.strokeRect(0, 0, W, L);
      g.lineBetween(0, L / 2, W, L / 2);
      g.strokeCircle(W / 2, L / 2, 5 * PX);
      g.fillStyle(0xf4f1ea, 1); g.fillCircle(W / 2, L / 2, 5);
      const bw = (P.GOAL_W + 2 * 4) * PX, bd = P.BOX * PX;
      g.strokeRect(W / 2 - bw / 2, 0, bw, bd);
      g.strokeRect(W / 2 - bw / 2, L - bd, bw, bd);
      g.beginPath(); g.arc(W / 2, bd, 3 * PX, 0, Math.PI, false); g.strokePath();
      g.beginPath(); g.arc(W / 2, L - bd, 3 * PX, Math.PI, 0, false); g.strokePath();
      // Goals with nets
      const gw = P.GOAL_W * PX, depth = 1.4 * PX;
      for (const [y, dir] of [[0, -1], [L, 1]]) {
        const top = dir < 0 ? y - depth : y;
        g.fillStyle(0xffffff, 0.12); g.fillRect(W / 2 - gw / 2, top, gw, depth);
        g.lineStyle(1, 0xffffff, 0.35);
        for (let x = 0; x <= gw; x += 10) g.lineBetween(W / 2 - gw / 2 + x, top, W / 2 - gw / 2 + x, top + depth);
        for (let k = 0; k <= depth; k += 10) g.lineBetween(W / 2 - gw / 2, top + k, W / 2 + gw / 2, top + k);
        g.lineStyle(6, 0xffffff, 1);
        g.strokeRect(W / 2 - gw / 2, top, gw, depth);
      }
      // Cage walls, like the five-a-side pitches sessions play on
      g.lineStyle(4, 0x36e3ff, 0.45);
      g.strokeRoundedRect(-M * PX + 10, -M * PX + 10, W + 2 * M * PX - 20, L + 2 * M * PX - 20, 28);
      g.lineStyle(2, 0xffffff, 0.06);
      for (let x = -M * PX + 30; x < W + M * PX - 20; x += 22) { g.lineBetween(x, -M * PX + 12, x, -M * PX + 40); g.lineBetween(x, L + M * PX - 40, x, L + M * PX - 12); }
    }

    makePlayer(p) {
      const color = hex(p.team === 0 ? homeColor : awayColor);
      const keeperColor = p.team === 0 ? 0x3a3a3a : 0x6d4ad8;
      const shadow = this.add.image(0, 0, "shadow").setScale(0.75).setAlpha(0.28).setDepth(2);
      const body = this.add.image(0, 0, "pl0").setTint(p.gk ? keeperColor : color).setDepth(10);
      const head = this.add.image(0, 0, (p.name.length + p.idx) % 3 === 0 ? "headL" : "head").setDepth(11).setScale(1.05);
      return { p, shadow, body, head, phase: Math.random() * 4 };
    }

    update(_t, dms) {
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
        this.cameras.main.shake(380, 0.012);
        this.confetti.setPosition(this.ball.x, this.ball.y);
        this.confetti.setParticleTint(hex(yours ? homeColor : awayColor));
        this.confetti.explode(70);
        if (yours) this.cameras.main.flash(220, 255, 255, 255, false);
      }
      if (e.type === "shot") this.cameras.main.shake(90, 0.003);
      onEvent && onEvent(e);
    }

    draw(dt) {
      const b = s.ball;
      for (const sp of this.sprites) {
        const p = sp.p, x = p.x * PX, y = p.y * PX, v = Math.hypot(p.vx, p.vy);
        sp.phase += dt * v * 2.2;
        const frame = v > 0.6 ? Math.floor(sp.phase) % 4 : 0;
        sp.body.setTexture(`pl${frame}`);
        const ang = Math.atan2(p.fy, p.fx) + Math.PI / 2;
        sp.body.setPosition(x, y).setRotation(ang);
        sp.head.setPosition(x + p.fx * 2, y + p.fy * 2);
        sp.shadow.setPosition(x + 4, y + 6);
        sp.body.setAlpha(p.stun > 0 ? 0.6 : 1);
        sp.body.setScale(p.sprinting ? 1.06 : 1);
      }
      const z = b.z || 0;
      this.ball.setPosition(b.x * PX, b.y * PX - z * PX * 0.9).setScale(1 + z * 0.12);
      this.ball.rotation += Math.hypot(b.vx, b.vy) * dt * 0.6;
      this.ballShadow.setPosition(b.x * PX + 3, b.y * PX + 5).setScale(0.45 + z * 0.05).setAlpha(Math.max(0.12, 0.35 - z * 0.05));

      const me = ctrlP(s);
      if (me) {
        this.ring.setVisible(true).setPosition(me.x * PX, me.y * PX).setScale(0.75 + Math.sin(s.t * 8) * 0.04);
        this.ring.setTint(b.owner === me ? 0xc8ff2e : 0x36e3ff);
        this.label.setVisible(true).setText(me.name.split(" ")[0]).setPosition(me.x * PX, me.y * PX - 30);
        this.arrow.setVisible(true).setPosition(me.x * PX + me.fx * 36, me.y * PX + me.fy * 36).setRotation(Math.atan2(me.fy, me.fx) + Math.PI / 2);
      } else { this.ring.setVisible(false); this.label.setVisible(false); this.arrow.setVisible(false); }

      // Camera follows the ball, kept a little above it so the controls don't cover play.
      const cam = this.cameras.main;
      // Look ahead a little in the direction of play, and keep the ball above the thumbs.
      const look = b.owner ? (b.owner.team === 0 ? -1 : 1) * 3 * PX : 0;
      const tx = b.x * PX + b.vx * PX * 0.15, ty = b.y * PX + look + 110 / cam.zoom;
      const k = Math.min(1, dt * 3.5);
      this.camX += (tx - this.camX) * k; this.camY += (ty - this.camY) * k;
      cam.centerOn(this.camX, this.camY);
    }
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO, parent, transparent: false, backgroundColor: "#110b2b",
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    render: { antialias: true, pixelArt: false, powerPreference: "high-performance" },
    fps: { target: 60, smoothStep: true },
    audio: { noAudio: true },
    banner: false,
    scene: [MatchScene],
  });
  api = {
    pause() { game.scene.pause("match"); },
    resume() { game.scene.resume("match"); },
    destroy() { game.destroy(true); },
  };
  return api;
}
