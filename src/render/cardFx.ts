import { Color, Vector3, type Texture } from 'three';
import { CARD_TUNING } from '../config/balance';
import { Rng } from '../core/math';
import type { Arena } from './Arena';
import type { CameraRig } from './CameraRig';
import type { Renderer } from './Renderer';
import { canvasTexture, makeCanvas, ringTexture } from './textures';
import type { VFX } from './VFX';

// Beta 2.9 — CARD EFFECTS & COMBAT REBALANCE: the one-shot beats of the ten reworked cards (the cast, the flight's
// accents, the impact, the ending), built from the shared pools of VFX.ts and fxKit.ts — nothing is created per effect,
// the few pictures of their own are drawn once and uploaded before the first fight (`textures()`). Pure visuals: every
// position, radius and moment comes from the simulation's events and CARD_TUNING; nothing here feeds back into the fight.
// LOW quality (vfx.detail 0) draws fewer particles of the same picture — never a different outcome.

const rng = new Rng(2909);
const _c = new Color();
const _c2 = new Color();
const _a = new Vector3();
const _b = new Vector3();
const _d = new Vector3();

/** The cards' colours (their art's palette). */
export const FX_COL = {
  tag: 0xffe27a,
  tagWarm: 0xfff0b0,
  split: 0x7cff6b,
  disc: 0x38e1ff,
  prop: 0xffb02a,
  push: 0xb18cff,
  net: 0x4dffd2,
  mine: 0xff4a6e,
  mineHot: 0xffb02a,
  barrier: 0x6ec8ff,
  cable: 0xe9ff70,
  magnet: 0x5aa8ff,
} as const;

const texCache = new Map<string, Texture>();
function tex(key: string, size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): Texture {
  let t = texCache.get(key);
  if (!t) {
    const { c, g } = makeCanvas(size, size);
    draw(g, size);
    t = canvasTexture(c);
    texCache.set(key, t);
  }
  return t;
}

/** PULSE PUSH: a crescent wave front, convex towards the top of the picture (laid on the floor, turned to the push). */
export function arcTexture(): Texture {
  return tex('fx29-arc', 256, (g) => {
    const cx = 128;
    const cy = 330;
    const r = 250;
    const fade = g.createLinearGradient(16, 0, 240, 0);
    fade.addColorStop(0, 'rgba(255,255,255,0)');
    fade.addColorStop(0.3, 'rgba(255,255,255,1)');
    fade.addColorStop(0.7, 'rgba(255,255,255,1)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = fade;
    g.lineCap = 'round';
    const a0 = -Math.PI / 2 - 0.5;
    const a1 = -Math.PI / 2 + 0.5;
    for (const [dr, w, al] of [
      [0, 46, 0.22],
      [0, 22, 0.55],
      [0, 9, 1],
      [-34, 6, 0.45],
      [-62, 4, 0.22],
    ] as [number, number, number][]) {
      g.globalAlpha = al;
      g.lineWidth = w;
      g.beginPath();
      g.arc(cx, cy, r + dr, a0, a1);
      g.stroke();
    }
    g.globalAlpha = 1;
  });
}

/** STAGE BARRIER: a hexagon ripple where a shot struck the screen. */
export function hexTexture(): Texture {
  return tex('fx29-hex', 128, (g, s) => {
    const c = s / 2;
    g.translate(c, c);
    g.strokeStyle = '#ffffff';
    g.lineJoin = 'round';
    for (const [r, w, a] of [
      [54, 6, 1],
      [36, 3, 0.6],
      [18, 2, 0.35],
    ] as [number, number, number][]) {
      g.globalAlpha = a;
      g.lineWidth = w;
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const ang = (Math.PI / 3) * i + Math.PI / 6;
        if (i === 0) g.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
        else g.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  });
}

/** Everything drawn here that the warm-up must upload before the first fight (the decals take it at spawn). */
export function cardFxTextures(): Texture[] {
  return [arcTexture(), hexTexture(), ringTexture()];
}

/** Beta 2.9: the ten reworked cards' one-shot effects. */
export class CardFx {
  constructor(
    private vfx: VFX,
    private cam: CameraRig,
    private r: Renderer,
    private arena: Arena,
  ) {
    for (const t of cardFxTextures()) {
      try {
        r.renderer.initTexture(t);
      } catch {
        /* uploaded on first use instead */
      }
    }
  }

  private get lo(): boolean {
    return this.vfx.detail === 0;
  }

  // ------------------------------------------------------------------ SPOTLIGHT TAG
  /**
   * The rig's spotlight swings onto the target from above (it finds them; a miss swings past), a flare at the lamp and a
   * gold ring at the feet; then the tag's own lamp (CardVisuals) stays on them.
   */
  tag(hand: Vector3, tx: number, tz: number, hit: boolean): void {
    const v = this.vfx;
    const warm = _c.set(FX_COL.tagWarm);
    _a.set(tx + 1.6, 7.2, tz - 2.2);
    _b.set(tx + 2.4, 0, tz + 0.8);
    _d.set(hit ? tx : tx + 1.4, 0, hit ? tz : tz + 0.6);
    v.kit.beams.spawn(_a, _b, _d, FX_COL.tagWarm, 1.5, 1.05, hit ? 0.55 : 0.4, 0.2);
    _b.set(tx, 2.5, tz);
    v.bolt(hand, _b, warm, 0.06, 0.22, 0.03, 2.4);
    if (hit) {
      v.flash(tx, 3.5, tz, _c.set(0xffffff), 0.5, 2.4, 0.22, 2.6);
      v.ring(tx, tz, _c.set(FX_COL.tag), 2.6, 1.5, 0.35, 2.6);
      if (!this.lo) {
        for (let i = 0; i < 8; i++) {
          v.kit.stars.spawn({ x: tx + rng.range(-0.5, 0.5), y: rng.range(2.4, 3.4), z: tz + rng.range(-0.5, 0.5), vy: rng.range(-1.6, -0.6), drag: 1, life: rng.range(0.5, 0.8), w: 0.18, w1: 0.05, rot: rng.range(0, 6), spin: 4, color: FX_COL.tag, intensity: 2.2, delay: rng.range(0, 0.15) });
        }
      }
      this.arena.hype(0.25);
    } else v.burst(_d.x, 0.4, _d.z, warm, 6, 2, 0.1, 0.3, 2);
  }

  /** The tag was cashed in by a hit: a gold «on air» blow — rays, a white-gold flash, a ring, a spray of glitter. */
  tagHit(x: number, z: number): void {
    const v = this.vfx;
    const gold = _c.set(FX_COL.tag);
    v.rays(x, 1.5, z, gold, 1, 4.2, 0.45, 2.4);
    v.flash(x, 1.6, z, _c2.set(0xfff6d8), 0.9, 3.2, 0.2, 2.8);
    v.ring(x, z, gold, 0.6, 4.2, 0.4, 2.6);
    const n = this.lo ? 6 : 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      v.kit.stars.spawn({ x, y: 1.5, z, vx: Math.cos(a) * rng.range(2.5, 4.5), vy: rng.range(1.5, 3.5), vz: Math.sin(a) * rng.range(2.5, 4.5), grav: 7, drag: 2, life: rng.range(0.4, 0.65), w: 0.22, w1: 0.05, rot: rng.range(0, 6), spin: 6, color: FX_COL.tag, intensity: 2.6 });
    }
    this.cam.kick(0.2);
    this.arena.hype(0.7);
  }

  // ------------------------------------------------------------------ SPLIT SHOT
  /** Three bolts leave at once: a green fan flash and a spray along the three lines. */
  splitMuzzle(p: Vector3, dx: number, dz: number): void {
    const v = this.vfx;
    const green = _c.set(FX_COL.split);
    const fan = CARD_TUNING.split_shot.fan;
    const yaw = Math.atan2(dx, dz);
    v.flash(p.x, p.y, p.z, _c2.set(0xeaffd8), 0.5, 1.9, 0.14, 2.8);
    for (const k of [-1, 0, 1]) {
      const y = yaw + (k * fan) / 2;
      const sx = Math.sin(y);
      const sz = Math.cos(y);
      const n = this.lo ? 3 : 6;
      for (let i = 0; i < n; i++) {
        const sp = rng.range(4, 11);
        v.sparks.spawn(p.x, p.y, p.z, sx * sp + rng.range(-0.6, 0.6), rng.range(-0.3, 0.8), sz * sp + rng.range(-0.6, 0.6), rng.range(0.12, 0.22), 0.16, 0.03, green, 2.6, 5, 0);
      }
    }
  }

  /** A SPLIT SHOT bolt struck: a sharp green shard burst on the body. */
  splitHit(x: number, y: number, z: number, dx: number, dz: number): void {
    const v = this.vfx;
    const green = _c.set(FX_COL.split);
    v.cone(x - dx * 0.2, y, z - dz * 0.2, -dx, -dz, green, this.lo ? 5 : 10, 6, 0.9, 0.12, 2.6);
    v.ring(x, z, green, 0.3, 1.4, 0.2, 2.2);
  }

  // ------------------------------------------------------------------ REBOUND DISC
  /** The disc turns at the end of its reach / comes back to the hand. */
  disc(what: 'turn' | 'catch', x: number, z: number): void {
    const v = this.vfx;
    const cyan = _c.set(FX_COL.disc);
    if (what === 'turn') {
      v.flash(x, 1.2, z, _c2.set(0xd8fbff), 0.4, 1.8, 0.14, 2.6);
      v.ring(x, z, cyan, 0.3, 2.0, 0.28, 2.4);
      v.burst(x, 1.2, z, cyan, this.lo ? 6 : 12, 5, 0.1, 0.3, 2.4);
    } else {
      v.flash(x, 1.2, z, cyan, 0.4, 1.4, 0.16, 2.2);
      v.ring(x, z, cyan, 1.6, 0.6, 0.22, 2);
    }
  }

  /** The disc cut through: a cyan slash of sparks across the hit direction. */
  discHit(x: number, y: number, z: number, dx: number, dz: number): void {
    const v = this.vfx;
    const cyan = _c.set(FX_COL.disc);
    const n = this.lo ? 6 : 12;
    for (let i = 0; i < n; i++) {
      const s = rng.range(-1, 1);
      const sp = rng.range(3, 7);
      v.sparks.spawn(x, y + rng.range(-0.2, 0.2), z, -dz * s * sp + dx * 2, rng.range(-0.5, 1.2), dx * s * sp + dz * 2, rng.range(0.15, 0.3), 0.14, 0.03, cyan, 2.6, 4, 0);
    }
  }

  // ------------------------------------------------------------------ PULSE PUSH
  /**
   * A crescent wave runs along the floor to the end of its reach (three fronts, one after another), a ripple at the
   * caster, a spray along the push; a hit: an impact flash on the target, dust thrown along the slide, the stagger's
   * violet sparks over the head.
   */
  push(x: number, z: number, dx: number, dz: number, range: number, hit: boolean, tx: number, tz: number): void {
    const v = this.vfx;
    const col = _c.set(FX_COL.push);
    const rot = Math.atan2(-dx, -dz);
    const arc = arcTexture();
    // the front runs out to the end of the reach in ~0.13 s (the simulation shoves at once), a second one trails it
    const run = 0.13;
    const sp = (range - 0.5) / run;
    v.kit.decals.spawn(arc, x + dx * 0.5, 0.09, z + dz * 0.5, null, FX_COL.push, 3.2, 1.6, 3.4, run + 0.12, { fadeIn: 0.08, rot, vx: dx * sp, vz: dz * sp });
    v.kit.decals.spawn(arc, x + dx * 0.4, 0.092, z + dz * 0.4, null, 0xe4d6ff, 1.8, 1.2, 2.6, run + 0.08, { delay: 0.04, fadeIn: 0.1, rot, vx: dx * sp * 0.8, vz: dz * sp * 0.8 });
    v.ring(x, z, col, 0.6, 2.6, 0.25, 2.2);
    v.cone(x + dx * 0.6, 1.0, z + dz * 0.6, dx, dz, col, this.lo ? 12 : 22, 9, 0.55, 0.15, 2.4);
    if (hit) {
      v.flash(tx, 1.2, tz, _c2.set(0xe4d6ff), 0.6, 2.4, 0.18, 2.6);
      v.ring(tx, tz, col, 0.5, 2.2, 0.25, 2.4);
      v.dust(tx, tz, this.lo ? 6 : 12, -dx, -dz);
      if (!this.lo) {
        for (let i = 0; i < 6; i++) {
          v.kit.stars.spawn({ x: tx, y: 2.2, z: tz, vx: rng.range(-1, 1), vy: rng.range(0.3, 1), vz: rng.range(-1, 1), drag: 2, life: rng.range(0.4, 0.6), w: 0.16, w1: 0.05, rot: rng.range(0, 6), spin: 9, color: 0xd6b8ff, intensity: 2.2 });
        }
      }
      this.cam.addTrauma(0.18);
      this.cam.kick(0.15);
    }
  }

  // ------------------------------------------------------------------ MAGNET PULL
  /**
   * Magnetic arcs from the hand to the target, a field ring closing in to the caster (the reach, shrinking), sparks
   * streaming from the target to the caster; a hit: the target's ring snaps shut, a flash, a jolt.
   */
  magnet(hand: Vector3, x: number, z: number, tx: number, tz: number, range: number, hit: boolean): void {
    const v = this.vfx;
    const blue = _c.set(FX_COL.magnet);
    _b.set(tx, 1.1, tz);
    v.bolt(hand, _b, blue, 0.1, 0.32, 0.18, 2.8);
    if (!this.lo) v.bolt(hand, _b, _c2.set(0xd8ecff), 0.05, 0.26, 0.4, 2.4);
    v.ring(x, z, blue, range * 2.33, 1.4, 0.4, 2.2);
    const dx = x - tx;
    const dz = z - tz;
    const d = Math.hypot(dx, dz) || 1;
    const n = this.lo ? 8 : 16;
    for (let i = 0; i < n; i++) {
      const k = rng.range(0, 0.85);
      const sp = rng.range(6, 11);
      v.sparks.spawn(tx + dx * k + rng.range(-0.25, 0.25), rng.range(0.6, 1.6), tz + dz * k + rng.range(-0.25, 0.25), (dx / d) * sp, rng.range(-0.2, 0.2), (dz / d) * sp, rng.range(0.15, 0.3), 0.14, 0.04, i % 3 ? blue : _c2.set(0xffffff), 2.4, 2, 0);
    }
    if (hit) {
      v.ring(tx, tz, _c2.set(0xbfe0ff), 2.8, 0.8, 0.3, 2.6);
      v.flash(tx, 1.2, tz, blue, 0.6, 2.2, 0.2, 2.4);
      this.cam.addTrauma(0.16);
    }
  }

  // ------------------------------------------------------------------ GRAVITY NET
  /** The net lands: a flash at its heart, a ring out to its edge, sparks running out along its six spokes. */
  netLand(x: number, z: number): void {
    const v = this.vfx;
    const col = _c.set(FX_COL.net);
    const r = CARD_TUNING.gravity_net.radius;
    v.flash(x, 0.4, z, _c2.set(0xd8fff4), 0.6, 2.4, 0.18, 2.4);
    v.ring(x, z, col, 0.5, r * 2.33, 0.35, 2.6);
    const per = this.lo ? 2 : 4;
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      for (let j = 0; j < per; j++) {
        const sp = r * rng.range(2.6, 3.4);
        v.sparks.spawn(x, 0.12, z, Math.cos(a) * sp, rng.range(0.2, 0.6), Math.sin(a) * sp, 0.32, 0.16, 0.05, col, 2.4, 3, 0);
      }
    }
  }

  // ------------------------------------------------------------------ PRESSURE MINE
  mineLand(x: number, z: number): void {
    this.vfx.dust(x, z, this.lo ? 3 : 5);
    this.vfx.ring(x, z, _c.set(FX_COL.mineHot), 0.3, 1.2, 0.25, 2);
  }

  /** Armed: a ping that runs out to the trigger radius (the simulation's) and a blink. */
  mineArm(x: number, z: number): void {
    const v = this.vfx;
    const col = _c.set(FX_COL.mine);
    v.ring(x, z, col, 0.3, CARD_TUNING.pressure_mine.trigger * 2.33, 0.35, 2.4);
    v.flash(x, 0.3, z, col, 0.3, 1.2, 0.15, 2.4);
  }

  /**
   * The blast: a white core, a pink-orange fireball that rises and spreads, the shockwave to the trigger radius and
   * past it, electric arcs (the mine shocks), sparks, debris, a crater, a jolt.
   */
  mineBlast(x: number, z: number): void {
    const v = this.vfx;
    const pink = _c.set(FX_COL.mine);
    const R = CARD_TUNING.pressure_mine.trigger;
    v.flash(x, 0.5, z, _c2.set(0xffffff), 0.9, 3.0, 0.15, 2.6);
    v.glow(x, 0.6, z, _c2.set(0xff7a4a), 1.2, 2.8, 0.3, 1.4);
    v.ring(x, z, pink, 0.6, R * 2.33, 0.25, 3);
    v.ring(x, z, _c2.set(FX_COL.mineHot), R * 1.4, R * 3.0, 0.4, 1.5);
    const nf = this.lo ? 6 : 12;
    for (let i = 0; i < nf; i++) {
      const a = rng.range(0, Math.PI * 2);
      const sp = rng.range(1, 3);
      v.soft.spawn(x + Math.cos(a) * 0.3, 0.4, z + Math.sin(a) * 0.3, Math.cos(a) * sp, rng.range(1.5, 3.5), Math.sin(a) * sp, rng.range(0.45, 0.7), 0.6, 1.5, _c2.set(i % 2 ? 0xff8a5a : 0xffc070), 1.2, 3, -1);
    }
    v.burst(x, 0.4, z, pink, this.lo ? 14 : 30, 9, 0.16, 0.5, 2.6, 8, 3);
    if (!this.lo) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + rng.range(-0.3, 0.3);
        _a.set(x, 0.5, z);
        _b.set(x + Math.cos(a) * R * 1.1, rng.range(0.1, 0.9), z + Math.sin(a) * R * 1.1);
        v.bolt(_a, _b, _c2.set(0xffd0e0), 0.07, 0.18, 0.3, 3);
      }
    }
    v.debrisBurst(x, 0.4, z, _c2.set(0x3a2b48), this.lo ? 4 : 8, 0.9);
    v.scorch(x, z, 1.7, 3);
    this.cam.addTrauma(0.32);
    this.cam.kick(0.2);
    this.r.pulseFlash(FX_COL.mine, 0.4);
    this.arena.hype(0.6);
  }

  // ------------------------------------------------------------------ STAGE BARRIER
  /** The screen rises out of the floor: a line of light along its base, sparks up its face. */
  barrierSpawn(x: number, z: number): void {
    const v = this.vfx;
    const col = _c.set(FX_COL.barrier);
    v.ring(x, z, col, 0.4, 3.2, 0.3, 2.2);
    v.burst(x, 0.15, z, col, this.lo ? 10 : 20, 4, 0.12, 0.4, 2.4, -2, 3.5);
  }

  /** A shot struck the screen: a hexagon ripple on its face where it struck (turned to the screen), sparks. */
  barrierHit(x: number, y: number, z: number, yaw: number): void {
    const v = this.vfx;
    const col = _c.set(FX_COL.barrier);
    v.kit.decals.spawn(hexTexture(), x, y, z, yaw, FX_COL.barrier, 2.4, 0.3, 1.1, 0.26, { fadeIn: 0.05 });
    v.burst(x, y, z, col, this.lo ? 4 : 9, 4, 0.1, 0.25, 2.4);
  }

  /** The screen shatters: a flash, shards of light and glass, a ring, a jolt. */
  barrierBreak(x: number, z: number): void {
    const v = this.vfx;
    const col = _c.set(FX_COL.barrier);
    v.flash(x, 1.0, z, _c2.set(0xe0f4ff), 0.8, 3, 0.18, 2.6);
    v.burst(x, 1, z, col, this.lo ? 18 : 36, 8, 0.16, 0.5, 2.6, 6);
    v.debrisBurst(x, 0.9, z, col, this.lo ? 6 : 10);
    v.ring(x, z, col, 0.5, 3.4, 0.3, 2.4);
    if (!this.lo) {
      for (let i = 0; i < 10; i++) {
        v.kit.stars.spawn({ x: x + rng.range(-0.8, 0.8), y: rng.range(0.4, 1.6), z: z + rng.range(-0.8, 0.8), vx: rng.range(-2, 2), vy: rng.range(1, 3), vz: rng.range(-2, 2), grav: 8, drag: 1, life: rng.range(0.4, 0.7), w: 0.16, w1: 0.04, rot: rng.range(0, 6), spin: 8, color: 0xcfeeff, intensity: 2.2 });
      }
    }
    this.cam.addTrauma(0.22);
  }

  /** The screen's time ran out: it folds down with a soft spray. */
  barrierEnd(x: number, z: number): void {
    this.vfx.burst(x, 0.3, z, _c.set(FX_COL.barrier), this.lo ? 4 : 8, 2, 0.1, 0.35, 1.8, -1, 1);
  }

  // ------------------------------------------------------------------ CABLE SNARE
  /** The clamp bites: the anchor slams into the floor, a ring to the leash's reach, a crackle up the cable. */
  tether(ax: number, az: number, radius: number, waist: Vector3): void {
    const v = this.vfx;
    const col = _c.set(FX_COL.cable);
    v.flash(ax, 0.5, az, _c2.set(0xfaffd8), 0.6, 2.4, 0.2, 2.6);
    v.ring(ax, az, col, 0.4, radius * 2.33, 0.35, 2.4);
    v.dust(ax, az, this.lo ? 4 : 8);
    _a.set(ax, 0.3, az);
    v.bolt(_a, waist, col, 0.08, 0.22, 0.25, 3);
    v.burst(waist.x, waist.y, waist.z, col, this.lo ? 6 : 12, 4, 0.1, 0.3, 2.4);
    this.cam.addTrauma(0.12);
  }

  /** Snapped by a move: the cable whips loose — a burst at the waist, a flash at the anchor. Ran out: a soft spray. */
  tetherEnd(x: number, z: number, ax: number, az: number, broke: boolean): void {
    const v = this.vfx;
    const col = _c.set(FX_COL.cable);
    if (broke) {
      v.burst(x, 0.9, z, col, this.lo ? 8 : 18, 6, 0.12, 0.35, 2.4);
      v.flash(ax, 0.4, az, col, 0.4, 1.6, 0.16, 2.4);
      v.ring(x, z, _c2.set(0xffffff), 0.5, 2.4, 0.25, 2.2);
    } else v.burst(ax, 0.3, az, col, this.lo ? 4 : 8, 2, 0.1, 0.3, 1.8, 0, 1);
  }

  // ------------------------------------------------------------------ PROP DROP
  /**
   * The piece lands: a white-hot flash on the floor, a hard ring to the core's edge and the shockwave running exactly to
   * the edge of the graze zone (the same radii the simulation uses), a skirt of dust thrown along the floor, debris,
   * sparks, a crater, a heavy jolt of the camera.
   */
  propImpact(x: number, z: number): void {
    const v = this.vfx;
    const T = CARD_TUNING.prop_drop;
    const core = T.radius;
    const outer = T.radius + T.wave;
    v.flash(x, 0.35, z, _c.set(0xfff2d6), 1.1, 4.0, 0.18, 2.6);
    v.glow(x, 0.2, z, _c.set(0xff8a2a), core * 2.2, core * 3, 0.3, 1.7);
    v.ring(x, z, _c.set(0xffe08a), core * 0.9, core * 2.33, 0.2, 3.2);
    v.ring(x, z, _c.set(0xff7a2a), core * 1.6, outer * 2.33, 0.38, 2.6);
    const n = this.vfx.detail === 0 ? 8 : this.vfx.detail === 1 ? 12 : 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng.range(-0.15, 0.15);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const sp = rng.range(3.5, 6.5);
      v.soft.spawn(x + ca * core * 0.6, 0.15, z + sa * core * 0.6, ca * sp, rng.range(0.2, 0.9), sa * sp, rng.range(0.5, 0.8), 0.35, 1.2, _c.set(0x8a8fb4), 1, 3.2, 0);
    }
    v.burst(x, 0.3, z, _c.set(0xffc060), this.lo ? 10 : 22, 7, 0.14, 0.45, 2.6, 9, 3.5);
    v.debrisBurst(x, 0.5, z, _c.set(0xffcf3f), this.lo ? 6 : 12, 1.1);
    v.scorch(x, z, core * 1.7, 3.2);
    if (!this.lo) {
      for (let i = 0; i < 6; i++) {
        const a = rng.range(0, Math.PI * 2);
        v.kit.stars.spawn({ x, y: 0.6, z, vx: Math.cos(a) * rng.range(2, 4), vy: rng.range(2.5, 4.5), vz: Math.sin(a) * rng.range(2, 4), grav: 9, drag: 1.5, life: rng.range(0.45, 0.7), w: 0.24, w1: 0.06, rot: rng.range(0, 6), spin: 7, color: 0xffd36a, intensity: 2.4 });
      }
    }
    this.cam.addTrauma(0.42);
    this.cam.kick(0.45);
    this.r.pulseFlash(FX_COL.prop, 0.45);
    this.arena.hype(0.6);
  }
}
