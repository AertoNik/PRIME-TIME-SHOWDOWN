import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  type Points,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { arenaById, type ArenaCoverDef } from '../../config/arenas.config';
import { ARENA, COVER_TUNING } from '../../config/balance';
import type { ArenaTheme } from '../../config/themes.config';
import { Rng } from '../../core/math';
import { canvasTexture } from '../textures';
import {
  buildCrowd,
  colorCones,
  colorSticks,
  drawNeon,
  dropMaterial,
  flatExtrude,
  floorCanvas,
  floorMesh,
  floorsFlipped,
  FLOOR_TOP,
  GROUND_Y,
  insetPath,
  landingY,
  makeSpotCone,
  merge,
  mergeStatic,
  neonMaterial,
  paintTexture,
  Pieces,
  ringShape,
  Stage,
  surfaceY,
  swingCones,
  WALL_TOP,
  type DebrisShape,
  type DecorLayout,
  type SpotCone,
  type StageShared,
} from './StageKit';

// Beta 2.8 — PIRATE BROADCAST, a permanent set: PRIME TIME's biggest studio dressed as a pirate ship, and never pretending
// to be anything else. The fighting floor is the main deck (warm planks, a brass compass rose, a painted rope for the
// half-way line); the barrier is the ship's bulwark (dark oak, a brass-capped rail, the dark hull with a gold stripe and a
// burgundy band outside); behind the far barrier the stern castle (carved gallery, lit windows, a balustrade, stern
// lanterns, the ship's bell) with the mizzen mast and its flag, two main masts with yards, sails, crow's nests and the
// rigging; painted theatre waves rock in rows along both sides and behind the stern, the studio stays in sight — the live
// screen in a captain's frame, the PIRATE BROADCAST sign, LED boards, spotlight trusses ALONG the sides (the iPhone lesson
// of STUDIO BACKLOT: nothing across the set), the audience in the side stands. Palette: oak and teak browns, brass and
// gold, burgundy, deep navy, sea teal, sailcloth cream.
//
// Both sides of a live duel see the same ship (StageKit.buildFarMirror turns the far end round to the camera's end). The
// WINTER SHOWDOWN dressing lives in the same scene (garlands on the rigging and the rails, festive lanterns, small trees,
// gifts, snow on the yards and the stern, a wreath on the helm, a lifebuoy wreath on the stern, starfish ornaments): shown
// by applyTheme while the winter theme is on; its far-end part has a turned copy of its own (shown on a turned camera).
// The cover, the props and the fight never change with the season.
//
// Cover: the GRAVEYARD system (src/combat/Covers.ts), every piece round or a capsule exactly like its body — two lashed
// barrels and a stack of cargo crates (capsules), a ship's capstan and a treasure chest on a barrel (round) — pre-split into
// chunks that crack, lose a part and fly as debris; what is left is a low plinth that stops nothing.
//
// Mobile budget: static pieces sharing a material are merged (mergeStatic), balusters, rope stays and garland bulbs are
// instanced, the animated parts are cheap (wave rows sway as whole meshes, lantern glass recoloured, the sails breathe by
// scale), no extra lights (the renderer's lights are recoloured by `lighting`).

const DEF = arenaById('pirate');
const COVERS: readonly ArenaCoverDef[] = DEF.covers ?? [];
const OAK = 0x4a2a16;
const TEAK = 0x7a4a26;
const RAIL = 0x8f5c32;
const HULL = 0x24140c;
const BRASS = 0xd9a646;
const GOLD = 0xffc85a;
const BURGUNDY = 0x6e1424;
const SEA = 0x1a7f9e;
const SEA_DEEP = 0x0c3556;
const ROPE = 0xb0895a;
const LANTERN = 0xffb04a;
const TEAL = 0x2ad0c8;
const MAGENTA = 0xff5a8a;
const _c = new Color();
const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _v = new Vector3();
/** The north studio wall (z of the live screen). */
const ZF = -15.6;
/** The stern castle's front face (just behind the far barrier) and its depth. */
const STERN = { z: -8.15, depth: 3.4, w: 11.2, h: 1.75 } as const;

/**
 * Where the ship's dressing stands (`npm run pirate` checks it): all of it outside the barrier (|x| > 5.75 on the sides,
 * z < −7.75 behind the far barrier) and low or behind the fight, so the battle camera sees over it.
 */
export const PIRATE_KIT = {
  stern: STERN,
  masts: { x: 6.3, z: -12.6, top: 15.2 },
  mizzen: { x: -4.5, z: -10.9, top: 7.4 },
  waves: { x: [7.7, 8.65, 9.6], z: [-8.6, -5.2, -1.8, 1.6, 5.0], far: [-13.6, -14.5] },
  gallery: { x: 6.55, z: [-8.4, 6.4], cannons: [-5.0, -1.8, 1.6, 4.9], stack: [-7.4, -6.6] },
  screen: { y: 5.9, w: 7.2, h: 3.9 },
  stands: { x0: 11.2, steps: 5 },
} as const;

// ------------------------------------------------------------------ textures
/** The main deck: oak planks along the ship (z), staggered butt joints with nails, a brass compass rose, a rope line. */
function drawFloor(): { map: CanvasTexture; emissive: CanvasTexture } {
  const { c, g, e, eg, X, Y, ppu, W, H } = floorCanvas(1024);
  g.fillStyle = '#6e4122';
  g.fillRect(0, 0, W, H);
  const rng = new Rng(2808);
  // planks: 0.3 m wide strips along z, each with its own tone, grain lines and staggered joints
  const pw = 0.3 * ppu;
  const tones = ['#7a4826', '#83502b', '#6f3f20', '#8d5a31', '#764524', '#7f4c29'];
  for (let x = W / 2 - pw * 30, i = 0; x < W; x += pw, i++) {
    g.fillStyle = tones[(i * 7 + (i >> 2)) % tones.length];
    g.fillRect(x, 0, pw, H);
    // grain: a few long faint lines
    g.strokeStyle = 'rgba(40,20,8,0.16)';
    g.lineWidth = 1;
    for (let k = 0; k < 3; k++) {
      const gx = x + rng.range(0.15, 0.85) * pw;
      g.beginPath();
      g.moveTo(gx, 0);
      for (let y = 0; y <= H; y += 64) g.lineTo(gx + Math.sin(y * 0.01 + i) * 2, y);
      g.stroke();
    }
    // the seam between planks
    g.fillStyle = 'rgba(28,14,6,0.85)';
    g.fillRect(x, 0, 2, H);
    // butt joints every 2.4 m, staggered per plank, each with four nails
    const off = ((i * 0.83) % 1) * 2.4 * ppu;
    for (let y = -off; y < H; y += 2.4 * ppu) {
      g.fillStyle = 'rgba(28,14,6,0.8)';
      g.fillRect(x, y, pw, 2);
      g.fillStyle = 'rgba(30,22,16,0.9)';
      for (const fx of [0.25, 0.75]) for (const dy of [-6, 6]) g.fillRect(x + fx * pw - 1.5, y + dy - 1.5, 3, 3);
    }
  }
  // wear: lighter patches where the crew walks (the middle), darker towards the bulwarks
  const wear = g.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, W * 0.75);
  wear.addColorStop(0, 'rgba(255,214,150,0.10)');
  wear.addColorStop(0.6, 'rgba(0,0,0,0)');
  wear.addColorStop(1, 'rgba(20,8,2,0.45)');
  g.fillStyle = wear;
  g.fillRect(0, 0, W, H);
  // the half-way line: a painted rope (twisted strands)
  const cz = Y(0);
  const x0 = X(-ARENA.halfX - 0.2);
  const x1 = X(ARENA.halfX + 0.2);
  g.fillStyle = '#c9a06a';
  g.fillRect(x0, cz - 5, x1 - x0, 10);
  g.strokeStyle = 'rgba(70,40,18,0.85)';
  g.lineWidth = 2;
  for (let x = x0; x < x1; x += 9) {
    g.beginPath();
    g.moveTo(x, cz - 5);
    g.lineTo(x + 7, cz + 5);
    g.stroke();
  }
  // the edge: a brass inlay outside, a rope line inside (both glow a little in the lantern light)
  const lines: [number, number, number, number, string][] = [
    [ARENA.halfX + 0.28, ARENA.halfZ + 0.28, ARENA.cornerRadius + 0.28, 6, '#ffc85a'],
    [ARENA.halfX - 0.2, ARENA.halfZ - 0.2, ARENA.cornerRadius - 0.2, 4, '#d8b07a'],
  ];
  for (const [hx, hz, r, w, col] of lines) {
    for (const ctx of [g, eg]) {
      ctx.beginPath();
      insetPath(ctx, X, Y, ppu, hx, hz, r);
      ctx.closePath();
      ctx.strokeStyle = ctx === eg && col !== '#ffc85a' ? 'rgba(120,80,30,0.5)' : col;
      ctx.lineWidth = w;
      ctx.stroke();
    }
  }
  // the centre: a brass compass rose — a soft warm glow, two rings, sixteen points (four long), N at the far end
  const cx = X(0);
  const glow = g.createRadialGradient(cx, cz, 0, cx, cz, 2.6 * ppu);
  glow.addColorStop(0, 'rgba(255,200,90,0.22)');
  glow.addColorStop(1, 'rgba(255,200,90,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  const R = 1.7 * ppu;
  for (const ctx of [g, eg]) {
    const gold = ctx === g ? '#e9b54e' : 'rgba(255,190,80,0.75)';
    const dark = ctx === g ? '#7a4a1a' : 'rgba(120,70,20,0.4)';
    ctx.lineWidth = 4;
    ctx.strokeStyle = gold;
    ctx.beginPath();
    ctx.arc(cx, cz, R * 1.12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cz, R * 1.02, 0, Math.PI * 2);
    ctx.stroke();
    // 32 ticks between the rings
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * R * 1.02, cz + Math.sin(a) * R * 1.02);
      ctx.lineTo(cx + Math.cos(a) * R * (k % 4 === 0 ? 1.12 : 1.07), cz + Math.sin(a) * R * (k % 4 === 0 ? 1.12 : 1.07));
      ctx.stroke();
    }
    // the points: long ones (N, E, S, W), middle ones, short ones; each split light / dark like a carved inlay
    const point = (a: number, len: number, wid: number) => {
      const tx = cx + Math.cos(a) * len;
      const ty = cz + Math.sin(a) * len;
      const lx = cx + Math.cos(a + Math.PI / 2) * wid;
      const ly = cz + Math.sin(a + Math.PI / 2) * wid;
      const rx = cx + Math.cos(a - Math.PI / 2) * wid;
      const ry = cz + Math.sin(a - Math.PI / 2) * wid;
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.moveTo(cx, cz);
      ctx.lineTo(lx, ly);
      ctx.lineTo(tx, ty);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(cx, cz);
      ctx.lineTo(rx, ry);
      ctx.lineTo(tx, ty);
      ctx.closePath();
      ctx.fill();
    };
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 - Math.PI / 2;
      const len = k % 4 === 0 ? R * 0.98 : k % 2 === 0 ? R * 0.66 : R * 0.42;
      const wid = k % 4 === 0 ? 0.16 * ppu : k % 2 === 0 ? 0.11 * ppu : 0.07 * ppu;
      point(a, len, wid);
    }
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(cx, cz, 0.12 * ppu, 0, Math.PI * 2);
    ctx.fill();
  }
  // N for north (the stern's end), carved in brass
  g.font = `900 ${Math.round(0.42 * ppu)}px Georgia, "Times New Roman", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffd27a';
  g.fillText('N', cx, cz - R * 1.32);
  // PIRATE BROADCAST at both ends, an old-map lettering with a dark shadow
  for (const z of [-5.35, 5.35]) {
    const ty = Y(z);
    g.font = `italic 900 ${Math.round(0.46 * ppu)}px Georgia, "Times New Roman", serif`;
    g.fillStyle = 'rgba(30,12,4,0.55)';
    g.fillText('PIRATE BROADCAST', cx + 3, ty + 3);
    g.fillStyle = 'rgba(255,214,140,0.72)';
    g.fillText('PIRATE BROADCAST', cx, ty);
    eg.font = g.font;
    eg.textAlign = 'center';
    eg.textBaseline = 'middle';
    eg.fillStyle = 'rgba(255,170,70,0.28)';
    eg.fillText('PIRATE BROADCAST', cx, ty);
  }
  return { map: canvasTexture(c), emissive: canvasTexture(e) };
}

/** The stern gallery: dark carved panels, gold scrollwork, five arched windows lit warm and the PRIME TIME name plate. */
function sternTexture(): CanvasTexture {
  return paintTexture(1024, 256, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#3a2012');
    bg.addColorStop(1, '#1e0f08');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    // panels
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 3;
    for (let x = 0; x <= w; x += w / 10) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    // gold trims top and bottom
    g.fillStyle = '#d9a646';
    g.fillRect(0, 6, w, 8);
    g.fillRect(0, h - 16, w, 8);
    // arched windows, lit
    for (let i = 0; i < 5; i++) {
      const cx = w * (0.1 + i * 0.2);
      const ww = 92;
      const top = 54;
      const bot = h - 46;
      g.fillStyle = '#d9a646';
      g.beginPath();
      g.moveTo(cx - ww / 2 - 6, bot + 6);
      g.lineTo(cx - ww / 2 - 6, top + 40);
      g.arc(cx, top + 40, ww / 2 + 6, Math.PI, 0);
      g.lineTo(cx + ww / 2 + 6, bot + 6);
      g.closePath();
      g.fill();
      const lit = g.createLinearGradient(0, top, 0, bot);
      lit.addColorStop(0, '#ffe2a0');
      lit.addColorStop(1, '#ff9a3a');
      g.fillStyle = lit;
      g.beginPath();
      g.moveTo(cx - ww / 2, bot);
      g.lineTo(cx - ww / 2, top + 40);
      g.arc(cx, top + 40, ww / 2, Math.PI, 0);
      g.lineTo(cx + ww / 2, bot);
      g.closePath();
      g.fill();
      // mullions
      g.strokeStyle = '#3a2012';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(cx, top);
      g.lineTo(cx, bot);
      g.moveTo(cx - ww / 2, top + 70);
      g.lineTo(cx + ww / 2, top + 70);
      g.stroke();
    }
    // scrollwork between the windows
    g.strokeStyle = 'rgba(232,186,90,0.75)';
    g.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const cx = w * (0.2 + i * 0.2);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(cx + s * 12, h / 2, 12, s > 0 ? Math.PI : 0, s > 0 ? Math.PI * 2.5 : Math.PI * 1.5);
        g.stroke();
      }
    }
  });
}

/** The name board over the stern windows: PRIME TIME in gold on navy, carved ends. */
function nameBoardTexture(text: string): CanvasTexture {
  return paintTexture(512, 96, (g, w, h) => {
    g.fillStyle = '#13203c';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d9a646';
    g.lineWidth = 6;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#ffd27a';
    g.font = 'italic 900 52px Georgia, "Times New Roman", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 3);
  });
}

/** Sailcloth: cream panels with seams; the main sails carry the PRIME TIME star in a red ring. */
function sailTexture(emblem: boolean): CanvasTexture {
  return paintTexture(256, 256, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, 0);
    bg.addColorStop(0, '#d9c9a2');
    bg.addColorStop(0.5, '#f3e6c6');
    bg.addColorStop(1, '#d9c9a2');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,96,60,0.35)';
    g.lineWidth = 2;
    for (let x = 0; x <= w; x += w / 6) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    g.strokeStyle = 'rgba(120,96,60,0.6)';
    g.lineWidth = 5;
    g.strokeRect(2, 2, w - 4, h - 4);
    if (!emblem) return;
    const cx = w / 2;
    const cy = h * 0.52;
    g.strokeStyle = '#a3182e';
    g.lineWidth = 10;
    g.beginPath();
    g.arc(cx, cy, 62, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#d9a646';
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k / 10) * Math.PI * 2;
      const r = k % 2 ? 22 : 50;
      if (k === 0) g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      else g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  });
}

/** The ship's flag: navy, two crossed gold sabres and a star (no skull: a family show). */
function flagTexture(): CanvasTexture {
  return paintTexture(256, 160, (g, w, h) => {
    g.fillStyle = '#13203c';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffd27a';
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      g.lineWidth = 9;
      g.beginPath();
      g.moveTo(w / 2 - s * 70, h - 30);
      g.quadraticCurveTo(w / 2 - s * 10, h / 2, w / 2 + s * 66, 28);
      g.stroke();
      g.lineWidth = 16;
      g.beginPath();
      g.moveTo(w / 2 - s * 82, h - 42);
      g.lineTo(w / 2 - s * 56, h - 18);
      g.stroke();
    }
    g.fillStyle = '#ffffff';
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k / 10) * Math.PI * 2;
      const r = k % 2 ? 8 : 20;
      const x = w / 2 + Math.cos(a) * r;
      const y = h * 0.42 + Math.sin(a) * r;
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
  });
}

/** A row of painted theatre waves (a cut-out: the alpha is the silhouette), foam on the crests. */
function waveTexture(seed: number, light: boolean): CanvasTexture {
  return paintTexture(1024, 192, (g, w, h) => {
    const rng = new Rng(seed);
    const crest = (y0: number, amp: number, len: number, phase: number, fill: string, foam: string) => {
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        const t = ((x + phase) / len) * Math.PI * 2;
        // a wave that leans forward: a sharp crest, a long trough
        const y = y0 - amp * (Math.sin(t) * 0.8 + Math.sin(t * 2 + 0.6) * 0.25);
        g.lineTo(x, y);
      }
      g.lineTo(w, h);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      g.strokeStyle = foam;
      g.lineWidth = 7;
      g.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const t = ((x + phase) / len) * Math.PI * 2;
        const y = y0 - amp * (Math.sin(t) * 0.8 + Math.sin(t * 2 + 0.6) * 0.25);
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
      // foam curls on the crests
      g.fillStyle = foam;
      for (let k = 0; k < w / len; k++) {
        const x = ((k + 0.27) * len - phase + w) % w;
        g.beginPath();
        g.arc(x, y0 - amp * 0.95, 9 + rng.range(0, 6), Math.PI * 0.9, Math.PI * 2.2);
        g.fill();
      }
    };
    crest(h * 0.42, 26, 170, rng.range(0, 170), light ? '#2a93b8' : '#1a6f98', '#e8f8ff');
    crest(h * 0.7, 18, 130, rng.range(0, 130), light ? '#1d7aa4' : '#0f4f7a', 'rgba(220,244,255,0.9)');
  });
}

/** A soft round light pool (additive). */
function poolTexture(): CanvasTexture {
  return paintTexture(128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,0.9)');
    r.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, w);
  });
}

/** A cargo crate's face: boards, a dark frame, the PRIME CARGO stencil; cracks for the later looks. */
function crateTexture(stage: number): CanvasTexture {
  return paintTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#9a6a3a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(60,32,12,0.7)';
    g.lineWidth = 2;
    for (let y = 0; y <= h; y += h / 4) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    g.strokeStyle = '#5a3416';
    g.lineWidth = 10;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.beginPath();
    g.moveTo(10, 10);
    g.lineTo(w - 10, h - 10);
    g.stroke();
    g.fillStyle = 'rgba(40,18,6,0.7)';
    g.font = '900 20px "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('PRIME', w / 2, h / 2 - 10);
    g.fillText('CARGO', w / 2, h / 2 + 12);
    if (stage > 0) {
      const rng = new Rng(77 + stage);
      g.strokeStyle = 'rgba(25,10,2,0.85)';
      g.lineWidth = 2;
      for (let k = 0; k < stage * 3; k++) {
        let x = rng.range(10, w - 10);
        let y = rng.range(10, h - 10);
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s < 4; s++) {
          x += rng.range(-16, 16);
          y += rng.range(-16, 16);
          g.lineTo(x, y);
        }
        g.stroke();
      }
    }
  });
}

// ------------------------------------------------------------------ shapes
/** A barrel's profile (bulging staves) for a LatheGeometry: radius r at the belly, height h, from y0. */
function barrelGeo(r: number, h: number, y0 = 0, seg = 14): BufferGeometry {
  const pts: Vector2[] = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new Vector2(r * (0.82 + 0.18 * Math.sin(t * Math.PI)), y0 + t * h));
  }
  return new LatheGeometry(pts, seg);
}

/** Half a barrel (front or back) — a cover chunk that flies apart on its own. */
function halfBarrel(r: number, h: number, y0: number, front: boolean): BufferGeometry {
  const pts: Vector2[] = [];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new Vector2(r * (0.82 + 0.18 * Math.sin(t * Math.PI)), y0 + t * h));
  }
  // LatheGeometry phi 0 points to +z: the front half spans −π/2…π/2
  return new LatheGeometry(pts, 8, front ? -Math.PI / 2 : Math.PI / 2, Math.PI);
}

/** Iron hoops on a barrel (thin rings at the given heights). */
function hoops(r: number, h: number, y0: number, at: number[]): BufferGeometry {
  return merge(
    at.map((t) => {
      const rr = r * (0.82 + 0.18 * Math.sin(t * Math.PI)) + 0.008;
      return new TorusGeometry(rr, 0.012, 4, 18).rotateX(Math.PI / 2).translate(0, y0 + t * h, 0);
    }),
  );
}

/** A ship's cannon: a cast barrel (lathe) on a wooden carriage with four wheels; muzzle to +z. */
function cannonParts(scale = 1): { barrel: BufferGeometry; carriage: BufferGeometry; brass: BufferGeometry } {
  const s = scale;
  const prof = [
    [0.0, -0.42],
    [0.11, -0.42],
    [0.13, -0.36],
    [0.12, -0.3],
    [0.115, 0.1],
    [0.095, 0.36],
    [0.105, 0.4],
    [0.105, 0.46],
    [0.07, 0.46],
    [0.07, 0.3],
    [0.0, 0.3],
  ].map(([r, y]) => new Vector2(r * s, y * s));
  const barrel = new LatheGeometry(prof, 14).rotateX(Math.PI / 2);
  const carriage = merge([
    new BoxGeometry(0.34 * s, 0.14 * s, 0.62 * s).translate(0, 0.1 * s, -0.04 * s),
    new BoxGeometry(0.06 * s, 0.2 * s, 0.5 * s).translate(-0.15 * s, 0.24 * s, -0.04 * s),
    new BoxGeometry(0.06 * s, 0.2 * s, 0.5 * s).translate(0.15 * s, 0.24 * s, -0.04 * s),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => new CylinderGeometry(0.08 * s, 0.08 * s, 0.05 * s, 12).rotateZ(Math.PI / 2).translate(sx * 0.2 * s, 0.08 * s, sz * 0.2 * s - 0.04 * s))),
  ]);
  const brass = merge([new TorusGeometry(0.118 * s, 0.014 * s, 5, 14).translate(0, 0, -0.3 * s), new TorusGeometry(0.1 * s, 0.012 * s, 5, 14).translate(0, 0, 0.36 * s), new SphereGeometry(0.045 * s, 8, 6).translate(0, 0, -0.47 * s)]);
  return { barrel, carriage, brass };
}

/** A ship's lantern: a brass frame with four glass panes, a cap and a ring; hangs from its top (y 0 = the ring). */
function lanternParts(s = 1): { frame: BufferGeometry; glass: BufferGeometry } {
  const frame = merge([
    new CylinderGeometry(0.13 * s, 0.13 * s, 0.03 * s, 8).translate(0, -0.08 * s, 0),
    new CylinderGeometry(0.14 * s, 0.14 * s, 0.03 * s, 8).translate(0, -0.42 * s, 0),
    new ConeGeometry(0.15 * s, 0.12 * s, 8).translate(0, -0.02 * s, 0),
    new TorusGeometry(0.035 * s, 0.01 * s, 4, 10).translate(0, 0.06 * s, 0),
    ...[0, 1, 2, 3].map((k) => new BoxGeometry(0.018 * s, 0.34 * s, 0.018 * s).translate(Math.cos((k * Math.PI) / 2 + Math.PI / 4) * 0.12 * s, -0.25 * s, Math.sin((k * Math.PI) / 2 + Math.PI / 4) * 0.12 * s)),
  ]);
  const glass = new CylinderGeometry(0.11 * s, 0.11 * s, 0.31 * s, 8).translate(0, -0.25 * s, 0);
  return { frame, glass };
}

/** A ship's wheel: rim, hub, eight spokes with handles reaching past the rim; faces +z, turns about z. */
function wheelParts(r: number): { wood: BufferGeometry; brass: BufferGeometry } {
  const parts: BufferGeometry[] = [new TorusGeometry(r, r * 0.07, 6, 28), new TorusGeometry(r * 0.82, r * 0.035, 5, 24)];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    parts.push(new BoxGeometry(r * 0.08, r * 1.2, r * 0.06).translate(0, r * 0.6, 0).rotateZ(a));
    parts.push(new CylinderGeometry(r * 0.05, r * 0.06, r * 0.32, 8).translate(0, r * 1.26, 0).rotateZ(a));
  }
  const brass = merge([new CylinderGeometry(r * 0.18, r * 0.18, r * 0.16, 14).rotateX(Math.PI / 2), new TorusGeometry(r * 0.22, r * 0.03, 5, 16)]);
  return { wood: merge(parts), brass };
}

// ------------------------------------------------------------------ cover chunks
interface Chunk {
  geo: BufferGeometry;
  at: Vector3;
  half: [number, number, number];
}

function centred(geo: BufferGeometry): Chunk {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const at = new Vector3();
  bb.getCenter(at);
  geo.translate(-at.x, -at.y, -at.z);
  const sz = new Vector3();
  bb.getSize(sz);
  return { geo, at, half: [sz.x / 2, sz.y / 2, sz.z / 2] };
}

/** Which material family a chunk wears (each has three looks: intact, cracked, battered). */
type Part = 'wood' | 'staves' | 'hoop' | 'rope' | 'crate' | 'drum' | 'brass' | 'chest' | 'gold' | 'dark';

interface KindModel {
  remains: BufferGeometry;
  chunks: Chunk[];
  parts: Part[];
  /** The chunk that falls off at the battered look (−1: none). */
  lost: number;
}

/** Two barrels lashed together (capsule body): two halves each, iron hoops, a rope lashing, a coil of rope on one lid. */
function barrelsModel(): KindModel {
  const t = COVER_TUNING.barrels;
  const r = t.radius - 0.015;
  const h = 0.94;
  const chunks: Chunk[] = [];
  const parts: Part[] = [];
  for (const sx of [-1, 1]) {
    const x = sx * t.half;
    for (const f of [false, true]) {
      chunks.push(centred(halfBarrel(r, h, 0.04, f).translate(x, 0, 0)));
      parts.push('staves');
    }
    chunks.push(centred(hoops(r, h, 0.04, [0.14, 0.3, 0.7, 0.86]).translate(x, 0, 0)));
    parts.push('hoop');
    chunks.push(centred(new CylinderGeometry(r * 0.83, r * 0.83, 0.03, 14).translate(x, 0.04 + h, 0)));
    parts.push('dark');
  }
  // the lashing: a thin rope band round both barrels at mid-height (straight along the front and the back, half rings round
  // the two ends) — on the staves' belly, inside the body
  const rr = r + 0.003;
  chunks.push(
    centred(
      merge([
        new BoxGeometry(t.half * 2, 0.04, 0.024).translate(0, 0.52, rr),
        new BoxGeometry(t.half * 2, 0.04, 0.024).translate(0, 0.52, -rr),
        new TorusGeometry(rr, 0.012, 4, 12, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2).translate(t.half, 0.52, 0),
        new TorusGeometry(rr, 0.012, 4, 12, Math.PI).rotateX(Math.PI / 2).rotateY(-Math.PI / 2).translate(-t.half, 0.52, 0),
      ]),
    ),
  );
  parts.push('rope');
  // a coil of rope on the left lid (falls at the battered look)
  chunks.push(centred(merge([0, 1].map((k) => new TorusGeometry(0.15 - k * 0.03, 0.028, 5, 16).rotateX(Math.PI / 2).translate(-t.half, 0.04 + h + 0.035 + k * 0.045, 0)))));
  parts.push('rope');
  const remains = merge([-1, 1].map((sx) => new CylinderGeometry(r, r + 0.01, 0.06, 14).translate(sx * t.half, 0.03, 0)));
  return { remains, chunks, parts, lost: chunks.length - 1 };
}

/** A stack of PRIME CARGO crates (capsule body): two below, two above, a small one on top, two rope straps. */
function cratesModel(): KindModel {
  const t = COVER_TUNING.crates;
  const chunks: Chunk[] = [];
  const parts: Part[] = [];
  const s = 0.42;
  for (const [y, k] of [
    [0.04, 1],
    [0.04 + s + 0.01, 0.96],
  ] as [number, number][])
    for (const sx of [-1, 1]) {
      chunks.push(centred(new BoxGeometry(s * k, s, s * k).translate(sx * 0.22, y + s / 2, 0)));
      parts.push('crate');
    }
  chunks.push(centred(new BoxGeometry(0.34, 0.34, 0.34).rotateY(0.3).translate(-0.12, 0.04 + 2 * s + 0.02 + 0.17, 0.0)));
  parts.push('crate');
  chunks.push(centred(merge([-1, 1].map((sx) => new BoxGeometry(0.035, 2 * s + 0.02, s + 0.02).translate(sx * 0.22, 0.04 + s + 0.01, 0)))));
  parts.push('rope');
  const remains = merge([new BoxGeometry(t.half * 2 + 0.3, 0.05, t.radius * 1.6).translate(0, 0.025, 0)]);
  return { remains, chunks, parts, lost: 4 };
}

/** A ship's capstan (round body): a waisted drum in two halves, brass bands, a cap and four capstan bars (fall off). */
function capstanModel(): KindModel {
  const r = COVER_TUNING.capstan.radius - 0.015;
  const chunks: Chunk[] = [];
  const parts: Part[] = [];
  const prof = [
    [r * 0.95, 0.04],
    [r * 0.95, 0.14],
    [r * 0.62, 0.2],
    [r * 0.55, 0.5],
    [r * 0.62, 0.82],
    [r * 0.8, 0.88],
    [r * 0.8, 0.92],
  ].map(([x, y]) => new Vector2(x, y));
  for (const f of [false, true]) {
    chunks.push(centred(new LatheGeometry(prof, 8, f ? -Math.PI / 2 : Math.PI / 2, Math.PI)));
    parts.push('drum');
  }
  chunks.push(centred(merge([new TorusGeometry(r * 0.58, 0.016, 4, 18).rotateX(Math.PI / 2).translate(0, 0.32, 0), new TorusGeometry(r * 0.58, 0.016, 4, 18).rotateX(Math.PI / 2).translate(0, 0.68, 0), new TorusGeometry(r * 0.94, 0.018, 4, 20).rotateX(Math.PI / 2).translate(0, 0.14, 0)])));
  parts.push('brass');
  chunks.push(centred(merge([new CylinderGeometry(r * 0.78, r * 0.8, 0.14, 16).translate(0, 0.99, 0), new CylinderGeometry(r * 0.3, r * 0.34, 0.08, 12).translate(0, 1.1, 0)])));
  parts.push('wood');
  // four capstan bars, inside the round body
  chunks.push(centred(merge([0, 1, 2, 3].map((k) => new BoxGeometry(0.05, 0.05, r * 0.96).translate(0, 1.0, r * 0.48).rotateY((k * Math.PI) / 2 + Math.PI / 4)))));
  parts.push('wood');
  return { remains: new CylinderGeometry(r * 0.95, r, 0.06, 16).translate(0, 0.03, 0), chunks, parts, lost: 4 };
}

/** A treasure chest on a barrel (round body): the barrel in halves with hoops, the chest, its lid (falls) and the gold. */
function chestModel(): KindModel {
  const r = COVER_TUNING.chest.radius - 0.03;
  const h = 0.86;
  const chunks: Chunk[] = [];
  const parts: Part[] = [];
  for (const f of [false, true]) {
    chunks.push(centred(halfBarrel(r, h, 0.04, f)));
    parts.push('staves');
  }
  chunks.push(centred(hoops(r, h, 0.04, [0.14, 0.32, 0.68, 0.86])));
  parts.push('hoop');
  const y0 = 0.04 + h + 0.01;
  chunks.push(centred(new BoxGeometry(0.46, 0.24, 0.3).translate(0, y0 + 0.12, 0)));
  parts.push('chest');
  chunks.push(centred(merge([new BoxGeometry(0.48, 0.03, 0.32).translate(0, y0 + 0.02, 0), new BoxGeometry(0.03, 0.26, 0.32).translate(-0.2, y0 + 0.13, 0), new BoxGeometry(0.03, 0.26, 0.32).translate(0.2, y0 + 0.13, 0), new BoxGeometry(0.06, 0.08, 0.02).translate(0, y0 + 0.2, 0.16)])));
  parts.push('brass');
  // the gold, glowing in the open lid
  chunks.push(centred(merge([new BoxGeometry(0.4, 0.04, 0.24).translate(0, y0 + 0.25, 0), ...[-0.12, 0, 0.12].map((x, k) => new SphereGeometry(0.05, 8, 6).translate(x, y0 + 0.28 + (k % 2) * 0.02, 0.02))])));
  parts.push('gold');
  // the lid: half a cylinder, tipped open towards the back (falls at the battered look)
  chunks.push(centred(new CylinderGeometry(0.15, 0.15, 0.46, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-0.9).translate(0, y0 + 0.3, -0.1)));
  parts.push('chest');
  return { remains: new CylinderGeometry(r, r + 0.01, 0.06, 14).translate(0, 0.03, 0), chunks, parts, lost: chunks.length - 1 };
}

/** The four cover models (exported for `npm run pirate`: every chunk inside its collision body). */
export function pirateCoverModels(): Record<'barrels' | 'crates' | 'capstan' | 'chest', { remains: BufferGeometry; chunks: { geo: BufferGeometry; at: Vector3 }[] }> {
  return { barrels: barrelsModel(), crates: cratesModel(), capstan: capstanModel(), chest: chestModel() };
}

// ------------------------------------------------------------------ views
interface CoverView {
  kind: ArenaCoverDef['kind'];
  x: number;
  z: number;
  yaw: number;
  group: Group;
  body: Group;
  chunks: Mesh[];
  home: { p: Vector3; q: Quaternion }[];
  halves: [number, number, number][];
  remains: Mesh;
  looks: Material[][];
  stage: number;
  shake: number;
  hitCd: number;
  lost: number;
  phase: number;
}

interface LanternP {
  group: Group;
  glass: Mesh;
  glow: MeshBasicMaterial;
  broken: boolean;
  flicker: number;
  swing: number;
  phase: number;
}

interface CannonP {
  barrel: Group;
  recoil: number;
  muzzle: Vector3;
  dir: Vector3;
}

interface KegP {
  body: Group;
  broken: boolean;
}

const LAYOUT: DecorLayout = {
  spots: [
    [-7.0, GROUND_Y, -6.8, 0.48],
    [7.0, GROUND_Y, -6.8, 0.48],
    [-7.1, GROUND_Y, 4.6, 0.44],
    [7.1, GROUND_Y, 4.6, 0.44],
    [-4.9, GROUND_Y + STERN.h, -9.2, 0.42],
    [4.9, GROUND_Y + STERN.h, -9.2, 0.42],
    [-9.9, GROUND_Y, -9.6, 0.5],
    [9.9, GROUND_Y, -9.6, 0.5],
    [-9.9, GROUND_Y, -1.0, 0.5],
    [9.9, GROUND_Y, -1.0, 0.5],
    [-5.6, WALL_TOP, 6.6, 0.28],
    [5.6, WALL_TOP, 6.6, 0.28],
  ],
  menuSpots: [
    [-1.95, 0, 0.55, 0.42],
    [1.85, 0, 0.95, 0.32],
    [-1.35, 0, -1.25, 0.28],
    [1.5, 0, -1.0, 0.24],
  ],
  screens: [{ x: 0, y: PIRATE_KIT.screen.y, z: ZF + 0.3, rx: 0, ry: 0, w: PIRATE_KIT.screen.w + 0.6, h: PIRATE_KIT.screen.h + 0.6, front: 0.12, size: 0.9 }],
  banners: [
    [-9.6, 8.8, ZF + 0.4, 0],
    [9.6, 8.8, ZF + 0.4, 0],
    [-12.6, 6.4, -8.4, 0.7],
    [12.6, 6.4, -8.4, -0.7],
  ],
  bats: { r: [4, 8], h: [8, 12], cx: [-6, 6], cz: [-17, -12] },
  trees: [
    [-4.6, GROUND_Y + STERN.h, -9.0, 0.4],
    [4.6, GROUND_Y + STERN.h, -9.0, 0.4],
  ],
};

export class PirateStage extends Stage {
  readonly id = 'pirate' as const;
  readonly layout = LAYOUT;
  private cones: SpotCone[] = [];
  private pieces = new Pieces();
  private covers: CoverView[] = [];
  private coverGroup = new Group();
  private lanterns: LanternP[] = [];
  private cannons: CannonP[] = [];
  private kegs: KegP[] = [];
  private propMap: ({ k: 'lantern'; i: number } | { k: 'cannon'; i: number } | { k: 'keg'; i: number } | { k: 'helm' })[] = [];
  private helm: Group | null = null;
  private helmSpin = 0;
  private helmAngle = 0;
  private waves: { mesh: Mesh; base: number; amp: number; ph: number; sp: number; axis: 'x' | 'z' }[] = [];
  private sails: { mesh: Mesh; ph: number }[] = [];
  private flag: Mesh | null = null;
  private sign!: MeshBasicMaterial;
  private signTex!: CanvasTexture;
  private sternGlow!: MeshBasicMaterial;
  private decorLamps!: MeshBasicMaterial;
  private sticks: Points | null = null;
  private pools: { mesh: Mesh; mat: MeshBasicMaterial; col: number; winterCol: number; base: number; ph: number }[] = [];
  private screenMat!: MeshBasicMaterial;
  private statics: Mesh[] = [];
  private extraGeos: BufferGeometry[] = [];
  private extraMats: Material[] = [];
  /** WINTER SHOWDOWN dressing: the sides (seen from both cameras) and the far end with its turned copy. */
  private winter = new Group();
  private winterFar = new Group();
  private winterNear: Group | null = null;
  private winterOn = false;
  private bulbs: InstancedMesh | null = null;
  private farBulbs: InstancedMesh | null = null;
  private bulbBase: Color[] = [];
  private wreath: Group | null = null;
  private champ = false;

  constructor(shared: StageShared) {
    super(shared);
    this.buildFloor();
    this.buildBulwark();
    this.buildOutside();
    this.buildWaves();
    this.buildStern();
    this.buildMasts();
    this.buildGalleries();
    this.buildStudio();
    this.buildStands();
    this.buildProps();
    this.buildLights();
    this.buildCovers();
    this.group.add(this.coverGroup);
    // one draw call per shared material for everything that never moves
    mergeStatic(this.group, this.statics);
    this.statics = [];
    // the winter dressing is built hidden, after the static batching (it shows and hides as a whole)
    this.buildWinter();
  }

  private keepM<T extends Material>(m: T): T {
    this.extraMats.push(m);
    return m;
  }

  /** A static piece (merged with the others of its material after the build). */
  private stat(geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0): Mesh {
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    this.group.add(m);
    this.statics.push(m);
    return m;
  }

  private buildFloor(): void {
    const { map, emissive } = drawFloor();
    this.group.add(floorMesh(map, emissive, { roughness: 0.62, metalness: 0.06, emissiveIntensity: 0.9 }, 0x2a170c));
    const ground = new Mesh(new PlaneGeometry(90, 90), new MeshStandardMaterial({ color: 0x0a0b14, roughness: 0.55, metalness: 0.2 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = GROUND_Y;
    this.group.add(ground);
  }

  /** The bulwark: dark oak, a lighter capping rail with a brass edge, the hull outside with a gold stripe and a burgundy band. */
  private buildBulwark(): void {
    const oak = new MeshStandardMaterial({ color: OAK, roughness: 0.62, metalness: 0.05 });
    const wall = new Mesh(flatExtrude(ringShape(ARENA.wallX, ARENA.wallZ, ARENA.wallCorner, 0.45), WALL_TOP), oak);
    wall.castShadow = true;
    wall.receiveShadow = true;
    this.group.add(wall);
    const cap = flatExtrude(ringShape(ARENA.wallX - 0.04, ARENA.wallZ - 0.04, ARENA.wallCorner - 0.04, 0.53), 0.07);
    cap.translate(0, WALL_TOP, 0);
    this.group.add(new Mesh(cap, this.keepM(new MeshStandardMaterial({ color: RAIL, roughness: 0.45, metalness: 0.08 }))));
    const brass = flatExtrude(ringShape(ARENA.wallX - 0.05, ARENA.wallZ - 0.05, ARENA.wallCorner - 0.05, 0.03), 0.075);
    brass.translate(0, WALL_TOP, 0);
    this.group.add(new Mesh(brass, this.keepM(new MeshBasicMaterial({ color: new Color(GOLD).multiplyScalar(1.15), toneMapped: false }))));
    // the hull: a dark band outside the bulwark down to the studio floor, a gold stripe and a burgundy band on it
    const hull = new Mesh(flatExtrude(ringShape(ARENA.wallX + 0.45, ARENA.wallZ + 0.45, ARENA.wallCorner + 0.45, 0.32), WALL_TOP - GROUND_Y), this.keepM(new MeshStandardMaterial({ color: HULL, roughness: 0.6, metalness: 0.08 })));
    hull.position.y = GROUND_Y;
    hull.receiveShadow = true;
    this.group.add(hull);
    const stripe = flatExtrude(ringShape(ARENA.wallX + 0.765, ARENA.wallZ + 0.765, ARENA.wallCorner + 0.765, 0.02), 0.06);
    stripe.translate(0, 0.32, 0);
    this.group.add(new Mesh(stripe, this.keepM(new MeshBasicMaterial({ color: new Color(GOLD).multiplyScalar(1.2), toneMapped: false }))));
    const band = flatExtrude(ringShape(ARENA.wallX + 0.765, ARENA.wallZ + 0.765, ARENA.wallCorner + 0.765, 0.015), 0.12);
    band.translate(0, 0.05, 0);
    this.group.add(new Mesh(band, this.keepM(new MeshStandardMaterial({ color: BURGUNDY, roughness: 0.5, metalness: 0.1 }))));
    // the live LED boards on the hull (the studio's own: north on the stern's foot, both sides), tilted to the camera
    const board = this.keepM(new MeshBasicMaterial({ map: this.sh.boardTex, toneMapped: false }));
    board.color.setScalar(1.05);
    // (the sides carry the galleries — no boards there)
    this.stat(new PlaneGeometry(10.5, 0.62), board, 0, 0.58, -ARENA.wallZ - 0.82, 0, -0.3);
  }

  /** The studio floor outside the ship: glossy deep blue (the «sea» of the set) with a teal light line at the walls. */
  private buildOutside(): void {
    const sea = new Mesh(flatExtrude(ringShape(ARENA.wallX + 0.76, ARENA.wallZ + 0.76, ARENA.wallCorner + 0.76, 7.5), 0.02), this.keepM(new MeshStandardMaterial({ color: SEA_DEEP, roughness: 0.25, metalness: 0.35, emissive: new Color(SEA), emissiveIntensity: 0.08 })));
    sea.position.y = GROUND_Y;
    sea.receiveShadow = true;
    this.group.add(sea);
    const line = new Mesh(flatExtrude(ringShape(ARENA.wallX + 8.0, ARENA.wallZ + 8.0, ARENA.wallCorner + 8.0, 0.05), 0.025), this.keepM(new MeshBasicMaterial({ color: new Color(TEAL).multiplyScalar(1.2), toneMapped: false })));
    line.position.y = GROUND_Y;
    this.group.add(line);
  }

  /**
   * Painted theatre waves: cut-out rows on low wooden stands along both sides and behind the stern; each row rocks on its
   * own (the stagehands' trick) — whole meshes, no vertex work.
   */
  private buildWaves(): void {
    const stand = this.keepM(new MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.8, metalness: 0.05 }));
    // the sides: rows of short flats turned three quarters towards the deck (a row along the side would be seen edge-on by
    // the battle camera) — each row ONE mesh (its flats merged) that rocks as a whole; behind the stern: two long rows
    // across the studio. Two materials for all of them (light / dark sea).
    const mats = new Map<boolean, MeshStandardMaterial>();
    const matOf = (light: boolean, long: boolean): MeshStandardMaterial => {
      const key = light;
      let m = mats.get(key);
      if (!m) {
        const tex = waveTexture(light ? 11 : 23, light);
        tex.wrapS = RepeatWrapping;
        tex.needsUpdate = true;
        m = this.keepM(new MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: DoubleSide, roughness: 0.55, metalness: 0.05, emissive: new Color(SEA), emissiveIntensity: 0.12 }));
        mats.set(key, m);
      }
      void long;
      return m;
    };
    PIRATE_KIT.waves.x.forEach((x, i) => {
      const h = 0.85 + i * 0.22;
      for (const sx of [-1, 1]) {
        const flats: BufferGeometry[] = [];
        const rails: BufferGeometry[] = [];
        for (const z of PIRATE_KIT.waves.z) {
          const zz = z + i * 0.55;
          // (each flat shows a different stretch of the painted sea)
          const g = new PlaneGeometry(3.4, h);
          const uv = g.attributes.uv;
          const u0 = ((zz * 0.37 + i * 0.29) % 1 + 1) % 1;
          for (let k = 0; k < uv.count; k++) uv.setX(k, u0 + uv.getX(k) * 0.5);
          flats.push(g.rotateY(sx * 0.95).translate(0, h / 2 + 0.08, zz));
          rails.push(new BoxGeometry(3.4, 0.12, 0.08).rotateY(sx * 0.95).translate(0, 0.06, zz));
        }
        const m = new Mesh(merge(flats), matOf(i % 2 === 0, false));
        m.position.set(sx * x, GROUND_Y, 0);
        this.group.add(m);
        this.waves.push({ mesh: m, base: 0, amp: 0.08 + i * 0.02, ph: i * 1.7 + (sx > 0 ? 0.9 : 0), sp: 0.6 + i * 0.12, axis: 'z' });
        this.stat(merge(rails), stand, sx * x, GROUND_Y, 0);
      }
    });
    PIRATE_KIT.waves.far.forEach((z, i) => {
      const len = 28;
      const h = 1.1 + i * 0.3;
      const g = new PlaneGeometry(len, h);
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * (len / 7) + i * 0.4);
      const m = new Mesh(g.translate(0, h / 2 + 0.08, 0), matOf(i === 0, true));
      m.position.set(0, GROUND_Y, z);
      this.group.add(m);
      this.waves.push({ mesh: m, base: 0, amp: 0.12 + i * 0.03, ph: 3.1 + i, sp: 0.55 + i * 0.1, axis: 'x' });
      this.stat(new BoxGeometry(len, 0.12, 0.08), stand, 0, GROUND_Y + 0.06, z);
    });
  }

  /**
   * The stern castle behind the far barrier: a raised quarterdeck with the carved gallery and its lit windows, the PRIME
   * TIME name board, a balustrade, three stern lanterns, the ship's bell, two side stairs and the mizzen with the flag.
   */
  private buildStern(): void {
    const S = STERN;
    const oak = this.keepM(new MeshStandardMaterial({ color: 0x3a2112, roughness: 0.6, metalness: 0.05 }));
    const teak = this.keepM(new MeshStandardMaterial({ color: TEAK, roughness: 0.5, metalness: 0.06 }));
    const brass = this.keepM(new MeshStandardMaterial({ color: BRASS, roughness: 0.32, metalness: 0.85, emissive: new Color(GOLD), emissiveIntensity: 0.08 }));
    const zc = S.z - S.depth / 2;
    const top = GROUND_Y + S.h;
    this.stat(new BoxGeometry(S.w, S.h, S.depth), oak, 0, GROUND_Y + S.h / 2, zc);
    // the deck on top and its overhang moulding
    this.stat(new BoxGeometry(S.w + 0.3, 0.1, S.depth + 0.25), teak, 0, top + 0.05, zc + 0.05);
    this.stat(new BoxGeometry(S.w + 0.34, 0.05, 0.08), brass, 0, top - 0.02, S.z + 0.12);
    // the carved gallery with the lit windows (a plane on the front face) and the name board over it
    const gallery = this.keepM(new MeshBasicMaterial({ map: sternTexture() }));
    this.stat(new PlaneGeometry(S.w - 0.6, S.h - 0.35), gallery, 0, GROUND_Y + S.h / 2 + 0.02, S.z + 0.012);
    this.sternGlow = this.keepM(new MeshBasicMaterial({ color: new Color(LANTERN).multiplyScalar(1.4), toneMapped: false, transparent: true, opacity: 0.18, blending: AdditiveBlending, depthWrite: false }));
    const glow = new Mesh(new PlaneGeometry(S.w - 0.4, S.h - 0.2), this.sternGlow);
    glow.position.set(0, GROUND_Y + S.h / 2 + 0.02, S.z + 0.05);
    this.group.add(glow);
    // the balustrade along the front edge of the quarterdeck: instanced balusters under a rail
    const n = 34;
    const bal = new InstancedMesh(new CylinderGeometry(0.035, 0.05, 0.5, 8), teak, n);
    for (let i = 0; i < n; i++) {
      _m.compose(_p.set(-S.w / 2 + 0.2 + (i * (S.w - 0.4)) / (n - 1), top + 0.35, S.z - 0.05), _q.identity(), _s.setScalar(1));
      bal.setMatrixAt(i, _m);
    }
    this.extraGeos.push(bal.geometry);
    this.group.add(bal);
    this.stat(new BoxGeometry(S.w, 0.07, 0.14), teak, 0, top + 0.63, S.z - 0.05);
    // the side stairs down to the main deck's level (outside the barrier corners)
    for (const sx of [-1, 1])
      for (let k = 0; k < 5; k++) this.stat(new BoxGeometry(0.9, 0.12, 0.42), teak, sx * (S.w / 2 + 0.5), GROUND_Y + 0.12 + k * (S.h / 5), S.z - 0.4 - k * 0.42);
    // three stern lanterns on the rail (big, ornate), their glass breathing in update()
    const { frame, glass } = lanternParts(1.45);
    this.extraGeos.push(frame, glass);
    this.decorLamps = this.keepM(new MeshBasicMaterial({ color: new Color(LANTERN).multiplyScalar(1.8), toneMapped: false }));
    for (const x of [-S.w / 2 + 0.35, 0, S.w / 2 - 0.35]) {
      const y = top + (x === 0 ? 1.55 : 1.15);
      this.stat(new CylinderGeometry(0.04, 0.05, x === 0 ? 1.0 : 0.6, 8), brass, x, top + (x === 0 ? 0.5 : 0.3) + 0.63, S.z - 0.05);
      this.stat(frame.clone(), brass, x, y, S.z - 0.05);
      this.stat(glass.clone(), this.decorLamps, x, y, S.z - 0.05);
    }
    // the ship's bell under a little yoke, beside the middle lantern
    this.stat(new BoxGeometry(0.5, 0.06, 0.06), teak, 1.2, top + 1.25, S.z - 0.3);
    for (const sx of [-1, 1]) this.stat(new BoxGeometry(0.06, 0.6, 0.06), teak, 1.2 + sx * 0.22, top + 0.95, S.z - 0.3);
    this.stat(new CylinderGeometry(0.06, 0.13, 0.22, 14), brass, 1.2, top + 1.08, S.z - 0.3);
    // the name board over the gallery
    const board = this.keepM(new MeshBasicMaterial({ map: nameBoardTexture('PRIME TIME'), toneMapped: false }));
    board.color.setScalar(1.05);
    this.stat(new PlaneGeometry(3.0, 0.56), board, 0, top - 0.32, S.z + 0.025);
    // the mizzen mast on the quarterdeck: a spar, a gaff with a small sail and the flag at its peak
    const M = PIRATE_KIT.mizzen;
    const spar = this.keepM(new MeshStandardMaterial({ color: 0x5a3519, roughness: 0.55, metalness: 0.05 }));
    this.stat(new CylinderGeometry(0.11, 0.16, M.top - top, 12), spar, M.x, top + (M.top - top) / 2, M.z);
    // (the mizzen stands at the stern's left end and its gaff, sail and flag reach outwards — clear of the live screen)
    this.stat(new CylinderGeometry(0.05, 0.06, 3.0, 8), spar, M.x - 1.35, top + 3.6, M.z, 0, 0, 1.25);
    const gaffSail = new Mesh(new PlaneGeometry(2.6, 2.4, 6, 4), this.keepM(new MeshStandardMaterial({ map: sailTexture(false), side: DoubleSide, roughness: 0.85, metalness: 0 })));
    gaffSail.position.set(M.x - 1.4, top + 2.4, M.z + 0.02);
    this.group.add(gaffSail);
    this.sails.push({ mesh: gaffSail, ph: 2.1 });
    const flag = new Mesh(new PlaneGeometry(1.6, 1.0, 8, 4), this.keepM(new MeshStandardMaterial({ map: flagTexture(), side: DoubleSide, roughness: 0.8, metalness: 0 })));
    flag.position.set(M.x - 0.85, M.top - 0.55, M.z);
    this.group.add(flag);
    this.flag = flag;
  }

  /** Two main masts beyond the stern: spars, yards, crow's nests, full sails (the PRIME star), stays and ratlines. */
  private buildMasts(): void {
    const M = PIRATE_KIT.masts;
    const spar = this.keepM(new MeshStandardMaterial({ color: 0x5a3519, roughness: 0.55, metalness: 0.05 }));
    const iron = this.keepM(new MeshStandardMaterial({ color: 0x2a2622, roughness: 0.5, metalness: 0.6 }));
    const rope = this.keepM(new MeshStandardMaterial({ color: ROPE, roughness: 0.9, metalness: 0 }));
    const sailMat = this.keepM(new MeshStandardMaterial({ map: sailTexture(true), side: DoubleSide, roughness: 0.85, metalness: 0, emissive: new Color(LANTERN), emissiveIntensity: 0.04 }));
    const plainSail = this.keepM(new MeshStandardMaterial({ map: sailTexture(false), side: DoubleSide, roughness: 0.85, metalness: 0 }));
    const stays: [Vector3, Vector3][] = [];
    for (const sx of [-1, 1]) {
      const x = sx * M.x;
      this.stat(new CylinderGeometry(0.18, 0.3, M.top - GROUND_Y, 14), spar, x, GROUND_Y + (M.top - GROUND_Y) / 2, M.z);
      for (const y of [3, 6, 9]) this.stat(new TorusGeometry(0.26 - y * 0.008, 0.03, 4, 16).rotateX(Math.PI / 2), iron, x, y, M.z);
      // the crow's nest
      this.stat(new CylinderGeometry(0.7, 0.55, 0.5, 14, 1, true), spar, x, 11.3, M.z);
      this.stat(new CylinderGeometry(0.72, 0.72, 0.06, 14), spar, x, 11.07, M.z);
      // two yards with sails: a big one low, a smaller one high
      for (const [y, half, sh, mat] of [
        [8.6, 2.5, 3.6, sailMat],
        [13.0, 1.7, 1.8, plainSail],
      ] as [number, number, number, MeshStandardMaterial][]) {
        this.stat(new CylinderGeometry(0.08, 0.08, half * 2 + 0.4, 10).rotateZ(Math.PI / 2), spar, x, y, M.z + 0.25);
        const sail = new Mesh(new PlaneGeometry(half * 2, sh, 6, 4), mat);
        // bellied: the middle pushed towards the camera
        const pos = sail.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const u = pos.getX(i) / half;
          const v = pos.getY(i) / (sh / 2);
          pos.setZ(i, (1 - u * u) * (1 - v * v * 0.4) * 0.45);
        }
        sail.geometry.computeVertexNormals();
        sail.position.set(x, y - sh / 2 - 0.05, M.z + 0.3);
        this.group.add(sail);
        this.sails.push({ mesh: sail, ph: sx * 1.3 + y });
      }
      // stays from the mast to the far corners of the bulwark and to the stern (outside the fight, never across it)
      stays.push([new Vector3(x, 12.8, M.z), new Vector3(sx * (ARENA.wallX + 0.6), WALL_TOP + 0.1, -6.2)]);
      stays.push([new Vector3(x, 12.8, M.z), new Vector3(sx * (ARENA.wallX + 0.6), WALL_TOP + 0.1, -4.4)]);
      stays.push([new Vector3(x, 14.6, M.z), new Vector3(sx * 2.6, GROUND_Y + STERN.h + 0.6, STERN.z - 0.4)]);
      stays.push([new Vector3(x, 10.8, M.z), new Vector3(sx * (M.x + 2.4), GROUND_Y + 0.2, M.z + 1.4)]);
      stays.push([new Vector3(x, 10.8, M.z), new Vector3(sx * (M.x + 2.4), GROUND_Y + 0.2, M.z - 1.6)]);
    }
    // the stays: one instanced thin cylinder
    const cyl = new CylinderGeometry(0.022, 0.022, 1, 5);
    this.extraGeos.push(cyl);
    const inst = new InstancedMesh(cyl, rope, stays.length + 24);
    let k = 0;
    const setRope = (a: Vector3, b: Vector3) => {
      _v.subVectors(b, a);
      const len = _v.length();
      _q.setFromUnitVectors(new Vector3(0, 1, 0), _v.clone().normalize());
      _m.compose(_p.addVectors(a, b).multiplyScalar(0.5), _q, _s.set(1, len, 1));
      inst.setMatrixAt(k++, _m);
    };
    for (const [a, b] of stays) setRope(a, b);
    // ratlines: rungs across the first pair of stays on each side
    for (const sx of [-1, 1]) {
      const a0 = new Vector3(sx * M.x, 12.8, M.z);
      const b0 = new Vector3(sx * (ARENA.wallX + 0.6), WALL_TOP + 0.1, -6.2);
      const b1 = new Vector3(sx * (ARENA.wallX + 0.6), WALL_TOP + 0.1, -4.4);
      for (let i = 1; i <= 12; i++) {
        const t = i / 13;
        setRope(new Vector3().lerpVectors(b0, a0, t), new Vector3().lerpVectors(b1, a0, t));
      }
    }
    inst.count = k;
    this.group.add(inst);
  }

  /**
   * The side galleries outside the bulwark: cannons pointing out to the painted sea, rope coils, a stack of barrels and
   * crates near the far corners, lanterns on posts.
   */
  private buildGalleries(): void {
    const G = PIRATE_KIT.gallery;
    const wood = this.keepM(new MeshStandardMaterial({ color: 0x5a3519, roughness: 0.6, metalness: 0.05 }));
    const iron = this.keepM(new MeshStandardMaterial({ color: 0x23201e, roughness: 0.42, metalness: 0.75 }));
    const brass = this.keepM(new MeshStandardMaterial({ color: BRASS, roughness: 0.3, metalness: 0.85 }));
    const rope = this.keepM(new MeshStandardMaterial({ color: ROPE, roughness: 0.9, metalness: 0 }));
    const staves = this.keepM(new MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.6, metalness: 0.05 }));
    const cratesMat = this.keepM(new MeshStandardMaterial({ map: crateTexture(0), roughness: 0.7, metalness: 0.02 }));
    const { barrel, carriage, brass: band } = cannonParts(1.15);
    this.extraGeos.push(barrel, carriage, band);
    for (const sx of [-1, 1]) {
      const x = sx * G.x;
      // a plank walkway on the gallery, on short posts
      const [z0, z1] = G.z;
      this.stat(new BoxGeometry(0.95, 0.06, z1 - z0), wood, x, GROUND_Y + 0.42, (z0 + z1) / 2);
      for (let z = z0 + 0.4; z < z1; z += 2.4) this.stat(new BoxGeometry(0.1, 0.42, 0.1), wood, x + sx * 0.38, GROUND_Y + 0.21, z);
      for (const z of G.cannons) {
        const ry = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.stat(carriage.clone(), wood, x, GROUND_Y + 0.45, z, ry);
        this.stat(barrel.clone(), iron, x, GROUND_Y + 0.45 + 0.32, z, ry, -0.08);
        this.stat(band.clone(), brass, x, GROUND_Y + 0.45 + 0.32, z, ry, -0.08);
      }
      // rope coils between the cannons
      for (const z of [-3.7, 3.3]) for (let k = 0; k < 3; k++) this.stat(new TorusGeometry(0.24 - k * 0.04, 0.04, 5, 16).rotateX(Math.PI / 2), rope, x, GROUND_Y + 0.5 + k * 0.07, z);
      // a stack on the gallery near the far corner: barrels and a crate
      for (const [dx, dz] of [
        [-0.18, G.stack[0]],
        [0.2, G.stack[0] + 0.45],
      ] as [number, number][]) {
        this.stat(barrelGeo(0.24, 0.66, 0), staves, x + sx * dx, GROUND_Y + 0.45, dz);
        this.stat(hoops(0.24, 0.66, 0, [0.15, 0.85]), iron, x + sx * dx, GROUND_Y + 0.45, dz);
      }
      this.stat(new BoxGeometry(0.44, 0.44, 0.44), cratesMat, x, GROUND_Y + 0.67, G.stack[1] + 0.2, 0.4);
      // lanterns on posts along the gallery (glass shares the stern lanterns' breathing material)
      const { frame, glass } = lanternParts(1.0);
      this.extraGeos.push(frame, glass);
      for (const z of [-3.4, -0.1, 3.3]) {
        this.stat(new CylinderGeometry(0.04, 0.05, 1.9, 8), wood, sx * (G.x + 0.4), GROUND_Y + 0.42 + 0.95, z);
        this.stat(new BoxGeometry(0.32, 0.04, 0.04), wood, sx * (G.x + 0.28), GROUND_Y + 0.42 + 1.85, z);
        this.stat(frame.clone(), brass, sx * (G.x + 0.18), GROUND_Y + 0.42 + 1.78, z);
        this.stat(glass.clone(), this.decorLamps, sx * (G.x + 0.18), GROUND_Y + 0.42 + 1.78, z);
      }
    }
  }

  /**
   * The studio around the ship: the north wall, the live screen in a captain's frame (dark oak, brass corners), the
   * PIRATE BROADCAST sign, spotlight trusses along the sides and one behind the screen.
   */
  private buildStudio(): void {
    const C = PIRATE_KIT.screen;
    const wall = this.keepM(
      new MeshBasicMaterial({
        map: paintTexture(512, 256, (g, w, h) => {
          const gr = g.createLinearGradient(0, 0, 0, h);
          gr.addColorStop(0, '#05060e');
          gr.addColorStop(1, '#120a12');
          g.fillStyle = gr;
          g.fillRect(0, 0, w, h);
          // a faint starry night painted on the studio wall
          const rng = new Rng(808);
          for (let k = 0; k < 120; k++) {
            g.fillStyle = `rgba(255,240,210,${rng.range(0.15, 0.6)})`;
            g.fillRect(rng.range(0, w), rng.range(0, h * 0.7), 1.5, 1.5);
          }
        }),
      }),
    );
    this.stat(new PlaneGeometry(40, 18), wall, 0, GROUND_Y + 9, ZF - 0.4);
    this.screenMat = this.keepM(new MeshBasicMaterial({ map: this.sh.screenTex, toneMapped: false }));
    const scr = new Mesh(new PlaneGeometry(C.w, C.h), this.screenMat);
    scr.position.set(0, C.y, ZF + 0.18);
    this.group.add(scr);
    const oak = this.keepM(new MeshStandardMaterial({ color: 0x2e1a0c, roughness: 0.5, metalness: 0.06 }));
    const brass = this.keepM(new MeshStandardMaterial({ color: BRASS, roughness: 0.3, metalness: 0.85, emissive: new Color(GOLD), emissiveIntensity: 0.1 }));
    this.stat(new BoxGeometry(C.w + 0.6, C.h + 0.6, 0.22), oak, 0, C.y, ZF);
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) this.stat(new BoxGeometry(0.42, 0.42, 0.06), brass, sx * (C.w / 2 + 0.12), C.y + sy * (C.h / 2 + 0.12), ZF + 0.13, 0, 0, Math.PI / 4);
    // the sign over the screen
    this.signTex = drawNeon('PIRATE BROADCAST', '#ffc85a', 1024, 256, 76);
    this.sign = neonMaterial(this.signTex, 1.2);
    this.extraMats.push(this.sign);
    const sign = new Mesh(new PlaneGeometry(9.6, 2.4), this.sign);
    sign.position.set(0, C.y + C.h / 2 + 1.55, ZF + 0.3);
    this.group.add(sign);
    // trusses ALONG the sides and one behind the screen (never across the set)
    const steel = this.keepM(new MeshStandardMaterial({ color: 0x2a2c3a, roughness: 0.4, metalness: 0.8 }));
    this.stat(new BoxGeometry(0.18, 0.18, 12), steel, -9.8, 11.5, -1);
    this.stat(new BoxGeometry(0.18, 0.18, 12), steel, 9.8, 11.5, -1);
    this.stat(new BoxGeometry(19.8, 0.18, 0.18), steel, 0, 12.6, ZF + 1.4);
  }

  /** The audience in the side stands beyond the waves (the crowd of the studio). */
  private buildStands(): void {
    const S = PIRATE_KIT.stands;
    const standMat = this.keepM(new MeshStandardMaterial({ color: 0x140c14, roughness: 0.75, metalness: 0.2 }));
    const railMat = this.keepM(new MeshBasicMaterial({ color: new Color(GOLD).multiplyScalar(1.1), toneMapped: false }));
    const seats: Vector3[] = [];
    const rng = new Rng(2028);
    for (const sx of [-1, 1])
      for (let i = 0; i < S.steps; i++) {
        const x = sx * (S.x0 + i * 1.15);
        const y = 0.3 + i * 0.55;
        const len = 18;
        this.stat(new BoxGeometry(1.15, y + 0.36, len), standMat, x, (y - 0.36) / 2, -1.6);
        this.stat(new BoxGeometry(0.04, 0.04, len), railMat, x - sx * 0.56, y + 0.02, -1.6);
        for (let z = -10.4; z < 7.2; z += rng.range(0.5, 0.75)) if (rng.chance(0.85)) seats.push(new Vector3(x + rng.range(-0.15, 0.1), y, z));
      }
    const palette = [0x3a2018, 0x2a1c30, 0x1c2a3a, 0x452a22, 0x26283e, 0x3a2630, 0x2c1e1a, 0x1d2836];
    this.sticks = buildCrowd(this.group, seats, palette, [GOLD, TEAL, MAGENTA, 0xffffff, 0xff8a3a], this.sh.crowd, rng);
  }

  // ---------------------------------------------------- barrier set pieces
  private buildProps(): void {
    const wood = this.keepM(new MeshStandardMaterial({ color: 0x4a2a16, roughness: 0.6, metalness: 0.05 }));
    const teak = this.keepM(new MeshStandardMaterial({ color: TEAK, roughness: 0.5, metalness: 0.06 }));
    const brass = this.keepM(new MeshStandardMaterial({ color: BRASS, roughness: 0.3, metalness: 0.85, emissive: new Color(GOLD), emissiveIntensity: 0.1 }));
    const iron = this.keepM(new MeshStandardMaterial({ color: 0x23201e, roughness: 0.42, metalness: 0.75 }));
    const staves = this.keepM(new MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.6, metalness: 0.05 }));
    DEF.props.forEach((p, idx) => {
      const y = landingY(p.x, p.z);
      const ry = Math.atan2(-p.x, -p.z);
      if (p.kind === 'helmWheel') {
        this.propMap[idx] = { k: 'helm' };
        // the helm: a carved post and the wheel facing the deck; it spins when a shot lands near it
        const post = new Mesh(new BoxGeometry(0.22, 0.95, 0.22).translate(0, 0.475, 0), wood);
        post.position.set(p.x, y, p.z - 0.05);
        const { wood: wg, brass: bg } = wheelParts(0.52);
        this.extraGeos.push(wg, bg);
        const wheel = new Group();
        wheel.position.set(p.x, y + 1.05, p.z + 0.06);
        wheel.add(new Mesh(wg, teak), new Mesh(bg, brass));
        this.helm = wheel;
        this.group.add(post, wheel);
      } else if (p.kind === 'shipLantern') {
        this.propMap[idx] = { k: 'lantern', i: this.lanterns.length };
        const post = new Mesh(new CylinderGeometry(0.04, 0.05, 1.1, 8).translate(0, 0.55, 0), wood);
        post.position.set(p.x, y, p.z);
        const arm = new Mesh(new BoxGeometry(0.04, 0.04, 0.34).translate(0, 1.08, 0.15), wood);
        arm.position.set(p.x, y, p.z);
        arm.rotation.y = ry;
        const { frame, glass } = lanternParts(1.0);
        this.extraGeos.push(frame, glass);
        const g = new Group();
        g.position.set(p.x, y + 1.04, p.z);
        g.rotation.y = ry;
        g.translateZ(0.3);
        const glow = this.keepM(new MeshBasicMaterial({ color: new Color(LANTERN).multiplyScalar(1.9), toneMapped: false }));
        const gl = new Mesh(glass, glow);
        g.add(new Mesh(frame, brass), gl);
        this.group.add(post, arm, g);
        this.lanterns.push({ group: g, glass: gl, glow, broken: false, flicker: 0, swing: 0, phase: idx * 1.7 });
      } else if (p.kind === 'deckCannon') {
        this.propMap[idx] = { k: 'cannon', i: this.cannons.length };
        // a small deck gun on the bulwark, aimed at the middle of the deck: a recoil and a puff of smoke when hit near
        const { barrel, carriage, brass: band } = cannonParts(0.9);
        this.extraGeos.push(barrel, carriage, band);
        const base = new Mesh(carriage, wood);
        base.position.set(p.x, y, p.z);
        base.rotation.y = ry;
        const bg = new Group();
        bg.position.set(p.x, y + 0.27, p.z);
        bg.rotation.set(-0.12, ry, 0, 'YXZ');
        bg.add(new Mesh(barrel, iron), new Mesh(band, brass));
        this.group.add(base, bg);
        const dir = new Vector3(Math.sin(ry), 0, Math.cos(ry));
        this.cannons.push({ barrel: bg, recoil: 0, muzzle: new Vector3(p.x + dir.x * 0.45, y + 0.33, p.z + dir.z * 0.45), dir });
      } else if (p.kind === 'deckBarrel') {
        this.propMap[idx] = { k: 'keg', i: this.kegs.length };
        const g = new Group();
        g.position.set(p.x, y, p.z);
        g.add(new Mesh(barrelGeo(0.24, 0.62, 0), staves), new Mesh(hoops(0.24, 0.62, 0, [0.15, 0.5, 0.85]), iron));
        this.group.add(g);
        this.kegs.push({ body: g, broken: false });
      }
    });
  }

  private buildLights(): void {
    const housing = this.keepM(new MeshStandardMaterial({ color: 0x161a2a, roughness: 0.4, metalness: 0.7 }));
    const spots: [number, number, number, number][] = [
      [-9.8, -6, LANTERN, 0.5],
      [9.8, -6, TEAL, -0.5],
      [-9.8, 4, TEAL, 0.6],
      [9.8, 4, LANTERN, -0.6],
    ];
    for (const [x, z, col, yaw] of spots) {
      const c = makeSpotCone(x, 11, z, col, yaw, housing, 0.2);
      this.group.add(c.pivot);
      this.cones.push(c);
    }
    // warm light pools on the deck: gold over the compass rose, amber at the two ends (none on the low preset)
    const tex = poolTexture();
    const pool = (x: number, z: number, size: number, col: number, winterCol: number, base: number, ph: number) => {
      const mat = this.keepM(new MeshBasicMaterial({ map: tex, color: new Color(col).multiplyScalar(base), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }));
      const m = new Mesh(new PlaneGeometry(size, size), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, FLOOR_TOP + 0.012, z);
      m.renderOrder = 1;
      this.group.add(m);
      this.pools.push({ mesh: m, mat, col, winterCol, base, ph });
    };
    pool(0, 0, 5.6, GOLD, 0xffd890, 0.14, 0);
    pool(0, -4.8, 3.6, LANTERN, 0xff6a5a, 0.1, 1.7);
    pool(0, 4.8, 3.6, LANTERN, 0x7ae0ff, 0.1, 3.1);
  }

  /** The light pools on the floor are left out on the low preset. */
  override setQuality(low: boolean): void {
    super.setQuality(low);
    for (const p of this.pools) p.mesh.visible = !low;
  }

  // ------------------------------------------------------------------ cover
  private buildCovers(): void {
    const models = { barrels: barrelsModel(), crates: cratesModel(), capstan: capstanModel(), chest: chestModel() } as const;
    for (const md of Object.values(models)) this.extraGeos.push(md.remains, ...md.chunks.map((c) => c.geo));
    const looks3 = (mk: (st: number) => Material) => [0, 1, 2].map((st) => this.keepM(mk(st)));
    const dim = (st: number) => 1 - st * 0.15;
    const look: Record<Part, Material[]> = {
      wood: looks3((st) => new MeshStandardMaterial({ color: new Color(0x8a5a32).multiplyScalar(dim(st)), roughness: 0.55 + st * 0.1, metalness: 0.05 })),
      staves: looks3((st) => new MeshStandardMaterial({ color: new Color(0x7a4826).multiplyScalar(dim(st)), roughness: 0.6 + st * 0.1, metalness: 0.05 })),
      drum: looks3((st) => new MeshStandardMaterial({ color: new Color(0x6a3c1e).multiplyScalar(dim(st)), roughness: 0.5 + st * 0.12, metalness: 0.06 })),
      hoop: looks3((st) => new MeshStandardMaterial({ color: new Color(0x2a2622).multiplyScalar(dim(st)), roughness: 0.45, metalness: 0.7 })),
      rope: looks3((st) => new MeshStandardMaterial({ color: new Color(ROPE).multiplyScalar(dim(st)), roughness: 0.9, metalness: 0 })),
      brass: looks3((st) => new MeshStandardMaterial({ color: new Color(BRASS).multiplyScalar(dim(st)), roughness: 0.3, metalness: 0.85, emissive: new Color(GOLD), emissiveIntensity: st === 0 ? 0.12 : 0.05 })),
      chest: looks3((st) => new MeshStandardMaterial({ color: new Color(0x4a1c14).multiplyScalar(dim(st)), roughness: 0.5, metalness: 0.1 })),
      gold: looks3((st) => new MeshBasicMaterial({ color: new Color(GOLD).multiplyScalar(st === 0 ? 1.6 : st === 1 ? 1.1 : 0.6), toneMapped: false })),
      dark: looks3((st) => new MeshStandardMaterial({ color: new Color(0x2a170c).multiplyScalar(dim(st)), roughness: 0.7, metalness: 0.05 })),
      crate: [0, 1, 2].map((st) => this.keepM(new MeshStandardMaterial({ map: crateTexture(st), color: new Color(1, 1, 1).multiplyScalar(dim(st)), roughness: 0.7, metalness: 0.02 }))),
    };
    const plinth = this.keepM(new MeshStandardMaterial({ color: 0x2a170c, roughness: 0.7, metalness: 0.05 }));
    COVERS.forEach((cv, i) => {
      const md = models[cv.kind as keyof typeof models];
      if (!md) return;
      const group = new Group();
      group.position.set(cv.x, FLOOR_TOP - 0.02, cv.z);
      // the capsules keep their turn; a capstan turns its bars to the middle; a chest shows its gold to the camera
      const yaw = COVER_TUNING[cv.kind].half > 0 ? (cv.yaw ?? 0) : cv.kind === 'chest' ? -Math.sign(cv.x) * 0.35 : Math.atan2(-cv.x, -cv.z);
      group.rotation.y = yaw;
      const body = new Group();
      group.add(body);
      const remains = new Mesh(md.remains, plinth);
      remains.castShadow = true;
      remains.receiveShadow = true;
      group.add(remains);
      const looks: Material[][] = [];
      const view: CoverView = { kind: cv.kind, x: cv.x, z: cv.z, yaw, group, body, chunks: [], home: [], halves: [], remains, looks, stage: 0, shake: 0, hitCd: 0, lost: md.lost, phase: i * 1.3 };
      md.chunks.forEach((ch, k) => {
        const lk = look[md.parts[k]];
        const m = new Mesh(ch.geo, lk[0]);
        m.position.copy(ch.at);
        m.castShadow = md.parts[k] !== 'gold';
        body.add(m);
        view.chunks.push(m);
        view.home.push({ p: ch.at.clone(), q: new Quaternion() });
        view.halves.push(ch.half);
        looks.push(lk);
      });
      this.coverGroup.add(group);
      this.covers.push(view);
    });
  }

  private setCoverLook(v: CoverView, stage: number): void {
    const look = Math.min(2, stage);
    v.chunks.forEach((m, k) => (m.material = v.looks[k][look]));
    v.stage = stage;
  }

  private throwChunk(v: CoverView, i: number, vx: number, vy: number, vz: number, spin: number, size: 'medium' | 'large', vary: number): void {
    const m = v.chunks[i];
    if (!m.visible || m.parent !== v.body) return;
    this.group.attach(m);
    const shape: DebrisShape = { half: v.halves[i], surface: (x, z) => surfaceY(x, z, WALL_TOP + 0.05) };
    this.pieces.launch(m, [vx, vy, vz], [spin, spin * 0.6, spin * 0.4], shape, size, vary);
  }

  /** The hit colour: wood chips for barrels, crates and the capstan; gold for the chest. */
  private hitColor(kind: ArenaCoverDef['kind']): number {
    return kind === 'chest' ? GOLD : kind === 'capstan' ? 0xe0b070 : 0xc89a5a;
  }

  override coverEvent(i: number, what: 'hit' | 'crack' | 'break', stage: number, x: number, z: number, dx: number, dz: number, heavy: boolean): void {
    const v = this.covers[i];
    if (!v) return;
    const vfx = this.vfx;
    const y = Math.min(COVER_TUNING[v.kind].height * 0.7, 1.05);
    v.shake = Math.max(v.shake, heavy ? 0.3 : 0.16);
    const col = this.hitColor(v.kind);
    if (vfx && (v.hitCd <= 0 || what !== 'hit')) {
      v.hitCd = 0.07;
      vfx.burst(x, y, z, _c.set(col), heavy ? 12 : 5, heavy ? 4.5 : 2.8, 0.1, 0.32, 1.8, 6, 1);
    }
    if (what === 'crack') {
      this.setCoverLook(v, stage);
      if (stage >= 2 && v.lost >= 0) this.throwChunk(v, v.lost, -dx * 1.4 + dz * 0.6, 2.4, -dz * 1.4 - dx * 0.6, 5, 'medium', 0.5);
      if (vfx) {
        vfx.dust(x, z, stage >= 2 ? 7 : 4, dx, dz);
        if (v.kind === 'chest') vfx.burst(x, y + 0.4, z, _c.set(GOLD), 10, 4, 0.07, 0.4, 2.2, 6, 1);
      }
    } else if (what === 'break') this.shatter(v, x, z, dx, dz, heavy);
  }

  private shatter(v: CoverView, x: number, z: number, dx: number, dz: number, heavy: boolean): void {
    const vfx = this.vfx;
    this.setCoverLook(v, 3);
    const p = heavy ? 1.35 : 1;
    const n = v.chunks.length;
    for (let i = 0; i < n; i++) {
      const m = v.chunks[i];
      if (m.parent !== v.body) continue;
      m.getWorldPosition(_v);
      let ox = _v.x - v.x;
      let oz = _v.z - v.z;
      const ol = Math.hypot(ox, oz) || 1;
      ox /= ol;
      oz /= ol;
      const up = 1.5 + (_v.y - FLOOR_TOP) * 1.1;
      this.throwChunk(v, i, (ox * 1.4 + dx * 1.6) * p, up * p, (oz * 1.4 + dz * 1.6) * p, 3 + i, v.kind === 'crates' || v.kind === 'chest' ? 'medium' : 'large', i / Math.max(1, n - 1));
    }
    v.remains.scale.set(1, 0.6, 1);
    if (vfx) {
      vfx.dust(v.x, v.z, 12, dx, dz);
      vfx.burst(v.x, 0.9, v.z, _c.set(this.hitColor(v.kind)), 26, 5, 0.12, 0.7, 2, -1, 1.4);
      vfx.debrisBurst(v.x, 0.7, v.z, _c.set(0x8a5a32), 10);
      if (v.kind === 'chest') {
        // the treasure: a shower of gold glints
        vfx.flash(v.x, 1.2, v.z, _c.set(GOLD), 0.6, 2.4, 0.22, 2.4);
        vfx.burst(v.x, 1.2, v.z, _c.set(GOLD), 18, 5, 0.06, 0.55, 2.4, 9, 1);
      }
    }
    void x;
    void z;
  }

  private resetCovers(): void {
    for (const v of this.covers) {
      for (let i = 0; i < v.chunks.length; i++) {
        const m = v.chunks[i];
        if (m.parent !== v.body) v.body.add(m);
        const h = v.home[i];
        m.position.copy(h.p);
        m.quaternion.copy(h.q);
        m.scale.set(1, 1, 1);
        m.visible = true;
      }
      v.remains.scale.set(1, 1, 1);
      v.body.position.set(0, 0, 0);
      v.shake = 0;
      v.hitCd = 0;
      this.setCoverLook(v, 0);
    }
  }

  // ------------------------------------------------------------------ winter
  /**
   * WINTER SHOWDOWN on the ship (hidden until the winter theme): garlands of warm bulbs along the stern balustrade, the
   * gallery rails and down the stays; red and gold festive lanterns; small trees on the quarterdeck and the galleries;
   * gifts by the stairs; snow on the yards, the crow's nests, the stern deck and the gallery stacks; a lifebuoy wreath on
   * the gallery; starfish ornaments among the bulbs. A wreath on the helm. Nothing of it inside the barrier.
   */
  private buildWinter(): void {
    const W = this.winter;
    const F = this.winterFar;
    W.visible = false;
    W.name = 'pirate-winter';
    W.add(F);
    this.group.add(W);
    const snow = this.keepM(new MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.75, metalness: 0, emissive: new Color(0xbfd8ff), emissiveIntensity: 0.12 }));
    const pine = this.keepM(new MeshStandardMaterial({ color: 0x1e5a3a, roughness: 0.7, metalness: 0 }));
    const trunk = this.keepM(new MeshStandardMaterial({ color: 0x4a2a16, roughness: 0.7, metalness: 0 }));
    const star = this.keepM(new MeshBasicMaterial({ color: new Color(GOLD).multiplyScalar(1.8), toneMapped: false }));
    const giftCols = [0xc8203a, 0x1e6a4a, 0xd9a646, 0x2a4aa8];
    const ribbon = this.keepM(new MeshStandardMaterial({ color: 0xffe6a0, roughness: 0.4, metalness: 0.3 }));
    const red = this.keepM(new MeshBasicMaterial({ color: new Color(0xff3a4a).multiplyScalar(1.5), toneMapped: false }));
    const goldLamp = this.keepM(new MeshBasicMaterial({ color: new Color(GOLD).multiplyScalar(1.6), toneMapped: false }));
    const starfish = this.keepM(new MeshStandardMaterial({ color: 0xff8a3a, roughness: 0.6, metalness: 0.05, emissive: new Color(0xff6a2a), emissiveIntensity: 0.25 }));
    const add = (parent: Group, geo: BufferGeometry, mat: Material, x: number, y: number, z: number, ry = 0) => {
      const m = new Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      parent.add(m);
      this.extraGeos.push(geo);
      return m;
    };
    const tree = (parent: Group, x: number, y: number, z: number, s: number) => {
      add(parent, new CylinderGeometry(0.06 * s, 0.08 * s, 0.25 * s, 8), trunk, x, y + 0.12 * s, z);
      for (let k = 0; k < 3; k++) add(parent, new ConeGeometry((0.5 - k * 0.13) * s, (0.62 - k * 0.1) * s, 10), pine, x, y + (0.5 + k * 0.36) * s, z);
      add(parent, new SphereGeometry(0.07 * s, 8, 6), star, x, y + 1.42 * s, z);
      // a few lit baubles on the branches
      for (let k = 0; k < 6; k++) {
        const a = k * 2.1;
        add(parent, new SphereGeometry(0.04 * s, 6, 5), k % 2 ? red : goldLamp, x + Math.cos(a) * 0.32 * s * (1 - (k % 3) * 0.2), y + (0.55 + (k % 3) * 0.32) * s, z + Math.sin(a) * 0.32 * s * (1 - (k % 3) * 0.2));
      }
    };
    const gift = (parent: Group, x: number, y: number, z: number, s: number, c: number, ry: number) => {
      const mat = this.keepM(new MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.1 }));
      add(parent, new BoxGeometry(0.42 * s, 0.34 * s, 0.42 * s), mat, x, y + 0.17 * s, z, ry);
      add(parent, new BoxGeometry(0.44 * s, 0.36 * s, 0.06 * s), ribbon, x, y + 0.17 * s, z, ry);
      add(parent, new BoxGeometry(0.06 * s, 0.36 * s, 0.44 * s), ribbon, x, y + 0.17 * s, z, ry);
    };
    const S = STERN;
    const top = GROUND_Y + S.h;
    const M = PIRATE_KIT.masts;
    // the far end: trees and gifts on the quarterdeck, snow on the stern deck, the yards and the crow's nests
    tree(F, -S.w / 2 + 0.9, top + 0.1, S.z - 1.0, 1.0);
    tree(F, S.w / 2 - 0.9, top + 0.1, S.z - 1.0, 1.0);
    tree(F, -2.4, top + 0.1, S.z - 2.4, 0.8);
    tree(F, 2.4, top + 0.1, S.z - 2.4, 0.8);
    gift(F, -S.w / 2 - 0.5, GROUND_Y, S.z + 0.3, 1.0, giftCols[0], 0.3);
    gift(F, -S.w / 2 - 0.2, GROUND_Y, S.z + 0.9, 0.8, giftCols[1], -0.4);
    gift(F, S.w / 2 + 0.5, GROUND_Y, S.z + 0.3, 1.0, giftCols[2], -0.3);
    gift(F, S.w / 2 + 0.2, GROUND_Y, S.z + 0.9, 0.8, giftCols[3], 0.5);
    gift(F, -1.6, top + 0.1, S.z - 0.9, 0.7, giftCols[3], 0.2);
    gift(F, 1.8, top + 0.1, S.z - 0.9, 0.7, giftCols[0], -0.2);
    add(F, new BoxGeometry(S.w + 0.3, 0.07, S.depth + 0.25), snow, 0, top + 0.13, S.z - S.depth / 2 + 0.05);
    for (const sx of [-1, 1]) {
      const x = sx * M.x;
      for (const [y, half] of [
        [8.6, 2.5],
        [13.0, 1.7],
      ] as [number, number][])
        add(F, new BoxGeometry(half * 2 + 0.3, 0.07, 0.16), snow, x, y + 0.1, M.z + 0.25);
      add(F, new CylinderGeometry(0.72, 0.72, 0.08, 14), snow, x, 11.58, M.z);
    }
    // festive lanterns (red and gold globes) along the stern balustrade
    for (let k = 0; k < 9; k++) {
      const x = -S.w / 2 + 0.6 + (k * (S.w - 1.2)) / 8;
      add(F, new SphereGeometry(0.12, 10, 8), k % 2 ? goldLamp : red, x, top + 0.9, S.z - 0.05);
    }
    // the garlands: bulbs along the stern balustrade (a soft sag) and down the forward stays to the bulwark corners;
    // along both gallery rails (the sides: seen from both cameras); one instanced mesh for all
    const pts: Vector3[] = [];
    const sag = (a: Vector3, b: Vector3, n: number, drop: number) => {
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = new Vector3().lerpVectors(a, b, t);
        p.y -= Math.sin(t * Math.PI) * drop;
        pts.push(p);
      }
    };
    for (let k = 0; k < 4; k++) {
      const x0 = -S.w / 2 + (k * S.w) / 4;
      sag(new Vector3(x0, top + 0.68, S.z - 0.02), new Vector3(x0 + S.w / 4, top + 0.68, S.z - 0.02), 10, 0.18);
    }
    const farCount = { n: 0 };
    for (const sx of [-1, 1]) {
      sag(new Vector3(sx * M.x, 12.6, M.z), new Vector3(sx * (ARENA.wallX + 0.6), WALL_TOP + 0.2, -6.2), 26, 0.4);
      sag(new Vector3(sx * M.x, 8.4, M.z + 0.3), new Vector3(sx * 2.6, top + 0.65, S.z - 0.3), 18, 0.3);
    }
    farCount.n = pts.length;
    // the galleries' rails (full length along both sides)
    for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) sag(new Vector3(sx * (PIRATE_KIT.gallery.x + 0.4), GROUND_Y + 2.2, -7.6 + k * 2.4), new Vector3(sx * (PIRATE_KIT.gallery.x + 0.4), GROUND_Y + 2.2, -7.6 + (k + 1) * 2.4), 9, 0.22);
    const bulbGeo = new SphereGeometry(0.055, 6, 5);
    this.extraGeos.push(bulbGeo);
    const bulbMat = this.keepM(new MeshBasicMaterial({ toneMapped: false }));
    const cols = [0xfff1c8, GOLD, 0xff4a5a, 0x5affc8, 0xfff1c8];
    const mkBulbs = (from: number, to: number, parent: Group): InstancedMesh => {
      const inst = new InstancedMesh(bulbGeo, bulbMat, to - from);
      for (let i = from; i < to; i++) {
        _m.compose(pts[i], _q.identity(), _s.setScalar(1));
        inst.setMatrixAt(i - from, _m);
        const base = new Color(cols[i % cols.length]).multiplyScalar(1.6);
        this.bulbBase[i] = base;
        inst.setColorAt(i - from, base);
      }
      parent.add(inst);
      return inst;
    };
    this.farBulbs = mkBulbs(0, farCount.n, F);
    this.bulbs = mkBulbs(farCount.n, pts.length, W);
    // starfish ornaments on the gallery garlands and trees and gifts on the galleries (the sides)
    const sf = new BufferGeometry();
    {
      const shape: BufferGeometry[] = [];
      for (let k = 0; k < 5; k++) shape.push(new ConeGeometry(0.035, 0.16, 5).rotateZ(-Math.PI / 2).translate(0.08, 0, 0).rotateZ((k / 5) * Math.PI * 2));
      sf.copy(merge(shape));
    }
    this.extraGeos.push(sf);
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const m = new Mesh(sf, starfish);
        m.position.set(sx * (PIRATE_KIT.gallery.x + 0.42), GROUND_Y + 1.95, -6.4 + k * 2.4);
        m.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        W.add(m);
      }
      tree(W, sx * (PIRATE_KIT.gallery.x + 0.05), GROUND_Y + 0.45, 3.25, 0.7);
      gift(W, sx * (PIRATE_KIT.gallery.x - 0.18), GROUND_Y + 0.45, 0.2, 0.7, giftCols[(sx + 1) / 2], 0.4);
      gift(W, sx * (PIRATE_KIT.gallery.x + 0.2), GROUND_Y + 0.45, -0.25, 0.6, giftCols[2 + (sx + 1) / 2], -0.3);
      // a lifebuoy wreath (white and red ring with a green bough) on the gallery post by the stern
      const buoy = new Group();
      buoy.position.set(sx * (PIRATE_KIT.gallery.x + 0.42), GROUND_Y + 1.3, -6.4);
      buoy.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
      for (let k = 0; k < 8; k++) {
        const seg = new Mesh(new TorusGeometry(0.28, 0.07, 6, 6, Math.PI / 4).rotateZ((k * Math.PI) / 4), k % 2 ? red : snow);
        buoy.add(seg);
      }
      buoy.add(new Mesh(new TorusGeometry(0.28, 0.035, 5, 18), pine));
      W.add(buoy);
      // snow on the gallery stacks
      for (const [dx, dz] of [
        [-0.18, PIRATE_KIT.gallery.stack[0]],
        [0.2, PIRATE_KIT.gallery.stack[0] + 0.45],
      ] as [number, number][])
        add(W, new CylinderGeometry(0.21, 0.23, 0.05, 12), snow, sx * (PIRATE_KIT.gallery.x + dx), GROUND_Y + 0.45 + 0.66 + 0.03, dz);
    }
    // a wreath on the helm (follows its spin)
    if (this.helm) {
      const wr = new Group();
      wr.add(new Mesh(new TorusGeometry(0.4, 0.07, 6, 24), pine));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const b = new Mesh(new SphereGeometry(0.045, 6, 5), k % 2 ? goldLamp : red);
        b.position.set(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.06);
        wr.add(b);
      }
      wr.position.z = 0.08;
      wr.visible = false;
      this.helm.add(wr);
      this.wreath = wr;
    }
    // the far end's turned copy for the turned camera (side 1): the far winter group rotated half a circle
    this.winterNear = this.turnedCopy(F);
    W.add(this.winterNear);
  }

  /** A turned (half a circle about the centre) copy of a far-end group: shares geometry, materials and instance data. */
  private turnedCopy(src: Group): Group {
    const g = new Group();
    g.rotation.y = Math.PI;
    g.visible = false;
    src.updateMatrixWorld(true);
    src.traverse((o) => {
      const m = o as Mesh & { isInstancedMesh?: boolean };
      if (!m.isMesh) return;
      let c: Mesh;
      if (m.isInstancedMesh) {
        const im = m as unknown as InstancedMesh;
        const ci = new InstancedMesh(im.geometry, im.material, im.count);
        ci.instanceMatrix = im.instanceMatrix;
        ci.instanceColor = im.instanceColor;
        c = ci;
      } else c = new Mesh(m.geometry, m.material);
      // the source sits directly under the stage group (no offset): its world matrix relative to the stage
      c.matrixAutoUpdate = false;
      c.matrix.copy(m.matrixWorld).premultiply(_m.copy(this.group.matrixWorld).invert());
      c.castShadow = false;
      g.add(c);
    });
    return g;
  }

  private setWinter(on: boolean): void {
    this.winterOn = on;
    this.winter.visible = on;
    if (this.wreath) this.wreath.visible = on;
  }

  override setMenu(menu: boolean): void {
    // the menu shows the fighter in the middle of the set: the cover waits for the fight
    this.coverGroup.visible = !menu;
  }

  override applyTheme(th: ArenaTheme, isDefault: boolean): void {
    colorCones(this.cones, isDefault ? [LANTERN, TEAL, TEAL, LANTERN] : th.spots);
    if (this.sticks) colorSticks(this.sticks, isDefault ? [GOLD, TEAL, MAGENTA, 0xffffff, 0xff8a3a] : th.sticks);
    this.champ = th.decor === 'champion';
    this.setWinter(th.decor === 'frost');
    this.signTex.dispose();
    this.signTex = this.champ ? drawNeon('CHAMPION AHOY', '#ffc23a', 1024, 256, 90) : this.winterOn ? drawNeon('NEW YEAR ON DECK', '#bfe8ff', 1024, 256, 76) : drawNeon('PIRATE BROADCAST', '#ffc85a', 1024, 256, 76);
    this.sign.map = this.signTex;
    this.sign.needsUpdate = true;
  }

  override setSpots(colors: number[]): void {
    colorCones(this.cones, colors);
  }

  // ---------------------------------------------------- barrier piece events
  propHit(i: number, _hp: number, heavy: boolean, x: number, z: number): void {
    const m = this.propMap[i];
    if (!m) return;
    const vfx = this.vfx;
    if (m.k === 'helm') {
      // the helm spins (harder for a heavy shot), a few wood chips
      this.helmSpin += heavy ? 9 : 5;
      if (vfx) vfx.burst(x, 1.2, z, _c.set(0xe0b070), heavy ? 8 : 4, 3, 0.08, 0.35, 1.8, 2, 1);
      return;
    }
    if (m.k === 'cannon') {
      // the deck gun answers: a recoil, a flash and a puff of smoke from its muzzle (looks only)
      const c = this.cannons[m.i];
      c.recoil = 1;
      if (vfx) {
        vfx.flash(c.muzzle.x, c.muzzle.y, c.muzzle.z, _c.set(0xffc870), 0.5, 1.4, 0.16, 2.2);
        vfx.burst(c.muzzle.x, c.muzzle.y, c.muzzle.z, _c.set(0x9a9aa8), heavy ? 10 : 6, 1.6, 0.22, 0.9, 0.8, -0.5, 0.6);
      }
      return;
    }
    if (m.k === 'lantern') this.lanterns[m.i].swing = 1;
    if (vfx) vfx.burst(x, 0.9, z, _c.set(LANTERN), heavy ? 10 : 6, 3, 0.1, 0.4, 1.8, 2, 1);
  }

  propBreak(i: number, x: number, z: number): void {
    const m = this.propMap[i];
    if (!m) return;
    const vfx = this.vfx;
    if (m.k === 'lantern') {
      const L = this.lanterns[m.i];
      L.broken = true;
      L.flicker = 0.9;
      L.swing = 1;
      if (vfx) {
        L.glass.getWorldPosition(_v);
        vfx.burst(_v.x, _v.y, _v.z, _c.set(0xffe0b0), 16, 5, 0.06, 0.4, 2.4, 9, 1);
      }
    } else if (m.k === 'keg') {
      const K = this.kegs[m.i];
      K.broken = true;
      K.body.visible = false;
      if (vfx) {
        vfx.debrisBurst(x, 0.9, z, _c.set(0x7a4a26), 10);
        vfx.burst(x, 0.9, z, _c.set(0xc89a5a), 12, 4, 0.1, 0.45, 2, 6, 1);
      }
    } else if (vfx) vfx.burst(x, 1.0, z, _c.set(LANTERN), 10, 4, 0.08, 0.4, 2, 6, 1);
  }

  resetProps(): void {
    this.pieces.clear();
    for (const L of this.lanterns) {
      L.broken = false;
      L.flicker = 0;
      L.swing = 0;
      L.glass.visible = true;
      L.group.rotation.x = 0;
    }
    for (const K of this.kegs) {
      K.broken = false;
      K.body.visible = true;
    }
    for (const c of this.cannons) c.recoil = 0;
    this.helmSpin = 0;
    this.resetCovers();
  }

  // ---------------------------------------------------------------------- frame
  update(dt: number, ex: number, boost: number): void {
    this.time += dt;
    const t = this.time;
    const mo = this.motion;
    swingCones(this.cones, t, ex * 0.7, boost, mo * 0.6);
    // the painted waves rock row by row (slower and smaller with reduced motion)
    for (const w of this.waves) {
      const off = Math.sin(t * w.sp + w.ph) * w.amp * (0.25 + 0.75 * mo);
      if (w.axis === 'z') w.mesh.position.z = w.base + off * 1.6;
      else w.mesh.position.x = w.base + off * 1.6;
      w.mesh.position.y = GROUND_Y + Math.abs(off) * 0.25;
    }
    // the sails breathe, the flag waves (whole-mesh motion: a scale and a lean)
    for (const s of this.sails) s.mesh.scale.z = 1 + Math.sin(t * 0.9 + s.ph) * 0.12 * mo;
    if (this.flag) {
      this.flag.rotation.y = Math.sin(t * 2.4) * 0.22 * mo;
      this.flag.scale.x = 1 + Math.sin(t * 3.1) * 0.05 * mo;
    }
    // the sign, the stern glow and the lanterns breathe like flames
    this.sign.color.setScalar(1.15 + boost * 0.4 + Math.sin(t * 2.1) * 0.05);
    const flame = 1.6 + Math.sin(t * 7.3) * 0.08 * mo + Math.sin(t * 13.1) * 0.05 * mo + ex * 0.25;
    this.decorLamps.color.setHex(LANTERN).multiplyScalar(flame * (this.winterOn ? 1.15 : 1));
    this.sternGlow.opacity = 0.16 + Math.sin(t * 1.4) * 0.03 * mo + boost * 0.05;
    for (const L of this.lanterns) {
      L.swing = Math.max(0, L.swing - dt * 0.8);
      L.group.rotation.x = Math.sin(t * 5 + L.phase) * 0.25 * L.swing * mo + Math.sin(t * 0.9 + L.phase) * 0.03 * mo;
      if (!L.broken) {
        L.glow.color.setHex(LANTERN).multiplyScalar(1.7 + Math.sin(t * 8 + L.phase) * 0.12 * mo);
        continue;
      }
      L.flicker = Math.max(0, L.flicker - dt);
      const on = L.flicker > 0 && Math.sin(t * (mo > 0.5 ? 50 : 6)) > 0;
      L.glow.color.setHex(on ? LANTERN : 0x2a1a10).multiplyScalar(on ? 1.4 : 1);
    }
    // the helm's spin dies down
    if (this.helm) {
      this.helmSpin *= Math.exp(-dt * 1.2);
      this.helmAngle += this.helmSpin * dt;
      this.helm.rotation.z = this.helmAngle + Math.sin(t * 0.7) * 0.06 * mo;
    }
    for (const c of this.cannons) {
      c.recoil = Math.max(0, c.recoil - dt * 3);
      const k = Math.sin(c.recoil * Math.PI) * 0.12;
      c.barrel.position.set(c.muzzle.x - c.dir.x * (0.45 + k), c.muzzle.y - 0.06, c.muzzle.z - c.dir.z * (0.45 + k));
    }
    for (const p of this.pools) p.mat.color.setHex(this.winterOn ? p.winterCol : p.col).multiplyScalar(p.base * (1 + Math.sin(t * 0.8 + p.ph) * 0.25 * mo + boost * 0.4) * (this.winterOn ? 1.25 : 1));
    // winter: the garland bulbs twinkle a few at a time (none on the low preset or with reduced motion); the far end's
    // turned copy shows only on a turned camera
    if (this.winterOn) {
      if (this.winterNear) this.winterNear.visible = floorsFlipped();
      const far = this.farBulbs;
      if (!this.low && mo > 0.2)
        for (const inst of [this.bulbs, far]) {
          if (!inst) continue;
          const off = inst === far ? 0 : (far?.count ?? 0);
          for (let k = 0; k < 4; k++) {
            const i = Math.floor((t * 23 + k * 37 + off) % inst.count);
            const on = Math.sin(t * 2.7 + i * 1.3) > -0.2;
            inst.setColorAt(i, _c.copy(this.bulbBase[i + off]).multiplyScalar(on ? 1 : 0.35));
          }
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        }
    }
    this.updateCovers(dt, t);
    if (this.pieces.busy) this.pieces.update(this.debrisFrozen ? 0 : dt);
  }

  private updateCovers(dt: number, t: number): void {
    const step = this.debrisFrozen ? 0 : dt;
    for (const v of this.covers) {
      v.hitCd = Math.max(0, v.hitCd - dt);
      if (v.stage >= 3 || v.shake <= 0) continue;
      v.shake = Math.max(0, v.shake - step);
      const a = v.shake * 0.06 * (0.25 + 0.75 * this.motion);
      v.body.position.set(Math.sin(t * 71 + v.phase) * a, 0, Math.cos(t * 63 + v.phase) * a * 0.6);
      if (v.shake === 0) v.body.position.set(0, 0, 0);
    }
  }

  override dispose(): void {
    super.dispose();
    for (const g of this.extraGeos) g.dispose();
    for (const m of this.extraMats) {
      const mm = m as Material & { map?: { dispose(): void } | null; emissiveMap?: { dispose(): void } | null };
      if (mm.map && !this.sh.owned.has(mm.map as never)) mm.map.dispose();
      mm.emissiveMap?.dispose();
      dropMaterial(m);
    }
  }
}
