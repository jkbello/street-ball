// Builds ../game.js: the match with a trimmed Phaser. Phaser switches features on and off with
// "typeof FLAG" checks that its own build replaces; this does the same replacement for esbuild.
import * as esbuild from "esbuild";
import fs from "fs";
const FLAGS = { WEBGL_RENDERER: true, CANVAS_RENDERER: true, FEATURE_SOUND: false, PLUGIN_CAMERA3D: false, PLUGIN_FBINSTANT: false, WEBGL_DEBUG: false, EXPERIMENTAL: false };
const flags = {
  name: "phaser-flags",
  setup(b) {
    b.onLoad({ filter: /phaser[\\/]src[\\/].*\.js$/ }, async (args) => {
      let src = await fs.promises.readFile(args.path, "utf8");
      for (const [k, v] of Object.entries(FLAGS)) src = src.replaceAll(`typeof ${k}`, String(v));
      return { contents: src, loader: "js" };
    });
  },
};
await esbuild.build({
  entryPoints: ["scene.js"], bundle: true, minify: true, target: "es2019", format: "iife", globalName: "SGMatch",
  outfile: process.argv[2], plugins: [flags], define: { "process.env.NODE_ENV": '"production"', global: "window" }, external: ["phaser3spectorjs"], logLevel: "warning",
});
