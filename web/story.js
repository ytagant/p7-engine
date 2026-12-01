// Staging for "The Day Beer Flooded London" (London, 17 Oct 1814): every value is a pure function of the frame number.
// World state: story returns p (0 = the vat stands full, 1 = the theatre stands on the site) and
// world.ships[0] (the child's coffin), world.ships[1] (the beer wave), world.ships[2] (the rising beer slab).
// Timings: voice 312.984 s, 172 phrases (work/phrases.json). Shot boundaries sit on phrase starts.
// The disaster is tasteful, as in project-6: no impacts on people are shown; the dead are an
// emptied room, a quiet street, a bowed head.
import { clamp, lin, smooth, smoother, easeOut, easeIn, easeInOut, back, spring, lerp, lerp3, add3, catmull, camKeys, kick, blinkAt, idle, q } from "./motion.js";
import { groundAt } from "./geo.js";
import { CRICK, SUPERVISOR, MEUX, MEUX_OLD, BREWER, BREWER_2, LONDON_M, LONDON_M2, LONDON_W, MOTHER, HANNAH, KID2, ELEANOR, MOURNER_W, MOURNER_W2, MOURNER_W3, BOY3, CORONER, WATCHMAN } from "./castdefs.js";

export const FPS = 30, TOTAL = 9390;

// ---------------- light presets ----------------
const LP = {
  day: { az: 112, el: 50, sun: [1.2, 1.12, 0.97], amb: [0.36, 0.37, 0.46], gnd: [0.32, 0.27, 0.2], top: "#3f80d4", mid: "#8fb7e6", hor: "#c4d8ee", fog: [120, 1300], sat: 1.1, lift: [0.02, 0.025, 0.05], gain: [1, 1, 1], card: [1, 1, 1], cloud: [1, 1, 1], disc: 0 },
  golden: { az: 195, el: 14, sun: [1.62, 0.98, 0.52], amb: [0.31, 0.28, 0.48], gnd: [0.27, 0.21, 0.19], top: "#6d7cc4", mid: "#e6a98e", hor: "#ffcf8e", fog: [90, 1100], sat: 1.14, lift: [0.03, 0.02, 0.06], gain: [1.04, 0.99, 0.94], card: [1.06, 0.94, 0.82], cloud: [1, 0.84, 0.72], disc: 0.004 },
  dusk: { az: 175, el: 14, sun: [1.15, 0.78, 0.5], amb: [0.3, 0.28, 0.42], gnd: [0.24, 0.2, 0.18], top: "#5d6aa8", mid: "#c98d76", hor: "#e8b98a", fog: [80, 1000], sat: 0.88, lift: [0.025, 0.02, 0.05], gain: [0.98, 0.94, 0.9], card: [1.0, 0.9, 0.8], cloud: [0.95, 0.8, 0.68], disc: 0.003 },
  cellar: { az: 100, el: 30, sun: [0.55, 0.46, 0.36], amb: [0.23, 0.2, 0.18], gnd: [0.12, 0.1, 0.08], top: "#2c3242", mid: "#4a4438", hor: "#6b5a44", fog: [30, 300], sat: 0.92, lift: [0.012, 0.01, 0.014], gain: [0.96, 0.93, 0.9], card: [0.78, 0.72, 0.67], cloud: [0.4, 0.38, 0.36], disc: 0 },
};

// ---------------- helpers ----------------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a, b) => Math.hypot(...sub(a, b));
const camRight = (c) => norm(cross(sub(c.look, c.pos), [0, 1, 0]));
const camUp = (c) => norm(cross(camRight(c), sub(c.look, c.pos)));
/** canvas angle the key light comes FROM, for a card seen by camera c (mirror flips x) */
const lightAng = (c, L, mirror = 1) => {
  const d = [Math.cos(L.el * Math.PI / 180) * Math.cos(L.az * Math.PI / 180), Math.sin(L.el * Math.PI / 180), Math.cos(L.el * Math.PI / 180) * Math.sin(L.az * Math.PI / 180)];
  const r = camRight(c), u = camUp(c);
  const sx = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) * mirror, sy = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
  return q(Math.atan2(-Math.max(0.25, sy), sx), 0.35);
};
const mirrorOf = (c, dir) => { const r = camRight(c); return dir[0] * r[0] + dir[1] * r[2] < 0 ? -1 : 1; };
const ext = (f, a, b) => f >= a && f < b;
const walkPhase = (d) => q(d / 1.25, 1 / 24);
const birds = (fx, f, n, x0, y, z, speed = 0.55) => {
  for (let i = 0; i < n; i++) fx.push({ id: "bird" + i, kind: "bird", pos: [x0 + f * speed + i * 5, y + i * 2 + Math.sin(f * 0.05 + i) * 1.2, z - i * 4], size: 1.5, t: q(((f * 0.09 + i * 0.33) % 1), 0.125) });
};
const puffAt = (fx, id, x, y, z, size, t, alpha = 0.45) => fx.push({ id, kind: "puff", pos: [x, y, z], size, t, alpha });
const front = (id, outfit, x, z, opts, extra = {}) => ({ id, kind: "front", outfit, pos: [x, z], pull: 0.9, opts: { light: -2.2, ...opts }, ...extra });
const side = (cam, L) => (id, outfit, x, z, dir, opts, extra = {}) => ({ id, kind: "side", wide: true, outfit, pos: [x, z], dir, pull: 0.9, opts: { light: lightAng(cam, L, mirrorOf(cam, dir)), ...opts }, ...extra });

// ---------------- shots ----------------
const SHOTS = [];
const shot = (id, a, b, fn) => SHOTS.push({ id, a, b, fn });

// 1 HOOK: a wave of beer flooded London — and a man saw it coming (f0-408, phrases 0-6)
shot("hook", 0, 408, (f) => {
  const p = 0;
  const cam = camKeys([
    { f: 0, pos: [0, 2.6, -2], look: [0, 3.8, -38], fov: 42 },
    { f: 408, pos: [0, 2.5, 0], look: [0, 3.8, -38], fov: 41, ease: smoother },
  ], f);
  const L = LP.day;
  const actors = [
    front("crick", CRICK, 0, -14, { expr: f < 233 ? "neutral" : "worried", armR: f >= 233 ? "point" : "hang", armL: "hip", headTilt: f >= 233 ? -6 : 0, blink: blinkAt(f, 3), seed: 3 }),
  ];
  const fx = [];
  birds(fx, f, 3, -60, 22, -20, 0.6);
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, [0, 1.2, -14]), cInf: 2 }, shadow: { c: [0, 0, -30], r: 30 } };
});

// 2 RIVALRY: the race for the biggest vat — father, then Henry's giant (f408-1747, phrases 7-29)
shot("rivalry", 408, 1747, (f) => {
  const p = 0.05;
  const cam = camKeys([
    { f: 408, pos: [0, 2.7, -4], look: [0, 3.4, -38], fov: 42 },
    { f: 1747, pos: [0, 2.6, -2], look: [0, 3.4, -38], fov: 41, ease: (t) => t },
  ], f);
  const L = LP.day;
  const actors = [];
  if (f < 958) actors.push(front("richard", MEUX_OLD, -1.3, -20, { expr: "stern", armR: f >= 647 && f < 806 ? "point" : "hang", armL: "hip", blink: blinkAt(f, 4), seed: 4 }));
  actors.push(front("henry", MEUX, 1.3, -20.5, { expr: f < 892 ? "neutral" : "stern", armR: f >= 958 ? "point" : "hang", armL: "hip", blink: blinkAt(f, 5), seed: 5 }));
  if (f >= 958) actors.push(front("brewer", BREWER, -1.4, -21, { expr: "neutral", armR: "chin", armL: "hang", blink: blinkAt(f, 7), seed: 7 }));
  const fx = [];
  birds(fx, f - 408, 2, -50, 24, -24, 0.5);
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, [0, 1.4, -20]), cInf: 3 }, shadow: { c: [0, 0, -30], r: 30 } };
});

// 3 ROOKERY: the poorest streets in London, behind the brewery wall (f1747-2062, phrases 30-34)
shot("rookery", 1747, 2062, (f) => {
  const p = 0.1;
  const cam = camKeys([
    { f: 1747, pos: [0, 2.4, 23.5], look: [0, 1.4, 11], fov: 40 },
    { f: 2062, pos: [0, 2.3, 22], look: [0, 1.4, 11], fov: 39, ease: (t) => t },
  ], f);
  const L = LP.dusk;
  const actors = [
    front("woman", LONDON_W, 1.0, 16, { expr: "sad", armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
    front("man", LONDON_M, -1.1, 16.6, { expr: "neutral", armR: "hang", armL: "hip", blink: blinkAt(f, 3), seed: 3 }),
    front("kid", KID2, 0.1, 15.2, { expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 8), seed: 8 }, { scale: 0.8 }),
  ];
  const fx = [];
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, [0, 1.2, 16]), cInf: 5 }, shadow: { c: [0, 0, 14], r: 14 } };
});

// 4 WARNING: half past four — Crick sees the slipped band (f2062-2744, phrases 35-44)
shot("warning", 2062, 2744, (f) => {
  const p = 0.12;
  const cam = camKeys([
    { f: 2062, pos: [0, 2.4, -19], look: [0.3, 2.0, -33], fov: 41 },
    { f: 2744, pos: [0, 2.3, -18], look: [0.3, 2.0, -33], fov: 40, ease: (t) => t },
  ], f);
  const L = LP.golden;
  const scared = ext(f, 2191, 2464);
  const actors = [
    front("crick", CRICK, -0.9, -28, { expr: scared ? "worried" : "neutral", armR: ext(f, 2246, 2464) ? "point" : "hang", armL: "hip", headTilt: ext(f, 2098, 2191) ? -8 : 0, blink: blinkAt(f, 3), seed: 3 }),
    front("brewer", BREWER, 1.4, -28.6, { expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 5), seed: 5 }),
  ];
  const fx = [];
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, [0, 1.2, -28]), cInf: 5 }, shadow: { c: [0, 0, -30], r: 14 } };
});

// 5 SHRUG: "that no harm whatever will ensue" — write a note (f2744-3068, phrases 45-50)
shot("shrug", 2744, 3068, (f) => {
  const p = 0.15;
  const cam = camKeys([
    { f: 2744, pos: [0, 2.5, -17], look: [0, 1.7, -30], fov: 40 },
    { f: 3068, pos: [0, 2.4, -16], look: [0, 1.7, -30], fov: 39, ease: (t) => t },
  ], f);
  const L = LP.golden;
  const shrug = ext(f, 2853, 3001);
  const actors = [
    front("super", SUPERVISOR, 1.1, -26, { expr: "stern", armR: shrug ? "shrug" : "hang", armL: shrug ? "shrug" : "hip", blink: blinkAt(f, 4), seed: 4 }),
    front("crick", CRICK, -1.1, -26, { expr: f >= 3017 ? "sad" : "worried", armR: f >= 3017 ? "point" : "hang", armL: "hang", headTilt: f >= 3017 ? 5 : 0, blink: blinkAt(f, 3), seed: 3 }),
  ];
  const fx = [];
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, [0, 1.2, -26]), cInf: 5 }, shadow: { c: [0, 0, -28], r: 12 } };
});

// 6 BURST: one hour passes — the note still in his hand — the giant explodes (f3068-3518, phrases 51-60)
shot("burst", 3068, 3518, (f) => {
  const p = 0.3;
  const cam = camKeys([
    { f: 3068, pos: [0, 2.8, -10], look: [0.5, 3.0, -33], fov: 44 },
    { f: 3518, pos: [0, 2.7, -9], look: [0.5, 3.0, -33], fov: 43, ease: (t) => t },
  ], f);
  const L = { ...LP.golden, az: 150, el: 26 }; // sun swung south-west: LP.golden's az 195 leaves the wave's south face on the toon gradient's black step
  const boom = f >= 3267;
  const rise = easeOut(lin(3267, 3350, f)); // the beer climbs out of the burst vat
  const actors = [
    front("crick", CRICK, 3.0, -28, { expr: boom ? "nervous" : "neutral", armR: boom ? "up" : "point", armL: boom ? "up" : "hang", blink: blinkAt(f, 3), seed: 3 }, { lift: 1.28 }),
    front("brewer", BREWER, -1.6, -27, { expr: boom ? "nervous" : "neutral", armR: boom ? "up" : "hang", armL: "hang", blink: blinkAt(f, 5), seed: 5 }),
  ];
  const fx = [];
  if (ext(f, 3270, 3300)) fx.push({ id: "burst1", kind: "burst", pos: [0, 5, -31.2], size: 2.4, t: q((f - 3270) / 30, 0.1), col: "#6a3a10" });
  if (boom) puffAt(fx, "splash", 0, 4.0, -33, 1.8, q(lin(3270, 3518, f), 0.05), 0.6);
  return { cam, L, actors, fx, p, kicks: boom ? [{ f: 3267, a: 0.006 }] : [], dof: { focus: dist(cam.pos, [0, 3, -33]), cInf: 5 }, shadow: { c: [0, 0, -30], r: 18 }, world: { ships: [null, { x: 0, y: lerp(-4.5, 0, rise), z: -33, rot: 0 }] } };
});

// 7 CHAIN: the blast knocks the stopcock off the next vat — barrels smash (f3518-3903, phrases 61-66)
shot("chain", 3518, 3903, (f) => {
  const p = 0.42;
  const cam = camKeys([
    { f: 3518, pos: [-2, 2.6, -15], look: [-8, 2.6, -34], fov: 42 },
    { f: 3903, pos: [-2, 2.5, -14], look: [-8, 2.6, -34], fov: 41, ease: (t) => t },
  ], f);
  const L = { ...LP.golden, az: 150, el: 26 };
  const actors = [
    front("brewer", BREWER, -5.5, -25, { expr: "nervous", armR: "up", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
    front("brewer2", BREWER_2, -4.2, -25.6, { expr: "nervous", armR: "hang", armL: "hang", blink: blinkAt(f, 5), seed: 5 }),
  ];
  const fx = [];
  if (ext(f, 3625, 3655)) fx.push({ id: "burst2", kind: "burst", pos: [-11.5, 4.2, -33], size: 1.9, t: q((f - 3625) / 30, 0.1), col: "#6a3a10" });
  if (ext(f, 3669, 3705)) fx.push({ id: "chips1", kind: "chips", pos: [-9, 1.2, -29], size: 1.6, t: q((f - 3669) / 36, 0.05), seed: 2 });
  if (ext(f, 3708, 3744)) fx.push({ id: "chips2", kind: "chips", pos: [-13.5, 1.2, -30], size: 1.6, t: q((f - 3708) / 36, 0.05), seed: 5 });
  const ships = [null];
  if (f >= 3625) ships.push({ x: -11.5, y: 0, z: -31.5, rot: 0 });
  return { cam, L, actors, fx, p, kicks: f >= 3625 ? [{ f: 3625, a: 0.005 }] : [], dof: { focus: dist(cam.pos, [-8, 2, -30]), cInf: 5 }, shadow: { c: [-6, 0, -30], r: 16 }, world: { ships } };
});

// 8 WALL: the wave goes through the 25-ft brewery wall like paper (f3903-4223, phrases 67-71)
shot("wall", 3903, 4223, (f) => {
  const p = 0.52;
  const cam = camKeys([
    { f: 3903, pos: [-11.5, 3.6, 8], look: [-1.5, 1.7, -5.5], fov: 42 },
    { f: 4223, pos: [-11.5, 3.5, 9], look: [-1.5, 1.7, -5.5], fov: 41, ease: (t) => t },
  ], f); // LANDSCAPE: pulled back south-west from the portrait camera — west of the pub-corner sightline so the pub only edges the frame, far enough that the wave no longer fills the whole width; sightlines to the wave's start clear the west warehouse's south face
  const L = LP.day;
  const S = side(cam, L);
  const waveZ = lerp(-19, -3, easeIn(lin(3903, 4113, f))); // the wave tears south through the wall line
  const run = 4.5 * easeInOut(lin(3994, 4207, f)); // two residents flee across the street
  const actors = [
    S("res1", LONDON_M, -2.5 + run, -1, [1, 0], { mode: "walk", phase: walkPhase(run * 1.4), stride: 1.1, lean0: 0.3, expr: "nervous", blink: blinkAt(f, 3), seed: 3 }),
    S("res2", LONDON_W, -3.2 + run * 0.9, -0.8, [1, 0], { mode: "walk", phase: walkPhase(run * 1.4 + 0.4), stride: 1.0, lean0: 0.3, expr: "nervous", blink: blinkAt(f, 5), seed: 5 }), // LANDSCAPE FIX: her old line (z -2.5) runs INSIDE the arrived wave's footprint (z -4.25..-1.75) — the portrait crop + card pull masked it, but in the wide frame she was half-swallowed by the wave's face; z -0.8 keeps her in front of the wave like res1
  ];
  const fx = [];
  if (ext(f, 4073, 4105)) fx.push({ id: "burst3", kind: "burst", pos: [0, 4.2, -8], size: 2.0, t: q((f - 4073) / 32, 0.1), col: "#a85a38" });
  if (ext(f, 4073, 4130)) fx.push({ id: "shards1", kind: "shards", pos: [0, 3.4, -7], size: 2.2, seed: 3 });
  if (ext(f, 4129, 4185)) fx.push({ id: "chips3", kind: "chips", pos: [-7, 6.5, -12], size: 1.4, t: q((f - 4129) / 56, 0.05), seed: 7 });
  if (ext(f, 4129, 4185)) fx.push({ id: "chips4", kind: "chips", pos: [7, 6.5, -12], size: 1.4, t: q((f - 4129) / 56, 0.05), seed: 9 });
  return { cam, L, actors, fx, p, kicks: [{ f: 4073, a: 0.006 }], dof: { focus: dist(cam.pos, [0, 2.5, -6]), cInf: 5 }, shadow: { c: [0, 0, -6], r: 18 }, world: { ships: [null, { x: 0, y: 0, z: waveZ, rot: 0 }] } };
});

// 9 NEW STREET: the wave destroys two houses — Hannah's house (f4223-4755, phrases 72-80)
// Exterior until f4431; at f4432 the camera cuts inside the house (1-frame key jump).
shot("newstreet", 4223, 4755, (f) => {
  const p = 0.58;
  const inside = f >= 4432;
  const cam = inside
    ? camKeys([
        { f: 4432, pos: [0, 2.2, 38.6], look: [0, 1.1, 29.0], fov: 46 },
        { f: 4755, pos: [0, 2.1, 38.0], look: [0, 1.1, 29.0], fov: 45, ease: (t) => t },
      ], f)
    : camKeys([
        { f: 4223, pos: [-7.5, 5, -18], look: [0.5, 1.5, 0], fov: 42 },
        { f: 4431, pos: [-7.5, 4.9, -17], look: [0.5, 1.5, 0], fov: 41, ease: (t) => t },
      ], f); // LANDSCAPE: moved to the north-west — from the old west camera the pub's blank west wall filled the wide frame's right half and hid the wave; from here the wave runs down the street toward the houses
  const L = inside ? LP.cellar : LP.day;
  const actors = [];
  const fx = [];
  const ships = [];
  if (!inside) {
    const waveZ = lerp(-9, 1, easeInOut(lin(4223, 4413, f)));
    ships.push(null, { x: 0, y: 0, z: waveZ, rot: 0 });
    if (ext(f, 4351, 4385)) fx.push({ id: "burst4", kind: "burst", pos: [-5, 4.6, 1.2], size: 2.0, t: q((f - 4351) / 34, 0.1), col: "#a85a38" });
    if (ext(f, 4351, 4413)) fx.push({ id: "shards2", kind: "shards", pos: [-4.6, 3.4, 1.4], size: 2.2, seed: 4 });
  } else {
    // tea with her mother: at f4590 the wave throws mother and brother out into the street
    const thrown = easeIn(lin(4590, 4650, f));
    actors.push(front("mother", MOTHER, lerp(-1.5, 1.2, thrown), lerp(28.9, 30.6, thrown), { expr: f >= 4699 ? "sad" : "soft", armR: "hang", armL: "hang", headTilt: f >= 4699 ? 7 : 0, blink: blinkAt(f, 4), seed: 4 }, thrown > 0 ? { roll: 14 * thrown } : {}));
    if (f < 4699) actors.push(front("hannah", HANNAH, 0.3, 30.9, { expr: "soft", armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }, { scale: 0.7 }));
    actors.push(front("brother", KID2, lerp(1.5, 1.8, thrown), lerp(29.1, 29.8, thrown), { expr: "soft", armR: "hang", armL: "hang", blink: blinkAt(f, 8), seed: 8 }, { scale: 0.7, ...(thrown > 0 ? { roll: 12 * thrown } : {}) }));
    if (f >= 4590) ships.push(null, null, { x: 0, y: lerp(-1.15, -0.55, easeOut(lin(4590, 4755, f))), z: 30, rot: 0 });
  }
  return { cam, L, actors, fx, p, kicks: inside ? [] : [{ f: 4351, a: 0.006 }], dof: { focus: dist(cam.pos, inside ? [0, 1, 29.5] : [0, 2.5, -2]), cInf: 5 }, shadow: { c: inside ? [0, 0, 30] : [0, 0, -2], r: 16 }, world: { ships } };
});

// 10 ELEANOR: washing pots in the pub yard — the wall comes down (f4755-5010, phrases 81-84)
// Tasteful: the bricks fall on an empty yard; Eleanor is gone from frame before they land.
shot("eleanor", 4755, 5010, (f) => {
  const p = 0.62;
  const cam = camKeys([
    { f: 4755, pos: [0, 2.3, -7], look: [0, 1.7, 4], fov: 40 },
    { f: 5010, pos: [0, 2.2, -6], look: [0, 1.7, 4], fov: 39, ease: (t) => t },
  ], f);
  const L = LP.day;
  const actors = [];
  if (f < 4955) actors.push(front("eleanor", ELEANOR, 0.6, 1.2, { expr: f >= 4934 ? "worried" : "neutral", armR: "point", armL: "hang", blink: blinkAt(f, 3), seed: 3 }, { scale: 0.88 }));
  const fx = [];
  fx.push({ id: "pot", kind: "pot", pos: [1.15, 0.3, 1.0], size: 0.85 });
  if (ext(f, 4934, 4975)) fx.push({ id: "shards3", kind: "shards", pos: [0, 3.6, 3.2], size: 2.4, seed: 6 });
  if (ext(f, 4934, 4994)) fx.push({ id: "burst5", kind: "burst", pos: [0, 3.8, 3.4], size: 1.8, t: q((f - 4934) / 41, 0.1), col: "#a85a38" });
  if (ext(f, 4955, 5010)) fx.push({ id: "chips5", kind: "chips", pos: [0.4, 0.8, 2.6], size: 1.5, t: q((f - 4955) / 55, 0.05), seed: 8 });
  return { cam, L, actors, fx, p, kicks: [{ f: 4934, a: 0.006 }], dof: { focus: dist(cam.pos, [0, 1.2, 1.5]), cInf: 5 }, shadow: { c: [0, 0, 2], r: 12 } };
});

// 11 WAKE: the mourners around the small coffin — then the beer takes the house (f5010-5773, phrases 85-99)
// At f5311 the room empties and the beer slab rises past the coffin: the names are read over an empty room.
shot("wake", 5010, 5773, (f) => {
  const p = 0.66;
  const cam = camKeys([
    { f: 5010, pos: [0, 2.1, 36.0], look: [0, 1.0, 29.3], fov: 44 },
    { f: 5773, pos: [0, 2.0, 35.5], look: [0, 1.0, 29.3], fov: 43, ease: (t) => t },
  ], f); // LANDSCAPE: pushed ~1.6 m closer — in the wide frame the coffin (the beat's subject) shrank and the beer slab's top filled the foreground; at the room's threshold both read clearly
  const L = LP.cellar;
  const actors = [];
  if (f < 5311) {
    actors.push(
      front("anne", MOURNER_W, -1.15, 29.2, { expr: "sad", headTilt: 6, armR: "hang", armL: "hang", blink: blinkAt(f, 4), seed: 4 }),
      front("mary", MOURNER_W2, 1.0, 29.0, { expr: "sad", headTilt: 5, armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
      front("neighbour", MOURNER_W3, -0.15, 28.5, { expr: "sad", headTilt: 6, armR: "hang", armL: "hang", blink: blinkAt(f, 7), seed: 7 }),
      front("boy", BOY3, 1.45, 29.5, { expr: "sad", armR: "hang", armL: "hang", blink: blinkAt(f, 8), seed: 8 }, { scale: 0.6 }),
    );
  }
  const fx = [];
  const ships = [{ x: 0, y: 0.86, z: 30.1, rot: 0.12 }];
  if (f >= 5311) ships.push(null, { x: 0, y: lerp(-1.15, -0.3, easeOut(lin(5311, 5560, f))), z: 30, rot: 0 });
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, [0, 0.8, 30]), cInf: 4 }, shadow: { c: [0, 0, 30], r: 10 }, world: { ships } };
});

// 12 CELLARS: a family on the table above the rising beer (f5773-6107, phrases 100-106)
shot("cellars", 5773, 6107, (f) => {
  const p = 0.7;
  const cam = camKeys([
    { f: 5773, pos: [0, 2.2, 37.8], look: [0, 1.3, 29.5], fov: 44 },
    { f: 6107, pos: [0, 2.1, 37.2], look: [0, 1.3, 29.5], fov: 43, ease: (t) => t },
  ], f);
  const L = LP.cellar;
  const actors = [
    front("father", LONDON_M, -0.95, 30, { expr: "worried", armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }, { lift: 0.86 }),
    front("mother2", LONDON_W, 0.15, 30.2, { expr: "worried", armR: "up", armL: "hang", blink: blinkAt(f, 5), seed: 5 }, { lift: 0.86 }),
    front("heldkid", KID2, 0.8, 30.1, { expr: "nervous", armR: "hang", armL: "hang", blink: blinkAt(f, 8), seed: 8 }, { scale: 0.62, lift: 1.3 }),
  ];
  const fx = [];
  const beerY = lerp(-0.95, -0.42, easeInOut(lin(5773, 6092, f))); // the beer climbs toward the tabletop
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, [0, 1.4, 30]), cInf: 4 }, shadow: { c: [0, 0, 30], r: 10 }, world: { ships: [null, null, { x: 0, y: beerY, z: 30, rot: 0 }] } };
});

// 13 AFTERMATH: survivors, the count of eight, the crowds, the mourners' own wake (f6107-7365, phrases 107-130)
// Street beats until f7097; at f7098 the camera cuts to the pub front for the wake.
shot("aftermath", 6107, 7365, (f) => {
  const p = 0.8;
  const atPub = f >= 7098;
  const cam = atPub
    ? camKeys([
        { f: 7098, pos: [0, 2.4, -6], look: [0, 1.6, 4], fov: 40 },
        { f: 7365, pos: [0, 2.3, -5], look: [0, 1.6, 4], fov: 39, ease: (t) => t },
      ], f)
    : camKeys([
        { f: 6107, pos: [0, 2.35, 21], look: [0, 1.35, 8], fov: 40 },
        { f: 7097, pos: [0, 2.3, 22], look: [0, 1.35, 8], fov: 39, ease: (t) => t },
      ], f);
  const L = atPub ? LP.dusk : LP.day;
  const actors = [];
  const ships = [];
  if (atPub) {
    ships.push({ x: 0, y: 0, z: 0.8, rot: 0.1 });
    actors.push(
      front("anne2", MOURNER_W, -1.2, 1.6, { expr: "sad", headTilt: 6, armR: "hang", armL: "hang", blink: blinkAt(f, 4), seed: 4 }),
      front("visitor", LONDON_W, 1.1, 1.8, { expr: "sad", headTilt: 5, armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
      front("visitor2", LONDON_M2, 0.1, 2.6, { expr: "sad", headTilt: 6, armR: "hang", armL: "hip", blink: blinkAt(f, 7), seed: 7 }),
    );
  } else if (f < 6293) {
    actors.push(
      front("surv1", BREWER, -1.0, 11, { expr: "sad", headTilt: 5, armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
      front("surv2", BREWER_2, 1.1, 11.5, { expr: "sad", headTilt: 6, armR: "hang", armL: "hang", blink: blinkAt(f, 5), seed: 5 }),
    );
  } else if (f < 6466) {
    actors.push(
      front("watchman", WATCHMAN, 0, 11, { expr: "sad", headTilt: 7, armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
      front("woman2", LONDON_W, 1.4, 12, { expr: "sad", headTilt: 6, armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
    );
  } else if (f < 6828) {
    actors.push(
      front("teller", LONDON_M, -1.0, 11, { expr: "neutral", armR: "point", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
      front("listener", LONDON_W, 1.1, 11.5, { expr: "neutral", armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }),
    );
  } else {
    actors.push(
      front("watchman2", WATCHMAN, -1.2, 11, { expr: "stern", armR: "point", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
      front("crowd1", LONDON_M2, 0.6, 12.5, { expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 5), seed: 5 }),
      front("crowd2", LONDON_W, 1.6, 13, { expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 7), seed: 7 }),
    );
  }
  const fx = [];
  if (!atPub) birds(fx, f - 6107, 2, -40, 20, 8, 0.4);
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, atPub ? [0, 1, 1.5] : [0, 1.2, 11]), cInf: 5 }, shadow: { c: atPub ? [0, 0, 2] : [0, 0, 10], r: 12 }, world: { ships } };
});

// 14 VERDICT: the inquest — Crick tells everything; an act of God (f7365-8641, phrases 131-155)
shot("verdict", 7365, 8641, (f) => {
  const p = 0.9;
  const cam = camKeys([
    { f: 7365, pos: [0, 2.5, -7], look: [0, 2.6, -34], fov: 41 },
    { f: 8641, pos: [0, 2.4, -5], look: [0, 2.6, -34], fov: 40, ease: (t) => t },
  ], f);
  const L = LP.dusk;
  const actors = [
    front("coroner", CORONER, -1.5, -20, { expr: "stern", armR: ext(f, 7761, 8149) ? "point" : "hang", armL: "hip", headTilt: ext(f, 8077, 8203) ? 6 : 0, blink: blinkAt(f, 4), seed: 4 }),
    front("crick2", CRICK, 0, -21, { expr: f >= 7568 && f < 7761 ? "nervous" : "sad", armR: ext(f, 7568, 7761) ? "point" : "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
  ];
  if (f < 8271) actors.push(front("juror", LONDON_M2, 1.5, -20, { expr: "neutral", armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }));
  else actors.push(front("meux2", MEUX, 1.6, -19.5, { expr: f >= 8604 ? "soft" : "worried", armR: "hang", armL: "hip", blink: blinkAt(f, 6), seed: 6 }));
  const fx = [];
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, [0, 1.4, -20]), cInf: 4 }, shadow: { c: [0, 0, -24], r: 16 } };
});

// 15 LEGACY: the wooden giants gone — and a theatre on the site (f8641-9390, phrases 156-171)
// Street looking south until f9069; at f9070 the camera cuts to the pub-front building at dusk,
// lamplit and grand: the Dominion Theatre. Final beat: the smell of beer, right on top of the flood.
shot("legacy", 8641, 9390, (f) => {
  const p = 1;
  const atTheatre = f >= 9070;
  const cam = atTheatre
    ? camKeys([
        { f: 9070, pos: [0, 2.6, -9], look: [0, 2.0, 5], fov: 41 },
        { f: 9390, pos: [0, 2.5, -8], look: [0, 2.0, 5], fov: 40, ease: smoother },
      ], f)
    : camKeys([
        { f: 8641, pos: [5, 2.5, 17], look: [-8, 1.7, 9], fov: 40 },
        { f: 9069, pos: [5, 2.4, 16], look: [-8, 1.7, 9], fov: 39, ease: (t) => t },
      ], f);
  const L = atTheatre ? LP.dusk : LP.day;
  const S = side(cam, L);
  const actors = [];
  const fx = [];
  if (!atTheatre) {
    const stroll = 3.5 * easeInOut(lin(8641, 9069, f));
    actors.push(
      S("stroller", LONDON_M, -2 + stroll, 12.5, [1, 0], { mode: "walk", phase: walkPhase(stroll * 0.9), stride: 0.6, lean0: 0.05, expr: "neutral", armR: "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
      front("stroller2", LONDON_W, -4, 10.5, { expr: "soft", armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
    );
    birds(fx, f - 8641, 2, -50, 20, 10, 0.5);
  } else {
    actors.push(
      front("patron", MEUX, -1.3, 1.0, { expr: "soft", armR: "hang", armL: "hip", blink: blinkAt(f, 4), seed: 4 }),
      front("patron2", LONDON_W, 1.2, 1.4, { expr: "mock", armR: "hang", armL: "hang", blink: blinkAt(f, 6), seed: 6 }),
      front("sniffer", LONDON_M, 0, 0.2, { expr: "soft", headTilt: f >= 9332 ? -6 : 0, armR: f >= 9332 ? "chin" : "hang", armL: "hang", blink: blinkAt(f, 3), seed: 3 }),
    );
    if (f >= 9172) fx.push({ id: "theatreglow", kind: "glow", pos: [0, 3.8, 4.4], size: 2.4, alpha: 0.35 });
    if (ext(f, 9332, 9344)) fx.push({ id: "winsting", kind: "burst", pos: [0, 2.2, 0.2], size: 1.3, t: q((f - 9332) / 12, 0.1), col: "#ffe98a" });
  }
  return { cam, L, actors, fx, p, kicks: [], dof: { focus: dist(cam.pos, atTheatre ? [0, 1.4, 0.8] : [0, 1.2, 11.5]), cInf: 5 }, shadow: { c: atTheatre ? [0, 0, 2] : [0, 0, 11], r: 14 } };
});

export const SHOTLIST = SHOTS.map((s) => ({ id: s.id, a: s.a, b: s.b }));
export const shotAt = (f) => SHOTS.find((s) => f >= s.a && f < s.b) || SHOTS[SHOTS.length - 1];

export const frameState = (f) => {
  const s = shotAt(f), r = s.fn(f);
  const cam = { ...r.cam, pos: [...r.cam.pos], look: [...r.cam.look] };
  // creeping push on every frame (no static holds) and impact kicks
  const [kx, ky] = kick(f, r.kicks || []);
  if (kx || ky) {
    const d = dist(cam.pos, cam.look), R = camRight(cam), U = camUp(cam);
    cam.look = add3(cam.look, [R[0] * kx * d + U[0] * ky * d, R[1] * kx * d + U[1] * ky * d, R[2] * kx * d + U[2] * ky * d]);
  }
  const world = { progress: r.p ?? 0, slab: null, plug: null, short: false, routeLong: null, routeShort: null, ships: [], ...(r.world || {}) };
  return { shot: s.id, cam, light: r.L, actors: r.actors || [], fx: r.fx || [], world, flash: r.flash || 0, vign: r.vign ?? 0.18, dof: r.dof, shadow: r.shadow };
};
