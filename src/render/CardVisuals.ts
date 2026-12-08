import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  OctahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  PlaneGeometry,
  Shape,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Texture,
} from 'three';
import { CARD_TUNING } from '../config/balance';
import { TAKE_CARDS } from '../config/cards';
import { lineReach } from '../combat/CombatSystem';
import type { FighterSim } from '../combat/FighterSim';
import type { Match } from '../combat/Match';
import type { StageKind, StageObject } from '../combat/types';
import { clamp01, lerp } from '../core/math';
import { THROW_RELEASE } from './FighterAnimator';
import { toonRamp } from './materials';
import type { VFX } from './VFX';
import { canvasTexture, glowTexture, makeCanvas, ringTexture, shadowTexture, streakTexture } from './textures';

// Alpha 1.6 — CARD REVOLUTION: the 3D side of the new cards. Every set piece is drawn
// straight from the simulation state (Match.objects, fighter timers) each frame, from a
// small pool of reusable meshes: nothing is created per frame, nothing outlives the
// fight (an object that leaves the simulation fades out in ~0.3 s, `reset()` hides the rest).

const COL = {
  echo: 0xc08cff,
  net: 0x4dffd2,
  mine: 0xff4a6e,
  mineArm: 0xffb02a,
  barrier: 0x6ec8ff,
  warn: 0xffb02a,
  warnHot: 0xff3a2a,
  cam: 0xff3a4a,
  freeze: 0xa6f0ff,
  tag: 0xfff0b0,
  cable: 0xe9ff70,
  frame: 0xc6ff4d,
};

const texCache = new Map<string, Texture>();
function tex(key: string, size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, h = size): Texture {
  let t = texCache.get(key);
  if (!t) {
    const { c, g } = makeCanvas(size, h);
    draw(g, size);
    t = canvasTexture(c);
    texCache.set(key, t);
  }
  return t;
}

/** GRAVITY NET: a glowing geometric floor net (rim, rings, spokes, nodes). */
const netTexture = () =>
  tex('card-net', 256, (g, s) => {
    const c = s / 2;
    g.translate(c, c);
    const grd = g.createRadialGradient(0, 0, 10, 0, 0, c);
    grd.addColorStop(0, 'rgba(255,255,255,0.18)');
    grd.addColorStop(0.85, 'rgba(255,255,255,0.08)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, c, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(0, 0, c - 6, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 2.5;
    for (const r of [0.28, 0.52, 0.76]) {
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (Math.PI / 3) * i;
        const x = Math.cos(a) * r * c;
        const y = Math.sin(a) * r * c;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI / 6) * i;
      g.beginPath();
      g.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
      g.lineTo(Math.cos(a) * (c - 8), Math.sin(a) * (c - 8));
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,1)';
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      g.beginPath();
      g.arc(Math.cos(a) * 0.76 * c, Math.sin(a) * 0.76 * c, 5, 0, Math.PI * 2);
      g.fill();
    }
  });

/**
 * Beta 2.9 PROP DROP — the core of the drop zone (where the full blow lands): a faint fill that brightens towards the
 * edge, a rim of slanted hazard-tape blocks between two thin rims, an open crosshair over the spot.
 */
const warnTexture = () =>
  tex('card-warn-29', 256, (g, s) => {
    const c = s / 2;
    const P2 = Math.PI * 2;
    g.translate(c, c);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, c - 6);
    grd.addColorStop(0, 'rgba(255,255,255,0.08)');
    grd.addColorStop(0.75, 'rgba(255,255,255,0.14)');
    grd.addColorStop(1, 'rgba(255,255,255,0.32)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, c - 6, 0, P2);
    g.fill();
    const r0 = c - 30;
    const r1 = c - 9;
    g.fillStyle = 'rgba(255,255,255,0.95)';
    for (let i = 0; i < 20; i++) {
      const a0 = (i / 20) * P2;
      const a1 = a0 + P2 / 40;
      const sk = 0.08;
      g.beginPath();
      g.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
      g.lineTo(Math.cos(a0 + sk) * r1, Math.sin(a0 + sk) * r1);
      g.lineTo(Math.cos(a1 + sk) * r1, Math.sin(a1 + sk) * r1);
      g.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 4;
    for (const r of [r1 + 3, r0 - 3]) {
      g.beginPath();
      g.arc(0, 0, r, 0, P2);
      g.stroke();
    }
    g.lineWidth = 5;
    g.beginPath();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      g.moveTo(dx * c * 0.16, dy * c * 0.16);
      g.lineTo(dx * c * 0.5, dy * c * 0.5);
    }
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, c * 0.08, 0, P2);
    g.stroke();
  });

/**
 * Beta 2.9 PROP DROP — the shockwave zone around the core (a graze: part of the damage, a short shove): a soft band from
 * the core's edge out, a dashed outer edge and six chevrons pointing out. Its inner edge is drawn where the core ends
 * (CARD_TUNING.prop_drop radius : radius + wave), so the two pieces meet exactly.
 */
const shockTexture = () =>
  tex('card-shock-29', 256, (g, s) => {
    const c = s / 2;
    const P2 = Math.PI * 2;
    const T = CARD_TUNING.prop_drop;
    const R = c - 5;
    const k = T.radius / (T.radius + T.wave);
    g.translate(c, c);
    const grd = g.createRadialGradient(0, 0, R * k, 0, 0, R);
    grd.addColorStop(0, 'rgba(255,255,255,0.02)');
    grd.addColorStop(0.2, 'rgba(255,255,255,0.09)');
    grd.addColorStop(1, 'rgba(255,255,255,0.2)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, R, 0, P2);
    g.arc(0, 0, R * k, 0, P2, true);
    g.fill('evenodd');
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 6;
    g.setLineDash([15, 10]);
    g.beginPath();
    g.arc(0, 0, R - 2, 0, P2);
    g.stroke();
    g.setLineDash([]);
    g.lineWidth = 5;
    g.lineJoin = 'round';
    const mid = R * (k + (1 - k) * 0.55);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * P2 + Math.PI / 6;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const w = 0.16;
      g.beginPath();
      g.moveTo(Math.cos(a - w) * (mid - 8), Math.sin(a - w) * (mid - 8));
      g.lineTo(ca * (mid + 8), sa * (mid + 8));
      g.lineTo(Math.cos(a + w) * (mid - 8), Math.sin(a + w) * (mid - 8));
      g.stroke();
    }
  });

/** Beta 2.9 PROP DROP — the countdown: a filled disc with a bright rim that grows to the core's edge as the drop nears. */
const fillTexture = () =>
  tex('card-fill-29', 128, (g, s) => {
    const c = s / 2;
    g.translate(c, c);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, c - 3);
    grd.addColorStop(0, 'rgba(255,255,255,0.22)');
    grd.addColorStop(0.8, 'rgba(255,255,255,0.4)');
    grd.addColorStop(1, 'rgba(255,255,255,0.75)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, c - 3, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(0, 0, c - 5, 0, Math.PI * 2);
    g.stroke();
  });

/** STAGE BARRIER screen: scanlines, a bright frame and a lit top edge. */
const barrierTexture = () =>
  tex(
    'card-barrier',
    128,
    (g) => {
      const w = 128;
      const h = 96;
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(255,255,255,0.75)');
      grd.addColorStop(0.15, 'rgba(255,255,255,0.22)');
      grd.addColorStop(1, 'rgba(255,255,255,0.45)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      for (let y = 4; y < h; y += 6) g.fillRect(0, y, w, 1.5);
      g.strokeStyle = 'rgba(255,255,255,1)';
      g.lineWidth = 4;
      g.strokeRect(2, 2, w - 4, h - 4);
      g.lineWidth = 2;
      g.strokeStyle = 'rgba(255,255,255,0.5)';
      for (let x = -h; x < w; x += 22) {
        g.beginPath();
        g.moveTo(x, h);
        g.lineTo(x + h * 0.6, 0);
        g.stroke();
      }
    },
    96,
  );

/**
 * Alpha 1.6.1 FREEZE FRAME — the outer time-distortion ring: twelve clock segments in PRIME TIME
 * teal and violet, minute ticks and a ring of timecode digits. Coloured in the texture itself
 * (drawn on the floor only — never a dome).
 */
const timecodeTexture = () =>
  tex('card-timecode', 512, (g, s) => {
    const c = s / 2;
    g.translate(c, c);
    const R = c - 6;
    for (let i = 0; i < 12; i++) {
      const a0 = (Math.PI / 6) * i + 0.05;
      const a1 = (Math.PI / 6) * (i + 1) - 0.05;
      g.strokeStyle = i % 2 ? 'rgba(186,120,255,0.95)' : 'rgba(60,240,230,0.95)';
      g.lineWidth = 14;
      g.beginPath();
      g.arc(0, 0, R - 8, a0, a1);
      g.stroke();
    }
    g.strokeStyle = 'rgba(200,250,255,0.7)';
    for (let i = 0; i < 60; i++) {
      const a = (Math.PI / 30) * i;
      const r0 = i % 5 === 0 ? R - 46 : R - 34;
      g.lineWidth = i % 5 === 0 ? 4 : 2;
      g.beginPath();
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.lineTo(Math.cos(a) * (R - 22), Math.sin(a) * (R - 22));
      g.stroke();
    }
    g.fillStyle = 'rgba(230,220,255,0.95)';
    g.font = 'bold 22px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      g.save();
      g.rotate(a + Math.PI / 2);
      g.fillText(`00:0${i}:${String((i * 7) % 60).padStart(2, '0')}`, 0, -(R - 70));
      g.restore();
    }
    // faint broadcast scanlines across the field
    g.fillStyle = 'rgba(120,200,255,0.06)';
    for (let y = -c; y < c; y += 6) g.fillRect(-c, y, s, 2);
  });

/** FREEZE FRAME — the inner counter-rotating ring: timecode dashes and frame brackets. */
const timecodeInnerTexture = () =>
  tex('card-timecode-in', 256, (g, s) => {
    const c = s / 2;
    g.translate(c, c);
    g.strokeStyle = 'rgba(186,120,255,0.9)';
    g.lineWidth = 6;
    g.setLineDash([18, 12]);
    g.beginPath();
    g.arc(0, 0, c - 10, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    g.strokeStyle = 'rgba(60,240,230,0.85)';
    g.lineWidth = 5;
    const q = c * 0.55;
    const l = c * 0.18;
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      g.beginPath();
      g.moveTo(sx * q, sy * (q - l));
      g.lineTo(sx * q, sy * q);
      g.lineTo(sx * (q - l), sy * q);
      g.stroke();
    }
  });

/** SECOND TAKE — the replay frame on the floor under the echo: REC brackets and a rewind glyph. */
const replayTexture = () =>
  tex('card-replay', 256, (g, s) => {
    const c = s / 2;
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 10;
    const a = 14;
    const b = s - 14;
    const l = 52;
    g.beginPath();
    g.moveTo(a, a + l);
    g.lineTo(a, a);
    g.lineTo(a + l, a);
    g.moveTo(b - l, a);
    g.lineTo(b, a);
    g.lineTo(b, a + l);
    g.moveTo(b, b - l);
    g.lineTo(b, b);
    g.lineTo(b - l, b);
    g.moveTo(a + l, b);
    g.lineTo(a, b);
    g.lineTo(a, b - l);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    for (const ox of [-26, 14]) {
      g.beginPath();
      g.moveTo(c + ox + 22, c - 26);
      g.lineTo(c + ox - 14, c);
      g.lineTo(c + ox + 22, c + 26);
      g.closePath();
      g.fill();
    }
    g.fillStyle = 'rgba(255,80,110,1)';
    g.beginPath();
    g.arc(a + 40, a + 40, 10, 0, Math.PI * 2);
    g.fill();
  });

/** FRAME CATCH: camera viewfinder corners around a faint field. */
const frameTexture = () =>
  tex('card-frame', 128, (g, s) => {
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(8, 8, s - 16, s - 16);
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 9;
    const l = 34;
    const a = 7;
    const b = s - 7;
    g.beginPath();
    g.moveTo(a, a + l);
    g.lineTo(a, a);
    g.lineTo(a + l, a);
    g.moveTo(b - l, a);
    g.lineTo(b, a);
    g.lineTo(b, a + l);
    g.moveTo(b, b - l);
    g.lineTo(b, b);
    g.lineTo(b - l, b);
    g.moveTo(a + l, b);
    g.lineTo(a, b);
    g.lineTo(a, b - l);
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.moveTo(s / 2 - 10, s / 2);
    g.lineTo(s / 2 + 10, s / 2);
    g.moveTo(s / 2, s / 2 - 10);
    g.lineTo(s / 2, s / 2 + 10);
    g.stroke();
  });

/** The foam prop crate of PROP DROP: show colours, hazard stripes, a star. */
const crateTexture = () =>
  tex('card-crate', 128, (g, s) => {
    g.fillStyle = '#ffcf3f';
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#1c1c2e';
    for (let i = -s; i < s * 2; i += 24) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 12, 0);
      g.lineTo(i - s + 12, s);
      g.lineTo(i - s, s);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#ff3a6a';
    g.fillRect(16, 16, s - 32, s - 32);
    g.fillStyle = '#fff6d0';
    g.beginPath();
    const c = s / 2;
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 13 : 30;
      const a = -Math.PI / 2 + (Math.PI / 5) * i;
      if (i === 0) g.moveTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
      else g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  });

/** Beta 2.9 GRAVITY NET — the pull at its heart: four spiral arms winding in, a soft core. */
const vortexTexture = () =>
  tex('card-vortex-29', 256, (g, s) => {
    const c = s / 2;
    g.translate(c, c);
    g.lineCap = 'round';
    for (let arm = 0; arm < 4; arm++) {
      const a0 = (Math.PI / 2) * arm;
      for (let i = 0; i < 40; i++) {
        const k0 = i / 40;
        const k1 = (i + 1) / 40;
        const r0 = 10 + k0 * (c - 14);
        const r1 = 10 + k1 * (c - 14);
        g.strokeStyle = `rgba(255,255,255,${(0.9 * (1 - k0 * 0.85)).toFixed(3)})`;
        g.lineWidth = 7 * (1 - k0 * 0.7);
        g.beginPath();
        g.moveTo(Math.cos(a0 + k0 * 3.2) * r0, Math.sin(a0 + k0 * 3.2) * r0);
        g.lineTo(Math.cos(a0 + k1 * 3.2) * r1, Math.sin(a0 + k1 * 3.2) * r1);
        g.stroke();
      }
    }
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, 34);
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, 34, 0, Math.PI * 2);
    g.fill();
  });

/** Beta 2.9 STAGE BARRIER — cracks spreading from three strikes (shown as the screen loses its strength). */
const crackTexture = () =>
  tex(
    'card-crack-29',
    128,
    (g) => {
      g.strokeStyle = 'rgba(255,255,255,1)';
      g.lineCap = 'round';
      const rnd = (n: number) => {
        const x = Math.sin(n * 91.7 + 13.1) * 43758.5453;
        return x - Math.floor(x);
      };
      let n = 1;
      for (const [cx, cy] of [
        [34, 40],
        [88, 56],
        [62, 22],
      ]) {
        for (let k = 0; k < 6; k++) {
          let x = cx;
          let y = cy;
          let a = (k / 6) * Math.PI * 2 + rnd(n++) * 0.6;
          g.lineWidth = 2.2;
          g.beginPath();
          g.moveTo(x, y);
          for (let j = 0; j < 4; j++) {
            a += (rnd(n++) - 0.5) * 0.9;
            const l = 6 + rnd(n++) * 9;
            x += Math.cos(a) * l;
            y += Math.sin(a) * l;
            g.lineTo(x, y);
          }
          g.stroke();
        }
      }
    },
    96,
  );

function addMat(color: number, opacity: number, map: Texture | null = null): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, map });
}

function toon(color: number): MeshToonMaterial {
  return new MeshToonMaterial({ color, gradientMap: toonRamp() });
}

interface ObjVis {
  kind: StageKind;
  id: number;
  group: Group;
  /** Pieces by role (see build()). */
  a: Mesh;
  b: Mesh | null;
  c: Mesh | null;
  d: Mesh | null;
  light: Sprite | null;
  props: Mesh[];
  /** PRESSURE MINE: the three fins that open after landing. */
  fins: Mesh[];
  /** Beta 2.9: further pieces of a kind (PROP DROP: the light column, the two fall streaks; BARRIER: the cracks). */
  more: Mesh[];
  /** Beta 2.9: GRAVITY NET — how strongly it shows a caught opponent (eased 0..1); the motes' emit timer. */
  heat: number;
  emit: number;
  age: number;
  flash: number;
  /** Fade-out after the simulation removed the object (-1 = live). */
  fade: number;
  last: StageObject | null;
  seen: boolean;
  active: boolean;
  /** Thrown pieces (mine, net): where the hand let go, and how long ago it landed (-1 = in the air). */
  rel: Vector3;
  released: boolean;
  landed: number;
}

interface FighterVis {
  tag: Group;
  tagCone: Mesh;
  tagPool: Mesh;
  tagGem: Mesh;
  tagRing: Mesh;
  tether: Group;
  tetherRing: Mesh;
  tetherPost: Mesh;
  cable: Mesh;
  /** Beta 2.9: the cable's neon glow (wider, fainter) and the emit timers of the tag's motes / the cable's crackle. */
  cableGlow: Mesh;
  tagEmit: number;
  cableEmit: number;
  frame: Mesh;
  frameT: number;
  frameFlash: number;
  /** HOLO DECOY projector ring under the hologram. */
  holoRing: Mesh;
  /** Alpha 1.9.8 — ACE's MAIN EVENT: the golden follow-spot on him (cone, floor pool) and how far it is lit (0..1). */
  main: Group;
  mainCone: Mesh;
  mainPool: Mesh;
  mainT: number;
  /** Alpha 1.9.8 — SAFE CUT's mint ring at the feet; SHOWTIME's gold ring (tempo) and the cue sparkle. */
  safeAura: Mesh;
  showAura: Mesh;
}

const _v = new Vector3();
const _v2 = new Vector3();
const _hand = new Vector3();
const _up = new Vector3(0, 1, 0);
const _col = new Color();

/** Renders the Alpha 1.6 set pieces and per-fighter card states. */
export class CardVisuals {
  private root: Group;
  private pool: ObjVis[] = [];
  private byId = new Map<number, ObjVis>();
  private fighters: FighterVis[] = [];
  // shared geometry (built once)
  private floorGeo: PlaneGeometry;
  private puckGeo: CylinderGeometry;
  private finGeo: BoxGeometry;
  private panelGeo: PlaneGeometry;
  private baseGeo: BoxGeometry;
  private lineGeo: PlaneGeometry;
  private coneGeo: ConeGeometry;
  private cableGeo: CylinderGeometry;
  private frameGeo: PlaneGeometry;
  private propGeos: BufferGeometry[];
  private propMats: MeshToonMaterial[];
  private barGeo: PlaneGeometry;
  /** Beta 2.9: the shared effect pools (motes in a light, a net's pull, a cable's crackle) and the fight being drawn. */
  private fx: VFX | null = null;
  private m: Match | null = null;
  private dt = 0;

  constructor(root: Group) {
    this.root = root;
    this.floorGeo = new PlaneGeometry(1, 1);
    this.floorGeo.rotateX(-Math.PI / 2);
    this.puckGeo = new CylinderGeometry(0.2, 0.25, 0.1, 18);
    this.finGeo = new BoxGeometry(0.07, 0.025, 0.2);
    this.finGeo.translate(0, 0, 0.1);
    this.panelGeo = new PlaneGeometry(1, 1);
    this.panelGeo.translate(0, 0.5, 0);
    this.baseGeo = new BoxGeometry(1, 0.09, 0.24);
    this.baseGeo.translate(0, 0.045, 0);
    this.lineGeo = new PlaneGeometry(1, 1);
    this.lineGeo.rotateX(-Math.PI / 2);
    this.lineGeo.translate(0, 0, 0.5);
    this.coneGeo = new ConeGeometry(0.75, 1.5, 22, 1, true);
    this.cableGeo = new CylinderGeometry(0.035, 0.035, 1, 6, 1, true);
    this.cableGeo.translate(0, 0.5, 0);
    this.frameGeo = new PlaneGeometry(2, 2);
    // PROP DROP set pieces: a foam star, a show crate, a stage lamp
    const star = new Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.34 : 0.78;
      const a = Math.PI / 2 + (Math.PI / 5) * i;
      if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    star.closePath();
    const starGeo = new ExtrudeGeometry(star, { depth: 0.32, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
    starGeo.center();
    const crateGeo = new BoxGeometry(1.0, 0.8, 1.0);
    const lampGeo = new CylinderGeometry(0.32, 0.46, 0.85, 18);
    this.propGeos = [starGeo, crateGeo, lampGeo];
    const crateMat = new MeshToonMaterial({ color: 0xffffff, map: crateTexture(), gradientMap: toonRamp() });
    this.propMats = [toon(0xffc23a), crateMat, toon(0x3a3f58)];
    this.barGeo = new PlaneGeometry(1, 1);
    for (let i = 0; i < 2; i++) this.fighters.push(this.buildFighterVis());
    // Beta 2.9: one set piece of each kind made now (hidden), so the fight's warm-up compiles and uploads their
    // materials and pictures before the first card — not on its first play mid-fight
    for (const k of ['net', 'mine', 'barrier', 'prop', 'echo', 'freeze'] as StageKind[]) this.pool.push(this.build(k));
  }

  /** Beta 2.9: the shared effect pools for the pieces' continuous accents (visual only). */
  bindFx(fx: VFX): void {
    this.fx = fx;
  }

  // ---------------------------------------------------------------- build
  private buildFighterVis(): FighterVis {
    const tag = new Group();
    const tagCone = new Mesh(this.coneGeo, addMat(COL.tag, 0.24, glowTexture()));
    tagCone.position.y = 3.15;
    tagCone.renderOrder = 7;
    const lamp = new Mesh(this.puckGeo, toon(0x2a2d40));
    lamp.position.y = 3.95;
    lamp.scale.set(1, 2.2, 1);
    const tagPool = new Mesh(this.floorGeo, addMat(COL.tag, 0.5, glowTexture()));
    tagPool.position.y = 0.05;
    tagPool.scale.setScalar(1.8);
    tagPool.renderOrder = 2;
    // Alpha 1.6.1: a bigger gold marker over the head and a gold ring at the feet — readable even when the fighters overlap
    const tagGem = new Mesh(new OctahedronGeometry(0.3), addMat(0xffd23a, 1));
    tagGem.position.y = 2.95;
    tagGem.renderOrder = 8;
    const tagRing = new Mesh(this.floorGeo, addMat(0xffd23a, 0.75, ringTexture()));
    tagRing.position.y = 0.07;
    tagRing.renderOrder = 3;
    tag.add(tagCone, lamp, tagPool, tagGem, tagRing);
    tag.visible = false;
    const tether = new Group();
    const tetherRing = new Mesh(this.floorGeo, addMat(COL.cable, 0.55, ringTexture()));
    tetherRing.position.y = 0.06;
    tetherRing.renderOrder = 2;
    const tetherPost = new Mesh(this.puckGeo, toon(0x30361a));
    tetherPost.scale.set(0.9, 2.6, 0.9);
    tetherPost.position.y = 0.13;
    const cable = new Mesh(this.cableGeo, addMat(COL.cable, 0.95));
    cable.renderOrder = 6;
    const cableGlow = new Mesh(this.cableGeo, addMat(COL.cable, 0.3, glowTexture()));
    cableGlow.renderOrder = 6;
    tether.add(tetherRing, tetherPost, cable, cableGlow);
    tether.visible = false;
    const frame = new Mesh(this.frameGeo, addMat(COL.frame, 0.9, frameTexture()));
    frame.visible = false;
    frame.renderOrder = 7;
    const holoRing = new Mesh(this.floorGeo, addMat(0xff7ad9, 0.6, ringTexture()));
    holoRing.visible = false;
    holoRing.renderOrder = 2;
    // Alpha 1.9.8 — MAIN EVENT: a narrow golden follow-spot from high above on ACE himself and a soft gold pool at his feet.
    // A stage accent only: no marker over the head and no ring (those belong to SPOTLIGHT TAG on a target)
    const main = new Group();
    const mainCone = new Mesh(this.coneGeo, addMat(0xffc94a, 0.3, glowTexture()));
    mainCone.position.y = 3.6;
    mainCone.scale.set(0.72, 1.35, 0.72);
    mainCone.renderOrder = 7;
    const mainPool = new Mesh(this.floorGeo, addMat(0xffd36a, 0.55, glowTexture()));
    mainPool.position.y = 0.05;
    mainPool.scale.setScalar(1.45);
    mainPool.renderOrder = 2;
    main.add(mainCone, mainPool);
    main.visible = false;
    const safeAura = new Mesh(this.floorGeo, addMat(0xb8ffe6, 0.85, ringTexture()));
    safeAura.position.y = 0.065;
    safeAura.renderOrder = 3;
    safeAura.visible = false;
    const showAura = new Mesh(this.floorGeo, addMat(0xffb23f, 0.55, ringTexture()));
    showAura.position.y = 0.06;
    showAura.renderOrder = 3;
    showAura.visible = false;
    this.root.add(tag, tether, frame, holoRing, main, safeAura, showAura);
    return { tag, tagCone, tagPool, tagGem, tagRing, tether, tetherRing, tetherPost, cable, cableGlow, tagEmit: 0, cableEmit: 0, frame, frameT: 0, frameFlash: 0, holoRing, main, mainCone, mainPool, mainT: 0, safeAura, showAura };
  }

  private build(kind: StageKind): ObjVis {
    const group = new Group();
    let a: Mesh;
    let b: Mesh | null = null;
    let c: Mesh | null = null;
    let d: Mesh | null = null;
    let light: Sprite | null = null;
    const props: Mesh[] = [];
    const fins: Mesh[] = [];
    const more: Mesh[] = [];
    switch (kind) {
      case 'net': {
        a = new Mesh(this.floorGeo, addMat(COL.net, 0.8, netTexture()));
        a.renderOrder = 2;
        // Beta 2.9: the pull at its heart, turning the other way
        c = new Mesh(this.floorGeo, addMat(COL.net, 0, vortexTexture()));
        c.renderOrder = 2;
        b = new Mesh(this.puckGeo, toon(0x1e3a40));
        light = new Sprite(new SpriteMaterial({ map: glowTexture(), color: COL.net, blending: AdditiveBlending, depthWrite: false, transparent: true }));
        light.scale.setScalar(0.7);
        b.add(light);
        light.position.y = 0.12;
        group.add(a, b, c);
        break;
      }
      case 'mine': {
        a = new Mesh(this.floorGeo, addMat(COL.mine, 0.35, ringTexture()));
        a.renderOrder = 2;
        b = new Mesh(this.puckGeo, toon(0x2b2238));
        c = new Mesh(this.puckGeo, addMat(COL.mine, 0.9));
        c.scale.set(0.55, 0.6, 0.55);
        c.position.y = 0.07;
        b.add(c);
        // three fins fold out once it lands
        for (let i = 0; i < 3; i++) {
          const pivot = new Group();
          pivot.rotation.y = (Math.PI * 2 * i) / 3;
          const fin = new Mesh(this.finGeo, toon(0xff4a6e));
          fin.position.set(0, 0, 0.17);
          pivot.add(fin);
          b.add(pivot);
          fins.push(fin);
        }
        light = new Sprite(new SpriteMaterial({ map: glowTexture(), color: COL.mine, blending: AdditiveBlending, depthWrite: false, transparent: true }));
        light.position.y = 0.16;
        b.add(light);
        // Beta 2.9: the armed mine's ping running out to its trigger radius
        d = new Mesh(this.floorGeo, addMat(COL.mine, 0, ringTexture()));
        d.renderOrder = 2;
        group.add(a, b, d);
        break;
      }
      case 'barrier': {
        a = new Mesh(this.panelGeo, addMat(COL.barrier, 0.55, barrierTexture()));
        a.renderOrder = 8;
        b = new Mesh(this.baseGeo, toon(0x1d2a44));
        c = new Mesh(this.baseGeo, addMat(COL.barrier, 0.9));
        c.scale.set(1, 0.4, 1.15);
        c.position.y = 0.09;
        // Beta 2.9: a scan line (up the screen as it rises, then a slow broadcast sweep) and the cracks of a hurt screen
        d = new Mesh(this.barGeo, addMat(0xffffff, 0, glowTexture()));
        d.renderOrder = 9;
        const cracks = new Mesh(this.panelGeo, addMat(0xffffff, 0, crackTexture()));
        cracks.renderOrder = 9;
        more.push(cracks);
        group.add(a, b, c, d, cracks);
        break;
      }
      case 'prop': {
        // Beta 2.9: the core zone, the countdown fill, the shockwave zone, the prop's shadow (normal blending: it darkens)
        a = new Mesh(this.floorGeo, addMat(COL.warn, 0.85, warnTexture()));
        a.renderOrder = 3;
        b = new Mesh(this.floorGeo, addMat(COL.warnHot, 0.5, fillTexture()));
        b.renderOrder = 3;
        c = new Mesh(this.floorGeo, addMat(COL.warn, 0.5, shockTexture()));
        c.renderOrder = 2;
        d = new Mesh(this.floorGeo, new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0 }));
        d.renderOrder = 4;
        for (let i = 0; i < 3; i++) {
          const pm = new Mesh(this.propGeos[i], this.propMats[i]);
          pm.visible = false;
          props.push(pm);
          group.add(pm);
        }
        // the stage lamp's lit lens
        const lens = new Mesh(this.puckGeo, addMat(0xfff2b0, 1));
        lens.scale.set(1.25, 0.2, 1.25);
        lens.position.y = -0.43;
        props[2].add(lens);
        // a rigging light marks the spot from above; two crossed streaks trail the falling piece
        const column = new Mesh(this.coneGeo, addMat(COL.warn, 0, glowTexture()));
        column.renderOrder = 7;
        const fall = addMat(0xfff0c8, 0, streakTexture());
        const sa = new Mesh(this.panelGeo, fall);
        const sb = new Mesh(this.panelGeo, fall);
        sb.rotation.y = Math.PI / 2;
        sa.renderOrder = sb.renderOrder = 7;
        more.push(column, sa, sb);
        group.add(a, b, c, d, column, sa, sb);
        break;
      }
      case 'echo': {
        // SECOND TAKE: the aim line, the replay frame on the floor, a soft glow (the ghost itself is drawn by BattleView)
        a = new Mesh(this.lineGeo, addMat(COL.echo, 0.3));
        a.renderOrder = 6;
        b = new Mesh(this.floorGeo, addMat(COL.echo, 0.8, replayTexture()));
        b.renderOrder = 3;
        c = new Mesh(this.floorGeo, addMat(COL.echo, 0.45, glowTexture()));
        c.renderOrder = 2;
        group.add(a, b, c);
        break;
      }
      case 'freeze': {
        // FREEZE FRAME: floor only — an outer timecode ring, an inner counter-rotating ring and a
        // sweeping second hand (no dome, no wall, nothing that reads as SHIELD)
        a = new Mesh(this.floorGeo, addMat(0xffffff, 0.8, timecodeTexture()));
        a.renderOrder = 2;
        b = new Mesh(this.floorGeo, addMat(0xffffff, 0.75, timecodeInnerTexture()));
        b.renderOrder = 2;
        c = new Mesh(this.lineGeo, addMat(0x7ff6ff, 0.55, glowTexture()));
        c.renderOrder = 3;
        group.add(a, b, c);
        break;
      }
    }
    group.visible = false;
    this.root.add(group);
    return { kind, id: -1, group, a, b, c, d, light, props, fins, more, heat: 0, emit: 0, age: 0, flash: 0, fade: -1, last: null, seen: false, active: false, rel: new Vector3(), released: false, landed: -1 };
  }

  private acquire(kind: StageKind, id: number): ObjVis {
    let v = this.pool.find((p) => !p.active && p.kind === kind);
    if (!v) {
      v = this.build(kind);
      this.pool.push(v);
    }
    v.id = id;
    v.active = true;
    v.age = 0;
    v.flash = 0;
    v.fade = -1;
    v.released = false;
    v.landed = -1;
    v.group.visible = true;
    for (const p of v.props) p.visible = false;
    this.byId.set(id, v);
    return v;
  }

  private release(v: ObjVis): void {
    v.active = false;
    v.group.visible = false;
    v.last = null;
    this.byId.delete(v.id);
    v.id = -1;
  }

  /** Hide everything (new fight, Survival wave, leaving the battle). Meshes stay pooled. */
  reset(): void {
    for (const v of this.pool) if (v.active) this.release(v);
    for (const f of this.fighters) {
      f.tag.visible = false;
      f.tether.visible = false;
      f.frame.visible = false;
      f.holoRing.visible = false;
      f.frameFlash = 0;
    }
  }

  /** An object was hit (barrier) — a short flicker. */
  pulse(id: number): void {
    const v = this.byId.get(id);
    if (v) v.flash = 1;
  }

  /** FRAME CATCH parried a shot: the frame flares. */
  parry(side: number): void {
    const fv = this.fighters[side];
    if (fv) fv.frameFlash = 1;
  }

  // --------------------------------------------------------------- update
  /**
   * `pos`: where each fighter is drawn; `hand`: the world position of a fighter's free (left)
   * hand — thrown pieces wait there until the throw lets go of them.
   */
  update(dt: number, t: number, m: Match, pos: (side: number) => Vector3, hand: (side: number, out: Vector3) => Vector3): void {
    this.m = m;
    this.dt = dt;
    for (const v of this.pool) v.seen = false;
    for (const o of m.objects.list) {
      const v = this.byId.get(o.id) ?? this.acquire(o.kind, o.id);
      v.last = o;
      v.seen = true;
      v.age += dt;
      v.flash = Math.max(0, v.flash - dt * 5);
      if (v.landed >= 0) v.landed += dt;
      this.sync(v, o, t, 1, hand);
    }
    // removed by the simulation: fade out from the last state
    for (const v of this.pool) {
      if (!v.active || v.seen) continue;
      if (v.fade < 0) v.fade = 0;
      v.fade += dt;
      const k = 1 - v.fade / 0.3;
      if (k <= 0 || !v.last) {
        this.release(v);
        continue;
      }
      this.sync(v, v.last, t, k, hand);
    }
    for (const f of m.fighters) this.syncFighter(this.fighters[f.side], f, m, t, dt, pos(f.side));
  }

  /**
   * A thrown piece in the air (Alpha 1.6.1): in the free hand until the throw lets go
   * (`release` s after the card), then an arc from the hand to the landing point that ends
   * exactly when the simulation lands it. Visual only — the card's timing is untouched.
   */
  private thrown(v: ObjVis, o: StageObject, side: number, release: number, arc: number, hand: (side: number, out: Vector3) => Vector3, out: Vector3): void {
    if (o.t < release && !v.released) {
      hand(side, out);
      v.rel.copy(out);
      return;
    }
    v.released = true;
    const p = clamp01((o.t - release) / Math.max(0.05, o.total - release));
    out.set(lerp(v.rel.x, o.x, p), lerp(v.rel.y, 0.06, p) + arc * p * (1 - p), lerp(v.rel.z, o.z, p));
  }

  private sync(v: ObjVis, o: StageObject, t: number, k: number, hand: (side: number, out: Vector3) => Vector3): void {
    const g = v.group;
    switch (o.kind) {
      case 'net': {
        const disc = v.a;
        const puck = v.b!;
        const swirl = v.c!;
        if (o.stage === 'fly') {
          g.position.set(0, 0, 0);
          this.thrown(v, o, o.owner, THROW_RELEASE.lob, 1.4, hand, _v);
          puck.position.copy(_v);
          puck.rotation.y = v.released ? t * 14 : 0;
          puck.scale.setScalar(v.released ? 1 : 0.8);
          disc.visible = false;
          swirl.visible = false;
        } else {
          puck.scale.setScalar(1);
          puck.position.set(o.x, 0.06, o.z);
          puck.rotation.y = t * 2;
          const open = clamp01(o.t / 0.22);
          const end = clamp01((o.total - o.t) / 0.45);
          // Beta 2.9: the net tightens and brightens while it holds the opponent (the simulation's own test)
          const foe = this.m?.fighters[1 - o.owner];
          const caught = !!foe && !foe.ko && Math.hypot(foe.x - o.x, foe.z - o.z) < o.radius && k >= 1;
          v.heat += ((caught ? 1 : 0) - v.heat) * Math.min(1, this.dt * 8);
          disc.visible = true;
          disc.position.set(o.x, 0.05, o.z);
          disc.rotation.y = t * 0.5;
          disc.scale.setScalar(o.radius * 2 * (0.3 + 0.7 * open) * (1 - 0.04 * v.heat));
          const dm = disc.material as MeshBasicMaterial;
          dm.color.setHex(COL.net).lerp(_col.setHex(0xe8fff8), 0.3 * v.heat);
          dm.opacity = (0.62 + Math.sin(t * 7) * 0.1 + 0.25 * v.heat) * end * k;
          swirl.visible = true;
          swirl.position.set(o.x, 0.055, o.z);
          swirl.rotation.y = -t * (2 + 2 * v.heat);
          swirl.scale.setScalar(o.radius * 1.9 * (0.3 + 0.7 * open));
          (swirl.material as MeshBasicMaterial).opacity = (0.3 + 0.35 * v.heat) * end * k;
          // motes drawn in from the rim towards the heart (more of them while it holds someone)
          const fx = this.fx;
          if (fx && fx.detail > 0 && k >= 1 && end > 0.3) {
            v.emit -= this.dt;
            if (v.emit <= 0) {
              v.emit = caught ? 0.06 : 0.14;
              const a = Math.random() * Math.PI * 2;
              const r = o.radius * 0.95;
              const sp = r / 0.65;
              fx.kit.motes.spawn({ x: o.x + Math.cos(a) * r, y: 0.15, z: o.z + Math.sin(a) * r, vx: -Math.cos(a) * sp, vy: 0.4, vz: -Math.sin(a) * sp, life: 0.6, w: 0.16, w1: 0.05, color: COL.net, intensity: 2, fadeIn: 0.2 });
            }
          }
        }
        (v.light!.material as SpriteMaterial).opacity = (o.stage === 'fly' ? 0.6 : 0.9 + Math.sin(t * 12) * 0.1) * k;
        break;
      }
      case 'mine': {
        const ring = v.a;
        const puck = v.b!;
        let fold = 1;
        if (o.stage === 'fly') {
          this.thrown(v, o, o.owner, THROW_RELEASE.lob, 1.8, hand, _v);
          puck.position.copy(_v);
          puck.rotation.set(v.released ? t * 9 : 0, v.released ? t * 6 : 0, 0);
          puck.scale.setScalar(v.released ? 1 : 0.8);
          ring.visible = false;
        } else {
          if (v.landed < 0) v.landed = 0;
          // lands, hops once, then the fins fold out
          const hop = v.landed < 0.24 ? Math.abs(Math.sin((v.landed / 0.24) * Math.PI)) * 0.16 * (1 - v.landed / 0.24) : 0;
          puck.position.set(o.x, 0.06 + hop, o.z);
          puck.rotation.set(0, 0, 0);
          puck.scale.setScalar(1);
          fold = 1 - clamp01((v.landed - 0.18) / 0.25);
          ring.visible = true;
          ring.position.set(o.x, 0.055, o.z);
          // Beta 2.9: while it arms the ring draws itself out to the trigger radius; armed, it holds there
          const arming = o.stage === 'arming' ? clamp01(o.t / Math.max(0.05, o.total)) : 1;
          ring.scale.setScalar(o.radius * 2.4 * (0.25 + 0.75 * arming * arming * (3 - 2 * arming)));
        }
        // Beta 2.9: an armed mine pings — a ring running out to its trigger radius every ~0.8 s
        const ping = v.d!;
        ping.visible = o.stage === 'armed';
        if (ping.visible) {
          const ph = (t * 1.25 + o.id * 0.37) % 1;
          ping.position.set(o.x, 0.057, o.z);
          ping.scale.setScalar(o.radius * 2.4 * (0.15 + 0.85 * ph));
          (ping.material as MeshBasicMaterial).opacity = 0.55 * (1 - ph) * k;
        }
        for (const fin of v.fins) {
          const pivot = fin.parent!;
          pivot.rotation.x = -1.25 * fold;
        }
        const armed = o.stage === 'armed';
        const rate = armed ? 7 : 3;
        const blink = Math.sin(t * rate * Math.PI * 2) > 0 ? 1 : 0.25;
        const col = armed ? COL.mine : COL.mineArm;
        const lm = v.light!.material as SpriteMaterial;
        lm.color.setHex(col);
        lm.opacity = (o.stage === 'fly' ? 0.3 : blink) * k;
        v.light!.scale.setScalar(armed ? 0.8 : 0.55);
        (v.c!.material as MeshBasicMaterial).color.setHex(col);
        (v.c!.material as MeshBasicMaterial).opacity = (0.4 + blink * 0.6) * k;
        (ring.material as MeshBasicMaterial).color.setHex(col);
        (ring.material as MeshBasicMaterial).opacity = (armed ? 0.4 + blink * 0.15 : 0.2) * k;
        break;
      }
      case 'barrier': {
        g.position.set(o.x, 0, o.z);
        g.rotation.y = Math.atan2(-o.dirZ, o.dirX);
        const unfold = clamp01(v.age / 0.25);
        const end = clamp01((o.total - o.t) / 0.4);
        const hpK = o.maxHp > 0 ? o.hp / o.maxHp : 1;
        const flick = o.total - o.t < 1 ? (Math.sin(t * 40) > 0 ? 1 : 0.5) : 1;
        v.a.scale.set(o.radius * 2, 1.75 * unfold * Math.max(0.05, end), 1);
        (v.a.material as MeshBasicMaterial).opacity = (0.32 + 0.3 * hpK + v.flash * 0.5) * flick * k;
        v.b!.scale.set(o.radius * 2 + 0.2, 1, 1);
        v.c!.scale.set(o.radius * 2 + 0.1, 0.4, 1.15);
        (v.c!.material as MeshBasicMaterial).opacity = (0.6 + v.flash * 0.4) * k * end;
        // Beta 2.9: the scan line climbs the screen as it rises, then sweeps it slowly (a live broadcast surface)
        const scan = v.d!;
        const h = 1.75 * unfold * Math.max(0.05, end);
        const ph = unfold < 1 ? unfold : (t * 0.55 + o.id * 0.3) % 1;
        scan.position.set(0, Math.max(0.05, h * ph), 0.012);
        scan.scale.set(o.radius * 2, 0.09, 1);
        (scan.material as MeshBasicMaterial).opacity = (unfold < 1 ? 1 : 0.4) * k * end;
        // the cracks of a hurt screen: a few below two thirds of its strength, all of them below a third
        const cracks = v.more[0];
        cracks.scale.copy(v.a.scale);
        cracks.position.z = 0.008;
        cracks.visible = hpK < 0.67;
        (cracks.material as MeshBasicMaterial).opacity = (hpK < 0.34 ? 0.95 : 0.5) * (0.85 + v.flash * 0.15) * k;
        break;
      }
      case 'prop': {
        // Beta 2.9: the zone reads in two parts — the core (the full blow) and the shockwave ring around it (a graze) —
        // with a fill that reaches the core's edge exactly as the piece lands; the shadow grows and darkens under it, a
        // rigging light marks the spot, the piece falls stretched with two streaks, lands squashed and settles
        const T = CARD_TUNING.prop_drop;
        const core = v.a;
        const fill = v.b!;
        const wave = v.c!;
        const shadow = v.d!;
        const [column, sa, sb] = v.more;
        const prop = v.props[o.variant] ?? v.props[0];
        const shadowMat = shadow.material as MeshBasicMaterial;
        if (o.stage === 'warn') {
          const p = clamp01(o.t / o.total);
          const rem = o.total - o.t;
          const open = clamp01(o.t / 0.14);
          const pop = open < 1 ? 1.18 - 0.18 * open * open : 1;
          const rate = 2.5 + p * 9;
          const blink = Math.sin(t * rate * Math.PI * 2) > 0 ? 1 : 0;
          const hot = clamp01((p - 0.45) / 0.4);
          core.visible = fill.visible = wave.visible = shadow.visible = true;
          core.position.set(o.x, 0.06, o.z);
          core.scale.setScalar(o.radius * 2 * pop);
          core.rotation.y = t * 0.7;
          const cm = core.material as MeshBasicMaterial;
          cm.color.setHex(COL.warn).lerp(_col.setHex(COL.warnHot), hot);
          cm.opacity = (0.72 + 0.28 * blink) * open * k;
          fill.position.set(o.x, 0.064, o.z);
          fill.scale.setScalar(Math.max(0.05, o.radius * 2 * p * p * (2 - p)));
          (fill.material as MeshBasicMaterial).opacity = (0.35 + 0.35 * p) * k;
          wave.position.set(o.x, 0.058, o.z);
          wave.scale.setScalar((o.radius + T.wave) * 2 * pop);
          wave.rotation.y = -t * 0.45;
          (wave.material as MeshBasicMaterial).opacity = (0.42 + 0.22 * p + 0.12 * blink * hot) * open * k;
          const near = p * p;
          shadow.position.set(o.x, 0.07, o.z);
          shadow.scale.setScalar(o.radius * (0.7 + 0.9 * near));
          shadowMat.opacity = (0.15 + 0.6 * near) * k;
          column.visible = true;
          column.position.set(o.x, 4.4, o.z);
          column.scale.set(o.radius * 0.75, 5.9, o.radius * 0.75);
          (column.material as MeshBasicMaterial).opacity = 0.13 * clamp01(o.t / 0.25) * (rem < 0.15 ? rem / 0.15 : 1) * k;
          // the piece falls through the last ~0.4 s, faster and faster
          const FALL = 0.42;
          if (rem < FALL) {
            const q = rem / FALL;
            const y = 0.45 + 8.6 * q * q;
            prop.visible = true;
            prop.position.set(o.x, y, o.z);
            prop.rotation.set(q * 1.2, o.variant + q * 2.6, q * 0.5);
            prop.scale.set(0.92, 1.16, 0.92);
            const len = Math.min(3.2, 2 * 8.6 * q * 0.085 + 0.2);
            for (const st of [sa, sb]) {
              st.visible = true;
              st.position.set(o.x, y + len + 0.2, o.z);
              st.scale.set(0.75, -len, 1);
              (st.material as MeshBasicMaterial).opacity = 0.55 * k;
            }
          } else {
            prop.visible = false;
            sa.visible = sb.visible = false;
          }
        } else {
          if (v.landed < 0) v.landed = 0;
          core.visible = fill.visible = wave.visible = column.visible = sa.visible = sb.visible = false;
          prop.visible = true;
          // lands squashed, springs back in a few wobbles; sinks away at the end of its time on the floor
          const L = v.landed;
          const sy = 1 - 0.3 * Math.exp(-L * 9) * Math.cos(L * 30);
          const sxz = 1 + (1 - sy) * 0.55;
          const sink = clamp01((o.t - (o.total - 0.35)) / 0.35);
          const sc = Math.max(0.01, (1 - sink * 0.4) * k);
          prop.position.set(o.x, 0.42 - (1 - sy) * 0.38 - sink * 0.8, o.z);
          prop.rotation.set(0, o.variant, 0);
          prop.scale.set(sxz * sc, sy * sc, sxz * sc);
          shadow.visible = true;
          shadow.position.set(o.x, 0.07, o.z);
          shadow.scale.setScalar(o.radius * 1.5);
          shadowMat.opacity = 0.6 * (1 - sink) * k;
        }
        break;
      }
      case 'echo': {
        g.position.set(o.x, 0, o.z);
        const line = v.a;
        const frame = v.b!;
        const glow = v.c!;
        const open = clamp01(v.age / 0.15);
        const noise = 0.85 + 0.15 * Math.sin(t * 61 + o.id);
        frame.position.y = 0.07;
        frame.scale.setScalar(1.9 * (0.6 + 0.4 * open));
        frame.rotation.y = Math.atan2(o.dirX, o.dirZ);
        (frame.material as MeshBasicMaterial).opacity = (o.stage === 'retract' ? 0.4 : 0.85) * noise * k;
        glow.position.y = 0.05;
        glow.scale.setScalar(2.4);
        (glow.material as MeshBasicMaterial).opacity = 0.35 * noise * k;
        if (o.stage === 'retract') line.visible = false;
        else {
          const lock = o.stage === 'lock';
          const len = TAKE_CARDS[o.variant] === 'rebound_disc' ? CARD_TUNING.rebound_disc.reach : lineReach(o.x + o.dirX * 0.4, o.z + o.dirZ * 0.4, o.dirX, o.dirZ, 15) + 0.4;
          line.visible = true;
          line.position.set(0, 1.05, 0);
          line.rotation.y = Math.atan2(o.dirX, o.dirZ);
          line.scale.set(lock ? 0.42 : 0.16, 1, len);
          (line.material as MeshBasicMaterial).opacity = (lock ? 0.45 + 0.35 * Math.abs(Math.sin(t * 18)) : 0.14) * k;
        }
        break;
      }
      case 'freeze': {
        g.position.set(o.x, 0, o.z);
        const open = clamp01(v.age / 0.25);
        const end = clamp01((o.total - o.t) / 0.45);
        const r = o.radius * (0.4 + 0.6 * open);
        // light TV interference: a jittery shimmer and an occasional dropout
        const noise = 0.82 + 0.18 * Math.sin(t * 47) * Math.sin(t * 13 + 1.7);
        const drop = Math.sin(t * 7.3) > 0.97 ? 0.45 : 1;
        v.a.position.y = 0.05;
        v.a.scale.setScalar(r * 2);
        v.a.rotation.y = -t * 0.45;
        (v.a.material as MeshBasicMaterial).opacity = 0.75 * end * k * noise * drop;
        v.b!.position.y = 0.055;
        v.b!.scale.setScalar(r * 1.25);
        v.b!.rotation.y = t * 0.9;
        (v.b!.material as MeshBasicMaterial).opacity = 0.7 * end * k * noise;
        // the sweeping second hand
        v.c!.position.y = 0.06;
        v.c!.rotation.y = -t * 2.6;
        v.c!.scale.set(0.22, 1, r * 0.95);
        (v.c!.material as MeshBasicMaterial).opacity = 0.55 * end * k;
        break;
      }
    }
  }

  private syncFighter(fv: FighterVis, f: FighterSim, m: Match, t: number, dt: number, p: Vector3): void {
    // Alpha 1.9.8 — MAIN EVENT: the follow-spot finds ACE as he reaches for his cuff and stays on him through the shot, then
    // fades in a third of a second
    const a = f.action;
    if (a.kind === 'windup' && a.card === 'main_event' && !f.ko) fv.mainT = Math.max(fv.mainT, clamp01((a.t / Math.max(0.05, a.total) - 0.12) / 0.2));
    else fv.mainT = Math.max(0, fv.mainT - dt * 3);
    fv.main.visible = fv.mainT > 0.01;
    // Alpha 1.9.8 — SAFE CUT: a mint ring at the feet while the splice waits; SHOWTIME: a gold ring (tempo / the cue)
    const safe = f.safeCut > 0 && !f.ko;
    fv.safeAura.visible = safe;
    if (safe) {
      fv.safeAura.position.set(p.x, 0.065, p.z);
      // outside the fighter's own ring, so «the editor's cut» reads at a glance
      fv.safeAura.scale.setScalar(2.05 + Math.sin(t * 8) * 0.06);
      fv.safeAura.rotation.y = t * 1.5;
      (fv.safeAura.material as MeshBasicMaterial).opacity = f.safeCut < 0.5 ? (Math.sin(t * 24) > 0 ? 0.85 : 0.25) : 0.85;
    }
    const show = (f.showtime > 0 || f.cue > 0) && !f.ko;
    fv.showAura.visible = show;
    if (show) {
      fv.showAura.position.set(p.x, 0.06, p.z);
      fv.showAura.scale.setScalar((f.cue > 0 ? 2.1 : 1.85) + Math.sin(t * 10) * 0.05);
      fv.showAura.rotation.y = -t * 2.2;
      (fv.showAura.material as MeshBasicMaterial).opacity = f.cue > 0 ? 0.7 : 0.45;
    }
    if (fv.main.visible) {
      fv.main.position.set(p.x, 0, p.z);
      (fv.mainCone.material as MeshBasicMaterial).opacity = (0.26 + 0.05 * Math.sin(t * 9)) * fv.mainT;
      (fv.mainPool.material as MeshBasicMaterial).opacity = 0.55 * fv.mainT;
      fv.mainPool.scale.setScalar(1.35 + 0.1 * fv.mainT);
    }
    // SPOTLIGHT TAG: a studio lamp over the head, a gold marker and a gold ring at the feet
    const tagged = f.tag > 0 && !f.ko && m.phase === 'fight';
    fv.tag.visible = tagged;
    if (tagged) {
      fv.tag.position.set(p.x, 0, p.z);
      const blink = f.tag < 1.2 ? (Math.sin(t * 24) > 0 ? 1 : 0.35) : 1;
      // Beta 2.9: a stronger beam, a ring at the feet that closes in as the tag runs out (its countdown), dust motes
      // drifting down through the light
      const left = clamp01(f.tag / CARD_TUNING.spotlight_tag.duration);
      (fv.tagCone.material as MeshBasicMaterial).opacity = (0.27 + 0.07 * Math.sin(t * 6)) * blink;
      (fv.tagPool.material as MeshBasicMaterial).opacity = 0.55 * blink;
      fv.tagGem.rotation.y = t * 4;
      fv.tagGem.position.y = 2.95 + Math.sin(t * 5) * 0.08;
      (fv.tagGem.material as MeshBasicMaterial).opacity = blink;
      fv.tagRing.scale.setScalar(1.45 + 0.75 * left + Math.sin(t * 6) * 0.06);
      fv.tagRing.rotation.y = -t;
      (fv.tagRing.material as MeshBasicMaterial).opacity = 0.8 * blink;
      const fx = this.fx;
      if (fx && fx.detail > 0) {
        fv.tagEmit -= dt;
        if (fv.tagEmit <= 0) {
          fv.tagEmit = 0.16;
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * 0.6;
          fx.kit.motes.spawn({ x: p.x + Math.cos(a) * r, y: 2.9, z: p.z + Math.sin(a) * r, vy: -1.4, life: 1.2, w: 0.09, w1: 0.04, sway: 0.15, color: COL.tag, intensity: 1.8, fadeIn: 0.25 });
        }
      }
    }
    // CABLE SNARE: the cable from its floor anchor to the waist, the reach ring on the floor
    const held = f.tether > 0 && !f.ko;
    fv.tether.visible = held;
    if (held) {
      fv.tetherRing.position.set(f.tetherX, 0.06, f.tetherZ);
      fv.tetherRing.scale.setScalar(f.tetherR * 2.25);
      (fv.tetherRing.material as MeshBasicMaterial).opacity = 0.4 + 0.12 * Math.sin(t * 9);
      fv.tetherPost.position.set(f.tetherX, 0.13, f.tetherZ);
      _v.set(f.tetherX, 0.25, f.tetherZ);
      _v2.set(p.x, 0.95, p.z);
      const len = _v.distanceTo(_v2);
      fv.cable.position.copy(_v);
      fv.cable.scale.set(1, Math.max(0.01, len), 1);
      _v2.sub(_v).normalize();
      fv.cable.quaternion.setFromUnitVectors(_up, _v2);
      const taut = Math.hypot(p.x - f.tetherX, p.z - f.tetherZ) / Math.max(0.1, f.tetherR);
      (fv.cable.material as MeshBasicMaterial).opacity = 0.6 + 0.4 * clamp01(taut);
      // Beta 2.9: a neon glow along the cable, brighter as it pulls taut; a crackle runs down it at full stretch
      fv.cableGlow.position.copy(fv.cable.position);
      fv.cableGlow.quaternion.copy(fv.cable.quaternion);
      fv.cableGlow.scale.set(4.2, Math.max(0.01, len), 4.2);
      (fv.cableGlow.material as MeshBasicMaterial).opacity = 0.18 + 0.3 * clamp01(taut);
      const fx = this.fx;
      if (fx && taut > 0.85) {
        fv.cableEmit -= dt;
        if (fv.cableEmit <= 0) {
          fv.cableEmit = fx.detail > 0 ? 0.14 : 0.3;
          _v.set(f.tetherX, 0.25, f.tetherZ);
          _v2.set(p.x, 0.95, p.z);
          fx.bolt(_v, _v2, _col.setHex(COL.cable), 0.05, 0.1, 0.18, 2.6);
        }
      }
    }
    // FRAME CATCH: the viewfinder frame in front of the fighter; it flares on a parry
    fv.frameFlash = Math.max(0, fv.frameFlash - dt * 4);
    const framed = (f.frame > 0 || fv.frameFlash > 0.05) && !f.ko;
    fv.frame.visible = framed;
    if (framed) {
      fv.frameT += dt;
      const tt = CARD_TUNING.frame_catch;
      const fx = Math.sin(f.facing);
      const fz = Math.cos(f.facing);
      fv.frame.position.set(p.x + fx * tt.ahead, 1.15, p.z + fz * tt.ahead);
      fv.frame.rotation.set(0, f.facing, 0);
      const open = clamp01(fv.frameT / 0.12);
      fv.frame.scale.setScalar((0.6 + 0.4 * open) * (1 + fv.frameFlash * 0.25));
      const end = f.frame > 0 && f.frame < 0.3 ? (Math.sin(t * 40) > 0 ? 1 : 0.4) : 1;
      const mat = fv.frame.material as MeshBasicMaterial;
      mat.opacity = Math.min(1, 0.9 * end + fv.frameFlash);
      mat.color.setHex(fv.frameFlash > 0.1 ? 0xffffff : COL.frame);
    } else fv.frameT = 0;
    // HOLO DECOY: a projector ring under this fighter's hologram
    const holo = m.decoys.find((d) => d.alive && d.owner === f.side && d.kind === 'holo');
    fv.holoRing.visible = !!holo;
    if (holo) {
      const glitch = holo.soak >= 0 ? (Math.sin(t * 53) > 0.2 ? 0.25 : 1) : 1;
      fv.holoRing.position.set(holo.x, 0.06, holo.z);
      fv.holoRing.scale.setScalar(1.6 + Math.sin(t * 9) * 0.1);
      (fv.holoRing.material as MeshBasicMaterial).opacity = 0.6 * glitch;
    }
    void _hand;
  }
}
