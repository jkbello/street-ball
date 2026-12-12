// A trimmed Phaser: only what the match draws with. No physics, sound, tilemaps,
// shaders or DOM elements, which more than halves the download.
import Phaser from "phaser/src/phaser-core.js";
import Color from "phaser/src/display/color/index.js";
import "phaser/src/gameobjects/particles/ParticleEmitterFactory.js";
Phaser.Display.Color = Color;
export default Phaser;
