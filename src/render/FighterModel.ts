import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshToonMaterial,
  Object3D,
  Quaternion,
  ShaderMaterial,
  Shape,
  ExtrudeGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOOKS, type BodyType, type LookDef } from '../config/looks';
import { MAT, makeHoloMaterial, makeToonMaterial, makeUnlitVC, outlineMaterial } from './materials';

type V3 = [number, number, number];
interface PartOpts {
  p?: V3;
  r?: V3;
  s?: V3;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _p = new Vector3();
const _s = new Vector3();
const _c = new Color();

/**
 * Beta 2.3 — how much thinner than the silhouette's a part's outline is, by the part's own size (m, its largest side):
 * a buckle or a stripe no longer wears the same heavy line as a torso. [size below, share taken off the line].
 */
export const OUTLINE_THIN: readonly [number, number][] = [
  [0.07, 0.62],
  [0.13, 0.42],
  [0.22, 0.22],
];

/** Collects primitives with baked transforms + vertex colours, merged into one geometry. */
class PartSet {
  private geos: BufferGeometry[] = [];
  /**
   * Beta 2.3 (shaded sets — the toon parts of a bone): the material class of a part (materials.ts MAT) — `classify`
   * recognises a colour (skin, hair, a glove…), anything else is the bone's `defMat`; an explicit `mat` wins.
   */
  defMat: number = MAT.cloth;
  classify: ((color: number) => number) | null = null;

  constructor(private readonly shaded = false) {}

  add(geo: BufferGeometry, color: number, o: PartOpts = {}, intensity = 1, mat?: number): void {
    const r = o.r ?? [0, 0, 0];
    const p = o.p ?? [0, 0, 0];
    const s = o.s ?? [1, 1, 1];
    _e.set(r[0], r[1], r[2]);
    _q.setFromEuler(_e);
    _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2]));
    geo.applyMatrix4(_m);
    if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
    const n = geo.getAttribute('position').count;
    if (!geo.index) {
      // Some primitives (RoundedBox) are non-indexed: give them a trivial index so all merge.
      const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      geo.setIndex(new BufferAttribute(idx, 1));
    }
    const arr = new Float32Array(n * 3);
    _c.set(color).multiplyScalar(intensity);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = _c.r;
      arr[i * 3 + 1] = _c.g;
      arr[i * 3 + 2] = _c.b;
    }
    geo.setAttribute('color', new Float32BufferAttribute(arr, 3));
    if (this.shaded) {
      // Beta 2.3: the part's material class and how thin its outline is (both flat over the part)
      const cls = mat ?? (this.classify ? this.classify(color) : -1);
      geo.setAttribute('ptMat', new Float32BufferAttribute(new Float32Array(n).fill(cls >= 0 ? cls : this.defMat), 1));
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      const size = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
      let thin = 0;
      for (const [below, t] of OUTLINE_THIN) {
        if (size < below) {
          thin = t;
          break;
        }
      }
      geo.setAttribute('ptThin', new Float32BufferAttribute(new Float32Array(n).fill(thin), 1));
    }
    this.geos.push(geo);
  }

  build(): BufferGeometry | null {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos, false);
    for (const g of this.geos) g.dispose();
    this.geos = [];
    if (!merged) return null;
    merged.computeBoundingSphere();
    return merged;
  }
}

/**
 * Alpha 1.9.8 polish — CUE MASTER's eyeshade (head radii, metres, radians): the brim's half arc, its reach in front and
 * its half width (an ellipse — deepest over the eyes, tapering at the temples), the inner edge hidden in the hair, the
 * thickness, the height and the forward tilt; the band's radius, height and tilt.
 */
export const EYESHADE = { arc: 1.22, reach: 1.36, wide: 1.04, inner: 0.95, thick: 0.009, y: 0.62, z: 0.01, tilt: 0.3, band: 1.0, bandY: 0.47, bandTilt: 0.1 };

// ------------------------------------------------------------ primitives
const sph = (r: number, w = 18, h = 14) => new SphereGeometry(r, w, h);
const cap = (r: number, len: number, rs = 14) => new CapsuleGeometry(r, len, 5, rs, 1);
const rbox = (w: number, h: number, d: number, rad?: number) => roundedBox(w, h, d, 3, rad ?? Math.min(w, h, d) * 0.3);
/** Beta 2.7.5: a rounded box with one rounding step (108 triangles, not 588) — for the small trims of a look (pleats,
 *  fringe, engraving), where the full rounding is never seen and only costs triangles on a phone. */
const rboxLo = (w: number, h: number, d: number, rad?: number) => roundedBox(w, h, d, 1, rad ?? Math.min(w, h, d) * 0.3);

/**
 * Beta 2.9 FINAL POLISH — three's RoundedBoxGeometry, drawn exactly the same (the same triangles in the same order, every
 * corner with the same position and normal bit for bit — the same arithmetic in the same order) without what a rig never
 * uses:
 *   – its UVs (PartSet.add dropped them);
 *   – the unit box rebuilt for every box: its corner signs and normals depend on the segment count only (worked out once);
 *   – its un-indexing: three expands the box to separate triangles (1 764 vertices for 3 rounding steps) only for UV seams
 *     a rig drops; the box's own index keeps one vertex per grid point (384) — 4.6× fewer vertices to build, keep in
 *     memory, upload and run through the vertex shader (every fighter on screen, its outline and its shadow).
 * Rounded boxes were ≈ 40 % of building a look's geometry. scripts/geo29-check.ts compares the triangles with three's.
 */
const rboxTemplates = new Map<number, { sign: Float32Array; normal: Float64Array; index: Uint16Array | Uint32Array }>();
export function roundedBox(width: number, height: number, depth: number, segments: number, radius: number): BufferGeometry {
  if (segments < 1) return new RoundedBoxGeometry(width, height, depth, segments, radius);
  let t = rboxTemplates.get(segments);
  if (!t) {
    const total = segments * 2 + 1;
    const unit = new BoxGeometry(1, 1, 1, total, total, total);
    const pos = unit.getAttribute('position').array as Float32Array;
    const half = 0.5 / total;
    const sign = new Float32Array(pos.length);
    const normal = new Float64Array(pos.length);
    const n = new Vector3();
    for (let i = 0; i < pos.length; i += 3) {
      n.fromArray(pos, i);
      sign[i] = Math.sign(n.x);
      sign[i + 1] = Math.sign(n.y);
      sign[i + 2] = Math.sign(n.z);
      n.x -= Math.sign(n.x) * half;
      n.y -= Math.sign(n.y) * half;
      n.z -= Math.sign(n.z) * half;
      n.normalize();
      normal[i] = n.x;
      normal[i + 1] = n.y;
      normal[i + 2] = n.z;
    }
    t = { sign, normal, index: (unit.index!.array as Uint16Array | Uint32Array).slice() };
    unit.dispose();
    rboxTemplates.set(segments, t);
  }
  radius = Math.min(width / 2, height / 2, depth / 2, radius);
  const bx = width * 0.5 - radius;
  const by = height * 0.5 - radius;
  const bz = depth * 0.5 - radius;
  const { sign, normal } = t;
  const P = new Float32Array(sign.length);
  const N = new Float32Array(sign.length);
  for (let i = 0; i < sign.length; i += 3) {
    P[i] = bx * sign[i] + normal[i] * radius;
    P[i + 1] = by * sign[i + 1] + normal[i + 1] * radius;
    P[i + 2] = bz * sign[i + 2] + normal[i + 2] * radius;
    N[i] = normal[i];
    N[i + 1] = normal[i + 1];
    N[i + 2] = normal[i + 2];
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(P, 3));
  g.setAttribute('normal', new BufferAttribute(N, 3));
  g.setIndex(new BufferAttribute(t.index.slice(), 1));
  return g;
}
const cyl = (rt: number, rb: number, h: number, seg = 18) => new CylinderGeometry(rt, rb, h, seg, 1);
const tor = (R: number, tube: number, arc = Math.PI * 2, ts = 26) => new TorusGeometry(R, tube, 8, ts, arc);
const cone = (r: number, h: number, seg = 10) => new ConeGeometry(r, h, seg, 1);

function shade(color: number, k: number): number {
  _c.set(color);
  const hsl = { h: 0, s: 0, l: 0 };
  _c.getHSL(hsl);
  _c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l * k)));
  return _c.getHex();
}

// ------------------------------------------------------------ dimensions
export interface Dims {
  hipY: number;
  hipW: number;
  thigh: number;
  shin: number;
  legR: number;
  pelvisW: number;
  pelvisH: number;
  pelvisD: number;
  spineY: number;
  torsoH: number;
  profile: [number, number][];
  depth: number;
  shoulderX: number;
  shoulderY: number;
  upperArm: number;
  foreArm: number;
  armR: number;
  handR: number;
  neckY: number;
  neckR: number;
  headR: number;
  shoeL: number;
  shoeW: number;
}

export const DIMS: Record<BodyType, Dims> = {
  lean: {
    hipY: 0.66,
    hipW: 0.14,
    thigh: 0.3,
    shin: 0.32,
    legR: 0.105,
    pelvisW: 0.48,
    pelvisH: 0.26,
    pelvisD: 0.34,
    spineY: 0.06,
    torsoH: 0.62,
    profile: [
      [0.27, 0],
      [0.29, 0.06],
      [0.31, 0.2],
      [0.35, 0.36],
      [0.36, 0.46],
      [0.32, 0.55],
      [0.2, 0.62],
      [0.001, 0.645],
    ],
    depth: 0.78,
    shoulderX: 0.38,
    shoulderY: 0.49,
    upperArm: 0.27,
    foreArm: 0.25,
    armR: 0.1,
    handR: 0.15,
    neckY: 0.6,
    neckR: 0.1,
    headR: 0.46,
    shoeL: 0.46,
    shoeW: 0.26,
  },
  heavy: {
    hipY: 0.62,
    hipW: 0.19,
    thigh: 0.28,
    shin: 0.3,
    legR: 0.14,
    pelvisW: 0.68,
    pelvisH: 0.3,
    pelvisD: 0.46,
    spineY: 0.06,
    torsoH: 0.68,
    profile: [
      [0.39, 0],
      [0.43, 0.06],
      [0.47, 0.2],
      [0.53, 0.38],
      [0.54, 0.5],
      [0.48, 0.6],
      [0.3, 0.68],
      [0.001, 0.71],
    ],
    depth: 0.8,
    shoulderX: 0.57,
    shoulderY: 0.53,
    upperArm: 0.29,
    foreArm: 0.27,
    armR: 0.14,
    handR: 0.2,
    neckY: 0.66,
    neckR: 0.16,
    headR: 0.43,
    shoeL: 0.52,
    shoeW: 0.31,
  },
  slim: {
    hipY: 0.68,
    hipW: 0.13,
    thigh: 0.31,
    shin: 0.33,
    legR: 0.095,
    pelvisW: 0.44,
    pelvisH: 0.25,
    pelvisD: 0.32,
    spineY: 0.06,
    torsoH: 0.56,
    profile: [
      [0.25, 0],
      [0.27, 0.06],
      [0.28, 0.2],
      [0.31, 0.34],
      [0.32, 0.44],
      [0.29, 0.52],
      [0.18, 0.58],
      [0.001, 0.6],
    ],
    depth: 0.76,
    shoulderX: 0.34,
    shoulderY: 0.45,
    upperArm: 0.26,
    foreArm: 0.24,
    armR: 0.088,
    handR: 0.14,
    neckY: 0.56,
    neckR: 0.09,
    headR: 0.46,
    shoeL: 0.43,
    shoeW: 0.25,
  },
  // Alpha 1.3.1 boss: taller than "lean", broad V-shaped chest and shoulders
  athletic: {
    hipY: 0.7,
    hipW: 0.16,
    thigh: 0.32,
    shin: 0.34,
    legR: 0.115,
    pelvisW: 0.52,
    pelvisH: 0.27,
    pelvisD: 0.37,
    spineY: 0.06,
    torsoH: 0.68,
    profile: [
      [0.29, 0],
      [0.3, 0.06],
      [0.33, 0.2],
      [0.4, 0.38],
      [0.42, 0.5],
      [0.37, 0.6],
      [0.23, 0.68],
      [0.001, 0.705],
    ],
    depth: 0.76,
    shoulderX: 0.45,
    shoulderY: 0.54,
    upperArm: 0.29,
    foreArm: 0.27,
    armR: 0.112,
    handR: 0.16,
    neckY: 0.66,
    neckR: 0.112,
    headR: 0.44,
    shoeL: 0.5,
    shoeW: 0.28,
  },
  // Alpha 1.7 (Lucien): tall and lean — longer legs, a narrow waist under a V of shoulders, a slightly smaller head
  // (1.7.1: the head 4% smaller again, 0.44 → 0.423)
  svelte: {
    hipY: 0.71,
    hipW: 0.135,
    thigh: 0.325,
    shin: 0.345,
    legR: 0.098,
    pelvisW: 0.44,
    pelvisH: 0.25,
    pelvisD: 0.32,
    spineY: 0.06,
    torsoH: 0.64,
    profile: [
      [0.25, 0],
      [0.26, 0.06],
      [0.285, 0.2],
      [0.34, 0.38],
      [0.355, 0.48],
      [0.32, 0.57],
      [0.2, 0.64],
      [0.001, 0.665],
    ],
    depth: 0.76,
    shoulderX: 0.37,
    shoulderY: 0.5,
    upperArm: 0.28,
    foreArm: 0.26,
    armR: 0.092,
    handR: 0.14,
    neckY: 0.62,
    neckR: 0.092,
    headR: 0.423,
    shoeL: 0.46,
    shoeW: 0.25,
  },
};

/**
 * Alpha 1.7.1 (Lucien): a head that is not a perfect ball — a touch wider across the cheekbones and
 * gently tapering toward the chin (an inverted egg), sculpted on the sphere's vertices so the outline
 * stays smooth. Still the roster's big stylised head, never narrow or long.
 */
function sculptedHead(R: number): BufferGeometry {
  const g = sph(R, 30, 22);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / R;
    const taper = Math.min(1, Math.max(0, (-y - 0.05) / 0.95));
    const cheek = Math.exp(-(((y + 0.12) / 0.15) ** 2));
    pos.setX(i, pos.getX(i) * (1 - 0.13 * taper ** 1.5) * (1 + 0.032 * cheek));
  }
  // (the sphere's own normals are kept: the change is gentle, and recomputing them would show the UV seam)
  return g;
}

/**
 * Alpha 1.9.7 (CRAX) — a carved head: the cheekbones a touch fuller and a soft hollow under them, made in the head's own
 * shape (no added pieces on the cheeks). Displaced along the sphere's radius; the normals are computed again and WELDED
 * across the UV seam (the duplicated seam vertices share one normal), so the gentle relief shows in the shading.
 */
function carvedHead(R: number): BufferGeometry {
  const g = sph(R, 34, 26);
  const pos = g.getAttribute('position');
  const v = new Vector3();
  const bump = (u: number, w: number, cu: number, cw: number, su: number, sw: number) => Math.exp(-(((u - cu) / su) ** 2) - (((w - cw) / sw) ** 2));
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const x = v.x / R;
    const y = v.y / R;
    const z = v.z / R;
    if (z <= 0.15) continue;
    const front = Math.min(1, (z - 0.15) / 0.35);
    const ax = Math.abs(x);
    // cheekbones: a little fuller just under the eyes, toward the sides; the hollow below them, never at the mouth
    const k = 0.016 * bump(ax, y, 0.6, -0.04, 0.17, 0.12) - 0.024 * bump(ax, y, 0.52, -0.33, 0.15, 0.13);
    v.multiplyScalar(1 + k * front);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  weldNormals(g);
  return g;
}

/** Normals computed again and WELDED across a UV seam (the duplicated seam vertices share one normal). */
function weldNormals(g: BufferGeometry): void {
  const pos = g.getAttribute('position');
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal');
  const keyOf = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const sum = new Map<string, Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const kk = keyOf(i);
    const n = sum.get(kk) ?? new Vector3();
    n.x += nrm.getX(i);
    n.y += nrm.getY(i);
    n.z += nrm.getZ(i);
    sum.set(kk, n);
  }
  for (let i = 0; i < pos.count; i++) {
    const n = sum.get(keyOf(i))!.clone().normalize();
    nrm.setXYZ(i, n.x, n.y, n.z);
  }
}

/**
 * Beta 2.3 (Opus) — STUBBLE WITHOUT A HARD EDGE. The 2.2 stubble was a darker half-shell just over the head (the front of
 * the lower face: θ 2.12…2.87 rad from the crown, the front half), so its upper edge drew a sharp line across the cheeks.
 * Now the head's own vertex colours take the stubble tone in that same region, fading over ~0.2 rad at the cheek line
 * and toward the ears. `g` is the head after PartSet.add (in the bone's space); `p`/`s` — the head's place and scale.
 */
function stubbleOn(g: BufferGeometry, stubble: number, skin: number, p: V3, s: V3): void {
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color');
  const a = new Color(skin);
  const b = new Color(stubble);
  const sm = (e0: number, e1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i < pos.count; i++) {
    const x = (pos.getX(i) - p[0]) / s[0];
    const y = (pos.getY(i) - p[1]) / s[1];
    const z = (pos.getZ(i) - p[2]) / s[2];
    const r = Math.hypot(x, y, z) || 1;
    const th = Math.acos(Math.max(-1, Math.min(1, y / r)));
    const w = sm(2.02, 2.24, th) * (1 - sm(2.8, 2.95, th)) * sm(-0.08, 0.16, z / r);
    if (w <= 0) continue;
    col.setXYZ(i, a.r + (b.r - a.r) * w, a.g + (b.g - a.g) * w, a.b + (b.b - a.b) * w);
  }
  col.needsUpdate = true;
}

/** An ellipsoid in a part's own space: centre and semi-axes (m). */
interface Blob {
  c: V3;
  a: V3;
}

/**
 * Beta 2.3 (Opus) — ONE SURFACE FOR THE HEAD, THE JAW AND THE CHIN. Until 2.2 a heavy fighter's square jaw and the
 * longer faces' jaw and chin were extra spheres pushed into the head; where their surfaces met the head's — almost
 * tangent on Bruno, Tank and Crash — the shading showed a crease across the cheeks. Now the head itself takes their shape:
 * along every direction from the head's centre its radius becomes a smooth maximum of its own and of each blob's surface
 * on the same ray (`k` — how wide the blend is). The silhouette is the one the parts made, with no seam; the normals
 * are computed again and welded (weldNormals).
 */
function unionHead(g: BufferGeometry, blobs: Blob[], k: number): BufferGeometry {
  const pos = g.getAttribute('position');
  const v = new Vector3();
  const smax = (a: number, b: number) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + (h * h * k) / 4;
  };
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const rh = v.length();
    if (rh < 1e-6) continue;
    const ux = v.x / rh;
    const uy = v.y / rh;
    const uz = v.z / rh;
    let r = rh;
    for (const b of blobs) {
      // |(t·u − c) / a|² = 1, the far root
      const px = ux / b.a[0];
      const py = uy / b.a[1];
      const pz = uz / b.a[2];
      const qx = b.c[0] / b.a[0];
      const qy = b.c[1] / b.a[1];
      const qz = b.c[2] / b.a[2];
      const A = px * px + py * py + pz * pz;
      const Bq = -2 * (px * qx + py * qy + pz * qz);
      const C = qx * qx + qy * qy + qz * qz - 1;
      const disc = Bq * Bq - 4 * A * C;
      if (disc < 0) continue;
      const t = (-Bq + Math.sqrt(disc)) / (2 * A);
      if (t > 0) r = smax(r, t);
    }
    if (r !== rh) pos.setXYZ(i, ux * r, uy * r, uz * r);
  }
  pos.needsUpdate = true;
  weldNormals(g);
  return g;
}

/** Alpha 1.7: turn an open shell inside out (reversed winding, normals flipped) — the lining of a collar. */
function insideOut(g: BufferGeometry): BufferGeometry {
  const idx = g.index;
  if (idx) {
    const a = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < a.length; i += 3) {
      const t = a[i + 1];
      a[i + 1] = a[i + 2];
      a[i + 2] = t;
    }
    idx.needsUpdate = true;
  }
  const n = g.getAttribute('normal');
  if (n) for (let i = 0; i < n.array.length; i++) (n.array as Float32Array)[i] *= -1;
  return g;
}

function torsoR(d: Dims, y: number): number {
  const p = d.profile;
  if (y <= p[0][1]) return p[0][0];
  for (let i = 1; i < p.length; i++) {
    if (y <= p[i][1]) {
      const t = (y - p[i - 1][1]) / (p[i][1] - p[i - 1][1]);
      return p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t;
    }
  }
  return p[p.length - 1][0];
}

/** Lathe slice of the torso profile between y0..y1, inflated by `off`. */
function torsoShell(d: Dims, y0: number, y1: number, off: number, phiStart = 0, phiLength = Math.PI * 2, closeTop = false): BufferGeometry {
  const pts: Vector2[] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const y = y0 + ((y1 - y0) * i) / steps;
    pts.push(new Vector2(torsoR(d, y) + off, y));
  }
  if (closeTop) pts.push(new Vector2(0.001, y1 + 0.02));
  const g = new LatheGeometry(pts, 26, phiStart, phiLength);
  g.scale(1, 1, d.depth);
  return g;
}

/** Horizontal ring hugging the torso at height y. */
function torsoRing(d: Dims, y: number, off: number, tube: number): BufferGeometry {
  const g = tor(torsoR(d, y) + off, tube, Math.PI * 2, 30);
  g.rotateX(Math.PI / 2);
  g.scale(1, 1, d.depth);
  g.translate(0, y, 0);
  return g;
}

/**
 * Beta 2.8 — a closed tube along a path of four-point cross-sections ([p0, p1, p2, p3] in order round the section):
 * FLINT's tricorn brim and his baldric. Each side of the section has its own vertices (crisp edges, smooth along the
 * path); `loop` joins the last section to the first, else both ends are capped. Faces point away from the section's
 * centre whatever order the points come in.
 */
function sectionTube(secs: V3[][], loop: boolean): BufferGeometry {
  const n = secs.length;
  const pos: number[] = [];
  const idx: number[] = [];
  const cen = (i: number): V3 => {
    const q = secs[i];
    return [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, (q[0][2] + q[1][2] + q[2][2] + q[3][2]) / 4];
  };
  const tri = (a: number, b: number, c: number, out: V3) => {
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    out[0] = uy * vz - uz * vy;
    out[1] = uz * vx - ux * vz;
    out[2] = ux * vy - uy * vx;
  };
  const nrm: V3 = [0, 0, 0];
  const segs = loop ? n : n - 1;
  for (let side = 0; side < 4; side++) {
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) pos.push(...secs[i][side], ...secs[i][(side + 1) % 4]);
    // which way round: compare the first face's normal with the way out of the section
    tri(base, base + 1, base + 3, nrm);
    const c0 = cen(0);
    const mx = (secs[0][side][0] + secs[0][(side + 1) % 4][0]) / 2 - c0[0];
    const my = (secs[0][side][1] + secs[0][(side + 1) % 4][1]) / 2 - c0[1];
    const mz = (secs[0][side][2] + secs[0][(side + 1) % 4][2]) / 2 - c0[2];
    const flip = nrm[0] * mx + nrm[1] * my + nrm[2] * mz < 0;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const a = base + i * 2;
      const b = a + 1;
      const c = base + j * 2 + 1;
      const e = base + j * 2;
      if (flip) idx.push(a, c, b, a, e, c);
      else idx.push(a, b, c, a, c, e);
    }
  }
  if (!loop) {
    for (const i of [0, n - 1]) {
      const base = pos.length / 3;
      for (const q of secs[i]) pos.push(...q);
      tri(base, base + 1, base + 2, nrm);
      const o = i === 0 ? cen(0) : cen(n - 1);
      const k = i === 0 ? cen(1) : cen(n - 2);
      const out = nrm[0] * (o[0] - k[0]) + nrm[1] * (o[1] - k[1]) + nrm[2] * (o[2] - k[2]);
      if (out < 0) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Beta 2.8 — FLINT's TRICORN brim: a band round the crown (inner radius `rIn`) cocked up on three sides — at the three
 * corners (one at the front, +Z) it reaches out to `rOut` almost flat, between them it is turned up into a wall `up`
 * high. Returns the brim (felt, `thick` thick) and the line of its outer edge (for the gold braid).
 */
export const TRICORN = { rIn: 0.97, rOut: 1.62, up: 0.6, corner: 1.7, thick: 0.014, y: 0.5, tilt: -0.07 };
function tricornBrim(R: number, seg = 96): { brim: BufferGeometry; edge: V3[] } {
  const T = TRICORN;
  const secs: V3[][] = [];
  const edge: V3[] = [];
  const rIn = R * T.rIn;
  for (let i = 0; i < seg; i++) {
    const th = (i / seg) * Math.PI * 2;
    const k = Math.pow((Math.cos(3 * th) + 1) / 2, T.corner);
    const ro = rIn + R * (T.rOut - T.rIn) * (0.16 + 0.84 * k);
    const ho = R * T.up * (1 - k) + R * 0.04;
    const sx = Math.sin(th);
    const sz = Math.cos(th);
    const inner: V3 = [rIn * sx, 0, rIn * sz];
    const outer: V3 = [ro * sx, ho, ro * sz];
    // the brim's own normal: across the band (inner → outer) × along it
    const ax = outer[0] - inner[0];
    const ay = outer[1] - inner[1];
    const az = outer[2] - inner[2];
    const tx = Math.cos(th);
    const tz = -Math.sin(th);
    let nx = ay * tz;
    let ny = az * tx - ax * tz;
    let nz = -ay * tx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx = (nx / nl) * T.thick;
    ny = (ny / nl) * T.thick;
    nz = (nz / nl) * T.thick;
    secs.push([inner, outer, [outer[0] - nx, outer[1] - ny, outer[2] - nz], [inner[0] - nx, inner[1] - ny, inner[2] - nz]]);
    edge.push([outer[0] - nx * 0.5, outer[1] - ny * 0.5, outer[2] - nz * 0.5]);
  }
  return { brim: sectionTube(secs, true), edge };
}

// ------------------------------------------------------------ geometry set
export type BoneName =
  | 'pelvis'
  | 'torso'
  | 'head'
  | 'upperArmL'
  | 'foreArmL'
  | 'upperArmR'
  | 'foreArmR'
  | 'thighL'
  | 'shinL'
  | 'thighR'
  | 'shinR'
  /** Beta 2.1: the shoes on their own ankle bone (the same geometry — it was merged into the shin) so a foot can stay flat. */
  | 'footL'
  | 'footR'
  | 'weaponR'
  | 'weaponL'
  /** Alpha 1.7: coat tails on their own light bone (they flare with speed). */
  | 'tail'
  /** Alpha 1.9.7 (CRAX): the wind-up key on his back and the crank of the CLOCKWORK RIFLE — each turns on its own. */
  | 'key'
  | 'crank';

interface BoneGeo {
  toon: BufferGeometry | null;
  glow: BufferGeometry | null;
}

export interface RigGeometry {
  look: LookDef;
  dims: Dims;
  bones: Record<BoneName, BoneGeo>;
  eyes: BufferGeometry;
  koEyes: BufferGeometry;
  brows: BufferGeometry;
  mouth: BufferGeometry;
  mouthOpen: BufferGeometry;
  eyePivot: V3;
  mouthPivot: V3;
  headCenterY: number;
  /** Muzzle points in weapon space per weapon bone. */
  muzzleR: V3 | null;
  muzzleL: V3 | null;
  weaponHand: V3;
}

const geoCache = new Map<string, RigGeometry>();

class Bones {
  private map = new Map<BoneName, { toon: PartSet; glow: PartSet }>();
  /** Beta 2.3: the look's material classes — the default of a bone and what a colour on it is (set by getRigGeometry). */
  material: ((bone: BoneName) => { def: number; classify: (color: number) => number }) | null = null;
  get(n: BoneName) {
    let b = this.map.get(n);
    if (!b) {
      b = { toon: new PartSet(true), glow: new PartSet() };
      const m = this.material?.(n);
      if (m) {
        b.toon.defMat = m.def;
        b.toon.classify = m.classify;
      }
      this.map.set(n, b);
    }
    return b;
  }
  t(n: BoneName) {
    return this.get(n).toon;
  }
  g(n: BoneName) {
    return this.get(n).glow;
  }
  /** The merged geometry of every bone — one bone a step (rigGeometrySteps). */
  *buildSteps(): Generator<void, Record<BoneName, BoneGeo>, void> {
    const names: BoneName[] = [
      'pelvis',
      'torso',
      'head',
      'upperArmL',
      'foreArmL',
      'upperArmR',
      'foreArmR',
      'thighL',
      'shinL',
      'thighR',
      'shinR',
      'footL',
      'footR',
      'weaponR',
      'weaponL',
      'tail',
      'key',
      'crank',
    ];
    const out = {} as Record<BoneName, BoneGeo>;
    for (const n of names) {
      const b = this.map.get(n);
      out[n] = { toon: b ? b.toon.build() : null, glow: b ? b.glow.build() : null };
      if (b) yield;
    }
    return out;
  }
}

const GLOW = 3.4;

/** Hue (0…1, circular), saturation and lightness of a colour. */
function hslOf(color: number): { h: number; s: number; l: number } {
  const o = { h: 0, s: 0, l: 0 };
  _c.set(color).getHSL(o);
  return o;
}

/** Is `color` a shade of `ref` (the same hue and saturation within a little, any lightness in the given share)? */
function shadeOf(color: number, ref: number, lo = 0.55, hi = 1.3): boolean {
  if (color === ref) return true;
  const a = hslOf(color);
  const b = hslOf(ref);
  const dh = Math.abs(a.h - b.h);
  // (a grey has no hue of its own: compare its lightness only)
  const hueOk = b.s < 0.06 ? a.s < 0.1 : Math.min(dh, 1 - dh) <= 0.022 && Math.abs(a.s - b.s) <= 0.16;
  return hueOk && a.l >= b.l * lo - 0.001 && a.l <= b.l * hi + 0.001;
}

/**
 * Beta 2.3 — the material classes of a look (materials.ts MAT), by bone and by colour, so the hundreds of parts need no
 * marking of their own: weapons (and CRAX's key and crank) are metal, shoes are gloss, the robot's head is metal; on
 * the head and the arms a shade of the skin colour is skin and a shade of the hair colour is hair; the gloves and a
 * boot's shaft are gloss; a gold buckle is metal. Everything else is cloth — the cel shading as it was.
 */
function lookMaterials(look: LookDef): (bone: BoneName) => { def: number; classify: (color: number) => number } {
  const skin = look.skin;
  const isSkin = (c: number) => !look.robot && shadeOf(c, skin, 0.6, 1.25);
  const isHair = (c: number) => shadeOf(c, look.hair.color, 0.5, 1.6) || shadeOf(c, look.hair.color2, 0.5, 1.6);
  const isShoe = (c: number) => shadeOf(c, look.shoes.main, 0.5, 1.6) || c === look.shoes.accent || c === look.shoes.sole;
  const isGold = (c: number) => c === 0xffc23a || c === 0xffd23a;
  return (bone) => {
    switch (bone) {
      case 'weaponR':
      case 'weaponL':
      case 'key':
      case 'crank':
        return { def: MAT.metal, classify: () => -1 };
      case 'footL':
      case 'footR':
        return { def: MAT.gloss, classify: () => -1 };
      case 'head':
        return { def: look.robot ? MAT.metal : MAT.cloth, classify: (c) => (look.robot ? -1 : isSkin(c) ? MAT.skin : isHair(c) ? MAT.hair : isGold(c) ? MAT.metal : -1) };
      case 'shinL':
      case 'shinR':
        // (a tall boot's shaft is built on the shin)
        return { def: MAT.cloth, classify: (c) => (look.shoes.boots && isShoe(c) ? MAT.gloss : -1) };
      case 'torso':
      case 'upperArmL':
      case 'upperArmR':
      case 'foreArmL':
      case 'foreArmR':
        return { def: MAT.cloth, classify: (c) => (isSkin(c) ? MAT.skin : c === look.gloves && !look.fingerless && !isSkin(c) ? MAT.gloss : isGold(c) ? MAT.metal : -1) };
      default:
        return { def: MAT.cloth, classify: (c) => (isGold(c) ? MAT.metal : -1) };
    }
  };
}

/** Looks whose rig geometry is being built a slice at a time (buildRigGeometrySlice). */
const building = new Map<string, Generator<void, RigGeometry, void>>();

/** A look's rig geometry (built once per look, then shared by every rig of it). */
export function getRigGeometry(lookId: string): RigGeometry {
  const cached = geoCache.get(lookId);
  if (cached) return cached;
  // one started in slices is finished here (the very same steps — the same geometry)
  const it = building.get(lookId) ?? rigGeometrySteps(lookId);
  building.delete(lookId);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

/**
 * Beta 2.9 FINAL POLISH: a look's rig geometry built a slice at a time — steps of the build until `budget` ms are spent
 * (at least one step); true once it is ready (in the cache). Building a look took 25–240 ms in one piece; the menus'
 * portrait queue (Game.pumpPortraits) builds it this way, a slice a frame, so no frame carries the whole build.
 */
export function buildRigGeometrySlice(lookId: string, budget: number): boolean {
  if (geoCache.has(lookId)) return true;
  let it = building.get(lookId);
  if (!it) {
    it = rigGeometrySteps(lookId);
    building.set(lookId, it);
  }
  const t = performance.now();
  for (;;) {
    if (it.next().done) {
      building.delete(lookId);
      return true;
    }
    if (performance.now() - t >= budget) return false;
  }
}

/**
 * The build itself, as steps (`yield` between the body's parts, the bones' merges, the finishing passes). Each step is
 * plain synchronous work on this look's own parts: drawn to the end in one go (getRigGeometry) or a slice at a time
 * (buildRigGeometrySlice), it makes the same geometry — `npm run geo29` checks every look against the accepted build.
 */
function* rigGeometrySteps(lookId: string): Generator<void, RigGeometry, void> {
  const look = LOOKS[lookId];
  const d = DIMS[look.body];
  const B = new Bones();
  const skin = look.skin;
  const skinDark = shade(skin, 0.86);
  B.material = lookMaterials(look);

  // ---------------------------------------------------------------- pelvis
  {
    const P = B.t('pelvis');
    const pm = look.pants.main;
    P.add(rbox(d.pelvisW, d.pelvisH, d.pelvisD, 0.11), pm, { p: [0, -0.03, 0] });
    // waistband
    const wb = tor(d.pelvisW * 0.47, 0.04, Math.PI * 2, 28);
    wb.rotateX(Math.PI / 2);
    wb.scale(1, 1, (d.pelvisD / d.pelvisW) * 1.05);
    P.add(wb, shade(pm, 0.6), { p: [0, d.pelvisH * 0.42, 0] });
    if (look.top.style === 'vest' || look.top.style === 'puffer' || look.top.style === 'pads') {
      P.add(rbox(0.12, 0.08, 0.04, 0.015), 0xffc23a, { p: [0, d.pelvisH * 0.42, d.pelvisD * 0.52] });
    }
    if (look.top.style === 'coat') {
      // showman coat tails: two flared flaps behind the hips with a gold hem
      const tm = look.top.main;
      for (const ss of [1, -1]) {
        const at = { p: [ss * 0.12, -0.2, -d.pelvisD * 0.52] as V3, r: [0.3, ss * 0.12, ss * 0.1] as V3 };
        P.add(rbox(0.2, 0.46, 0.035, 0.015), tm, at);
        P.add(rbox(0.205, 0.035, 0.04, 0.012), look.top.trim, { p: [at.p[0] + ss * 0.022, -0.42, -d.pelvisD * 0.52 - 0.07], r: at.r });
      }
      // side skirt panels so the coat reads as long from the side
      for (const ss of [1, -1]) {
        P.add(rbox(0.035, 0.34, 0.26, 0.014), tm, { p: [ss * (d.pelvisW * 0.52), -0.12, -0.03], r: [0.12, 0, ss * 0.08] });
      }
    }
    if (look.top.style === 'tailcoat') {
      // Alpha 1.7 (Lucien): the fitted jacket ends in a short flared hem over the hips; the long
      // tails hang from their own bone (below), the waistcoat's point shows between the front panels
      const tm = look.top.main;
      for (const ss of [1, -1]) {
        P.add(rbox(0.19, 0.17, 0.035, 0.015), tm, { p: [ss * 0.125, -0.05, d.pelvisD * 0.5 + 0.012], r: [-0.14, ss * 0.1, ss * 0.1] });
        P.add(rbox(0.03, 0.2, 0.22, 0.012), tm, { p: [ss * d.pelvisW * 0.52, -0.06, -0.03], r: [0.08, 0, ss * 0.1] });
      }
      P.add(rbox(0.07, 0.07, 0.02, 0.01), look.top.accent, { p: [0, 0.05, d.pelvisD * 0.5 + 0.01], r: [0, 0, Math.PI / 4] });
      // the coat tails: black outside, bordeaux lining inside, pointed metal-capped ends
      const TL = B.t('tail');
      const TLG = B.g('tail');
      for (const ss of [1, -1]) {
        const rot: V3 = [0, ss * 0.08, ss * 0.06];
        TL.add(rbox(0.15, 0.5, 0.03, 0.012), tm, { p: [ss * 0.08, -0.25, -0.012], r: rot });
        TL.add(rbox(0.12, 0.46, 0.012, 0.006), look.top.accent, { p: [ss * 0.08, -0.25, 0.008], r: rot });
        TL.add(rbox(0.105, 0.105, 0.03, 0.01), tm, { p: [ss * 0.095, -0.5, -0.012], r: [0, ss * 0.08, Math.PI / 4 + ss * 0.06] });
        TL.add(sph(0.018, 8, 6), look.top.trim, { p: [ss * 0.1, -0.575, -0.012] });
        TLG.add(rbox(0.006, 0.4, 0.008, 0.003), look.glow, { p: [ss * 0.152, -0.25, -0.012], r: rot }, GLOW * 0.55);
      }
    }
    if (look.top.style === 'tux' || look.top.style === 'blacktie') {
      // Alpha 1.9.8 (ACE): the dinner jacket's fitted skirt — the fronts open below the waist button and curve away
      // over the hips (a cutaway), side panels and a short back with a centre vent; a gold line on the front edges
      const tm = look.top.main;
      for (const ss of [1, -1]) {
        P.add(rbox(0.17, 0.15, 0.035, 0.015), tm, { p: [ss * 0.13, -0.06, d.pelvisD * 0.5 + 0.012], r: [-0.12, ss * 0.12, ss * 0.22] });
        P.add(rbox(0.012, 0.15, 0.037, 0.005), look.top.accent, { p: [ss * 0.05, -0.05, d.pelvisD * 0.5 + 0.018], r: [-0.12, ss * 0.12, ss * 0.22] });
        P.add(rbox(0.03, 0.17, 0.22, 0.012), tm, { p: [ss * d.pelvisW * 0.52, -0.06, -0.03], r: [0.06, 0, ss * 0.08] });
        P.add(rbox(0.13, 0.17, 0.03, 0.012), tm, { p: [ss * 0.075, -0.06, -d.pelvisD * 0.5 - 0.012], r: [0.08, 0, ss * 0.04] });
      }
    }
    if (look.top.style === 'pirate') {
      // Beta 2.8 (FLINT): the frock coat's long skirts — the fronts swing open over the hips (navy facings, gold edge),
      // side panels to the thigh, and the back skirts on the tail bone (they trail and flare like Lucien's tails)
      const tm = look.top.main;
      for (const ss of [1, -1]) {
        const fr: V3 = [-0.1, ss * 0.32, ss * 0.12];
        P.add(rbox(0.16, 0.36, 0.03, 0.014), tm, { p: [ss * 0.17, -0.15, d.pelvisD * 0.44], r: fr });
        P.add(rbox(0.045, 0.35, 0.034, 0.012), look.top.trim, { p: [ss * 0.105, -0.15, d.pelvisD * 0.47], r: fr });
        P.add(rbox(0.012, 0.35, 0.036, 0.005), look.top.accent, { p: [ss * 0.084, -0.15, d.pelvisD * 0.48], r: fr });
        P.add(rbox(0.035, 0.4, 0.26, 0.014), tm, { p: [ss * (d.pelvisW * 0.53), -0.17, -0.04], r: [0.1, 0, ss * 0.1] });
        P.add(rbox(0.037, 0.03, 0.26, 0.01), look.top.accent, { p: [ss * (d.pelvisW * 0.53 + 0.035 * 0.0), -0.36, -0.06], r: [0.1, 0, ss * 0.1] });
      }
      const TL = B.t('tail');
      for (const ss of [1, -1]) {
        const rot: V3 = [0, ss * 0.06, ss * 0.05];
        TL.add(rbox(0.19, 0.5, 0.032, 0.014), tm, { p: [ss * 0.1, -0.25, -0.012], r: rot });
        TL.add(rbox(0.16, 0.46, 0.012, 0.006), look.top.trim, { p: [ss * 0.1, -0.25, 0.01], r: rot });
        TL.add(rbox(0.195, 0.03, 0.036, 0.01), look.top.accent, { p: [ss * 0.1, -0.49, -0.012], r: rot });
        // two gold buttons at the top of the vent
        TL.add(sph(0.018, 8, 6), look.top.accent, { p: [ss * 0.03, -0.03, -0.03] });
      }
    }
    if (look.accessories.includes('cutlass')) {
      // Beta 2.8 (FLINT): a cutlass in its scabbard on the left hip, hanging back — brown leather with a brass locket and
      // chape, the brass knuckle-bow of the hilt forward at the hip (decoration only: he fights with the musket)
      const brass = look.top.accent;
      const leather = 0x2a1a10;
      const at: V3 = [d.pelvisW * 0.55, -0.02, 0.05];
      const tilt: V3 = [0.62, 0, 0.12];
      const sc = rbox(0.05, 0.62, 0.085, 0.022);
      sc.translate(0, -0.31, 0);
      P.add(sc, leather, { p: at, r: tilt }, 1, MAT.cloth);
      const loc = rbox(0.052, 0.07, 0.082, 0.015);
      loc.translate(0, -0.04, 0);
      P.add(loc, brass, { p: at, r: tilt }, 1, MAT.metal);
      const chape = rbox(0.05, 0.07, 0.08, 0.02);
      chape.translate(0, -0.6, 0);
      P.add(chape, brass, { p: at, r: tilt }, 1, MAT.metal);
      // the hilt: grip, a round pommel and the knuckle bow, up and forward from the locket
      const grip = cyl(0.02, 0.022, 0.12, 10);
      grip.translate(0, 0.06, 0);
      P.add(grip, 0x1a110b, { p: at, r: tilt }, 1, MAT.cloth);
      const pom = sph(0.03, 10, 8);
      pom.translate(0, 0.13, 0);
      P.add(pom, brass, { p: at, r: tilt }, 1, MAT.metal);
      const bow = tor(0.07, 0.009, Math.PI, 14);
      bow.rotateY(Math.PI / 2);
      bow.rotateX(-Math.PI / 2);
      bow.translate(0, 0.065, 0.0);
      P.add(bow, brass, { p: at, r: [tilt[0], tilt[1], tilt[2]], s: [1, 1, 0.75] }, 1, MAT.metal);
      const guard = rbox(0.05, 0.016, 0.13, 0.006);
      P.add(guard, brass, { p: at, r: tilt }, 1, MAT.metal);
      // the frog: a leather strap from the belt to the locket
      P.add(rbox(0.05, 0.1, 0.02, 0.008), leather, { p: [at[0] - 0.012, 0.06, at[2] - 0.03], r: [0, 0, 0.1] }, 1, MAT.gloss);
    }
  }
  yield;

  // ----------------------------------------------------------------- legs
  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? 1 : -1;
    const T = B.t(side === 'L' ? 'thighL' : 'thighR');
    const S = B.t(side === 'L' ? 'shinL' : 'shinR');
    const SG = B.g(side === 'L' ? 'shinL' : 'shinR');
    const pm = look.pants.main;
    const pa = look.pants.accent;
    const style = look.pants.style;
    const tr = d.legR * (style === 'cargo' ? 1.32 : style === 'track' ? 1.18 : style === 'tailored' ? 1.02 : 1.06);
    const sr = d.legR * (style === 'cargo' ? 1.18 : style === 'track' ? 1.08 : 0.96);
    T.add(cap(tr, d.thigh * 0.85), pm, { p: [0, -d.thigh * 0.5, 0] });
    S.add(cap(sr, d.shin * 0.62), pm, { p: [0, -d.shin * 0.45, 0] });
    if (style === 'track') {
      for (const off of [-0.03, 0.03]) {
        T.add(rbox(0.024, d.thigh * 0.95, 0.03, 0.01), pa, { p: [s * (tr - 0.006), -d.thigh * 0.5, off] });
        S.add(rbox(0.024, d.shin * 0.8, 0.03, 0.01), pa, { p: [s * (sr - 0.006), -d.shin * 0.45, off] });
      }
    } else if (style === 'tailored') {
      // Alpha 1.7 (Lucien): slim tailored trousers — a pressed crease, a thin bordeaux side stripe —
      // tucked into tall boots with a metal-buckled strap and a turned cuff under the knee
      T.add(rbox(0.012, d.thigh * 0.9, 0.012, 0.004), shade(pm, 0.6), { p: [0, -d.thigh * 0.5, tr * 0.97] });
      T.add(rbox(0.012, d.thigh * 0.95, 0.02, 0.005), pa, { p: [s * (tr - 0.004), -d.thigh * 0.5, 0] });
      const sm = look.shoes.main;
      S.add(cap(sr * 1.07, d.shin * 0.42), sm, { p: [0, -d.shin * 0.55, 0] });
      const cuff = tor(sr * 1.1, 0.022);
      cuff.rotateX(Math.PI / 2);
      S.add(cuff, shade(sm, 1.5), { p: [0, -d.shin * 0.2, 0] });
      S.add(rbox(sr * 2.5, 0.03, sr * 2.5, 0.01), shade(sm, 0.7), { p: [0, -d.shin * 0.46, 0] });
      S.add(rbox(0.03, 0.04, 0.02, 0.006), look.shoes.accent, { p: [s * sr * 1.2, -d.shin * 0.46, 0.02] });
      if (look.top.style === 'pirate') {
        // Beta 2.8 (FLINT): bucket-top boots — a wide folded cuff flaring out under the knee, a brass-buckled strap
        S.add(new CylinderGeometry(sr * 1.5, sr * 1.16, 0.13, 18, 1, true), shade(sm, 1.25), { p: [0, -d.shin * 0.16, 0] }, 1, MAT.gloss);
        S.add(insideOut(new CylinderGeometry(sr * 1.46, sr * 1.12, 0.128, 18, 1, true)), shade(sm, 0.8), { p: [0, -d.shin * 0.16, 0] }, 1, MAT.gloss);
        const lip = tor(sr * 1.5, 0.014, Math.PI * 2, 20);
        lip.rotateX(Math.PI / 2);
        S.add(lip, shade(sm, 1.4), { p: [0, -d.shin * 0.16 + 0.065, 0] }, 1, MAT.gloss);
        S.add(rbox(0.05, 0.05, 0.02, 0.008), look.shoes.accent, { p: [s * sr * 0.55, -d.shin * 0.46, sr * 1.0] }, 1, MAT.metal);
      }
    } else if (style === 'cargo') {
      T.add(rbox(0.08, 0.16, 0.2, 0.03), shade(pm, 0.8), { p: [s * (tr + 0.005), -d.thigh * 0.6, 0.0] });
      T.add(rbox(0.09, 0.045, 0.21, 0.015), pa, { p: [s * (tr + 0.012), -d.thigh * 0.6 + 0.08, 0.0] });
      // bunched cuff over the boot
      const cuff = tor(sr * 1.02, 0.045);
      cuff.rotateX(Math.PI / 2);
      S.add(cuff, shade(pm, 0.85), { p: [0, -d.shin + 0.27, 0] });
    } else {
      const cuff = tor(sr * 0.98, 0.034);
      cuff.rotateX(Math.PI / 2);
      S.add(cuff, pa, { p: [0, -d.shin + 0.24, 0] });
      const strap = tor(tr * 1.01, 0.022);
      strap.rotateX(Math.PI / 2);
      T.add(strap, pa, { p: [0, -d.thigh * 0.55, 0] });
      // little glow tab on joggers
      SG.add(rbox(0.02, 0.06, 0.03, 0.008), look.glow, { p: [s * sr * 0.95, -d.shin * 0.4, 0] }, GLOW * 0.7);
    }
    // knee pad hint for heavy fighters
    if (look.body === 'heavy') {
      S.add(sph(sr * 0.9, 12, 10), shade(pm, 0.75), { p: [0, -0.02, sr * 0.45], s: [1, 0.9, 0.7] });
    }

    // ---------------- shoes (built at ankle = ground)
    // Beta 2.1: on the foot bone, whose origin IS the ankle (g = 0 here = -d.shin on the shin before) — the same shapes
    const g = 0;
    const F = B.t(side === 'L' ? 'footL' : 'footR');
    const sw = d.shoeW;
    const sl = d.shoeL;
    const sm = look.shoes.main;
    const sa = look.shoes.accent;
    const so = look.shoes.sole;
    const boots = !!look.shoes.boots;
    F.add(rbox(sw, 0.1, sl, 0.045), so, { p: [0, g + 0.05, 0.07] });
    F.add(rbox(sw + 0.012, 0.035, sl + 0.012, 0.017), boots ? shade(so, 1.6) : sa, { p: [0, g + 0.105, 0.07] });
    const upH = boots ? 0.27 : 0.17;
    F.add(rbox(sw * 0.9, upH, sl * 0.78, 0.07), sm, { p: [0, g + 0.11 + upH / 2, 0.02] });
    F.add(sph(sw * 0.46, 14, 10), sm, { p: [0, g + 0.15, sl * 0.33], s: [1, 0.62, 1.08] });
    // toe cap
    F.add(sph(sw * 0.42, 12, 8), boots ? shade(sm, 0.75) : sa, { p: [0, g + 0.13, sl * 0.42], s: [1, 0.48, 0.8] });
    if (style === 'tailored') {
      // Alpha 1.7: polished dress boots — a slim pointed toe with a metal tip, a low heel
      F.add(sph(sw * 0.3, 10, 8), sa, { p: [0, g + 0.1, sl * 0.52], s: [0.9, 0.5, 0.9] });
      F.add(rbox(sw * 0.8, 0.08, 0.12, 0.02), shade(so, 1.4), { p: [0, g + 0.04, -sl * 0.3] });
      if (look.top.style === 'blacktie') {
        // Beta 2.7.5 (BLACK TIE): patent opera pumps — a flat grosgrain bow on the vamp
        for (const ss of [1, -1]) F.add(sph(sw * 0.17, 10, 8), 0x050506, { p: [ss * sw * 0.16, g + 0.2, sl * 0.24], s: [1.3, 0.55, 0.7], r: [0.45, 0, ss * 0.2] });
        F.add(sph(sw * 0.08, 8, 6), 0x050506, { p: [0, g + 0.205, sl * 0.25], s: [1, 0.9, 0.9] });
      }
    } else {
      // laces
      for (let i = 0; i < 3; i++) {
        F.add(rbox(sw * 0.62, 0.022, 0.035, 0.01), boots ? sa : 0xffffff, {
          p: [0, g + 0.23 + (boots ? 0.06 : 0) - i * 0.022, 0.06 + i * 0.06],
          r: [0.45, 0, 0],
        });
      }
      // side swoosh
      for (const ss of [1, -1]) {
        F.add(rbox(0.012, 0.045, sl * 0.5, 0.01), sa, { p: [ss * sw * 0.455, g + 0.17, 0.02], r: [-0.25, 0, 0] });
      }
    }
    // heel tab
    F.add(rbox(sw * 0.4, 0.09, 0.05, 0.02), sa, { p: [0, g + 0.24 + (boots ? 0.08 : 0), -sl * 0.36] });
    // collar
    const col = tor(sr * 1.05, 0.04);
    col.rotateX(Math.PI / 2);
    F.add(col, shade(sm, 0.7), { p: [0, g + 0.11 + upH, 0.0] });
    yield;
  }

  // ---------------------------------------------------------------- torso
  {
    const T = B.t('torso');
    const TG = B.g('torso');
    const top = look.top;
    const h = d.torsoH;
    switch (top.style) {
      case 'bomber': {
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(torsoShell(d, h * 0.68, h * 0.9, 0.012), top.accent);
        T.add(torsoRing(d, 0.03, 0.01, 0.05), top.trim);
        T.add(torsoRing(d, h * 0.62, 0.016, 0.016), top.accent);
        // zipper
        T.add(rbox(0.026, h * 0.78, 0.03, 0.01), 0xd9dde8, { p: [0, h * 0.44, torsoR(d, h * 0.44) * d.depth + 0.004] });
        // chest patch
        T.add(sph(0.06, 12, 8), top.accent, { p: [0.15, h * 0.62, torsoR(d, h * 0.62) * d.depth - 0.01], s: [1, 1, 0.35] });
        TG.add(sph(0.025, 8, 6), look.glow, { p: [0.15, h * 0.62, torsoR(d, h * 0.62) * d.depth + 0.012] }, GLOW);
        break;
      }
      case 'windbreaker': {
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(torsoShell(d, h * 0.38, h * 0.62, 0.012), top.accent);
        T.add(torsoRing(d, 0.03, 0.01, 0.05), top.trim);
        T.add(rbox(0.03, h * 0.8, 0.03, 0.01), top.trim, { p: [0, h * 0.44, torsoR(d, h * 0.44) * d.depth + 0.004] });
        // hood
        const hood = tor(0.2, 0.08, Math.PI, 18);
        hood.rotateX(-Math.PI / 2);
        hood.rotateY(Math.PI);
        T.add(hood, top.main, { p: [0, h * 0.92, -0.06], s: [1.15, 1, 1] });
        break;
      }
      case 'vest': {
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.inner);
        const gap = 0.75;
        // red front panels + black back
        T.add(torsoShell(d, 0.04, h * 0.88, 0.03, gap / 2, Math.PI * 0.62 - gap / 2), top.main);
        T.add(torsoShell(d, 0.04, h * 0.88, 0.03, Math.PI * 1.38, Math.PI * 0.62 - gap / 2), top.main);
        T.add(torsoShell(d, 0.04, h * 0.88, 0.032, Math.PI * 0.62, Math.PI * 0.76), top.accent);
        // white piping along the opening
        for (const ss of [1, -1]) {
          const a = (gap / 2) * ss;
          const r = torsoR(d, h * 0.45) + 0.035;
          T.add(cap(0.018, h * 0.7, 6), top.trim, { p: [Math.sin(a) * r, h * 0.46, Math.cos(a) * r * d.depth] });
          // pockets
          T.add(rbox(0.13, 0.11, 0.05, 0.025), shade(top.main, 0.75), {
            p: [Math.sin(0.62 * ss) * (r + 0.01), h * 0.22, Math.cos(0.62 * ss) * (r + 0.01) * d.depth],
            r: [0, 0.62 * ss, 0],
          });
        }
        // collar
        T.add(torsoRing(d, h * 0.9, 0.015, 0.05), top.main);
        break;
      }
      case 'puffer': {
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.inner);
        for (let i = 0; i < 4; i++) {
          const y = 0.08 + i * (h * 0.24);
          T.add(torsoRing(d, y, 0.04, 0.085), i % 2 ? top.main : shade(top.main, 0.9));
        }
        T.add(torsoRing(d, h * 0.9, 0.02, 0.07), top.trim);
        T.add(rbox(0.03, h * 0.82, 0.04, 0.012), top.accent, { p: [0, h * 0.44, torsoR(d, h * 0.44) * d.depth + 0.07] });
        break;
      }
      case 'tech': {
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.inner);
        const gap = 0.32;
        T.add(torsoShell(d, h * 0.3, h * 0.92, 0.022, gap / 2, Math.PI * 2 - gap), top.main);
        TG.add(torsoRing(d, h * 0.3, 0.026, 0.014), top.accent, {}, GLOW);
        // asymmetric chest panel
        T.add(rbox(0.16, 0.14, 0.04, 0.02), top.accent, {
          p: [-0.12, h * 0.66, torsoR(d, h * 0.66) * d.depth + 0.01],
          r: [0, -0.35, 0.2],
        });
        // high collar
        const col = cyl(0.2, 0.22, 0.14, 20);
        T.add(col, top.trim, { p: [0, h * 0.95, 0.0], s: [1, 1, 0.9] });
        TG.add(torsoRing(d, h * 0.86, 0.03, 0.01), top.accent, {}, GLOW);
        // belt straps
        T.add(torsoRing(d, h * 0.14, 0.02, 0.025), top.trim);
        break;
      }
      case 'racer': {
        // cropped racing jacket: twin stripes, open high collar, glowing star badge
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(torsoShell(d, 0, h * 0.14, 0.008), top.inner);
        T.add(torsoRing(d, h * 0.15, 0.014, 0.03), top.trim);
        for (const ss of [1, -1]) {
          const z = torsoR(d, h * 0.5) * d.depth;
          T.add(rbox(0.05, h * 0.66, 0.03, 0.012), top.accent, { p: [ss * 0.11, h * 0.52, z - 0.004], r: [0, ss * 0.3, 0] });
          T.add(rbox(0.016, h * 0.66, 0.03, 0.006), top.trim, { p: [ss * 0.155, h * 0.52, z - 0.018], r: [0, ss * 0.42, 0] });
        }
        T.add(rbox(0.022, h * 0.7, 0.026, 0.008), 0xd9dde8, { p: [0, h * 0.5, torsoR(d, h * 0.5) * d.depth + 0.004] });
        const collar = tor(0.19, 0.045, Math.PI * 1.6, 22);
        collar.rotateX(Math.PI / 2);
        collar.rotateY(Math.PI * 1.3);
        T.add(collar, top.trim, { p: [0, h * 0.94, 0], s: [1, 1.6, 0.92] });
        TG.add(rbox(0.05, 0.05, 0.012, 0.006), look.glow, { p: [-0.12, h * 0.68, torsoR(d, h * 0.68) * d.depth + 0.006], r: [0, -0.3, Math.PI / 4] }, GLOW);
        break;
      }
      case 'coat': {
        // long showman coat: gold lapels over a crimson shirt, double row of gold buttons, high collar
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(rbox(0.17, h * 0.34, 0.03, 0.02), top.inner, { p: [0, h * 0.75, zf(h * 0.75) - 0.004] });
        for (const ss of [1, -1]) {
          T.add(rbox(0.075, h * 0.52, 0.03, 0.012), top.accent, { p: [ss * 0.105, h * 0.66, zf(h * 0.66) + 0.002], r: [0, ss * 0.3, -ss * 0.36] });
          T.add(rbox(0.018, h * 0.52, 0.03, 0.006), top.trim, { p: [ss * 0.145, h * 0.67, zf(h * 0.67) - 0.006], r: [0, ss * 0.42, -ss * 0.36] });
          for (let i = 0; i < 3; i++) {
            const y = h * (0.12 + i * 0.12);
            T.add(sph(0.024, 10, 8), top.trim, { p: [ss * 0.08, y, zf(y) + 0.006] });
          }
        }
        T.add(torsoRing(d, 0.03, 0.012, 0.035), top.trim);
        const collar = tor(0.205, 0.05, Math.PI * 1.5, 22);
        collar.rotateX(Math.PI / 2);
        collar.rotateY(Math.PI * 1.25);
        T.add(collar, top.trim, { p: [0, h * 0.95, -0.01], s: [1, 1.7, 0.95] });
        TG.add(rbox(0.05, 0.05, 0.012, 0.006), top.trim, { p: [-0.15, h * 0.6, zf(h * 0.6) + 0.01], r: [0, -0.35, Math.PI / 4] }, GLOW);
        break;
      }
      case 'track': {
        // Alpha 1.5 (Kai): cropped early-2000s track jacket — navy body, turquoise colour-block
        // yoke, copper piping down the sides, a zip, a popped collar and a glowing trick-shot badge
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(torsoShell(d, h * 0.58, h * 0.84, 0.012), top.accent);
        T.add(torsoRing(d, h * 0.58, 0.016, 0.014), top.trim);
        T.add(torsoRing(d, 0.04, 0.012, 0.05), top.accent);
        // white tee showing under the cropped hem
        T.add(torsoShell(d, -0.02, 0.05, -0.01), top.inner);
        for (const ss of [1, -1]) {
          // copper piping down each side
          const a = ss * 1.45;
          const r = torsoR(d, h * 0.4) + 0.012;
          T.add(rbox(0.026, h * 0.62, 0.03, 0.01), top.trim, { p: [Math.sin(a) * r, h * 0.36, Math.cos(a) * r * d.depth], r: [0, a, 0] });
        }
        T.add(rbox(0.024, h * 0.8, 0.03, 0.01), 0xd9dde8, { p: [0, h * 0.44, zf(h * 0.44) + 0.004] });
        // popped collar: a tall open band
        const col = tor(0.2, 0.05, Math.PI * 1.55, 22);
        col.rotateX(Math.PI / 2);
        col.rotateY(Math.PI * 1.27);
        T.add(col, top.main, { p: [0, h * 0.96, -0.01], s: [1, 2.1, 0.94] });
        T.add(col.clone(), top.accent, { p: [0, h * 0.96 + 0.06, -0.01], s: [1.02, 0.5, 0.96] });
        // round badge with a bounce-arrow glow
        T.add(sph(0.062, 14, 10), top.trim, { p: [0.16, h * 0.68, zf(h * 0.68) - 0.012], s: [1, 1, 0.35] });
        TG.add(tor(0.034, 0.008, Math.PI * 1.3, 12), look.glow, { p: [0.16, h * 0.68, zf(h * 0.68) + 0.01], r: [0, 0, 0.6] }, GLOW);
        break;
      }
      case 'moto': {
        // Alpha 1.5 (Rina): cropped cream moto jacket — coral side panels, an asymmetric zip,
        // wide notched lapels over a graphite top and a belted waist with a silver buckle
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.inner);
        T.add(torsoShell(d, h * 0.08, h * 0.95, 0.02, 0.4, Math.PI * 2 - 0.8), top.main);
        for (const ss of [1, -1]) {
          T.add(torsoShell(d, h * 0.1, h * 0.62, 0.026, ss > 0 ? Math.PI * 0.32 : Math.PI * 1.43, Math.PI * 0.25), top.accent);
          // lapels folded open
          T.add(rbox(0.09, h * 0.36, 0.028, 0.014), top.main, { p: [ss * 0.115, h * 0.72, zf(h * 0.72) + 0.01], r: [0, ss * 0.32, -ss * 0.45] });
          T.add(rbox(0.016, h * 0.34, 0.03, 0.006), top.accent, { p: [ss * 0.16, h * 0.72, zf(h * 0.72) + 0.002], r: [0, ss * 0.42, -ss * 0.45] });
        }
        // asymmetric zip: from the left hip up to the right collarbone
        const zl = h * 0.78;
        const zip = rbox(0.022, zl, 0.026, 0.008);
        zip.rotateZ(0.38);
        T.add(zip, 0xc9ced8, { p: [0.04, h * 0.46, zf(h * 0.46) + 0.022] });
        // belt
        T.add(torsoRing(d, h * 0.12, 0.03, 0.03), top.trim);
        T.add(rbox(0.08, 0.06, 0.03, 0.012), 0xd9dde8, { p: [-0.12, h * 0.12, zf(h * 0.12) + 0.04], r: [0, -0.35, 0] });
        // shoulder straps (epaulettes)
        for (const ss of [1, -1]) T.add(rbox(0.06, 0.03, 0.2, 0.012), top.trim, { p: [ss * d.shoulderX * 0.82, d.shoulderY + 0.06, 0], r: [0, 0, -ss * 0.25] });
        break;
      }
      case 'tailcoat': {
        // Alpha 1.7 (Lucien): a fitted black tailcoat — a bordeaux waistcoat and a dark shirt in a deep V,
        // satin lapels with a thin crimson energy line along their edges, three metal clasps, a crimson brooch
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(rbox(0.2, h * 0.5, 0.03, 0.02), top.accent, { p: [0, h * 0.4, zf(h * 0.4) - 0.004] });
        T.add(rbox(0.1, h * 0.26, 0.03, 0.02), top.inner, { p: [0, h * 0.74, zf(h * 0.74) - 0.002] });
        // a black cravat at the throat over the pale shirt
        T.add(sph(0.05, 12, 10), shade(top.main, 1.3), { p: [0, h * 0.88, zf(h * 0.88) + 0.012], s: [1.25, 0.8, 0.6] });
        T.add(rbox(0.05, 0.1, 0.02, 0.01), shade(top.main, 1.3), { p: [0, h * 0.8, zf(h * 0.8) + 0.012] });
        for (const ss of [1, -1]) {
          const lr: V3 = [0, ss * 0.32, -ss * 0.3];
          T.add(rbox(0.085, h * 0.62, 0.03, 0.012), top.main, { p: [ss * 0.12, h * 0.58, zf(h * 0.58) + 0.006], r: lr });
          T.add(rbox(0.05, h * 0.56, 0.032, 0.01), shade(top.main, 1.7), { p: [ss * 0.116, h * 0.59, zf(h * 0.59) + 0.012], r: lr });
          TG.add(rbox(0.008, h * 0.54, 0.01, 0.003), look.glow, { p: [ss * 0.086, h * 0.58, zf(h * 0.58) + 0.022], r: lr }, GLOW * 0.7);
        }
        // three metal clasps across the waistcoat
        for (let i = 0; i < 3; i++) {
          const y = h * (0.2 + i * 0.11);
          T.add(rbox(0.11, 0.022, 0.025, 0.008), top.trim, { p: [0, y, zf(y) + 0.014] });
          T.add(sph(0.016, 8, 6), top.trim, { p: [0, y, zf(y) + 0.028] });
        }
        T.add(torsoRing(d, h * 0.14, 0.012, 0.022), shade(top.main, 0.7));
        // the crimson brooch under the cravat
        TG.add(sph(0.02, 12, 10), look.glow, { p: [0, h * 0.86, zf(h * 0.86) + 0.05], s: [1, 1.2, 0.6] }, GLOW * 0.5);
        T.add(tor(0.026, 0.007, Math.PI * 2, 14), top.trim, { p: [0, h * 0.86, zf(h * 0.86) + 0.042] });
        break;
      }
      case 'runner': {
        // Alpha 1.8.8 (RAY — NEON RUNNER): a cropped techwear runner jacket — a dark shell, an
        // electric-blue yoke and asymmetric chest panel, glowing cyan piping, a split high collar,
        // an LED chevron on the chest and reflective stripes across the back
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(torsoShell(d, h * 0.7, h * 0.93, 0.012), top.accent);
        T.add(torsoShell(d, h * 0.16, h * 0.7, 0.014, Math.PI * 1.7, Math.PI * 0.36), top.accent);
        T.add(torsoShell(d, -0.02, 0.06, -0.008), top.inner);
        TG.add(torsoRing(d, h * 0.7, 0.022, 0.009), top.trim, {}, GLOW);
        TG.add(torsoRing(d, h * 0.07, 0.02, 0.008), top.trim, {}, GLOW * 0.8);
        // zip with a glowing line
        T.add(rbox(0.026, h * 0.74, 0.03, 0.01), 0x0b0e1c, { p: [0.03, h * 0.44, zf(h * 0.44) + 0.006] });
        TG.add(rbox(0.008, h * 0.7, 0.012, 0.003), top.trim, { p: [0.03, h * 0.44, zf(h * 0.44) + 0.024] }, GLOW);
        // split high collar
        const collar = tor(0.19, 0.05, Math.PI * 1.5, 22);
        collar.rotateX(Math.PI / 2);
        collar.rotateY(Math.PI * 1.25);
        T.add(collar, top.main, { p: [0, h * 0.95, -0.01], s: [1, 1.9, 0.94] });
        // LED chevron on the left chest
        for (const k of [1, -1]) TG.add(rbox(0.062, 0.016, 0.012, 0.005), top.trim, { p: [0.155 + k * 0.022, h * 0.6, zf(h * 0.6) + 0.012], r: [0, 0.3, k * 0.62] }, GLOW);
        // reflective stripes across the back
        for (const y of [0.42, 0.52]) T.add(rbox(0.34, 0.03, 0.03, 0.012), top.accent, { p: [0, h * y, -zf(h * y) - 0.006] });
        // shoulder caps in electric blue
        for (const ss of [1, -1]) T.add(sph(0.11, 14, 10), top.accent, { p: [ss * d.shoulderX * 0.92, d.shoulderY + 0.03, 0], s: [1.2, 0.45, 1.05], r: [0, 0, -ss * 0.2] });
        break;
      }
      case 'idol': {
        // Alpha 1.9.5 (NIKA — STAGE IDOL): a cropped pearl stage jacket — lilac side panels, a glowing
        // pink heart on the chest, a mesh high collar, a lit hem and a lilac belt with a star buckle
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.inner);
        T.add(torsoShell(d, h * 0.26, h * 0.93, 0.018), top.main);
        for (const ss of [1, -1]) T.add(torsoShell(d, h * 0.3, h * 0.86, 0.024, ss > 0 ? Math.PI * 0.2 : Math.PI * 1.55, Math.PI * 0.25), top.trim);
        TG.add(torsoRing(d, h * 0.26, 0.022, 0.012), top.accent, {}, GLOW);
        // the heart: two lobes and a point, lit
        const hy = h * 0.64;
        const hz = zf(hy) + 0.02;
        for (const k of [1, -1]) TG.add(sph(0.034, 12, 10), top.accent, { p: [k * 0.03, hy + 0.012, hz], s: [1, 1, 0.45] }, GLOW);
        TG.add(rbox(0.05, 0.05, 0.02, 0.008), top.accent, { p: [0, hy - 0.022, hz - 0.004], r: [0, 0, Math.PI / 4] }, GLOW);
        // mesh high collar
        T.add(cyl(0.19, 0.21, 0.12, 20), top.trim, { p: [0, h * 0.95, 0], s: [1, 1, 0.9] });
        TG.add(torsoRing(d, h * 0.9, 0.016, 0.008), top.accent, {}, GLOW * 0.8);
        // belt with a star buckle
        T.add(torsoRing(d, h * 0.13, 0.026, 0.03), top.trim);
        TG.add(rbox(0.04, 0.04, 0.016, 0.006), 0xfff2a8, { p: [0, h * 0.13, zf(h * 0.13) + 0.03], r: [0, 0, Math.PI / 4] }, GLOW * 0.9);
        break;
      }
      case 'tunic': {
        // Alpha 1.9.7 (CRAX): a bordeaux parade tunic — a navy plastron edged in gold with two rows of gold buttons,
        // ivory cross belts with a brass buckle, a gold-braided high collar, a gold hem, and a brass gear on the chest
        // (TWELFTH STRIKE's clock face appears there)
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(rbox(0.2, h * 0.7, 0.03, 0.02), top.inner, { p: [0, h * 0.56, zf(h * 0.56) - 0.004] });
        for (const ss of [1, -1]) T.add(rbox(0.014, h * 0.7, 0.03, 0.006), top.accent, { p: [ss * 0.1, h * 0.56, zf(h * 0.56) + 0.004] });
        for (let i = 0; i < 4; i++) {
          const yy = h * (0.32 + i * 0.15);
          for (const ss of [1, -1]) T.add(sph(0.019, 10, 8), top.accent, { p: [ss * 0.06, yy, zf(yy) + 0.02], s: [1, 1, 0.6] });
        }
        for (const ss of [1, -1]) {
          T.add(rbox(0.05, h * 0.92, 0.02, 0.008), top.trim, { p: [ss * 0.02, h * 0.5, zf(h * 0.5) + 0.026], r: [0, 0, ss * 0.5] });
          T.add(rbox(0.05, h * 0.8, 0.02, 0.008), top.trim, { p: [ss * 0.04, h * 0.5, -zf(h * 0.5) - 0.012], r: [0, 0, -ss * 0.5] });
        }
        T.add(rbox(0.07, 0.07, 0.03, 0.012), top.accent, { p: [0, h * 0.5, zf(h * 0.5) + 0.042] });
        T.add(torsoRing(d, 0.035, 0.012, 0.04), top.accent);
        T.add(torsoRing(d, h * 0.16, 0.02, 0.026), top.trim);
        const collar = new CylinderGeometry(0.17, 0.19, 0.11, 22, 1, true);
        T.add(collar, top.main, { p: [0, h * 0.99, 0.005], s: [1, 1, 0.9] });
        const braid = tor(0.172, 0.014, Math.PI * 2, 24);
        braid.rotateX(Math.PI / 2);
        T.add(braid, top.accent, { p: [0, h * 1.04, 0.005], s: [1, 1, 0.9] });
        // the chest gear (glows faintly; TWELFTH STRIKE lights the dial over it)
        const gy = h * 0.74;
        T.add(cyl(0.05, 0.05, 0.016, 12), look.weaponDark, { p: [0.12, gy, zf(gy) + 0.012], r: [Math.PI / 2, 0, 0] });
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          T.add(rbox(0.018, 0.018, 0.016, 0.004), look.weaponDark, { p: [0.12 + Math.cos(a) * 0.055, gy + Math.sin(a) * 0.055, zf(gy) + 0.012], r: [0, 0, a] });
        }
        TG.add(sph(0.016, 8, 6), look.glow, { p: [0.12, gy, zf(gy) + 0.024], s: [1, 1, 0.4] }, GLOW * 0.8);
        break;
      }
      case 'pilot': {
        // Alpha 1.9.5 (VEGA — STAR PILOT): a navy flight suit — an orange harness crossing the chest, a
        // chest control unit with lit buttons, a padded white collar ring and a glowing mission patch
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(torsoShell(d, 0, h * 0.12, 0.008), top.inner);
        for (const ss of [1, -1]) {
          // shoulder-to-hip straps, crossing in front
          T.add(rbox(0.045, h * 0.86, 0.024, 0.01), top.accent, { p: [ss * 0.06, h * 0.5, zf(h * 0.5) + 0.006], r: [0, 0, ss * 0.42] });
          T.add(rbox(0.04, h * 0.7, 0.024, 0.01), top.accent, { p: [ss * 0.1, h * 0.52, -zf(h * 0.52) - 0.006], r: [0, 0, -ss * 0.18] });
        }
        T.add(torsoRing(d, h * 0.14, 0.03, 0.03), top.accent);
        // chest control unit
        const cy = h * 0.5;
        T.add(rbox(0.12, 0.08, 0.04, 0.014), 0x0c1220, { p: [0, cy, zf(cy) + 0.026] });
        for (const [bx, c] of [
          [-0.032, 0x5fd8ff],
          [0, 0xffd23a],
          [0.032, 0xff5a3c],
        ] as [number, number][])
          TG.add(sph(0.011, 8, 6), c, { p: [bx, cy + 0.01, zf(cy) + 0.048] }, GLOW);
        // padded collar ring
        const ring = tor(0.18, 0.045, Math.PI * 2, 22);
        ring.rotateX(Math.PI / 2);
        T.add(ring, top.trim, { p: [0, h * 0.95, 0], s: [1, 1, 0.92] });
        // mission patch on the left chest
        TG.add(cyl(0.032, 0.032, 0.012, 14), look.glow, { p: [0.13, h * 0.72, zf(h * 0.72) + 0.008], r: [Math.PI / 2, 0, 0] }, GLOW * 0.8);
        break;
      }
      case 'suit': {
        // Alpha 1.8.8 (BRUNO — CASINO BOSS): a heavy double-breasted black suit — wide peak lapels edged
        // in gold, a bordeaux shirt with a black tie and a gold clip, two rows of gold buttons, a
        // bordeaux pocket square, padded shoulders and a small glowing gold lapel pin
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(rbox(0.21, h * 0.36, 0.03, 0.02), top.inner, { p: [0, h * 0.77, zf(h * 0.77) - 0.004] });
        T.add(rbox(0.055, h * 0.34, 0.026, 0.012), 0x0d0d10, { p: [0, h * 0.72, zf(h * 0.72) + 0.012] });
        T.add(sph(0.034, 10, 8), 0x0d0d10, { p: [0, h * 0.88, zf(h * 0.88) + 0.012], s: [1.3, 0.8, 0.6] });
        T.add(rbox(0.075, 0.016, 0.02, 0.006), top.trim, { p: [0, h * 0.66, zf(h * 0.66) + 0.028] });
        for (const ss of [1, -1]) {
          const lr: V3 = [0, ss * 0.32, -ss * 0.34];
          T.add(rbox(0.1, h * 0.58, 0.03, 0.014), shade(top.main, 1.2), { p: [ss * 0.13, h * 0.62, zf(h * 0.62) + 0.006], r: lr });
          T.add(rbox(0.016, h * 0.56, 0.032, 0.006), top.accent, { p: [ss * 0.085, h * 0.62, zf(h * 0.62) + 0.014], r: lr });
          for (let i = 0; i < 3; i++) {
            const y = h * (0.14 + i * 0.11);
            T.add(sph(0.026, 10, 8), top.accent, { p: [ss * 0.085, y, zf(y) + 0.008] });
          }
          // padded shoulders
          T.add(sph(0.14, 14, 10), top.main, { p: [ss * d.shoulderX * 0.95, d.shoulderY + 0.03, 0], s: [1.25, 0.5, 1.1], r: [0, 0, -ss * 0.18] });
        }
        T.add(rbox(0.075, 0.042, 0.03, 0.01), top.inner, { p: [0.19, h * 0.67, zf(h * 0.67) + 0.004], r: [0, 0.32, 0.12] });
        T.add(torsoRing(d, 0.03, 0.012, 0.03), top.accent);
        TG.add(sph(0.022, 10, 8), look.glow, { p: [-0.17, h * 0.74, zf(h * 0.74) + 0.03] }, GLOW * 0.6);
        break;
      }
      case 'pirate': {
        // Beta 2.8 (FLINT): a burgundy frock coat open over a navy waistcoat — navy facings down both front edges with a gold
        // edge and gold buttons, a linen shirt and a ruffled jabot at the throat, a standing collar; a brown leather
        // baldric from the right shoulder across to the left hip (a brass buckle on the chest), an ochre sash under a
        // wide belt with a big brass buckle. Every layer is a slice of the torso's own surface (nothing floats in profile).
        const on = (phi: number, y: number, off: number): V3 => {
          const r = torsoR(d, y) + off;
          return [r * Math.sin(phi), y, r * Math.cos(phi) * d.depth];
        };
        const brass = top.accent;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.trim);
        const gap = 0.84;
        T.add(torsoShell(d, 0, h * 0.97, 0.016, gap / 2, Math.PI * 2 - gap), top.main);
        for (const ss of [1, -1]) {
          const a0 = ss > 0 ? gap / 2 : Math.PI * 2 - gap / 2 - 0.32;
          T.add(torsoShell(d, h * 0.04, h * 0.93, 0.025, a0, 0.32), top.trim);
          T.add(torsoShell(d, h * 0.04, h * 0.93, 0.028, ss > 0 ? gap / 2 : Math.PI * 2 - gap / 2 - 0.035, 0.035), brass, {}, 1, MAT.metal);
          for (let i = 0; i < 5; i++) {
            const y = h * (0.16 + i * 0.15);
            T.add(sph(0.02, 10, 8), brass, { p: on(ss * (gap / 2 + 0.19), y, 0.036), s: [1, 1, 0.7] }, 1, MAT.metal);
          }
        }
        // the shirt in the waistcoat's V and the jabot: three linen ruffles cascading down from the throat
        T.add(torsoShell(d, h * 0.7, h * 0.96, 0.006, -0.3, 0.6), top.inner, {}, 1, MAT.cloth);
        for (let i = 0; i < 3; i++) {
          const y = h * (0.9 - i * 0.075);
          T.add(sph(0.06 - i * 0.008, 14, 10), top.inner, { p: on(0, y, 0.026 + i * 0.004), s: [1.45, 0.62, 0.62], r: [0.3, 0, 0] }, 1, MAT.cloth);
        }
        // waistcoat buttons
        for (let i = 0; i < 4; i++) {
          const y = h * (0.22 + i * 0.11);
          T.add(sph(0.014, 8, 6), brass, { p: on(0, y, 0.008), s: [1, 1, 0.6] }, 1, MAT.metal);
        }
        // a standing collar, open at the front
        const collar = tor(0.2, 0.042, Math.PI * 1.45, 22);
        collar.rotateX(Math.PI / 2);
        collar.rotateY(Math.PI * 1.275);
        T.add(collar, top.main, { p: [0, h * 0.95, -0.012], s: [1, 1.5, 0.95] });
        // the baldric: a flat strap on the coat's surface along a tilted plane (high at the right shoulder, low at the left hip)
        {
          const secs: V3[][] = [];
          const N = 56;
          const yc = h * 0.5;
          const slope = 1.15;
          const off = 0.03;
          const hw = 0.032;
          for (let k = 0; k < N; k++) {
            const phi = (k / N) * Math.PI * 2;
            let y = yc;
            for (let it = 0; it < 4; it++) y = Math.min(h * 0.9, Math.max(h * 0.06, yc + slope * (torsoR(d, y) + off) * Math.sin(phi)));
            const c = on(phi, y, off);
            // the surface normal (an ellipse: x/r², z/(r·depth)²) and the strap's width along the tilted plane's slope
            const nx = Math.sin(phi);
            const nz = Math.cos(phi) / d.depth;
            const nl = Math.hypot(nx, nz) || 1;
            const n: V3 = [nx / nl, 0, nz / nl];
            const wv: V3 = [0, 1, 0];
            const th = 0.011;
            secs.push([
              [c[0] + wv[0] * hw + n[0] * th, c[1] + hw + n[1] * th, c[2] + n[2] * th],
              [c[0] - wv[0] * hw + n[0] * th, c[1] - hw + n[1] * th, c[2] + n[2] * th],
              [c[0] - wv[0] * hw, c[1] - hw, c[2]],
              [c[0] + wv[0] * hw, c[1] + hw, c[2]],
            ]);
          }
          T.add(sectionTube(secs, true), 0x4a2c18, {}, 1, MAT.gloss);
          const by = Math.min(h * 0.9, yc + slope * (torsoR(d, h * 0.62) + off) * Math.sin(-0.32));
          T.add(rbox(0.075, 0.085, 0.022, 0.01), brass, { p: on(-0.32, by, 0.046), r: [0, -0.3, 0] }, 1, MAT.metal);
          T.add(rbox(0.04, 0.05, 0.026, 0.006), 0x4a2c18, { p: on(-0.32, by, 0.05), r: [0, -0.3, 0] }, 1, MAT.gloss);
        }
        // the ochre sash and the wide belt over it, a big brass buckle in front
        T.add(torsoRing(d, h * 0.13, 0.026, 0.05), 0xc08a2e);
        T.add(torsoRing(d, h * 0.1, 0.04, 0.026), 0x3a2414, {}, 1, MAT.gloss);
        T.add(rbox(0.1, 0.08, 0.024, 0.012), brass, { p: on(0, h * 0.1, 0.064) }, 1, MAT.metal);
        T.add(rbox(0.05, 0.035, 0.028, 0.006), 0x3a2414, { p: on(0, h * 0.1, 0.068) }, 1, MAT.gloss);
        break;
      }
      case 'tux': {
        // Alpha 1.9.8 (ACE): a fitted cream dinner jacket — black-satin peak lapels piped in gold rolling down to one gold
        // waist button, a black shirt with a gold bow tie, structured shoulders, a turquoise pocket square and a small
        // glowing ace-of-spades pin on the left lapel; a gold line at the hem
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        // the shirt in the V of the lapels, its collar points and the bow tie
        T.add(rbox(0.16, h * 0.44, 0.03, 0.02), top.inner, { p: [0, h * 0.74, zf(h * 0.74) - 0.004] });
        for (const ss of [1, -1]) T.add(rbox(0.05, 0.035, 0.02, 0.008), top.inner, { p: [ss * 0.03, h * 0.95, zf(h * 0.95) + 0.01], r: [0, 0, ss * 0.55] });
        for (const ss of [1, -1]) T.add(sph(0.036, 10, 8), top.accent, { p: [ss * 0.034, h * 0.91, zf(h * 0.91) + 0.022], s: [1.25, 0.72, 0.5], r: [0, 0, ss * 0.32] });
        T.add(sph(0.016, 8, 6), shade(top.accent, 0.78), { p: [0, h * 0.91, zf(h * 0.91) + 0.03], s: [1, 1.2, 0.8] });
        for (const ss of [1, -1]) {
          const lr: V3 = [0, ss * 0.3, -ss * 0.36];
          // the satin lapel, its gold piping and the peak
          T.add(rbox(0.09, h * 0.52, 0.03, 0.014), top.trim, { p: [ss * 0.112, h * 0.64, zf(h * 0.64) + 0.008], r: lr });
          T.add(rbox(0.011, h * 0.5, 0.032, 0.005), top.accent, { p: [ss * 0.068, h * 0.64, zf(h * 0.64) + 0.016], r: lr });
          T.add(rbox(0.075, 0.045, 0.028, 0.01), top.trim, { p: [ss * 0.165, h * 0.87, zf(h * 0.87) + 0.004], r: [0, ss * 0.3, -ss * 0.95] });
          // structured shoulders (a fitted line, not padded)
          T.add(sph(0.12, 14, 10), top.main, { p: [ss * d.shoulderX * 0.95, d.shoulderY + 0.03, 0], s: [1.15, 0.46, 1.02], r: [0, 0, -ss * 0.18] });
        }
        // one gold waist button where the lapels meet
        T.add(sph(0.022, 10, 8), top.accent, { p: [0, h * 0.4, zf(h * 0.4) + 0.012] });
        // turquoise pocket square (right chest) and the glowing ace-of-spades pin (left lapel)
        T.add(rbox(0.07, 0.035, 0.022, 0.008), look.glow, { p: [0.17, h * 0.68, zf(h * 0.68) + 0.006], r: [0, 0.3, 0.1] });
        T.add(rbox(0.074, 0.012, 0.024, 0.004), top.accent, { p: [0.17, h * 0.655, zf(h * 0.655) + 0.008], r: [0, 0.3, 0.1] });
        TG.add(sph(0.016, 8, 6), look.glow, { p: [-0.15, h * 0.76, zf(h * 0.76) + 0.03], s: [1, 1.15, 0.6] }, GLOW * 0.7);
        TG.add(rbox(0.006, 0.014, 0.006, 0.002), look.glow, { p: [-0.15, h * 0.74, zf(h * 0.74) + 0.03] }, GLOW * 0.7);
        // (no hem band: a gold line round the waist read as a belt and cut the jacket in two)
        break;
      }
      case 'blacktie': {
        // Beta 2.7.5 (ACE — BLACK TIE): a black dinner jacket with satin SHAWL lapels — one smooth rolled curve from the
        // collar to the single button (ACE's cream jacket has notched peaks) — edged in platinum; a white dress shirt with
        // a pleated front and three onyx studs, a wing collar and a black satin bow tie; a white silk opera scarf over the
        // shoulders hanging down outside the lapels with a fringe; a white pocket square in three peaks and a platinum
        // ace-of-spades pin with a champagne glint; structured shoulders
        const zf = (y: number) => torsoR(d, y) * d.depth;
        // (2.7.5 release fix) Every trim of the front LIES ON the chest. The torso is an ellipse in section — off the centre
        // line its surface falls back — and it slopes in toward the neck; bars set flat at the centre's depth (zf) stood out
        // in profile: the scarf ends up to 19 cm off the body by the bow tie, the shirt front and the lapels' tops 9–12 cm.
        // `hug` places a part as T.add would and then bends it vertex by vertex onto the surface under it, `lift` m off it
        // (its normals turned with the bend); the front view stays the same — only the depth changes.
        const surf = (x: number, y: number) => d.depth * Math.sqrt(Math.max(0, torsoR(d, y) ** 2 - x * x));
        // (a part to be bent needs vertices across its faces: a rounded box has them only along its edges, so its flat
        // middle would cut through the bend into the jacket — the bent parts are boxes with an even grid of vertices)
        const slab = (w: number, hh: number, dz: number, ws: number, hs: number) => new BoxGeometry(w, hh, dz, ws, hs, 1);
        const hug = (g: BufferGeometry, x: number, y: number, lift: number, r: V3 = [0, 0, 0]): BufferGeometry => {
          g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, surf(x, y) + lift), new Quaternion().setFromEuler(new Euler(r[0], r[1], r[2])), new Vector3(1, 1, 1)));
          const pos = g.getAttribute('position');
          const nor = g.getAttribute('normal');
          const base = surf(x, y);
          const e = 0.004;
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i);
            const vy = pos.getY(i);
            pos.setZ(i, pos.getZ(i) + surf(vx, vy) - base);
            if (nor) {
              // the bend z += f(x, y) turns a normal by the inverse transpose: n' = (nx − fx·nz, ny − fy·nz, nz)
              const fx = (surf(vx + e, vy) - surf(vx - e, vy)) / (2 * e);
              const fy = (surf(vx, vy + e) - surf(vx, vy - e)) / (2 * e);
              const nx = nor.getX(i) - fx * nor.getZ(i);
              const ny = nor.getY(i) - fy * nor.getZ(i);
              const nz = nor.getZ(i);
              const l = Math.hypot(nx, ny, nz) || 1;
              nor.setXYZ(i, nx / l, ny / l, nz / l);
            }
          }
          return g;
        };
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        // the shirt in a deep V, its pleats and studs, the wing collar and the bow tie (layers from the body out: the shirt
        // +0.011, its pleats +0.016, the lapels +0.014 over the shirt's sides, the scarf +0.016…+0.030, the pin on the scarf)
        T.add(hug(slab(0.2, h * 0.5, 0.03, 6, 12), 0, h * 0.72, -0.004), top.inner);
        for (const x of [-0.05, -0.017, 0.017, 0.05]) T.add(hug(slab(0.005, h * 0.38, 0.006, 1, 10), x, h * 0.7, 0.013), shade(top.inner, 0.84));
        for (let i = 0; i < 3; i++) {
          const y = h * (0.56 + i * 0.1);
          T.add(sph(0.012, 8, 6), 0x0a0a0d, { p: [0, y, zf(y) + 0.016], s: [1, 1, 0.6] });
          T.add(tor(0.012, 0.003, Math.PI * 2, 10), top.accent, { p: [0, y, zf(y) + 0.017] });
        }
        for (const ss of [1, -1]) T.add(rboxLo(0.05, 0.03, 0.02, 0.008), top.inner, { p: [ss * 0.034, h * 0.955, surf(ss * 0.034, h * 0.955) + 0.012], r: [0.25, 0, ss * 0.75] });
        // the bow tie close on the collar (it stood 5.5 cm out; now ~3 cm in front of the shirt), the knot over its wings
        for (const ss of [1, -1]) T.add(sph(0.05, 12, 8), 0x0b0b0f, { p: [ss * 0.048, h * 0.875, surf(ss * 0.048, h * 0.875) + 0.02], s: [1.3, 0.8, 0.42], r: [0, 0, ss * 0.26] });
        T.add(sph(0.02, 8, 6), top.trim, { p: [0, h * 0.875, zf(h * 0.875) + 0.03], s: [1, 1.25, 0.8] });
        const silk = 0xf1ece2;
        for (const ss of [1, -1]) {
          // the shawl lapel: one long smooth band of satin from the collar to the button (no notch, no peak), the rolled
          // collar rounding over at the top, a fine platinum edge along its inside — laid on the chest (hug), so the
          // turn toward the sides that a Y rotation gave it comes from the chest's own curve now
          T.add(hug(slab(0.085, h * 0.56, 0.022, 4, 12), ss * 0.108, h * 0.64, 0.003, [0, 0, -ss * 0.34]), top.trim);
          T.add(hug(slab(0.009, h * 0.54, 0.024, 1, 12), ss * 0.07, h * 0.64, 0.007, [0, 0, -ss * 0.34]), top.accent);
          T.add(sph(0.062, 12, 8), top.trim, { p: [ss * 0.12, h * 0.93, surf(ss * 0.12, h * 0.93) + 0.004], s: [1, 0.62, 0.55], r: [0, 0, -ss * 0.5] });
          // structured shoulders
          T.add(sph(0.12, 14, 10), top.main, { p: [ss * d.shoulderX * 0.95, d.shoulderY + 0.03, 0], s: [1.15, 0.46, 1.02], r: [0, 0, -ss * 0.18] });
          // the white silk opera scarf: from the neck it falls open over the chest, outside the lapels, widening a little
          // to a fringed end at the waist; a soft fold runs down its middle — lying on the lapels and the chest (hug)
          T.add(hug(slab(0.085, h * 0.62, 0.014, 4, 14), ss * 0.175, h * 0.66, 0.023, [0, 0, ss * 0.13]), silk);
          T.add(hug(slab(0.012, h * 0.6, 0.016, 1, 14), ss * 0.177, h * 0.66, 0.026, [0, 0, ss * 0.13]), shade(silk, 0.86));
          for (let f = 0; f < 5; f++) {
            const fx = ss * (0.17 + (f - 2) * 0.016) + ss * 0.04;
            T.add(hug(rboxLo(0.008, 0.04, 0.008, 0.002), fx, h * 0.34, 0.02), shade(silk, 0.9));
          }
        }
        // the scarf round the back of the neck (seen above the shoulders)
        const neck = tor(0.12, 0.032, Math.PI * 1.1, 18);
        neck.rotateX(Math.PI / 2);
        T.add(neck, silk, { p: [0, h * 0.99, -0.02], r: [0, Math.PI * 0.95, 0] });
        // one satin-covered button where the lapels meet
        T.add(sph(0.022, 10, 8), top.trim, { p: [0, h * 0.4, zf(h * 0.4) + 0.012] });
        T.add(tor(0.022, 0.004, Math.PI * 2, 12), top.accent, { p: [0, h * 0.4, zf(h * 0.4) + 0.014] });
        // the white pocket square in three peaks (right chest) and the platinum ace-of-spades pin (left lapel)
        for (let k = 0; k < 3; k++) T.add(hug(rboxLo(0.026, 0.04, 0.012, 0.004), 0.15 + k * 0.022, h * 0.69 + (k === 1 ? 0.012 : 0), 0.006, [0, 0, Math.PI / 4]), top.inner);
        T.add(hug(rboxLo(0.08, 0.012, 0.024, 0.004), 0.17, h * 0.665, 0.006, [0, 0, 0.1]), top.trim);
        // (the pin sits on the scarf there: just in front of its face)
        T.add(sph(0.017, 8, 6), top.accent, { p: [-0.15, h * 0.77, surf(-0.15, h * 0.77) + 0.032], s: [1, 1.15, 0.6] });
        T.add(rboxLo(0.007, 0.016, 0.007, 0.002), top.accent, { p: [-0.15, h * 0.75, surf(-0.15, h * 0.75) + 0.032] });
        TG.add(sph(0.007, 6, 4), look.glow, { p: [-0.15, h * 0.775, surf(-0.15, h * 0.775) + 0.043] }, GLOW * 0.9);
        break;
      }
      case 'hustler': {
        // Alpha 1.9.8 (KAI — CUE MASTER): a pool-hall ace — a cream shirt with an open collar, an emerald waistcoat in a
        // V over it with a mahogany back and three brass buttons, a loose dark tie, a brass watch chain to the pocket and a
        // small 8-ball pin with a chalk-blue glint
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.inner);
        // the waistcoat: closed below, open in a V above, its back in mahogany
        T.add(torsoShell(d, 0.02, h * 0.5, 0.016), top.main);
        T.add(torsoShell(d, h * 0.5, h * 0.86, 0.016, 0.42, Math.PI * 2 - 0.84), top.main);
        T.add(torsoShell(d, 0.04, h * 0.84, 0.02, Math.PI - 0.95, 1.9), top.trim);
        for (const ss of [1, -1]) T.add(rbox(0.05, h * 0.42, 0.028, 0.012), top.main, { p: [ss * 0.07, h * 0.66, zf(h * 0.66) + 0.008], r: [0, ss * 0.25, -ss * 0.34] });
        T.add(torsoRing(d, 0.035, 0.018, 0.022), shade(top.main, 0.75));
        for (let i = 0; i < 3; i++) {
          const y = h * (0.14 + i * 0.12);
          T.add(sph(0.019, 10, 8), top.accent, { p: [0, y, zf(y) + 0.02], s: [1, 1, 0.6] });
        }
        // the open shirt collar and the loose tie
        for (const ss of [1, -1]) T.add(rbox(0.07, 0.035, 0.02, 0.008), top.inner, { p: [ss * 0.045, h * 0.95, zf(h * 0.95) + 0.006], r: [0.2, 0, ss * 0.6] });
        T.add(sph(0.028, 10, 8), 0x1a1410, { p: [0, h * 0.89, zf(h * 0.89) + 0.018], s: [1.2, 0.9, 0.6] });
        T.add(rbox(0.045, h * 0.3, 0.018, 0.01), 0x1a1410, { p: [0.008, h * 0.72, zf(h * 0.72) + 0.014], r: [0.05, 0, -0.06] });
        // the watch chain from the middle button to the side pocket
        T.add(tor(0.07, 0.006, Math.PI, 12), top.accent, { p: [0.075, h * 0.26, zf(h * 0.26) + 0.022], r: [0, 0.1, Math.PI] });
        // the 8-ball pin on the left side of the waistcoat
        const py = h * 0.62;
        T.add(sph(0.026, 12, 10), 0x111114, { p: [-0.15, py, zf(py) + 0.012], s: [1, 1, 0.7] });
        T.add(sph(0.011, 8, 6), 0xf2ead8, { p: [-0.148, py + 0.004, zf(py) + 0.03], s: [1, 1, 0.5] });
        TG.add(sph(0.006, 6, 4), look.glow, { p: [-0.14, py + 0.016, zf(py) + 0.032] }, GLOW * 0.8);
        break;
      }
      case 'nomad': {
        // Alpha 1.9.8 (RINA — DUNE MIRAGE): a desert courier's wrap jacket — sand, a terracotta panel wrapping across the
        // chest from the right shoulder to the left hip, the indigo under-layer at the neck, a hood lying on the shoulders,
        // a leather sash with a brass buckle set with turquoise and three turquoise bead charms at the hip
        const zf = (y: number) => torsoR(d, y) * d.depth;
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(torsoShell(d, h * 0.86, h, 0.006, -0.5, 1.0), top.inner);
        T.add(rbox(0.15, h * 0.98, 0.03, 0.014), top.accent, { p: [-0.02, h * 0.5, zf(h * 0.5) + 0.012], r: [0, 0, 0.48] });
        T.add(rbox(0.016, h * 0.98, 0.032, 0.006), top.trim, { p: [0.05, h * 0.52, zf(h * 0.52) + 0.018], r: [0, 0, 0.48] });
        // the hood: a soft fold lying round the back of the neck
        T.add(sph(0.2, 16, 12, ), top.main, { p: [0, h * 0.97, -0.12], s: [1.25, 0.55, 0.85] });
        T.add(tor(0.17, 0.03, Math.PI * 1.2, 18), shade(top.main, 0.82), { p: [0, h * 1.0, -0.06], r: [Math.PI / 2, 0, Math.PI * 1.1], s: [1.1, 1, 0.9] });
        // the sash, its buckle and the bead charms
        T.add(torsoRing(d, h * 0.16, 0.024, 0.032), top.trim);
        const by = h * 0.16;
        T.add(rbox(0.07, 0.06, 0.026, 0.012), 0xc8a050, { p: [0.05, by, zf(by) + 0.034] });
        TG.add(sph(0.016, 10, 8), look.glow, { p: [0.05, by, zf(by) + 0.05], s: [1, 1, 0.6] }, GLOW * 0.8);
        for (let k = 0; k < 3; k++) {
          T.add(rbox(0.006, 0.05, 0.006, 0.002), top.trim, { p: [-0.13 + k * 0.022, by - 0.05, zf(by) + 0.02] });
          TG.add(sph(0.012, 8, 6), look.glow, { p: [-0.13 + k * 0.022, by - 0.08, zf(by) + 0.022] }, GLOW * 0.6);
        }
        // stitched leather patch on the left shoulder
        T.add(rbox(0.09, 0.07, 0.024, 0.01), top.trim, { p: [-0.17, h * 0.84, zf(h * 0.84) - 0.01], r: [0, -0.4, 0] });
        break;
      }
      case 'pads': {
        // sleeveless jersey with a hazard-stripe badge (shoulder pads below)
        T.add(torsoShell(d, 0, h, 0, 0, Math.PI * 2, true), top.main);
        T.add(torsoRing(d, 0.03, 0.012, 0.05), top.accent);
        T.add(torsoRing(d, h * 0.56, 0.014, 0.034), top.accent);
        T.add(torsoRing(d, h * 0.49, 0.014, 0.014), top.trim);
        const z = torsoR(d, h * 0.28) * d.depth;
        T.add(rbox(0.24, 0.18, 0.03, 0.03), top.accent, { p: [0, h * 0.28, z] });
        for (const dx of [-0.05, 0.05]) T.add(rbox(0.035, 0.17, 0.03, 0.01), top.trim, { p: [dx, h * 0.28, z + 0.01], r: [0, 0, 0.55] });
        for (const ss of [1, -1]) {
          T.add(rbox(0.05, 0.22, 0.03, 0.014), top.accent, { p: [ss * 0.08, h * 0.82, torsoR(d, h * 0.82) * d.depth + 0.004], r: [0, 0, ss * 0.5] });
        }
        break;
      }
    }
    // neck
    T.add(cyl(d.neckR, d.neckR * 1.1, 0.16, 14), skinDark, { p: [0, d.neckY - 0.02, 0] });

    // Alpha 1.9.5: STAGE IDOL epaulettes with a little lit star; STAR PILOT padded shoulder blocks
    if (top.style === 'idol') {
      for (const ss of [1, -1]) {
        T.add(sph(d.armR * 1.55, 12, 10), top.trim, { p: [ss * d.shoulderX, d.shoulderY + 0.05, 0], s: [1.15, 0.5, 1] });
        TG.add(rbox(0.03, 0.03, 0.012, 0.004), 0xfff2a8, { p: [ss * d.shoulderX, d.shoulderY + 0.1, 0.04], r: [0, 0, Math.PI / 4] }, GLOW * 0.9);
      }
    }
    if (top.style === 'pilot') {
      for (const ss of [1, -1]) T.add(rbox(0.13, 0.05, 0.16, 0.02), top.inner, { p: [ss * d.shoulderX, d.shoulderY + 0.06, 0], r: [0, 0, -ss * 0.25] });
    }
    // Alpha 1.9.7 (CRAX): gold epaulettes with a short fringe
    if (top.style === 'tunic') {
      for (const ss of [1, -1]) {
        T.add(rbox(0.15, 0.04, 0.17, 0.018), top.accent, { p: [ss * d.shoulderX, d.shoulderY + 0.07, 0], r: [0, 0, -ss * 0.22] });
        for (let k = 0; k < 5; k++) T.add(rbox(0.014, 0.05, 0.014, 0.004), top.accent, { p: [ss * (d.shoulderX + 0.07), d.shoulderY + 0.03, -0.06 + k * 0.03], r: [0, 0, -ss * 0.22] });
      }
    }
    // shoulder pads for tech / puffer
    if (top.style === 'tech') {
      for (const ss of [1, -1]) {
        T.add(sph(d.armR * 1.6, 12, 10), top.accent, { p: [ss * d.shoulderX, d.shoulderY + 0.05, 0], s: [1.1, 0.6, 1] });
      }
    }
    // big armoured pads: the jersey's signature silhouette
    if (top.style === 'pads') {
      for (const ss of [1, -1]) {
        const at = { p: [ss * d.shoulderX * 0.94, d.shoulderY + 0.1, 0] as V3, r: [0, 0, -ss * 0.32] as V3 };
        T.add(sph(0.25, 16, 12), top.accent, { ...at, s: [1.15, 0.6, 1.05] });
        const rim = tor(0.235, 0.03, Math.PI * 2, 24);
        rim.rotateX(Math.PI / 2);
        T.add(rim, top.trim, { p: [at.p[0], at.p[1] - 0.04, 0], r: at.r, s: [1.15, 1, 1.05] });
        T.add(sph(0.2, 14, 10), shade(top.accent, 0.62), { p: [at.p[0], at.p[1] - 0.07, 0], r: at.r, s: [1.1, 0.42, 1.0] });
      }
    }

    // gold epaulettes with fringe: the champion's coat silhouette
    if (top.style === 'coat') {
      for (const ss of [1, -1]) {
        const ex = ss * d.shoulderX * 0.96;
        const ey = d.shoulderY + 0.07;
        T.add(sph(0.16, 14, 10), top.accent, { p: [ex, ey, 0], s: [1.25, 0.42, 1.08], r: [0, 0, -ss * 0.22] });
        const rim = tor(0.16, 0.022, Math.PI * 2, 20);
        rim.rotateX(Math.PI / 2);
        T.add(rim, top.trim, { p: [ex, ey - 0.02, 0], r: [0, 0, -ss * 0.22], s: [1.25, 1, 1.08] });
        for (let i = -2; i <= 2; i++) T.add(rbox(0.02, 0.075, 0.02, 0.008), top.trim, { p: [ex + ss * 0.19, ey - 0.08, i * 0.055], r: [0, 0, -ss * 0.22] });
      }
    }
    // Alpha 1.7 (Lucien): the high vampire collar — a flared stand rising behind the head, black
    // outside, bordeaux inside, a crimson glow on its rim; structured shoulders with a dark-metal edge
    if (top.style === 'tailcoat') {
      // (an elliptic flare: wings to the sides, so the bordeaux lining shows beside the head from the front;
      // 1.7.1: 19% lower, slimmer, the wings swept further back and out — it frames the head, never covers it)
      const open = 2.0;
      const H = 0.39;
      const at: PartOpts = { p: [0, h * 0.9 + H / 2, -0.04], r: [-0.24, 0, 0], s: [1.38, 1, 0.8] };
      T.add(new CylinderGeometry(0.5, 0.2, H, 28, 1, true, open / 2, Math.PI * 2 - open), top.main, at);
      T.add(insideOut(new CylinderGeometry(0.487, 0.19, H * 0.98, 28, 1, true, open / 2, Math.PI * 2 - open)), top.accent, at);
      const rim = tor(0.5, 0.009, Math.PI * 2 - open, 30);
      rim.rotateX(Math.PI / 2);
      rim.rotateY(Math.PI * 1.5 - open / 2);
      rim.translate(0, H / 2, 0);
      TG.add(rim, look.glow, at, GLOW * 0.6);
      for (const ss of [1, -1]) {
        T.add(sph(0.13, 14, 10), top.main, { p: [ss * d.shoulderX * 0.95, d.shoulderY + 0.04, 0], s: [1.2, 0.5, 1.05], r: [0, 0, -ss * 0.18] });
        T.add(rbox(0.16, 0.02, 0.21, 0.008), top.trim, { p: [ss * d.shoulderX * 0.98, d.shoulderY + 0.085, 0], r: [0, 0, -ss * 0.25] });
      }
    }
    // championship belt worn over the coat
    if (look.accessories.includes('belt')) {
      T.add(torsoRing(d, 0.06, 0.02, 0.05), 0x2a1d10);
      const bz = torsoR(d, 0.06) * d.depth + 0.04;
      T.add(sph(0.13, 20, 14), 0xffc23a, { p: [0, 0.07, bz], s: [1.45, 0.95, 0.28] });
      T.add(sph(0.1, 18, 12), 0xffe9a0, { p: [0, 0.07, bz + 0.02], s: [1.3, 0.8, 0.22] });
      TG.add(sph(0.045, 12, 10), 0xff3a4a, { p: [0, 0.07, bz + 0.045], s: [1, 1, 0.45] }, GLOW * 0.8);
      for (const ss of [1, -1]) T.add(rbox(0.08, 0.075, 0.03, 0.015), 0xd8a23a, { p: [ss * 0.24, 0.065, torsoR(d, 0.06) * d.depth * 0.86], r: [0, ss * 0.7, 0] });
    }

    // accessories on torso
    if (look.accessories.includes('headphones')) {
      const band = tor(0.25, 0.035, Math.PI * 1.1, 20);
      band.rotateX(Math.PI / 2);
      band.rotateY(-Math.PI * 0.05);
      const dark = look.id === 'dex' ? 0x15151a : 0xf2f4fa;
      T.add(band, dark, { p: [0, d.neckY - 0.02, 0.0], r: [-0.25, 0, 0] });
      for (const ss of [1, -1]) {
        const cup = cyl(0.1, 0.1, 0.07, 18);
        cup.rotateZ(Math.PI / 2);
        T.add(cup, dark, { p: [ss * 0.24, d.neckY - 0.04, 0.06], r: [0, 0, 0] });
        T.add(sph(0.07, 12, 8), look.top.accent, { p: [ss * 0.28, d.neckY - 0.04, 0.06], s: [0.5, 1, 1] });
      }
    }
    if (look.accessories.includes('choker')) {
      // Alpha 1.5 (Rina): graphite choker with a small glowing coral stone
      const ch = tor(d.neckR * 1.18, 0.022, Math.PI * 2, 24);
      ch.rotateX(Math.PI / 2);
      T.add(ch, look.top.trim, { p: [0, d.neckY - 0.03, 0.005] });
      TG.add(sph(0.026, 10, 8), look.glow, { p: [0, d.neckY - 0.045, d.neckR * 1.2], s: [1, 1.2, 0.6] }, GLOW);
    }
    if (look.accessories.includes('scarf')) {
      // Alpha 1.9.8 (DUNE MIRAGE): an indigo desert scarf wound round the neck, one end hanging over the chest with a
      // turquoise fringe
      // (low on the shoulders and out in front: the big head hides anything right under the chin)
      const sc = look.top.inner;
      const wind = tor(d.neckR * 1.75, 0.06, Math.PI * 2, 24);
      wind.rotateX(Math.PI / 2);
      T.add(wind, sc, { p: [0, d.neckY - 0.1, 0.02], s: [1.05, 1, 0.95] });
      T.add(sph(0.07, 12, 10), shade(sc, 1.2), { p: [-0.09, d.neckY - 0.15, torsoR(d, d.neckY - 0.15) * d.depth + 0.02], s: [1.1, 0.85, 0.7] });
      const ty = d.neckY - 0.3;
      T.add(rbox(0.09, 0.26, 0.028, 0.012), sc, { p: [-0.12, ty, torsoR(d, ty) * d.depth + 0.034], r: [0.1, 0, 0.16] });
      T.add(rbox(0.092, 0.018, 0.03, 0.006), shade(sc, 1.45), { p: [-0.12, ty + 0.06, torsoR(d, ty) * d.depth + 0.04], r: [0.1, 0, 0.16] });
      for (let k = 0; k < 4; k++) TG.add(rbox(0.009, 0.034, 0.009, 0.003), look.glow, { p: [-0.152 + k * 0.021, ty - 0.145 + k * 0.003, torsoR(d, ty - 0.14) * d.depth + 0.04] }, GLOW * 0.6);
    }
    if (look.accessories.includes('chain')) {
      const ch = tor(0.2, 0.026, Math.PI * 2, 30);
      T.add(ch, 0xffc23a, { p: [0, d.neckY - 0.08, 0.13], r: [1.15, 0, 0], s: [1.25, 1, 1] });
      T.add(rbox(0.09, 0.11, 0.03, 0.02), 0xffd76a, { p: [0, d.neckY - 0.25, torsoR(d, d.neckY - 0.25) * d.depth + 0.05] });
    }
  }
  yield;

  // ----------------------------------------------------------------- arms
  const sleeveMain = look.top.style === 'vest' || look.top.style === 'puffer' || look.top.style === 'pads' ? skin : look.top.main;
  // Alpha 1.9.8 (CUE MASTER): the shirt sleeves rolled up to the elbow — cream upper sleeve, bare forearm
  const rolled = look.top.style === 'hustler';
  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? 1 : -1;
    const U = B.t(side === 'L' ? 'upperArmL' : 'upperArmR');
    const F = B.t(side === 'L' ? 'foreArmL' : 'foreArmR');
    const FG = B.g(side === 'L' ? 'foreArmL' : 'foreArmR');
    const ar = d.armR;
    const top = look.top;
    const bare = sleeveMain === skin;
    U.add(sph(ar * (bare ? 1.35 : 1.45), 14, 10), bare || rolled ? top.inner : top.main, { p: [0, -0.02, 0] });
    U.add(cap(ar * (bare ? 1.1 : 1.22), d.upperArm * 0.6), rolled ? top.inner : sleeveMain, { p: [0, -d.upperArm * 0.5, 0] });
    if (bare) {
      // tee sleeve + bicep
      U.add(cap(ar * 1.32, 0.04), top.inner, { p: [0, -0.07, 0] });
      U.add(sph(ar * 0.95, 12, 10), skin, { p: [0, -d.upperArm * 0.5, ar * 0.45], s: [1, 1.2, 0.9] });
    } else if (top.style === 'bomber') {
      for (const yy of [0.42, 0.55]) {
        const ring = tor(ar * 1.24, 0.014);
        ring.rotateX(Math.PI / 2);
        U.add(ring, top.accent, { p: [0, -d.upperArm * yy, 0] });
      }
      if (side === 'L') U.add(rbox(0.05, 0.1, 0.12, 0.02), top.accent, { p: [s * ar * 1.2, -d.upperArm * 0.35, 0] });
    } else if (top.style === 'windbreaker') {
      const ring = tor(ar * 1.24, 0.03);
      ring.rotateX(Math.PI / 2);
      U.add(ring, top.accent, { p: [0, -d.upperArm * 0.5, 0] });
    } else if (top.style === 'racer') {
      // racing stripe down the outside of the sleeve
      U.add(rbox(0.032, d.upperArm * 0.8, 0.04, 0.012), top.accent, { p: [s * ar * 1.18, -d.upperArm * 0.5, 0] });
    } else if (top.style === 'coat') {
      const ring = tor(ar * 1.25, 0.016);
      ring.rotateX(Math.PI / 2);
      U.add(ring, top.accent, { p: [0, -d.upperArm * 0.62, 0] });
    } else if (top.style === 'track') {
      // two track stripes down the outside of the sleeve and a turquoise shoulder block
      U.add(sph(ar * 1.5, 14, 10), top.accent, { p: [0, 0.0, 0], s: [1, 0.75, 1] });
      for (const [off, c] of [
        [0.022, top.accent],
        [-0.022, top.trim],
      ] as [number, number][]) U.add(rbox(0.02, d.upperArm * 0.8, 0.026, 0.008), c, { p: [s * ar * 1.2, -d.upperArm * 0.5, off] });
    } else if (top.style === 'runner') {
      // Alpha 1.8.8: an electric-blue sleeve panel with a glowing cyan line down the outside
      U.add(rbox(0.05, d.upperArm * 0.72, 0.06, 0.016), top.accent, { p: [s * ar * 1.12, -d.upperArm * 0.5, 0] });
      B.g(side === 'L' ? 'upperArmL' : 'upperArmR').add(rbox(0.012, d.upperArm * 0.7, 0.014, 0.004), top.trim, { p: [s * ar * 1.24, -d.upperArm * 0.5, 0] }, GLOW * 0.9);
    } else if (top.style === 'idol') {
      // Alpha 1.9.5: a lilac puff at the shoulder and a pink line down the pearl sleeve
      U.add(sph(ar * 1.55, 12, 10), top.trim, { p: [0, -0.05, 0], s: [1, 0.8, 1] });
      B.g(side === 'L' ? 'upperArmL' : 'upperArmR').add(rbox(0.012, d.upperArm * 0.6, 0.014, 0.004), top.accent, { p: [s * ar * 1.2, -d.upperArm * 0.55, 0] }, GLOW * 0.8);
    } else if (top.style === 'tunic') {
      // Alpha 1.9.7 (CRAX): a gold braid round the upper sleeve
      const ring = tor(ar * 1.24, 0.014);
      ring.rotateX(Math.PI / 2);
      U.add(ring, top.accent, { p: [0, -d.upperArm * 0.82, 0] });
    } else if (top.style === 'pilot') {
      // Alpha 1.9.5: an orange flight stripe on the navy sleeve and a white pocket patch
      U.add(rbox(0.03, d.upperArm * 0.76, 0.05, 0.012), top.accent, { p: [s * ar * 1.14, -d.upperArm * 0.5, 0] });
      U.add(rbox(0.05, 0.06, 0.03, 0.01), top.trim, { p: [s * ar * 1.0, -d.upperArm * 0.36, ar * 0.9] });
    } else if (top.style === 'tux') {
      // Alpha 1.9.8 (ACE): a clean fitted sleeve — just a fine gold seam
      U.add(rbox(0.01, d.upperArm * 0.66, 0.018, 0.004), top.accent, { p: [s * ar * 1.2, -d.upperArm * 0.5, 0] });
    } else if (top.style === 'suit') {
      // Alpha 1.8.8: a fine gold seam on the black sleeve
      U.add(rbox(0.012, d.upperArm * 0.7, 0.02, 0.005), top.accent, { p: [s * ar * 1.22, -d.upperArm * 0.5, 0] });
    } else if (top.style === 'moto') {
      // a coral band above the elbow
      const ring = tor(ar * 1.24, 0.026);
      ring.rotateX(Math.PI / 2);
      U.add(ring, top.accent, { p: [0, -d.upperArm * 0.7, 0] });
    } else if (rolled) {
      // Alpha 1.9.8 (CUE MASTER): the thick roll of the sleeve just above the elbow
      const roll = tor(ar * 1.2, 0.04);
      roll.rotateX(Math.PI / 2);
      U.add(roll, shade(top.inner, 0.92), { p: [0, -d.upperArm * 0.86, 0] });
    } else if (top.style === 'nomad') {
      // Alpha 1.9.8 (DUNE MIRAGE): a terracotta band and a stitched seam down the sand sleeve
      const ring = tor(ar * 1.24, 0.02);
      ring.rotateX(Math.PI / 2);
      U.add(ring, top.accent, { p: [0, -d.upperArm * 0.55, 0] });
      U.add(rbox(0.01, d.upperArm * 0.7, 0.016, 0.004), top.trim, { p: [s * ar * 1.2, -d.upperArm * 0.5, 0] });
    }
    // Alpha 1.9.8 (CUE MASTER): crimson sleeve garters with a brass clasp
    if (look.accessories.includes('armbands')) {
      const band = tor(ar * 1.26, 0.018);
      band.rotateX(Math.PI / 2);
      U.add(band, 0x8a1c26, { p: [0, -d.upperArm * 0.42, 0] });
      U.add(rbox(0.026, 0.026, 0.014, 0.005), look.top.accent, { p: [s * ar * 1.24, -d.upperArm * 0.42, 0] });
    }
    // forearm
    F.add(cap(ar * (bare || rolled ? 1.05 : 1.12), d.foreArm * 0.55), rolled ? skin : sleeveMain, { p: [0, -d.foreArm * 0.45, 0] });
    if (top.style === 'nomad') {
      // Alpha 1.9.8 (DUNE MIRAGE): the forearms wrapped in sand cloth, a turquoise bead bracelet
      for (let k = 0; k < 4; k++) {
        const wrap = tor(ar * 1.16, 0.014);
        wrap.rotateX(Math.PI / 2 + (k % 2 ? 0.18 : -0.18));
        F.add(wrap, shade(top.main, k % 2 ? 0.88 : 1.06), { p: [0, -d.foreArm * (0.5 + k * 0.08), 0] });
      }
      FG.add(tor(ar * 1.18, 0.012), look.glow, { p: [0, -d.foreArm * 0.84, 0], r: [Math.PI / 2, 0, 0] }, GLOW * 0.5);
    }
    if (top.style === 'racer') F.add(rbox(0.03, d.foreArm * 0.62, 0.038, 0.012), top.accent, { p: [s * ar * 1.12, -d.foreArm * 0.42, 0] });
    if (top.style === 'track') {
      for (const [off, c] of [
        [0.02, top.accent],
        [-0.02, top.trim],
      ] as [number, number][]) F.add(rbox(0.018, d.foreArm * 0.6, 0.024, 0.008), c, { p: [s * ar * 1.1, -d.foreArm * 0.42, off] });
    }
    if (top.style === 'moto') {
      // zipped cuff
      F.add(rbox(0.016, d.foreArm * 0.28, 0.02, 0.006), 0xc9ced8, { p: [s * ar * 1.08, -d.foreArm * 0.72, 0] });
    }
    if (top.style === 'coat') {
      // wide turned-back gold cuff
      F.add(cyl(ar * 1.32, ar * 1.22, 0.1, 16), top.accent, { p: [0, -d.foreArm * 0.78, 0] });
    }
    if (top.style === 'idol') {
      // Alpha 1.9.5: a lit pink cuff
      FG.add(cyl(ar * 1.22, ar * 1.18, 0.05, 16), top.accent, { p: [0, -d.foreArm * 0.82, 0] }, GLOW * 0.9);
    }
    if (top.style === 'pilot') {
      // Alpha 1.9.5: a white cuff ring with an orange edge
      F.add(cyl(ar * 1.26, ar * 1.2, 0.08, 16), top.trim, { p: [0, -d.foreArm * 0.78, 0] });
      F.add(cyl(ar * 1.28, ar * 1.26, 0.018, 16), top.accent, { p: [0, -d.foreArm * 0.72, 0] });
    }
    if (top.style === 'runner') {
      // Alpha 1.8.8: a blue cuff block and the glowing line carried on down the forearm
      F.add(cyl(ar * 1.22, ar * 1.16, 0.09, 16), top.accent, { p: [0, -d.foreArm * 0.74, 0] });
      FG.add(rbox(0.012, d.foreArm * 0.5, 0.014, 0.004), top.trim, { p: [s * ar * 1.16, -d.foreArm * 0.4, 0] }, GLOW * 0.9);
    }
    if (top.style === 'suit') {
      // Alpha 1.8.8: the bordeaux shirt cuff showing under the sleeve, a gold cufflink
      F.add(cyl(ar * 1.16, ar * 1.12, 0.07, 16), top.inner, { p: [0, -d.foreArm * 0.86, 0] });
      F.add(sph(0.024, 8, 6), top.accent, { p: [s * ar * 1.18, -d.foreArm * 0.86, 0] });
    }
    if (top.style === 'tux') {
      // Alpha 1.9.8 (ACE): the black shirt cuff showing well below the cream sleeve, its gold cufflink catching the light
      // — the cuff he adjusts before MAIN EVENT (it rides on the forearm, so it moves with every gesture)
      F.add(cyl(ar * 1.17, ar * 1.12, 0.085, 16), top.inner, { p: [0, -d.foreArm * 0.87, 0] });
      const edge = tor(ar * 1.17, 0.008);
      edge.rotateX(Math.PI / 2);
      F.add(edge, top.accent, { p: [0, -d.foreArm * 0.83, 0] });
      F.add(rbox(0.03, 0.03, 0.016, 0.006), top.accent, { p: [s * ar * 1.19, -d.foreArm * 0.88, 0], r: [0, 0, Math.PI / 4] });
      FG.add(sph(0.008, 6, 4), look.glow, { p: [s * ar * 1.21, -d.foreArm * 0.88, 0] }, GLOW * 0.8);
    }
    if (top.style === 'blacktie') {
      // Beta 2.7.5 (BLACK TIE): a crisp white double cuff showing under the black sleeve, a square platinum link
      F.add(cyl(ar * 1.18, ar * 1.12, 0.09, 16), top.inner, { p: [0, -d.foreArm * 0.88, 0] });
      F.add(rbox(0.028, 0.028, 0.016, 0.005), top.accent, { p: [s * ar * 1.2, -d.foreArm * 0.89, 0], r: [0, 0, Math.PI / 4] });
      FG.add(sph(0.007, 6, 4), look.glow, { p: [s * ar * 1.22, -d.foreArm * 0.89, 0] }, GLOW * 0.8);
    }
    if (look.accessories.includes('watch') && side === 'L') {
      // Beta 2.7.5 (BLACK TIE): a slim gold dress watch over the left cuff — a round champagne dial facing out
      const band = tor(ar * 1.22, 0.012);
      band.rotateX(Math.PI / 2);
      F.add(band, 0xd8b04a, { p: [0, -d.foreArm * 0.76, 0] });
      F.add(cyl(0.03, 0.03, 0.014, 14), 0xd8b04a, { p: [s * ar * 1.24, -d.foreArm * 0.76, 0], r: [0, 0, Math.PI / 2] });
      FG.add(cyl(0.022, 0.022, 0.004, 14), 0xfff3d6, { p: [s * (ar * 1.24 + 0.008), -d.foreArm * 0.76, 0], r: [0, 0, Math.PI / 2] }, GLOW * 0.35);
    }
    if (top.style === 'tailcoat') {
      // Alpha 1.7: a turned-back bordeaux cuff with a metal band, a thin crimson line down the forearm
      F.add(cyl(ar * 1.3, ar * 1.2, 0.08, 16), top.accent, { p: [0, -d.foreArm * 0.8, 0] });
      const band = tor(ar * 1.32, 0.012);
      band.rotateX(Math.PI / 2);
      F.add(band, top.trim, { p: [0, -d.foreArm * 0.74, 0] });
      FG.add(rbox(0.008, d.foreArm * 0.45, 0.01, 0.003), look.glow, { p: [s * ar * 1.12, -d.foreArm * 0.45, 0] }, GLOW * 0.5);
    }
    if (top.style === 'pirate') {
      // Beta 2.8 (FLINT): wide turned-back navy cuffs edged in gold with three gold buttons, the linen shirt's ruffle at the wrist
      F.add(cyl(ar * 1.42, ar * 1.26, 0.13, 18), top.trim, { p: [0, -d.foreArm * 0.72, 0] });
      const edge = tor(ar * 1.42, 0.011, Math.PI * 2, 18);
      edge.rotateX(Math.PI / 2);
      F.add(edge, top.accent, { p: [0, -d.foreArm * 0.72 + 0.065, 0] }, 1, MAT.metal);
      for (let i = 0; i < 3; i++) F.add(sph(0.014, 8, 6), top.accent, { p: [s * ar * 1.4, -d.foreArm * (0.62 + i * 0.08), 0] }, 1, MAT.metal);
      F.add(cyl(ar * 1.22, ar * 1.3, 0.05, 16), top.inner, { p: [0, -d.foreArm * 0.93, 0] });
    }
    if (!bare && !rolled) {
      const cuff = tor(ar * 1.1, 0.035);
      cuff.rotateX(Math.PI / 2);
      if (top.style === 'tech') FG.add(cuff, top.accent, { p: [0, -d.foreArm * 0.85, 0] }, GLOW);
      else F.add(cuff, top.trim, { p: [0, -d.foreArm * 0.85, 0] });
    }
    if (look.accessories.includes('wristbands')) {
      const wb = cyl(ar * 1.12, ar * 1.12, 0.07, 16);
      F.add(wb, look.top.style === 'vest' ? look.top.main : look.top.accent, { p: [0, -d.foreArm * 0.88, 0] });
    }
    // hand
    const hr = d.handR;
    const hy = -d.foreArm - hr * 0.55;
    F.add(sph(hr, 16, 12), look.gloves, { p: [0, hy, 0], s: [1, 1.02, 0.92] });
    F.add(rbox(hr * 1.55, hr * 0.85, hr * 1.25, hr * 0.35), look.fingerless ? skin : shade(look.gloves, 1.2), {
      p: [0, hy - hr * 0.72, hr * 0.12],
    });
    F.add(sph(hr * 0.42, 10, 8), look.fingerless ? skin : look.gloves, { p: [-s * hr * 0.75, hy - hr * 0.2, hr * 0.45] });
    // knuckle strap
    F.add(rbox(hr * 1.6, hr * 0.28, hr * 1.1, hr * 0.12), shade(look.gloves, 0.7), { p: [0, hy - hr * 0.3, hr * 0.05] });
    if (look.accessories.includes('rings')) {
      // Alpha 1.8.8 (CASINO BOSS): two gold rings on the fingers, a small ruby glinting on one
      for (const dx of [-0.32, 0.3]) F.add(rbox(hr * 0.42, hr * 0.24, hr * 1.36, hr * 0.1), 0xf1c64e, { p: [dx * hr, hy - hr * 0.6, hr * 0.12] });
      B.g(side === 'L' ? 'foreArmL' : 'foreArmR').add(sph(hr * 0.13, 8, 6), 0xff2a44, { p: [0.3 * hr, hy - hr * 0.6, hr * 0.8] }, GLOW * 0.5);
    }
    yield;
  }

  // ----------------------------------------------------------------- head
  const R = d.headR;
  const cy = R * 0.84;
  // Alpha 1.5.5: face traits may make the face a touch longer and narrower (a little older)
  const jawK = look.face?.jaw ?? 0;
  const fx = 1 - 0.035 * jawK;
  const fy = 1 + 0.035 * jawK;
  const hx = R * fx;
  const hy = R * 0.94 * fy;
  const hz = R * 0.92;
  const faceZ = (x: number, y: number) => hz * Math.sqrt(Math.max(0, 1 - (x / hx) ** 2 - (y / hy) ** 2));
  if (look.robot) {
    // Alpha 1.6.5 — PRIME TRAINING BOT: a rounded steel helmet with a dark visor, ear discs with
    // a glowing ring, a chin speaker and an antenna with a lamp on top
    const H = B.t('head');
    const HG = B.g('head');
    const metal = look.skin;
    H.add(rbox(R * 1.9, R * 1.72, R * 1.78, R * 0.42), metal, { p: [0, cy + 0.01, 0.0] });
    H.add(rbox(R * 1.96, R * 0.16, R * 1.84, R * 0.07), look.top.main, { p: [0, cy + R * 0.66, 0.0] });
    // visor: a dark glass band across the face
    H.add(rbox(R * 1.56, R * 0.7, 0.07, 0.06), 0x10141f, { p: [0, cy - 0.02, R * 0.86] });
    H.add(rbox(R * 1.64, R * 0.06, 0.08, 0.02), shade(metal, 0.7), { p: [0, cy + R * 0.38, R * 0.86] });
    // chin speaker
    H.add(rbox(R * 0.7, R * 0.16, 0.06, 0.04), shade(metal, 0.62), { p: [0, cy - R * 0.62, R * 0.86] });
    for (const s of [1, -1]) {
      const ear = cyl(R * 0.3, R * 0.3, 0.1, 20);
      ear.rotateZ(Math.PI / 2);
      H.add(ear, look.top.main, { p: [s * R * 0.98, cy, 0] });
      const ring = tor(R * 0.2, 0.018, Math.PI * 2, 20);
      ring.rotateY(Math.PI / 2);
      HG.add(ring, look.glow, { p: [s * R * 1.04, cy, 0] }, GLOW);
    }
    // antenna with a lamp
    H.add(cyl(0.018, 0.024, R * 0.55, 8), shade(metal, 0.7), { p: [R * 0.32, cy + R * 1.1, -0.02] });
    HG.add(sph(0.055, 12, 10), look.glow, { p: [R * 0.32, cy + R * 1.4, -0.02] }, GLOW);
  }
  yield;
  if (!look.robot) {
    const H = B.t('head');
    const HG = B.g('head');
    const face = look.face;
    // Beta 2.3 (Opus): the heavy fighters' square jaw (1.0) and the longer faces' jaw and small rounded chin (Alpha 1.5.5)
    // are no longer separate spheres in the head — the head's own surface takes their shape (unionHead): the same
    // silhouette, no crease where two surfaces met. (1.9.7: CRAX's square jaw is its own block, as before.)
    const headS: V3 = [fx, 0.94 * fy, 0.92];
    const headP: V3 = [0, cy, 0.02];
    const blob = (r: number, p: V3, sc: V3): Blob => ({
      c: [(p[0] - headP[0]) / headS[0], (p[1] - headP[1]) / headS[1], (p[2] - headP[2]) / headS[2]],
      a: [(r * sc[0]) / headS[0], (r * sc[1]) / headS[1], (r * sc[2]) / headS[2]],
    });
    const blobs: Blob[] = [];
    if (look.body === 'heavy') blobs.push(blob(R * 0.82, [0, cy - R * 0.3, -0.02], [1.14, 0.72, 0.9]));
    if (face && face.jaw > 0 && !face.squareJaw) {
      blobs.push(blob(R * 0.78, [0, cy - R * 0.36, -0.07], [0.93, 0.56, 0.8]));
      blobs.push(blob(0.075, [0, cy - hy * 0.74, faceZ(0, -hy * 0.74) - 0.06], [1.35, 0.7, 0.8]));
    }
    const headGeo = face?.sharp ? sculptedHead(R) : face?.wooden ? carvedHead(R) : sph(R, 30, 22);
    const v22 = RIG_BUILD.v22 || RIG_BUILD.legacy21;
    const headMesh = blobs.length && !v22 ? unionHead(headGeo, blobs, R * 0.08) : headGeo;
    H.add(headMesh, skin, { p: headP, s: headS });
    if (v22) {
      // (the Beta 2.2 build, for the measuring tools: the jaw and the chin as their own spheres, exactly as before)
      if (look.body === 'heavy') H.add(sph(R * 0.82, 20, 14), skin, { p: [0, cy - R * 0.3, -0.02], s: [1.14, 0.72, 0.9] });
      if (face && face.jaw > 0 && !face.squareJaw) {
        H.add(sph(R * 0.78, 22, 14), skin, { p: [0, cy - R * 0.36, -0.07], s: [0.93, 0.56, 0.8] });
        H.add(sph(0.075, 14, 10), skin, { p: [0, cy - hy * 0.74, faceZ(0, -hy * 0.74) - 0.06], s: [1.35, 0.7, 0.8] });
      }
    }
    if (face && face.cheekbones > 0) {
      // soft cheekbones: a warm highlight high on each cheek, a gentle shadow crease under it
      // (Alpha 1.7 `sharp`: an angular ridge and a deeper hollow under it — Lucien's noble, striking face)
      const c = face.cheekbones;
      for (const s of [1, -1]) {
        const x = s * 0.24;
        if (face.sharp) {
          H.add(sph(0.09, 14, 10), shade(skin, 1.08), { p: [x, cy - 0.06, faceZ(x, -0.06) - 0.043], s: [1.55, 0.42 * c, 0.5], r: [0, s * 0.62, -s * 0.38] });
          H.add(sph(0.085, 12, 8), shade(skin, 0.77), { p: [x * 0.92, cy - 0.132, faceZ(x * 0.92, -0.132) - 0.042], s: [1.6, 0.24 * c, 0.42], r: [0, s * 0.62, -s * 0.46] });
          continue;
        }
        H.add(sph(0.09, 14, 10), shade(skin, 1.1), { p: [x, cy - 0.07, faceZ(x, -0.07) - 0.045], s: [1.35, 0.6 * c, 0.55], r: [0, s * 0.6, -s * 0.22] });
        H.add(sph(0.08, 12, 8), shade(skin, 0.84), { p: [x * 0.95, cy - 0.13, faceZ(x * 0.95, -0.13) - 0.04], s: [1.25, 0.32 * c, 0.45], r: [0, s * 0.6, -s * 0.3] });
      }
    }
    // ears
    for (const s of [1, -1]) {
      H.add(sph(0.09, 12, 10), skin, { p: [s * R * 0.97, cy - 0.02, 0.0], s: [0.55, 1, 0.78] });
      H.add(sph(0.05, 10, 8), skinDark, { p: [s * R * 1.0, cy - 0.02, 0.02], s: [0.4, 0.8, 0.6] });
    }
    // nose
    H.add(sph(0.055, 12, 10), shade(skin, 0.93), { p: [0, cy - 0.07, faceZ(0, -0.07) + 0.0], s: [1, 0.85, 0.9] });
    if (look.accessories.includes('blush')) {
      for (const s of [1, -1]) {
        const x = s * 0.22;
        H.add(sph(0.06, 10, 8), 0xff9fb8, { p: [x, cy - 0.11, faceZ(x, -0.11) - 0.012], s: [1.2, 0.6, 0.3], r: [0, s * 0.45, 0] });
      }
    }
    // Alpha 1.9.7 (CRAX): the nutcracker's square jaw — one rounded block that sits inside the head at the front and only
    // squares its lower corners off (no knobs on the cheeks), with the thin seams of the hinge at the mouth corners; and a
    // carved, lacquered face: the cheekbones in the head's own shape (carvedHead), faint grain on the forehead only
    // (1.9.7 final polish: the hinge seams at the mouth corners and the forehead grain are gone — they read as marks and
    // wrinkles at game size; the square jaw and the carved cheekbones keep the nutcracker's character)
    if (face?.squareJaw) {
      H.add(rbox(R * 1.18, R * 0.5, R * 1.0, R * 0.22), skin, { p: [0, cy - R * 0.56, -R * 0.02] });
    }
    if (look.accessories.includes('moustache')) {
      // a neat, symmetric guardsman's moustache right under the nose: two full lobes meeting in the middle, their ends
      // turned up in small curls (1.9.7 final polish: higher and calmer, clear of the smile under it)
      const mc = look.hair.color2;
      for (const s of [1, -1]) {
        H.add(sph(0.062, 14, 10), mc, { p: [s * 0.056, cy - 0.137, faceZ(s * 0.056, -0.137) + 0.008], s: [1.38, 0.46, 0.5], r: [0, s * 0.32, s * 0.1] });
        H.add(sph(0.028, 10, 8), mc, { p: [s * 0.124, cy - 0.124, faceZ(s * 0.124, -0.124) + 0.003], s: [1.15, 0.62, 0.6], r: [0, s * 0.55, -s * 0.85] });
      }
    }
    if (look.accessories.includes('stubble')) {
      // Beta 2.3 (Opus): the stubble is painted on the head's own surface (stubbleOn) — the same cheeks, jaw and chin
      // as the 2.2 shell, but its edge fades over a few centimetres instead of a hard line across the face
      if (RIG_BUILD.v22 || RIG_BUILD.legacy21) H.add(new SphereGeometry(R * 1.006, 24, 12, 0, Math.PI, 2.12, 0.75), shade(skin, 0.68), { p: [0, cy, 0.02], s: [1, 0.94, 0.92] });
      else stubbleOn(headMesh, shade(skin, 0.68), skin, headP, headS);
    }
    if (look.accessories.includes('beard')) {
      const bc = look.hair.color2;
      const bd = new SphereGeometry(R * 1.04, 24, 14, 0, Math.PI, 1.65, 1.3);
      H.add(bd, bc, { p: [0, cy + 0.02, 0.03], s: [1.02, 0.98, 0.96] });
      H.add(rbox(0.22, 0.06, 0.06, 0.03), bc, { p: [0, cy - 0.135, faceZ(0, -0.14) + 0.01], r: [0, 0, 0] });
    }

    // hair
    const hc = look.hair.color;
    const h2 = look.hair.color2;
    switch (look.hair.style) {
      case 'spiky': {
        H.add(new SphereGeometry(R * 1.05, 26, 14, 0, Math.PI * 2, 0, 1.2), hc, { p: [0, cy + 0.01, -0.02], r: [-0.28, 0, 0] });
        H.add(new SphereGeometry(R * 1.03, 22, 12, Math.PI, Math.PI, 0.5, 1.35), hc, { p: [0, cy, 0.0] });
        const spikes: { p: V3; r: V3; s: number; c: number }[] = [
          { p: [0.0, cy + R * 0.85, R * 0.45], r: [0.9, 0, 0], s: 1.15, c: h2 },
          { p: [0.18, cy + R * 0.8, R * 0.36], r: [0.8, 0, -0.45], s: 1.0, c: hc },
          { p: [-0.18, cy + R * 0.8, R * 0.36], r: [0.8, 0, 0.45], s: 1.0, c: hc },
          { p: [0.08, cy + R * 0.98, 0.0], r: [-0.5, 0, -0.2], s: 1.1, c: hc },
          { p: [-0.12, cy + R * 0.95, -0.04], r: [-0.6, 0, 0.35], s: 1.05, c: hc },
          { p: [0.0, cy + R * 0.75, -R * 0.55], r: [-1.25, 0, 0], s: 1.0, c: hc },
          { p: [0.28, cy + R * 0.6, -R * 0.3], r: [-0.9, 0, -0.8], s: 0.85, c: hc },
          { p: [-0.28, cy + R * 0.6, -R * 0.3], r: [-0.9, 0, 0.8], s: 0.85, c: hc },
        ];
        for (const sp of spikes) {
          H.add(cone(0.12 * sp.s, 0.34 * sp.s, 10), sp.c, { p: sp.p, r: sp.r });
        }
        // sideburns
        for (const s of [1, -1]) H.add(rbox(0.05, 0.14, 0.08, 0.02), hc, { p: [s * R * 0.9, cy + 0.02, 0.1] });
        break;
      }
      case 'buzz': {
        H.add(new SphereGeometry(R * 1.025, 26, 12, 0, Math.PI * 2, 0, 1.15), hc, { p: [0, cy + 0.01, -0.02], r: [-0.2, 0, 0] });
        H.add(new SphereGeometry(R * 1.02, 22, 12, Math.PI, Math.PI, 0.6, 1.2), hc, { p: [0, cy, 0.01] });
        H.add(rbox(R * 1.3, 0.13, R * 1.3, 0.06), hc, { p: [0, cy + R * 0.88, -0.03] });
        break;
      }
      case 'buns': {
        H.add(new SphereGeometry(R * 1.05, 26, 14, 0, Math.PI * 2, 0, 1.3), hc, { p: [0, cy + 0.01, -0.03], r: [-0.22, 0, 0] });
        H.add(new SphereGeometry(R * 1.04, 22, 12, Math.PI, Math.PI, 0.5, 1.6), hc, { p: [0, cy, 0.0] });
        for (const s of [1, -1]) {
          H.add(sph(0.18, 16, 12), hc, { p: [s * 0.27, cy + R * 0.82, -0.06] });
          H.add(sph(0.12, 14, 10), h2, { p: [s * 0.31, cy + R * 0.98, -0.07] });
          const tie = tor(0.13, 0.03);
          H.add(tie, h2, { p: [s * 0.25, cy + R * 0.72, -0.05], r: [Math.PI / 2 - 0.4, 0, s * 0.5] });
          // side locks
          H.add(cap(0.065, 0.28, 10), hc, { p: [s * R * 0.86, cy - 0.12, 0.12], r: [0.15, 0, s * 0.1] });
          H.add(sph(0.075, 10, 8), h2, { p: [s * R * 0.88, cy - 0.34, 0.15] });
        }
        // sweeping bangs
        H.add(sph(0.2, 16, 12), hc, { p: [0.1, cy + R * 0.58, R * 0.6], s: [1.45, 0.5, 0.62], r: [0.3, 0, -0.35] });
        H.add(sph(0.12, 12, 10), h2, { p: [-0.18, cy + R * 0.5, R * 0.7], s: [1.2, 0.45, 0.55], r: [0.4, 0, 0.5] });
        break;
      }
      case 'cap': {
        H.add(new SphereGeometry(R * 1.08, 26, 14, 0, Math.PI * 2, 0, 1.32), hc, { p: [0, cy + 0.02, -0.01], r: [-0.12, 0, 0] });
        // backwards brim
        H.add(rbox(0.42, 0.035, 0.3, 0.015), h2, { p: [0, cy + R * 0.42, -R * 1.02], r: [-0.25, 0, 0] });
        // strap window at forehead
        H.add(rbox(0.16, 0.06, 0.04, 0.015), h2, { p: [0, cy + R * 0.48, R * 0.86], r: [-0.45, 0, 0] });
        H.add(sph(0.05, 8, 6), hc, { p: [0, cy + R * 1.06, -0.02] });
        // hair under the cap
        for (const s of [1, -1]) H.add(rbox(0.05, 0.12, 0.08, 0.02), h2, { p: [s * R * 0.92, cy + 0.04, 0.1] });
        break;
      }
      case 'beanie': {
        H.add(new SphereGeometry(R * 1.08, 26, 14, 0, Math.PI * 2, 0, 1.45), hc, { p: [0, cy + 0.04, -0.01], s: [1, 1.12, 1], r: [-0.08, 0, 0] });
        const rim = tor(R * 1.04, 0.075, Math.PI * 2, 32);
        rim.rotateX(Math.PI / 2);
        H.add(rim, shade(hc, 0.8), { p: [0, cy + R * 0.28, 0.0], r: [-0.08, 0, 0] });
        H.add(rbox(0.12, 0.08, 0.03, 0.015), look.top.accent, { p: [0.2, cy + R * 0.3, R * 1.0], r: [0, 0.4, 0] });
        break;
      }
      case 'ponytail': {
        H.add(new SphereGeometry(R * 1.05, 26, 14, 0, Math.PI * 2, 0, 1.28), hc, { p: [0, cy + 0.01, -0.03], r: [-0.22, 0, 0] });
        H.add(new SphereGeometry(R * 1.04, 22, 12, Math.PI, Math.PI, 0.5, 1.55), hc, { p: [0, cy, 0.0] });
        // side-swept bang
        H.add(sph(0.22, 16, 12), hc, { p: [0.08, cy + R * 0.6, R * 0.6], s: [1.6, 0.5, 0.62], r: [0.35, 0, -0.42] });
        H.add(sph(0.13, 12, 10), shade(hc, 0.9), { p: [-0.24, cy + R * 0.4, R * 0.7], s: [1.0, 0.46, 0.5], r: [0.4, 0, 0.62] });
        // face-framing lock
        H.add(cap(0.06, 0.3, 10), hc, { p: [R * 0.86, cy - 0.12, 0.16], r: [0.12, 0, 0.12] });
        H.add(sph(0.065, 10, 8), hc, { p: [R * 0.88, cy - 0.35, 0.18] });
        // high ponytail sweeping back and down
        const tie = tor(0.095, 0.032, Math.PI * 2, 16);
        H.add(tie, h2, { p: [0, cy + R * 0.86, -R * 0.66], r: [-0.65, 0, 0] });
        H.add(sph(0.16, 14, 10), hc, { p: [0, cy + R * 0.82, -R * 0.98], s: [0.85, 1.3, 0.85], r: [-0.95, 0, 0] });
        H.add(sph(0.135, 14, 10), hc, { p: [0, cy + R * 0.46, -R * 1.24], s: [0.85, 1.45, 0.85], r: [-0.4, 0, 0] });
        H.add(sph(0.115, 12, 10), hc, { p: [0, cy + R * 0.04, -R * 1.33], s: [0.8, 1.5, 0.8], r: [-0.15, 0, 0] });
        // icy-dyed end of the ponytail
        H.add(sph(0.1, 12, 10), h2, { p: [0, cy - R * 0.36, -R * 1.29], s: [0.75, 1.35, 0.75] });
        break;
      }
      case 'quiff': {
        // shaved sides + a tall pompadour rolling forward over the hairline
        H.add(new SphereGeometry(R * 1.012, 26, 14, 0, Math.PI * 2, 0, 1.1), h2, { p: [0, cy, -0.02], r: [-0.34, 0, 0] });
        H.add(new SphereGeometry(R * 1.01, 22, 12, Math.PI, Math.PI, 0.55, 1.2), h2, { p: [0, cy, 0.0] });
        H.add(sph(0.3, 18, 12), hc, { p: [0, cy + R * 0.9, R * 0.1], s: [0.92, 0.6, 1.15], r: [0.25, 0, 0] });
        H.add(sph(0.26, 18, 12), hc, { p: [0, cy + R * 1.1, R * 0.55], s: [0.88, 0.8, 1.0], r: [0.75, 0, 0] });
        H.add(sph(0.18, 14, 10), shade(hc, 1.12), { p: [0, cy + R * 1.3, R * 0.8], s: [0.8, 0.7, 1.1], r: [1.1, 0, 0] });
        H.add(sph(0.12, 12, 10), shade(hc, 1.3), { p: [-0.13, cy + R * 1.08, R * 0.45], s: [0.45, 0.55, 1.4], r: [0.7, 0, 0.25] });
        for (const s of [1, -1]) H.add(rbox(0.05, 0.1, 0.07, 0.02), h2, { p: [s * R * 0.92, cy + 0.02, 0.1] });
        break;
      }
      case 'wave': {
        // Alpha 1.9.8 (ACE): a modern wave — a side part on his right, the volume rising over the brow and swept across
        // to the left in two soft rolls, a warm caramel sheen on the crest, short neat sides and a tapered nape
        H.add(new SphereGeometry(R * 1.04, 26, 14, 0, Math.PI * 2, 0, 1.2), hc, { p: [0, cy + 0.01, -0.03], r: [-0.32, 0, 0] });
        H.add(new SphereGeometry(R * 1.03, 22, 12, Math.PI, Math.PI, 0.5, 1.45), hc, { p: [0, cy, 0.0] });
        // the main roll, rising from the part and sweeping across
        H.add(sph(0.28, 18, 12), hc, { p: [-0.04, cy + R * 0.92, R * 0.36], s: [1.12, 0.58, 1.0], r: [0.5, 0, 0.16] });
        H.add(sph(0.22, 16, 12), hc, { p: [-0.13, cy + R * 0.86, R * 0.66], s: [1.0, 0.55, 0.72], r: [0.85, 0.2, 0.32] });
        // the crest catching the light, a lighter lock falling towards the left temple
        H.add(sph(0.18, 14, 10), shade(hc, 1.2), { p: [-0.02, cy + R * 1.06, R * 0.22], s: [1.15, 0.45, 1.15], r: [0.25, 0, 0.12] });
        H.add(sph(0.1, 12, 10), h2, { p: [-0.07, cy + R * 1.12, R * 0.3], s: [1.3, 0.42, 1.25], r: [0.3, 0, 0.18] });
        H.add(sph(0.09, 12, 8), shade(hc, 1.12), { p: [-0.26, cy + R * 0.6, R * 0.74], s: [0.7, 0.9, 0.55], r: [0.6, 0.4, 0.7] });
        // the part line on his right and the short side under it
        H.add(rbox(0.016, 0.03, R * 0.62, 0.006), shade(hc, 0.55), { p: [0.15, cy + R * 0.92, R * 0.18], r: [0.42, 0, -0.32] });
        // back volume and a neat tapered nape
        H.add(sph(0.24, 16, 12), hc, { p: [0, cy + R * 0.66, -R * 0.42], s: [1.15, 0.62, 1.05], r: [-0.35, 0, 0] });
        H.add(sph(0.2, 14, 10), hc, { p: [0, cy - R * 0.1, -R * 0.78], s: [1.4, 0.9, 0.7] });
        for (const s of [1, -1]) H.add(rbox(0.045, 0.11, 0.07, 0.02), shade(hc, 0.85), { p: [s * R * 0.92, cy, 0.08] });
        break;
      }
      case 'sidepart': {
        // Beta 2.7.5 (ACE — BLACK TIE): a modern gentleman's cut — combed straight back from a hard side part on his left
        // into a smooth glossy top with a low lift over the brow, the crown and nape tapered close (ACE's own cut is a loose
        // wave swept across)
        H.add(new SphereGeometry(R * 1.045, 26, 14, 0, Math.PI * 2, 0, 1.25), hc, { p: [0, cy + 0.01, -0.04], r: [-0.42, 0, 0] });
        H.add(new SphereGeometry(R * 1.035, 22, 12, Math.PI, Math.PI, 0.45, 1.68), hc, { p: [0, cy, -0.01] });
        H.add(sph(0.26, 18, 12), hc, { p: [0.02, cy + R * 0.84, R * 0.36], s: [1.12, 0.46, 1.08], r: [0.38, 0, -0.04] });
        H.add(sph(0.23, 16, 12), hc, { p: [0.01, cy + R * 0.95, -R * 0.06], s: [1.05, 0.46, 1.3], r: [-0.12, 0, 0] });
        // the gloss of the comb-back and two comb lines in it
        H.add(sph(0.11, 12, 10), shade(hc, 1.9), { p: [0.08, cy + R * 1.0, R * 0.16], s: [1.2, 0.32, 1.7], r: [0.15, 0.1, -0.05] });
        for (const x of [-0.02, 0.07]) H.add(rbox(0.009, 0.009, R * 0.75, 0.003), shade(hc, 2.2), { p: [x, cy + R * 1.0, R * 0.06], r: [0.02, 0, -0.04] });
        // the hard part on his left: a fine line running back from the brow
        H.add(rbox(0.012, 0.018, R * 0.7, 0.004), shade(look.skin, 0.86), { p: [-0.15, cy + R * 0.9, R * 0.16], r: [0.3, 0, 0.36] });
        // the tapered nape and short neat sides
        H.add(sph(0.22, 14, 10), hc, { p: [0, cy - R * 0.1, -R * 0.78], s: [1.45, 0.95, 0.72] });
        for (const ss of [1, -1]) H.add(rbox(0.05, 0.13, 0.07, 0.02), shade(hc, 0.9), { p: [ss * R * 0.93, cy - 0.01, 0.08] });
        break;
      }
      case 'slick': {
        // slicked-back champion hair: smooth cap swept to the back, volume on top, a gold streak
        H.add(new SphereGeometry(R * 1.045, 26, 14, 0, Math.PI * 2, 0, 1.25), hc, { p: [0, cy + 0.01, -0.04], r: [-0.42, 0, 0] });
        H.add(new SphereGeometry(R * 1.035, 22, 12, Math.PI, Math.PI, 0.45, 1.68), hc, { p: [0, cy, -0.01] });
        H.add(sph(0.26, 18, 12), hc, { p: [0, cy + R * 0.86, R * 0.32], s: [1.15, 0.52, 1.1], r: [0.35, 0, 0] });
        H.add(sph(0.23, 16, 12), shade(hc, 1.25), { p: [0, cy + R * 0.97, -R * 0.06], s: [1.05, 0.5, 1.3], r: [-0.12, 0, 0] });
        // the gold streak sweeping back from the front roll
        H.add(sph(0.11, 12, 10), h2, { p: [0.12, cy + R * 1.0, R * 0.12], s: [0.62, 0.42, 2.3], r: [0.2, 0.12, 0] });
        // tapered nape
        H.add(sph(0.22, 14, 10), hc, { p: [0, cy - R * 0.1, -R * 0.78], s: [1.45, 0.95, 0.72] });
        for (const s of [1, -1]) H.add(rbox(0.05, 0.13, 0.07, 0.02), hc, { p: [s * R * 0.93, cy - 0.01, 0.08] });
        break;
      }
      case 'shako': {
        // Alpha 1.9.7 (CRAX): a tall navy parade shako — a gold top band and a gold cord, a brass gear badge with a lit
        // core, a short black peak, a gold chin strap, a red-and-white plume, and dark sideburns under it
        H.add(new SphereGeometry(R * 1.03, 24, 12, 0, Math.PI * 2, 0, 1.15), h2, { p: [0, cy + 0.0, -0.02] });
        // (1.9.7 final polish: the crown 15% lower — the tall one made him top-heavy next to the other fighters)
        const crown = cyl(R * 0.98, R * 0.9, R * 0.9, 26);
        H.add(crown, hc, { p: [0, cy + R * 0.905, -0.02], r: [-0.08, 0, 0] });
        const top = cyl(R * 1.0, R * 1.0, R * 0.12, 26);
        H.add(top, look.top.accent, { p: [0, cy + R * 1.35, -0.05], r: [-0.08, 0, 0] });
        const band = tor(R * 0.93, 0.016, Math.PI * 2, 28);
        band.rotateX(Math.PI / 2);
        H.add(band, look.top.accent, { p: [0, cy + R * 0.56, -0.01], r: [-0.08, 0, 0] });
        // peak
        H.add(rbox(R * 1.3, 0.03, R * 0.55, 0.012), 0x0b0d14, { p: [0, cy + R * 0.48, R * 0.8], r: [0.22, 0, 0] });
        // badge: a brass gear with an amber core
        H.add(cyl(0.085, 0.085, 0.02, 12), look.weaponDark, { p: [0, cy + R * 0.95, R * 0.92], r: [Math.PI / 2 - 0.08, 0, 0] });
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          H.add(rbox(0.028, 0.028, 0.02, 0.006), look.weaponDark, { p: [Math.cos(a) * 0.093, cy + R * 0.95 + Math.sin(a) * 0.093, R * 0.92], r: [0, 0, a] });
        }
        HG.add(sph(0.03, 10, 8), look.glow, { p: [0, cy + R * 0.95, R * 0.94], s: [1, 1, 0.5] }, GLOW);
        // plume
        H.add(cap(0.05, 0.16, 10), 0xc4122f, { p: [0, cy + R * 1.63, 0.02], r: [-0.18, 0, 0] });
        H.add(cap(0.035, 0.1, 10), 0xf6f1e6, { p: [0, cy + R * 1.83, 0.0], r: [-0.25, 0, 0] });
        // chin strap and sideburns
        for (const s of [1, -1]) {
          H.add(rbox(0.016, R * 0.9, 0.016, 0.005), look.top.accent, { p: [s * R * 0.9, cy - R * 0.08, R * 0.22], r: [0.25, 0, -s * 0.06] });
          H.add(rbox(0.06, 0.16, 0.08, 0.02), h2, { p: [s * R * 0.9, cy + 0.03, 0.1] });
        }
        break;
      }
      case 'tricorn': {
        // Beta 2.8 (FLINT): long dark hair under a black felt TRICORN — the brim cocked up on three sides with one point
        // forward, edged in gold braid, a gold PRIME-star cockade on the left; two thin braids with gold beads at the
        // temples, the hair falling to the collar and tied at the nape in a short queue with a burgundy ribbon
        const hat = look.hat ?? { main: 0x16120f, trim: 0xe0b04a };
        const T = TRICORN;
        H.add(new SphereGeometry(R * 1.03, 24, 12, 0, Math.PI * 2, 0, 1.2), hc, { p: [0, cy + 0.0, -0.02] });
        // hair down to the collar at the back: a shell on the head's own curve (as the swept style), a soft fall at the nape
        H.add(new SphereGeometry(R * 1.035, 26, 12, Math.PI * 0.94, Math.PI * 1.12, 0.35, 1.95), hc, { p: [0, cy, -0.01] });
        H.add(sph(0.2, 14, 10), hc, { p: [0, cy - R * 0.55, -R * 0.74], s: [1.35, 0.85, 0.62] });
        // the queue and its ribbon
        H.add(cap(0.05, 0.12, 10), hc, { p: [0, cy - R * 0.72, -R * 0.86], r: [0.35, 0, 0] });
        H.add(tor(0.05, 0.016, Math.PI * 2, 12), look.top.main, { p: [0, cy - R * 0.6, -R * 0.82], r: [Math.PI / 2 + 0.35, 0, 0] });
        for (const s of [1, -1]) H.add(rbox(0.05, 0.016, 0.03, 0.008), look.top.main, { p: [s * 0.04, cy - R * 0.6, -R * 0.86], r: [0, 0, s * 0.7] });
        // two braids at the temples, in front of the ears, a gold bead at each end
        for (const s of [1, -1]) {
          for (let i = 0; i < 5; i++) {
            const y = cy - R * (0.14 + i * 0.12);
            H.add(sph(0.02, 8, 6), i % 2 ? shade(hc, 1.35) : hc, { p: [s * R * (0.92 - i * 0.015), y, R * 0.3], s: [1, 1.3, 1] });
          }
          H.add(sph(0.019, 10, 8), hat.trim, { p: [s * R * 0.85, cy - R * 0.76, R * 0.3] }, 1, MAT.metal);
        }
        // the hat: a low crown with a rounded top, the cocked brim, the gold braid along its edge, a cockade
        const hy = cy + R * T.y;
        const hr: V3 = [T.tilt, 0, 0];
        H.add(cyl(R * 0.9, R * 0.97, R * 0.46, 28), hat.main, { p: [0, hy + R * 0.23, 0], r: hr });
        H.add(new SphereGeometry(R * 0.9, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2), hat.main, { p: [0, hy + R * 0.46, 0], r: hr, s: [1, 0.32, 1] });
        const band = tor(R * 0.965, 0.014, Math.PI * 2, 30);
        band.rotateX(Math.PI / 2);
        H.add(band, shade(hat.main, 1.6), { p: [0, hy + R * 0.06, 0], r: hr });
        const { brim, edge } = tricornBrim(R);
        H.add(brim, hat.main, { p: [0, hy, 0], r: hr });
        const braid = new TubeGeometry(new CatmullRomCurve3(edge.map((q) => new Vector3(q[0], q[1], q[2])), true), 120, 0.011, 6, true);
        H.add(braid, hat.trim, { p: [0, hy, 0], r: hr }, 1, MAT.metal);
        // the cockade on the left of the front point: a dark rosette with a gold PRIME star
        const ca = 0.62;
        const cr = R * 1.18;
        const cp: V3 = [Math.sin(ca) * cr, hy + R * 0.32, Math.cos(ca) * cr];
        H.add(cyl(0.065, 0.065, 0.02, 14), 0x241a14, { p: cp, r: [Math.PI / 2 + T.tilt - 0.5, ca, 0] });
        const star = new Shape();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const rr = k % 2 ? 0.02 : 0.046;
          if (k === 0) star.moveTo(Math.sin(a) * rr, Math.cos(a) * rr);
          else star.lineTo(Math.sin(a) * rr, Math.cos(a) * rr);
        }
        const sg = new ExtrudeGeometry(star, { depth: 0.012, bevelEnabled: false });
        H.add(sg, hat.trim, { p: [cp[0] + Math.sin(ca) * 0.012, cp[1], cp[2] + Math.cos(ca) * 0.012], r: [-0.5 + T.tilt, ca, 0] }, 1, MAT.metal);
        for (const s of [1, -1]) H.add(rbox(0.045, 0.12, 0.06, 0.02), hc, { p: [s * R * 0.92, cy - 0.02, 0.08] });
        break;
      }
      case 'swept': {
        // Alpha 1.7 (Lucien): dark hair combed straight back from a widow's peak — sleek volume on top,
        // a bordeaux sheen, a tapered nape and neat short sideburns
        H.add(new SphereGeometry(R * 1.04, 26, 14, 0, Math.PI * 2, 0, 1.24), hc, { p: [0, cy + 0.01, -0.03], r: [-0.26, 0, 0] });
        H.add(new SphereGeometry(R * 1.03, 22, 12, Math.PI, Math.PI, 0.45, 1.65), hc, { p: [0, cy, -0.01] });
        // the slicked roll over the forehead, combed straight back, with a bordeaux sheen
        H.add(sph(0.25, 18, 12), hc, { p: [0, cy + R * 0.8, R * 0.36], s: [1.18, 0.4, 0.95], r: [0.55, 0, 0] });
        H.add(sph(0.22, 16, 12), shade(hc, 1.4), { p: [0, cy + R * 0.97, -R * 0.05], s: [1.0, 0.44, 1.4], r: [-0.12, 0, 0] });
        H.add(sph(0.1, 12, 10), h2, { p: [-0.11, cy + R * 0.93, R * 0.22], s: [0.6, 0.34, 2.2], r: [0.45, -0.1, 0] });
        // the widow's peak: a point of hair down onto the forehead
        H.add(rbox(0.11, 0.11, 0.07, 0.02), hc, { p: [0, cy + R * 0.66, faceZ(0, R * 0.66) - 0.02], r: [-0.62, 0, Math.PI / 4] });
        H.add(sph(0.21, 14, 10), hc, { p: [0, cy - R * 0.1, -R * 0.76], s: [1.4, 0.9, 0.7] });
        for (const s of [1, -1]) H.add(rbox(0.045, 0.12, 0.06, 0.02), hc, { p: [s * R * 0.93, cy - 0.02, 0.07] });
        break;
      }
      case 'crest': {
        // Alpha 1.8.8 (NEON RUNNER): an undercut with a tall swept crest — a full cap to the hairline,
        // darker clipped sides with two glowing shaved lines, and six tall fins from the brow to the
        // crown leaning forward, the front ones tallest, each tipped with cyan
        H.add(new SphereGeometry(R * 1.045, 26, 14, 0, Math.PI * 2, 0, 1.24), hc, { p: [0, cy + 0.01, -0.02], r: [-0.3, 0, 0] });
        H.add(new SphereGeometry(R * 1.02, 22, 12, Math.PI, Math.PI, 0.45, 1.4), shade(hc, 0.72), { p: [0, cy, 0.0] });
        // the crest: tall pointed fins along the middle, swept forward, the front ones tallest; two
        // shorter fins either side widen it so it reads from the front
        const fin = (x: number, a: number, h: number, w: number, lean: number, roll: number) => {
          const th = -a + lean;
          const base: V3 = [x, cy + Math.cos(a) * R, -Math.sin(a) * R];
          const up = (k: number): V3 => [base[0] + Math.sin(-roll) * k, base[1] + Math.cos(th) * Math.cos(roll) * k, base[2] + Math.sin(th) * k];
          H.add(cone(w, h, 10), hc, { p: up(h * 0.34), r: [th, 0, roll], s: [0.62, 1, 1] });
          HG.add(cone(w * 0.42, h * 0.3, 8), h2, { p: up(h * 0.74), r: [th, 0, roll], s: [0.62, 1, 1] }, GLOW * 0.85);
        };
        for (let i = 0; i < 5; i++) {
          const t = i / 4;
          fin(0, -0.5 + t * 1.25, 0.56 - t * 0.2, 0.15 - t * 0.02, 0.38, 0);
        }
        for (const ss of [1, -1]) fin(ss * 0.15, -0.25, 0.36, 0.12, 0.3, -ss * 0.42);
        // shaved lines above the ears and short sideburns
        for (const ss of [1, -1]) {
          // a level arc on the clipped side, from just behind the temple round towards the back
          const line = tor(R * 1.0, 0.011, 1.0, 14);
          line.rotateX(ss > 0 ? -Math.PI / 2 : Math.PI / 2);
          if (ss < 0) line.rotateY(Math.PI);
          line.rotateY(ss * -0.25);
          HG.add(line, h2, { p: [0, cy + R * 0.32, -0.02] }, GLOW * 0.7);
          H.add(rbox(0.045, 0.11, 0.06, 0.02), hc, { p: [ss * R * 0.94, cy - 0.02, 0.08] });
        }
        break;
      }
      case 'pompadour': {
        // Alpha 1.8.8 (CASINO BOSS): a glossy pompadour — volume swept up and back from the brow, a
        // sheen on top, neat tapered sides going silver at the temples
        H.add(new SphereGeometry(R * 1.03, 26, 14, 0, Math.PI * 2, 0, 1.2), hc, { p: [0, cy + 0.01, -0.03], r: [-0.3, 0, 0] });
        H.add(new SphereGeometry(R * 1.025, 22, 12, Math.PI, Math.PI, 0.5, 1.4), hc, { p: [0, cy, 0.0] });
        H.add(sph(0.3, 18, 12), hc, { p: [0, cy + R * 0.92, R * 0.3], s: [1.08, 0.62, 1.05], r: [0.45, 0, 0] });
        H.add(sph(0.27, 18, 12), shade(hc, 1.45), { p: [0, cy + R * 1.04, -R * 0.06], s: [1.0, 0.55, 1.35], r: [-0.15, 0, 0] });
        H.add(sph(0.2, 14, 10), hc, { p: [0, cy - R * 0.08, -R * 0.78], s: [1.45, 0.92, 0.7] });
        for (const ss of [1, -1]) {
          H.add(sph(0.12, 12, 10), h2, { p: [ss * R * 0.86, cy + R * 0.3, 0.02], s: [0.5, 0.95, 1.15] });
          H.add(rbox(0.05, 0.12, 0.07, 0.02), h2, { p: [ss * R * 0.93, cy - 0.02, 0.08] });
        }
        break;
      }
      case 'curtain': {
        // Alpha 1.5 (Kai): late-90s curtains — a middle part, two swept lobes over the temples
        // with copper frosted tips, volume on top, short tapered sides
        H.add(new SphereGeometry(R * 1.05, 26, 14, 0, Math.PI * 2, 0, 1.22), hc, { p: [0, cy + 0.01, -0.03], r: [-0.26, 0, 0] });
        H.add(new SphereGeometry(R * 1.035, 22, 12, Math.PI, Math.PI, 0.5, 1.4), hc, { p: [0, cy, 0.0] });
        H.add(sph(0.25, 18, 12), hc, { p: [0, cy + R * 0.9, R * 0.12], s: [1.25, 0.55, 1.05] });
        for (const s of [1, -1]) {
          // each curtain: a lock from the part sweeping out and down to the temple, frosted at the end
          H.add(sph(0.2, 16, 12), shade(hc, 1.18), { p: [s * 0.12, cy + R * 0.64, R * 0.74], s: [1.0, 0.42, 0.6], r: [0.75, s * 0.15, -s * 0.55] });
          H.add(sph(0.17, 14, 10), hc, { p: [s * 0.26, cy + R * 0.42, R * 0.76], s: [0.88, 0.42, 0.55], r: [0.6, s * 0.45, -s * 1.0] });
          H.add(sph(0.08, 12, 8), h2, { p: [s * 0.33, cy + R * 0.29, R * 0.74], s: [0.78, 0.42, 0.55], r: [0.6, s * 0.5, -s * 1.15] });
          H.add(rbox(0.05, 0.12, 0.08, 0.02), hc, { p: [s * R * 0.92, cy + 0.0, 0.1] });
        }
        // the part line
        H.add(rbox(0.018, 0.04, R * 0.5, 0.008), shade(hc, 0.6), { p: [0, cy + R * 0.98, R * 0.28], r: [0.55, 0, 0] });
        break;
      }
      case 'bob': {
        // Alpha 1.5 (Rina): sharp asymmetric bob — jaw-length sides that flip at the ends, a long
        // swept fringe with a coral streak, an angled short nape
        H.add(new SphereGeometry(R * 1.06, 26, 14, 0, Math.PI * 2, 0, 1.34), hc, { p: [0, cy + 0.01, -0.03], r: [-0.18, 0, 0] });
        H.add(new SphereGeometry(R * 1.055, 22, 14, Math.PI, Math.PI, 0.4, 1.78), hc, { p: [0, cy, 0.0] });
        for (const s of [1, -1]) {
          H.add(sph(0.22, 16, 12), hc, { p: [s * R * 0.88, cy - R * 0.12, 0.04], s: [0.52, 1.25, 1.0] });
          H.add(sph(0.12, 12, 10), hc, { p: [s * R * 0.9, cy - R * 0.5, 0.14], s: [0.6, 0.45, 1.05], r: [0, 0, s * 0.35] });
        }
        H.add(sph(0.24, 18, 12), hc, { p: [0.1, cy + R * 0.52, R * 0.68], s: [1.55, 0.58, 0.55], r: [0.42, 0, -0.5] });
        H.add(sph(0.12, 12, 10), h2, { p: [0.26, cy + R * 0.38, R * 0.76], s: [0.6, 1.15, 0.42], r: [0.3, 0, -0.62] });
        H.add(sph(0.11, 12, 10), hc, { p: [-0.24, cy + R * 0.6, R * 0.62], s: [1.1, 0.5, 0.55], r: [0.5, 0, 0.4] });
        H.add(sph(0.2, 14, 10), hc, { p: [0, cy - R * 0.3, -R * 0.76], s: [1.45, 0.72, 0.72], r: [0.25, 0, 0] });
        break;
      }
      case 'mohawk': {
        H.add(new SphereGeometry(R * 1.02, 26, 14, 0, Math.PI * 2, 0, 1.3), h2, { p: [0, cy + 0.0, -0.02], r: [-0.2, 0, 0] });
        H.add(new SphereGeometry(R * 1.015, 22, 12, Math.PI, Math.PI, 0.5, 1.3), h2, { p: [0, cy, 0.0] });
        for (let i = 0; i < 6; i++) {
          const a = -0.55 + i * 0.36;
          const rr = R * 1.0;
          const y = cy + Math.cos(a) * rr * 0.98;
          const z = Math.sin(-a) * rr + 0.02;
          H.add(sph(0.16 - i * 0.008, 14, 10), hc, { p: [0, y + 0.06, z], s: [0.34, 1.35 - i * 0.07, 1.0], r: [-a - 0.35, 0, 0] });
        }
        break;
      }
    }

    // head accessories
    if (look.accessories.includes('headset')) {
      const band = tor(R * 1.08, 0.025, Math.PI, 24);
      H.add(band, look.top.trim, { p: [0, cy, -0.02], r: [0, 0, 0] });
      const cup = cyl(0.1, 0.1, 0.07, 18);
      cup.rotateZ(Math.PI / 2);
      H.add(cup, look.weaponColor, { p: [R * 1.06, cy - 0.02, 0] });
      H.add(cup.clone(), look.weaponColor, { p: [-R * 2.12, 0, 0] });
      HG.add(tor(0.07, 0.015), look.glow, { p: [R * 1.11, cy - 0.02, 0], r: [0, Math.PI / 2, 0] }, GLOW);
      H.add(cyl(0.012, 0.012, 0.34, 6), look.top.trim, { p: [R * 1.08, cy + 0.2, -0.04], r: [0, 0, -0.2] });
      HG.add(sph(0.04, 10, 8), look.glow, { p: [R * 1.08 + 0.035, cy + 0.38, -0.04] }, GLOW * 1.2);
      // mic
      H.add(cap(0.012, 0.24, 6), look.top.trim, { p: [R * 0.82, cy - 0.2, R * 0.52], r: [0.4, 0.9, 1.3] });
    }
    if (look.accessories.includes('goggles')) {
      const band = tor(R * 1.05, 0.03, Math.PI * 2, 30);
      band.rotateX(Math.PI / 2);
      H.add(band, 0x15181d, { p: [0, cy + R * 0.42, 0.0], r: [-0.3, 0, 0] });
      for (const s of [1, -1]) {
        const x = s * 0.15;
        const z = faceZ(x, R * 0.36) + 0.03;
        const rim = cyl(0.095, 0.095, 0.07, 18);
        rim.rotateX(Math.PI / 2);
        H.add(rim, 0x2a2d33, { p: [x, cy + R * 0.4, z], r: [-0.45, s * 0.3, 0] });
        const lens = cyl(0.075, 0.075, 0.02, 18);
        lens.rotateX(Math.PI / 2);
        HG.add(lens, look.glow, { p: [x, cy + R * 0.4 + 0.02, z + 0.035], r: [-0.45, s * 0.3, 0] }, GLOW * 0.8);
      }
    }
    if (look.accessories.includes('visor')) {
      // sleek wraparound visor pushed up on the forehead: a glowing arc over the hairline
      const arc = 1.7;
      const lens = tor(R * 1.13, 0.036, arc, 24);
      lens.rotateX(Math.PI / 2);
      lens.rotateY(arc / 2 - Math.PI / 2);
      HG.add(lens, look.glow, { p: [0, cy + R * 0.4, -0.02], r: [-0.18, 0, 0], s: [1, 1, 0.95] }, GLOW * 0.9);
      const frame = tor(R * 1.12, 0.02, arc + 0.25, 24);
      frame.rotateX(Math.PI / 2);
      frame.rotateY((arc + 0.25) / 2 - Math.PI / 2);
      H.add(frame, look.top.trim, { p: [0, cy + R * 0.4 + 0.035, -0.04], r: [-0.18, 0, 0], s: [1, 1, 0.95] });
    }
    if (look.accessories.includes('eyeshade')) {
      // Alpha 1.9.8 (CUE MASTER): a green dealer's eyeshade. 1.9.8 polish: a slim crescent brim — deepest over the eyes,
      // tapering to nothing at the temples (no longer wider than the head), its reach cut by ~15 %, thinner, a gentler tilt;
      // a narrow band hugging the head instead of a ring floating over the hair; a fine brass edge along the brim.
      const EY = EYESHADE;
      const crescent = new Shape();
      const n = 18;
      for (let i = 0; i <= n; i++) {
        const t = -EY.arc + (2 * EY.arc * i) / n;
        const x = Math.sin(t) * EY.wide * R;
        const z = Math.cos(t) * EY.reach * R;
        if (i === 0) crescent.moveTo(x, z);
        else crescent.lineTo(x, z);
      }
      for (let i = n; i >= 0; i--) {
        const t = -EY.arc + (2 * EY.arc * i) / n;
        crescent.lineTo(Math.sin(t) * EY.inner * R, Math.cos(t) * EY.inner * R);
      }
      const brim = new ExtrudeGeometry(crescent, { depth: EY.thick, bevelEnabled: false, curveSegments: 4 });
      // the shape's +y is the brim's forward: lay it flat (extruded downwards), its top at the band
      brim.rotateX(Math.PI / 2);
      const at: PartOpts = { p: [0, cy + R * EY.y, EY.z], r: [EY.tilt, 0, 0] };
      H.add(brim, 0x1f8a5a, at);
      // the brass edge: an elliptic arc along the brim's outer rim (a torus arc squeezed across)
      const edge = tor(EY.reach * R, 0.007, 2 * EY.arc, 24);
      edge.rotateX(Math.PI / 2);
      edge.rotateY(EY.arc - Math.PI / 2);
      edge.scale(EY.wide / EY.reach, 1, 1);
      edge.translate(0, -EY.thick / 2, 0);
      H.add(edge, look.top.accent, at);
      // the band: round the head just above the brim line, close to the hair (a touch lower at the back)
      const band = tor(R * EY.band, 0.014, Math.PI * 2, 32);
      band.rotateX(Math.PI / 2);
      H.add(band, 0x1a3a2a, { p: [0, cy + R * EY.bandY, -0.01], r: [EY.bandTilt, 0, 0], s: [1, 1, 0.97] });
    }
    if (look.accessories.includes('shades')) {
      // Alpha 1.5 (Kai): retro oval shades pushed up into the hair, turquoise-mirrored lenses
      for (const s of [1, -1]) {
        const lens = cyl(0.075, 0.075, 0.025, 16);
        lens.rotateX(Math.PI / 2);
        H.add(lens, 0x14161c, { p: [s * 0.13, cy + R * 0.86, R * 0.5], r: [-1.05, s * 0.12, 0], s: [1.25, 1, 0.8] });
        const glint = cyl(0.058, 0.058, 0.01, 14);
        glint.rotateX(Math.PI / 2);
        HG.add(glint, look.glow, { p: [s * 0.13, cy + R * 0.87 + 0.012, R * 0.5 + 0.012], r: [-1.05, s * 0.12, 0], s: [1.25, 1, 0.8] }, GLOW * 0.6);
      }
      H.add(rbox(0.07, 0.016, 0.016, 0.006), look.top.trim, { p: [0, cy + R * 0.88, R * 0.52], r: [-1.05, 0, 0] });
    }
    if (look.accessories.includes('earring')) {
      H.add(tor(0.035, 0.01), 0xffd76a, { p: [-R * 1.0, cy - 0.12, 0.02], r: [0, Math.PI / 2, 0] });
    }
    if (look.accessories.includes('facepaint')) {
      // Alpha 1.8.8 (NEON RUNNER): two short cyan stripes on the cheekbone under one eye
      for (const [dy, w] of [
        [-0.115, 0.085],
        [-0.15, 0.06],
      ] as [number, number][]) {
        const x = 0.215;
        HG.add(rbox(w, 0.018, 0.016, 0.006), look.top.trim, { p: [x, cy + dy, faceZ(x, dy) + 0.012], r: [0, 0.55, -0.2] }, GLOW * 0.75);
      }
    }
    if (look.accessories.includes('captainbeard')) {
      // Beta 2.8 (FLINT): a short dark beard along the jaw and over the chin, the mouth left clear, and a moustache whose
      // ends drop to the corners of the mouth (over the painted stubble of the cheeks)
      const bc = look.hair.color2;
      H.add(new SphereGeometry(R * 1.035, 24, 10, 0, Math.PI, 2.24, 0.76), bc, { p: [0, cy + 0.0, 0.03], s: [1.03, 0.98, 0.97] });
      H.add(sph(0.07, 14, 10), bc, { p: [0, cy - hy * 0.86, faceZ(0, -hy * 0.86) - 0.02], s: [1.35, 0.9, 0.75] });
      for (const ss of [1, -1]) {
        H.add(sph(0.05, 12, 8), bc, { p: [ss * 0.06, cy - 0.142, faceZ(ss * 0.06, -0.142) + 0.004], s: [1.35, 0.42, 0.5], r: [0, ss * 0.3, ss * 0.18] });
        H.add(sph(0.026, 10, 8), bc, { p: [ss * 0.112, cy - 0.17, faceZ(ss * 0.112, -0.17) + 0.0], s: [0.7, 1.25, 0.6], r: [0, ss * 0.5, ss * 0.3] });
      }
    }
    if (look.accessories.includes('goatee')) {
      // Alpha 1.8.8 (CASINO BOSS): a groomed goatee and a short moustache
      const bc = look.hair.color;
      H.add(sph(0.075, 14, 10), bc, { p: [0, cy - hy * 0.8, faceZ(0, -hy * 0.8) - 0.03], s: [1.15, 1.2, 0.75] });
      H.add(rbox(0.2, 0.034, 0.05, 0.016), bc, { p: [0, cy - 0.15, faceZ(0, -0.15) + 0.006] });
    }
    if (look.accessories.includes('lowshades')) {
      // Alpha 1.8.8 (CASINO BOSS): gold-rimmed tinted glasses low on the nose — he looks over them
      const gy = -0.125;
      for (const ss of [1, -1]) {
        const x = ss * 0.115;
        const z = faceZ(x, gy) + 0.03;
        const yaw = Math.asin(x / R) * 0.8;
        H.add(rbox(0.13, 0.068, 0.018, 0.024), 0xf1c64e, { p: [x, cy + gy, z], r: [0, yaw, 0] });
        H.add(rbox(0.112, 0.052, 0.022, 0.02), 0x3a0f1c, { p: [x, cy + gy, z + 0.004], r: [0, yaw, 0] });
        H.add(rbox(0.012, 0.012, R * 0.86, 0.004), 0xf1c64e, { p: [ss * R * 0.9, cy + gy + 0.02, z - R * 0.42], r: [0, -ss * 0.08, 0] });
      }
      H.add(rbox(0.06, 0.014, 0.014, 0.005), 0xf1c64e, { p: [0, cy + gy + 0.012, faceZ(0, gy) + 0.05] });
    }
  }
  yield;

  // ------------------------------------------------------- face (separate)
  const eyeY = -0.04;
  const eyeX = look.body === 'heavy' ? 0.15 : 0.16;
  const eyePivot: V3 = [0, cy + eyeY, 0];
  const eyes = new PartSet();
  const koEyes = new PartSet();
  for (const s of [1, -1]) {
    const x = s * eyeX;
    const z = faceZ(x, eyeY) - 0.03;
    const yaw = Math.asin(x / R) * 0.85;
    const eh = (look.body === 'heavy' ? 0.92 : 1.08) * (look.face?.eyeHeight ?? 1);
    eyes.add(sph(0.1, 16, 12), 0xffffff, { p: [x, 0, z], s: [0.82, eh, 0.45], r: [0, yaw, 0] });
    eyes.add(sph(0.062, 14, 10), look.eyes, { p: [x * 0.97, -0.004, z + 0.03], s: [0.82, 1.06 * eh, 0.4], r: [0, yaw, 0] });
    eyes.add(sph(0.034, 10, 8), 0x0b0b12, { p: [x * 0.97, -0.006, z + 0.045], s: [0.85, 1.05 * eh, 0.4], r: [0, yaw, 0] });
    eyes.add(sph(0.017, 8, 6), 0xffffff, { p: [x * 0.97 - 0.018, 0.024, z + 0.058], r: [0, yaw, 0] });
    // KO "x" eyes
    koEyes.add(rbox(0.12, 0.025, 0.02, 0.01), 0x101018, { p: [x, 0, z + 0.04], r: [0, yaw, 0.785] });
    koEyes.add(rbox(0.12, 0.025, 0.02, 0.01), 0x101018, { p: [x, 0, z + 0.04], r: [0, yaw, -0.785] });
  }
  const brows = new PartSet();
  const browC =
    look.hair.style === 'cap' || look.hair.style === 'beanie' || look.hair.style === 'mohawk' || look.hair.style === 'quiff'
      ? look.hair.color2
      : look.hair.style === 'ponytail'
        ? shade(look.hair.color, 0.7)
        : look.hair.color;
  for (const s of [1, -1]) {
    if (look.face?.narrowBrows) {
      // Alpha 1.7: narrow brows rising toward the temples (the left one a touch higher — arrogance)
      const x = s * (eyeX + 0.01);
      const by = eyeY + 0.13 + (s > 0 ? 0.012 : 0);
      brows.add(rbox(0.14, 0.022, 0.035, 0.009), browC, { p: [x, cy + by, faceZ(x, by) + 0.002], r: [0, Math.asin(x / R) * 0.85, s * 0.27] });
      continue;
    }
    if (look.face?.guardBrows) {
      // 1.9.7 (CRAX): one gently arched stroke each, symmetric — the inner end a touch lower (calm attention), in the
      // moustache's colour
      const x = s * (eyeX + 0.005);
      const by = eyeY + 0.138;
      const yaw = Math.asin(x / R) * 0.85;
      brows.add(rbox(0.142, 0.036, 0.04, 0.016), look.hair.color2, { p: [x, cy + by, faceZ(x, by) + 0.003], r: [0, yaw, s * 0.1] });
      continue;
    }
    if (look.face?.archedBrows) {
      // Alpha 1.5.5: thick arched brows in two strokes, the right one cocked higher
      const lift = s < 0 ? 0.02 : 0;
      const yawI = Math.asin((s * (eyeX - 0.03)) / R) * 0.85;
      const yawO = Math.asin((s * (eyeX + 0.06)) / R) * 0.85;
      const byI = eyeY + 0.112 + lift;
      const byO = eyeY + 0.124 + lift * 0.6;
      brows.add(rbox(0.105, 0.056, 0.045, 0.024), browC, { p: [s * (eyeX - 0.03), cy + byI, faceZ(s * (eyeX - 0.03), byI) + 0.004], r: [0, yawI, s * (s < 0 ? 0.08 : 0.18)] });
      brows.add(rbox(0.095, 0.044, 0.045, 0.019), browC, { p: [s * (eyeX + 0.06), cy + byO, faceZ(s * (eyeX + 0.06), byO) + 0.004], r: [0, yawO, -s * 0.36] });
      continue;
    }
    const x = s * eyeX;
    const by = eyeY + 0.135;
    const z = faceZ(x, by) + 0.0;
    let rz = 0;
    let thick = 0.034;
    if (look.brow === 'stern') {
      rz = s * 0.28;
      thick = 0.05;
    } else if (look.brow === 'cocky') {
      rz = s > 0 ? -0.12 : -0.3;
    } else {
      rz = s * -0.18;
      thick = 0.026;
    }
    const yaw = Math.asin(x / R) * 0.85;
    brows.add(rbox(0.14, thick, 0.04, thick * 0.45), browC, { p: [x, cy + by + (look.brow === 'cocky' && s < 0 ? 0.02 : 0), z], r: [0, yaw, rz] });
  }
  const mouthY = look.body === 'heavy' ? -0.2 : -0.185;
  const grin = !!look.face?.grin;
  const mouthPivot: V3 = [look.mouth === 'smirk' || grin ? 0.04 : 0, cy + mouthY, faceZ(0, mouthY) + 0.012];
  const mouth = new PartSet();
  const mouthOpen = new PartSet();
  const lip = 0x2a1418;
  if (look.face?.fangs) {
    // Alpha 1.7 (Lucien): a confident half-smile — short, raised on one side
    const arc = tor(0.058, 0.014, Math.PI * 0.6, 14);
    arc.rotateZ(Math.PI + Math.PI * 0.2);
    mouth.add(arc, lip, { p: [0, 0.03, 0], r: [0, 0, 0.32] });
  } else if (grin) {
    // Alpha 1.5.5: a lopsided showman's grin, wider on one side, with a dimple at the raised corner
    const arc = tor(0.078, 0.016, Math.PI * 0.8, 14);
    arc.rotateZ(Math.PI + Math.PI * 0.1);
    mouth.add(arc, lip, { p: [0, 0.038, 0], r: [0, 0, 0.2] });
    mouth.add(rbox(0.016, 0.05, 0.014, 0.006), shade(skin, 0.72), { p: [0.105, 0.022, -0.012], r: [0, 0.35, -0.3] });
  } else if (look.mouth === 'flat') {
    mouth.add(rbox(0.13, 0.026, 0.03, 0.012), lip, { p: [0, 0, 0] });
  } else {
    const arc = tor(0.07, 0.015, Math.PI * 0.85, 14);
    arc.rotateZ(Math.PI + Math.PI * 0.075);
    mouth.add(arc, lip, { p: [0, 0.035, 0], r: [0, 0, look.mouth === 'smirk' ? 0.25 : 0] });
  }
  mouthOpen.add(sph(0.075, 14, 10), 0x3a1018, { p: [0, -0.01, 0], s: [1.15, 0.85, 0.35] });
  mouthOpen.add(sph(0.045, 10, 8), 0xff6b7d, { p: [0, -0.035, 0.012], s: [1.2, 0.5, 0.3] });
  mouthOpen.add(rbox(0.1, 0.022, 0.02, 0.008), 0xffffff, { p: [0, 0.036, 0.018] });
  if (look.face?.fangs) {
    // Alpha 1.7 (Lucien): two small neat fangs — just showing under the smirk, clearer when the mouth opens
    for (const s of [1, -1]) {
      const f = cone(0.009, 0.026, 6);
      f.rotateX(Math.PI);
      mouth.add(f, 0xfbf6f0, { p: [s * 0.017 - 0.004, -0.021, 0.01] });
      const fo = cone(0.015, 0.042, 6);
      fo.rotateX(Math.PI);
      mouthOpen.add(fo, 0xfbf6f0, { p: [s * 0.03, 0.016, 0.02] });
    }
  }
  yield;

  // --------------------------------------------------------------- weapons
  let muzzleR: V3 | null = null;
  let muzzleL: V3 | null = null;
  const wc = look.weaponColor;
  const wd = look.weaponDark;
  const gl = look.glow;
  if (look.weapon === 'twin_blasters') {
    for (const bone of ['weaponR', 'weaponL'] as const) {
      const W = B.t(bone);
      const WG = B.g(bone);
      W.add(rbox(0.13, 0.15, 0.34, 0.045), wc, { p: [0, 0.1, 0.12] });
      W.add(rbox(0.1, 0.19, 0.11, 0.03), wd, { p: [0, -0.02, -0.02], r: [-0.25, 0, 0] });
      const barrel = cyl(0.045, 0.052, 0.17, 14);
      barrel.rotateX(Math.PI / 2);
      W.add(barrel, wd, { p: [0, 0.11, 0.35] });
      const mz = tor(0.055, 0.018, Math.PI * 2, 16);
      W.add(mz, wd, { p: [0, 0.11, 0.43] });
      W.add(rbox(0.05, 0.035, 0.24, 0.012), wd, { p: [0, 0.19, 0.12] });
      WG.add(rbox(0.137, 0.045, 0.13, 0.015), gl, { p: [0, 0.075, 0.1] }, GLOW);
      WG.add(sph(0.03, 8, 6), gl, { p: [0, 0.11, 0.44] }, GLOW);
    }
    muzzleR = [0, 0.11, 0.47];
    muzzleL = [0, 0.11, 0.47];
  } else if (look.weapon === 'boom_cannon') {
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    W.add(rbox(0.3, 0.28, 0.64, 0.09), wc, { p: [0, 0.13, 0.22] });
    const barrel = cyl(0.12, 0.135, 0.26, 20);
    barrel.rotateX(Math.PI / 2);
    W.add(barrel, wd, { p: [0, 0.15, 0.62] });
    const rim = tor(0.13, 0.045, Math.PI * 2, 22);
    W.add(rim, wd, { p: [0, 0.15, 0.75] });
    WG.add(tor(0.085, 0.022, Math.PI * 2, 20), gl, { p: [0, 0.15, 0.77] }, GLOW);
    const drum = cyl(0.15, 0.15, 0.16, 20);
    drum.rotateZ(Math.PI / 2);
    W.add(drum, wd, { p: [0, -0.02, 0.24] });
    for (let i = 0; i < 3; i++) {
      for (const s of [1, -1]) WG.add(rbox(0.012, 0.05, 0.08, 0.01), gl, { p: [s * 0.152, 0.16, 0.06 + i * 0.12] }, GLOW);
    }
    const handle = tor(0.11, 0.025, Math.PI, 14);
    W.add(handle, wd, { p: [0, 0.27, 0.22], r: [0, Math.PI / 2, 0] });
    W.add(rbox(0.1, 0.2, 0.12, 0.03), wd, { p: [0, -0.04, -0.04], r: [-0.2, 0, 0] });
    // stripe
    W.add(rbox(0.305, 0.04, 0.3, 0.015), look.top.style === 'vest' ? look.top.main : look.top.accent, { p: [0, 0.2, 0.3] });
    muzzleR = [0, 0.15, 0.8];
  } else if (look.weapon === 'breaker') {
    // PRIME BREAKER (Alpha 1.3.3, boss only): the champion's heavy burst rifle. Graphite body
    // with gold rails, a stage-spotlight sight on top, a gold "crown" muzzle brake, dark-red
    // details and three glowing burst indicators per side. Weapon space: +Z = barrel,
    // +Y = top, the right hand on the grip at the origin, the left on the fore-grip.
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    const red = 0x8a1426;
    const black = 0x111116;
    const plate = shade(wd, 1.45);
    // receiver: a broad, angular block
    W.add(rbox(0.17, 0.2, 0.6, 0.05), wd, { p: [0, 0.09, 0.2] });
    W.add(rbox(0.155, 0.05, 0.5, 0.02), plate, { p: [0, 0.2, 0.18] });
    for (const s of [1, -1]) {
      // gold side rails, a dark-red panel and the small PRIME diamond
      W.add(rbox(0.02, 0.035, 0.46, 0.008), wc, { p: [s * 0.088, 0.135, 0.2] });
      W.add(rbox(0.014, 0.06, 0.15, 0.006), red, { p: [s * 0.087, 0.06, 0.37] });
      W.add(rbox(0.008, 0.05, 0.05, 0.004), wc, { p: [s * 0.09, 0.072, 0.25], r: [Math.PI / 4, 0, 0] });
      // burst indicators: three warm dots, one per slug
      for (let i = 0; i < 3; i++) WG.add(sph(0.017, 8, 6), gl, { p: [s * 0.088, 0.072, 0.04 + i * 0.05], s: [0.5, 1, 1] }, GLOW * 1.2);
    }
    // heavy barrel shroud with glowing heat vents and a gold top rib
    W.add(rbox(0.16, 0.16, 0.44, 0.04), wd, { p: [0, 0.1, 0.71] });
    W.add(rbox(0.04, 0.02, 0.4, 0.008), wc, { p: [0, 0.185, 0.71] });
    for (let i = 0; i < 3; i++) {
      for (const sg of [1, -1]) {
        W.add(rbox(0.012, 0.07, 0.05, 0.004), black, { p: [sg * 0.081, 0.1, 0.6 + i * 0.09] });
        WG.add(rbox(0.008, 0.05, 0.032, 0.003), gl, { p: [sg * 0.085, 0.1, 0.6 + i * 0.09] }, GLOW * 0.9);
      }
    }
    W.add(rbox(0.17, 0.035, 0.06, 0.012), wc, { p: [0, 0.1, 0.5] });
    const barrel = cyl(0.045, 0.05, 0.2, 14);
    barrel.rotateX(Math.PI / 2);
    W.add(barrel, wd, { p: [0, 0.1, 1.01] });
    // crown muzzle brake: gold collar, three forward prongs, a dark-red ring, glowing bore
    const collar = cyl(0.078, 0.078, 0.08, 16);
    collar.rotateX(Math.PI / 2);
    W.add(collar, wc, { p: [0, 0.1, 1.11] });
    for (let k = 0; k < 3; k++) {
      const a = Math.PI / 2 + (k - 1) * 1.1;
      W.add(rbox(0.04, 0.036, 0.18, 0.012), wc, { p: [Math.cos(a) * 0.08, 0.1 + Math.sin(a) * 0.08, 1.2], r: [-Math.sin(a) * 0.26, Math.cos(a) * 0.26, 0] });
    }
    W.add(tor(0.074, 0.015, Math.PI * 2, 18), red, { p: [0, 0.1, 1.15] });
    WG.add(tor(0.04, 0.012, Math.PI * 2, 16), gl, { p: [0, 0.1, 1.19] }, GLOW * 1.2);
    WG.add(sph(0.026, 8, 6), gl, { p: [0, 0.1, 1.18] }, GLOW);
    // stage-spotlight sight: a big flared lamp with a gold rim, a bright lens and barn-door flaps
    W.add(rbox(0.07, 0.07, 0.14, 0.015), wd, { p: [0, 0.26, 0.14] });
    const lamp = cyl(0.11, 0.08, 0.3, 20);
    lamp.rotateX(Math.PI / 2);
    W.add(lamp, black, { p: [0, 0.36, 0.13] });
    W.add(tor(0.108, 0.02, Math.PI * 2, 24), wc, { p: [0, 0.36, 0.285] });
    const cap = cyl(0.07, 0.07, 0.04, 14);
    cap.rotateX(Math.PI / 2);
    W.add(cap, wc, { p: [0, 0.36, -0.03] });
    for (const zz of [0.06, 0.13, 0.2]) W.add(rbox(0.016, 0.03, 0.035, 0.005), wd, { p: [0, 0.46, zz] });
    for (const sg of [1, -1]) {
      // barn doors: hinged flaps above and below the lens, opened outward
      W.add(rbox(0.2, 0.012, 0.09, 0.004), wd, { p: [0, 0.36 + sg * 0.115, 0.33], r: [-sg * 0.5, 0, 0] });
      W.add(rbox(0.012, 0.16, 0.08, 0.004), wd, { p: [sg * 0.115, 0.36, 0.33], r: [0, sg * 0.5, 0] });
    }
    WG.add(sph(0.095, 16, 12), gl, { p: [0, 0.36, 0.288], s: [1, 1, 0.28] }, GLOW * 1.5);
    // magazine angled forward, with a dark-red band
    W.add(rbox(0.1, 0.2, 0.13, 0.03), black, { p: [0, -0.07, 0.31], r: [0.25, 0, 0] });
    W.add(rbox(0.104, 0.032, 0.134, 0.01), red, { p: [0, -0.125, 0.325], r: [0.25, 0, 0] });
    // pistol grip, fore-grip for the left hand
    W.add(rbox(0.078, 0.19, 0.088, 0.025), wd, { p: [0, -0.05, 0.0], r: [-0.3, 0, 0] });
    W.add(rbox(0.062, 0.15, 0.072, 0.02), wd, { p: [0, -0.045, 0.56] });
    // skeleton stock with a gold butt plate
    W.add(rbox(0.07, 0.06, 0.3, 0.02), wd, { p: [0, 0.13, -0.24] });
    W.add(rbox(0.06, 0.05, 0.27, 0.02), wd, { p: [0, 0.0, -0.25], r: [-0.22, 0, 0] });
    W.add(rbox(0.09, 0.21, 0.05, 0.02), wc, { p: [0, 0.07, -0.4] });
    muzzleR = [0, 0.1, 1.26];
  } else if (look.weapon === 'ricochet') {
    // Alpha 1.5 — Kai's trick pistol: a long copper barrel over a revolver-style drum, two
    // angled "bank" deflector fins at the muzzle and turquoise glow strips. One-handed.
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    W.add(rbox(0.12, 0.15, 0.34, 0.04), wd, { p: [0, 0.1, 0.1] });
    const drum = cyl(0.085, 0.085, 0.13, 16);
    drum.rotateX(Math.PI / 2);
    W.add(drum, wc, { p: [0, 0.12, 0.2] });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      WG.add(sph(0.016, 8, 6), gl, { p: [Math.cos(a) * 0.06, 0.12 + Math.sin(a) * 0.06, 0.272] }, GLOW);
    }
    W.add(rbox(0.075, 0.08, 0.44, 0.025), wc, { p: [0, 0.14, 0.5] });
    W.add(rbox(0.04, 0.03, 0.4, 0.01), wd, { p: [0, 0.19, 0.5] });
    for (const sg of [1, -1]) {
      W.add(rbox(0.012, 0.06, 0.12, 0.005), wc, { p: [sg * 0.06, 0.15, 0.66], r: [0, sg * 0.45, 0] });
      WG.add(rbox(0.008, 0.016, 0.34, 0.005), gl, { p: [sg * 0.04, 0.14, 0.5] }, GLOW);
    }
    W.add(tor(0.042, 0.014, Math.PI * 2, 16), wd, { p: [0, 0.14, 0.73] });
    WG.add(tor(0.028, 0.009, Math.PI * 2, 14), gl, { p: [0, 0.14, 0.745] }, GLOW * 1.2);
    W.add(rbox(0.08, 0.2, 0.1, 0.03), wd, { p: [0, -0.04, -0.02], r: [-0.3, 0, 0] });
    W.add(tor(0.05, 0.012, Math.PI, 12), wd, { p: [0, 0.02, 0.07], r: [Math.PI, Math.PI / 2, 0] });
    W.add(rbox(0.03, 0.05, 0.05, 0.01), wc, { p: [0, 0.2, -0.06], r: [0.5, 0, 0] });
    muzzleR = [0, 0.14, 0.77];
  } else if (look.weapon === 'revolver') {
    // Alpha 1.9.8 — ACE's GOLDEN ACE: a compact retro-futurist duel revolver — a white frame, a fluted gold cylinder with
    // six glowing turquoise chambers, a short barrel under a gold top rib with a turquoise energy line along each side, a
    // gold crown at the muzzle, a dark hammer and trigger guard, a white grip with a gold ace-of-spades inlay. One-handed;
    // small enough to read cleanly in his hand on a phone.
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    const gold = 0xe0b84c;
    W.add(rbox(0.1, 0.13, 0.27, 0.035), wc, { p: [0, 0.1, 0.08] });
    const drum = cyl(0.092, 0.092, 0.14, 12);
    drum.rotateX(Math.PI / 2);
    W.add(drum, gold, { p: [0, 0.115, 0.16] });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      // the flutes between the chambers, and the chambers glowing on the front face
      W.add(rbox(0.014, 0.026, 0.13, 0.004), shade(gold, 0.62), { p: [Math.cos(a + 0.52) * 0.09, 0.115 + Math.sin(a + 0.52) * 0.09, 0.16], r: [0, 0, a + 0.52] });
      WG.add(sph(0.016, 8, 6), gl, { p: [Math.cos(a) * 0.056, 0.115 + Math.sin(a) * 0.056, 0.233] }, GLOW);
    }
    // a short white barrel under a dark ventilated rib (the dark line reads the barrel's length on a phone)
    const barrel = cyl(0.04, 0.044, 0.24, 14);
    barrel.rotateX(Math.PI / 2);
    W.add(barrel, wc, { p: [0, 0.13, 0.4] });
    W.add(rbox(0.046, 0.03, 0.36, 0.01), wd, { p: [0, 0.18, 0.34] });
    for (const sg of [1, -1]) WG.add(rbox(0.006, 0.012, 0.22, 0.003), gl, { p: [sg * 0.044, 0.13, 0.4] }, GLOW * 0.9);
    W.add(tor(0.044, 0.013, Math.PI * 2, 16), gold, { p: [0, 0.13, 0.52] });
    WG.add(tor(0.027, 0.009, Math.PI * 2, 14), gl, { p: [0, 0.13, 0.535] }, GLOW * 1.2);
    // front sight and the hammer
    W.add(rbox(0.012, 0.03, 0.02, 0.004), gold, { p: [0, 0.2, 0.5] });
    W.add(rbox(0.03, 0.05, 0.05, 0.01), wd, { p: [0, 0.2, -0.07], r: [0.55, 0, 0] });
    // trigger guard and trigger
    W.add(tor(0.045, 0.011, Math.PI, 12), wd, { p: [0, 0.02, 0.07], r: [Math.PI, Math.PI / 2, 0] });
    W.add(rbox(0.012, 0.04, 0.016, 0.004), wd, { p: [0, 0.03, 0.06], r: [0.3, 0, 0] });
    // the grip: white with a gold ace-of-spades inlay on each side, a gold butt cap
    W.add(rbox(0.075, 0.2, 0.088, 0.03), wc, { p: [0, -0.05, -0.04], r: [-0.35, 0, 0] });
    for (const sg of [1, -1]) {
      W.add(sph(0.022, 10, 8), gold, { p: [sg * 0.039, -0.04, -0.035], s: [0.35, 1.1, 1], r: [-0.35, 0, 0] });
      W.add(rbox(0.008, 0.03, 0.012, 0.003), gold, { p: [sg * 0.039, -0.075, -0.045], r: [-0.35, 0, 0] });
    }
    W.add(rbox(0.08, 0.025, 0.094, 0.01), gold, { p: [0, -0.145, -0.075], r: [-0.35, 0, 0] });
    muzzleR = [0, 0.13, 0.55];
  } else if (look.weapon === 'stinger') {
    // Alpha 1.5 — Rina's compact twin-barrel blaster with a wrist brace and coral emitters,
    // held close (one hand on the grip, the other bracing the wrist)
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    W.add(rbox(0.13, 0.15, 0.3, 0.045), wc, { p: [0, 0.09, 0.1] });
    for (const sg of [1, -1]) {
      const b = cyl(0.028, 0.03, 0.17, 12);
      b.rotateX(Math.PI / 2);
      W.add(b, wd, { p: [sg * 0.036, 0.12, 0.31] });
      WG.add(tor(0.03, 0.009, Math.PI * 2, 14), gl, { p: [sg * 0.036, 0.12, 0.4] }, GLOW * 1.1);
      WG.add(rbox(0.008, 0.03, 0.16, 0.004), gl, { p: [sg * 0.068, 0.07, 0.1] }, GLOW * 0.8);
    }
    W.add(rbox(0.05, 0.035, 0.18, 0.012), wd, { p: [0, 0.18, 0.08] });
    WG.add(rbox(0.026, 0.02, 0.03, 0.006), gl, { p: [0, 0.205, 0.14] }, GLOW);
    W.add(rbox(0.07, 0.17, 0.08, 0.025), wd, { p: [0, -0.05, 0.0], r: [-0.25, 0, 0] });
    const brace = tor(0.08, 0.016, Math.PI, 12);
    W.add(brace, wd, { p: [0, 0.05, -0.12], r: [0, 0, Math.PI / 2] });
    W.add(rbox(0.06, 0.09, 0.05, 0.02), 0xff6f61, { p: [0, 0.06, -0.2] });
    muzzleR = [0, 0.12, 0.42];
  } else if (look.weapon === 'cane') {
    // Alpha 1.7 — LUCIEN's VAMPIRE CANE BLASTER: a polished black cane with a dark-metal pommel set
    // with a small crimson crystal, metal rings, a thin crimson conduit along the shaft and a
    // futuristic emitter ferrule at the tip (the bolts leave from it). Weapon space: +Z = towards
    // the tip, the hand grips just under the pommel at the origin.
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    const L = 0.98;
    const collar = cyl(0.036, 0.03, 0.05, 14);
    collar.rotateX(Math.PI / 2);
    W.add(collar, wd, { p: [0, 0, -0.05] });
    W.add(sph(0.052, 16, 12), wc, { p: [0, 0, -0.105], s: [1, 1, 1.1] });
    W.add(tor(0.05, 0.009, Math.PI * 2, 16), wd, { p: [0, 0, -0.1] });
    const gem = cone(0.026, 0.06, 6);
    gem.rotateX(-Math.PI / 2);
    WG.add(gem, gl, { p: [0, 0, -0.17] }, GLOW * 1.3);
    const shaft = cyl(0.019, 0.025, L, 14);
    shaft.rotateX(Math.PI / 2);
    W.add(shaft, wc, { p: [0, 0, L / 2] });
    const grip = cyl(0.03, 0.03, 0.12, 12);
    grip.rotateX(Math.PI / 2);
    W.add(grip, shade(wc, 1.6), { p: [0, 0, 0.02] });
    for (const z of [0.1, 0.46]) W.add(tor(0.026, 0.006, Math.PI * 2, 14), wd, { p: [0, 0, z] });
    WG.add(rbox(0.008, 0.008, 0.5, 0.003), gl, { p: [0, 0.022, 0.42] }, GLOW * 0.8);
    const emitter = cyl(0.026, 0.03, 0.15, 14);
    emitter.rotateX(Math.PI / 2);
    W.add(emitter, wd, { p: [0, 0, L - 0.12] });
    for (const sg of [1, -1]) WG.add(rbox(0.006, 0.022, 0.08, 0.003), gl, { p: [sg * 0.03, 0, L - 0.12] }, GLOW);
    const ferrule = cone(0.024, 0.06, 10);
    ferrule.rotateX(Math.PI / 2);
    W.add(ferrule, wd, { p: [0, 0, L + 0.01] });
    WG.add(tor(0.021, 0.006, Math.PI * 2, 14), gl, { p: [0, 0, L - 0.035] }, GLOW * 1.2);
    WG.add(sph(0.013, 8, 6), gl, { p: [0, 0, L + 0.04] }, GLOW);
    muzzleR = [0, 0, L + 0.05];
  } else if (look.weapon === 'pulse_rifle') {
    // long marksman rifle with a scope (weapon space: barrel +Z), shouldered with both hands
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    W.add(rbox(0.11, 0.15, 0.56, 0.045), wc, { p: [0, 0.08, 0.16] });
    W.add(rbox(0.085, 0.16, 0.32, 0.04), wd, { p: [0, 0.04, -0.26], r: [0.1, 0, 0] });
    W.add(rbox(0.116, 0.035, 0.22, 0.012), look.top.accent, { p: [0, 0.03, 0.22] });
    W.add(rbox(0.08, 0.085, 0.34, 0.03), wd, { p: [0, 0.09, 0.58] });
    const barrel = cyl(0.026, 0.03, 0.3, 12);
    barrel.rotateX(Math.PI / 2);
    W.add(barrel, wd, { p: [0, 0.09, 0.88] });
    W.add(rbox(0.07, 0.06, 0.08, 0.02), wd, { p: [0, 0.09, 1.02] });
    WG.add(tor(0.034, 0.011, Math.PI * 2, 16), gl, { p: [0, 0.09, 1.07] }, GLOW);
    const scope = cyl(0.045, 0.045, 0.26, 14);
    scope.rotateX(Math.PI / 2);
    W.add(scope, wd, { p: [0, 0.215, 0.14] });
    for (const zz of [0.06, 0.22]) W.add(rbox(0.04, 0.06, 0.035, 0.01), wd, { p: [0, 0.165, zz] });
    WG.add(sph(0.04, 10, 8), gl, { p: [0, 0.215, 0.275], s: [1, 1, 0.35] }, GLOW);
    W.add(rbox(0.07, 0.17, 0.08, 0.025), wd, { p: [0, -0.05, 0.0], r: [-0.3, 0, 0] });
    W.add(rbox(0.06, 0.13, 0.07, 0.02), wd, { p: [0, -0.04, 0.42] });
    for (const s of [1, -1]) WG.add(rbox(0.012, 0.02, 0.4, 0.006), gl, { p: [s * 0.058, 0.1, 0.18] }, GLOW);
    muzzleR = [0, 0.09, 1.08];
  } else if (look.weapon === 'musket') {
    // Beta 2.8 — FLINT's flintlock MUSKET (weapon space: barrel +Z, the right hand on the stock's wrist): a walnut stock
    // with a dropped butt and a brass butt plate, a long iron barrel held by three brass bands over the fore-end, a brass
    // lock plate with the cock, the flint, the frizzen and the pan on the right, a brass trigger guard, a ramrod under the
    // barrel, a bead sight and a brass muzzle ring — and an ember of primed powder glowing in the pan
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    const wood = MAT.cloth;
    const brass = look.top.accent;
    W.add(rbox(0.075, 0.165, 0.26, 0.03), wc, { p: [0, -0.005, -0.3], r: [0.14, 0, 0] }, 1, wood);
    W.add(rbox(0.08, 0.17, 0.02, 0.008), brass, { p: [0, -0.025, -0.432], r: [0.14, 0, 0] });
    W.add(rbox(0.056, 0.078, 0.2, 0.026), wc, { p: [0, 0.035, -0.1], r: [0.16, 0, 0] }, 1, wood);
    W.add(rbox(0.07, 0.095, 0.27, 0.026), wc, { p: [0, 0.068, 0.11] }, 1, wood);
    W.add(rbox(0.058, 0.05, 0.8, 0.02), wc, { p: [0, 0.064, 0.62] }, 1, wood);
    const barrel = cyl(0.021, 0.025, 1.1, 14);
    barrel.rotateX(Math.PI / 2);
    W.add(barrel, wd, { p: [0, 0.103, 0.66] });
    for (const z of [0.4, 0.7, 0.98]) {
      const band = tor(0.036, 0.007, Math.PI * 2, 14);
      W.add(band, brass, { p: [0, 0.085, z], s: [1, 1.3, 1] });
    }
    const ring = tor(0.025, 0.007, Math.PI * 2, 14);
    W.add(ring, brass, { p: [0, 0.103, 1.205] });
    const bore = cyl(0.013, 0.013, 0.02, 10);
    bore.rotateX(Math.PI / 2);
    W.add(bore, 0x050505, { p: [0, 0.103, 1.207] });
    W.add(sph(0.01, 8, 6), brass, { p: [0, 0.128, 1.15] });
    // the lock (on the right side, -X)
    W.add(rbox(0.012, 0.048, 0.13, 0.006), brass, { p: [-0.037, 0.075, 0.08] });
    W.add(rbox(0.014, 0.05, 0.022, 0.006), wd, { p: [-0.042, 0.118, 0.04], r: [-0.5, 0, 0] });
    W.add(rbox(0.016, 0.018, 0.022, 0.004), 0x8a8f99, { p: [-0.042, 0.142, 0.055], r: [-0.5, 0, 0] });
    W.add(rbox(0.014, 0.045, 0.016, 0.005), wd, { p: [-0.042, 0.122, 0.105], r: [0.25, 0, 0] });
    W.add(rbox(0.022, 0.014, 0.03, 0.005), brass, { p: [-0.04, 0.1, 0.1] });
    WG.add(sph(0.011, 8, 6), gl, { p: [-0.04, 0.11, 0.1] }, GLOW * 0.6);
    // trigger guard and trigger
    const guard = tor(0.035, 0.006, Math.PI, 12);
    guard.rotateY(Math.PI / 2);
    W.add(guard, brass, { p: [0, 0.03, -0.02], r: [Math.PI, 0, 0], s: [1, 1, 1.6] });
    W.add(rbox(0.008, 0.03, 0.008, 0.003), wd, { p: [0, 0.015, -0.015], r: [0.3, 0, 0] });
    // the ramrod
    const rod = cyl(0.006, 0.006, 0.86, 8);
    rod.rotateX(Math.PI / 2);
    W.add(rod, shade(wc, 0.7), { p: [0, 0.034, 0.68] }, 1, wood);
    W.add(sph(0.009, 8, 6), brass, { p: [0, 0.034, 1.11] });
    // a thin gold inlay along both sides of the fore-end (the show's touch), faintly lit
    for (const sx of [1, -1]) WG.add(rbox(0.004, 0.008, 0.46, 0.002), gl, { p: [sx * 0.031, 0.07, 0.56] }, GLOW * 0.35);
    muzzleR = [0, 0.103, 1.22];
  } else if (look.weaponModel === 'clockwork') {
    // Alpha 1.9.7 — CRAX's CLOCKWORK RIFLE (the carbine class: the same grip, support hand and muzzle point): a dark-red
    // lacquered body with brass fittings, an open brass gear train on the left side, a winding crank on the right (its
    // own bone: it turns between bursts), a glowing amber core in a brass cage and a bell-mouthed brass muzzle
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    W.add(rbox(0.12, 0.15, 0.52, 0.045), wc, { p: [0, 0.08, 0.12] });
    W.add(rbox(0.09, 0.14, 0.27, 0.04), wc, { p: [0, 0.05, -0.23], r: [0.12, 0, 0] });
    W.add(rbox(0.1, 0.03, 0.3, 0.01), wd, { p: [0, 0.165, 0.12] });
    W.add(rbox(0.095, 0.028, 0.06, 0.01), wd, { p: [0, 0.05, -0.36], r: [0.12, 0, 0] });
    const bar = cyl(0.03, 0.034, 0.36, 12);
    bar.rotateX(Math.PI / 2);
    W.add(bar, wd, { p: [0, 0.09, 0.52] });
    for (const z of [0.42, 0.58]) {
      const ring = tor(0.04, 0.009, Math.PI * 2, 14);
      W.add(ring, wd, { p: [0, 0.09, z] });
    }
    const bell = cyl(0.05, 0.034, 0.08, 14);
    bell.rotateX(Math.PI / 2);
    W.add(bell, wd, { p: [0, 0.09, 0.7] });
    WG.add(tor(0.045, 0.01, Math.PI * 2, 16), gl, { p: [0, 0.09, 0.745] }, GLOW);
    // amber core in a brass cage on top of the receiver
    WG.add(sph(0.042, 12, 10), gl, { p: [0, 0.2, 0.06], s: [1, 0.8, 1.4] }, GLOW);
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) W.add(rbox(0.008, 0.075, 0.008, 0.003), wd, { p: [Math.cos(a) * 0.045, 0.2, 0.06 + Math.sin(a) * 0.06] });
    // the gear train on the left side
    for (const [z, r] of [
      [0.02, 0.05],
      [0.13, 0.036],
      [0.22, 0.028],
    ] as [number, number][]) {
      W.add(cyl(r, r, 0.012, 10), wd, { p: [-0.066, 0.08, z], r: [0, 0, Math.PI / 2] });
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        W.add(rbox(0.012, 0.016, 0.016, 0.003), wd, { p: [-0.066, 0.08 + Math.cos(a) * (r + 0.006), z + Math.sin(a) * (r + 0.006)], r: [a, 0, 0] });
      }
    }
    // grip, trigger guard and the fore grip of the support hand
    W.add(rbox(0.075, 0.19, 0.09, 0.025), wd, { p: [0, -0.07, 0.2], r: [0.28, 0, 0] });
    W.add(rbox(0.07, 0.15, 0.08, 0.025), wc, { p: [0, -0.04, -0.02], r: [-0.3, 0, 0] });
    W.add(rbox(0.05, 0.12, 0.06, 0.02), wd, { p: [0, -0.03, 0.38] });
    for (const ss of [1, -1]) WG.add(rbox(0.01, 0.018, 0.26, 0.006), gl, { p: [ss * 0.062, 0.12, 0.12] }, GLOW * 0.7);
    // the crank (its own bone, at the right side of the receiver): an arm and a knob
    const C = B.t('crank');
    C.add(cyl(0.016, 0.016, 0.03, 10), wd, { p: [0.015, 0, 0], r: [0, 0, Math.PI / 2] });
    C.add(rbox(0.014, 0.075, 0.018, 0.005), wd, { p: [0.032, -0.03, 0] });
    C.add(sph(0.018, 10, 8), look.top.accent, { p: [0.04, -0.065, 0] });
    muzzleR = [0, 0.09, 0.76];
    const FG = B.g('foreArmR');
    const cuffRing = tor(d.armR * 1.25, 0.02, Math.PI * 2, 22);
    cuffRing.rotateX(Math.PI / 2);
    FG.add(cuffRing, gl, { p: [0, -d.foreArm * 0.8, 0] }, GLOW * 0.6);
  } else {
    // compact tech carbine held in the right hand, supported by the left (weapon space: barrel +Z)
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    W.add(rbox(0.12, 0.16, 0.5, 0.045), wc, { p: [0, 0.08, 0.12] });
    W.add(rbox(0.09, 0.14, 0.26, 0.04), wd, { p: [0, 0.05, -0.22], r: [0.12, 0, 0] });
    W.add(rbox(0.095, 0.095, 0.3, 0.03), wd, { p: [0, 0.09, 0.48] });
    const tip = cyl(0.032, 0.038, 0.12, 12);
    tip.rotateX(Math.PI / 2);
    W.add(tip, wd, { p: [0, 0.09, 0.67] });
    WG.add(tor(0.042, 0.012, Math.PI * 2, 16), gl, { p: [0, 0.09, 0.73] }, GLOW);
    W.add(rbox(0.075, 0.19, 0.09, 0.025), wd, { p: [0, -0.07, 0.2], r: [0.28, 0, 0] });
    WG.add(rbox(0.078, 0.11, 0.02, 0.008), gl, { p: [0, -0.06, 0.25], r: [0.28, 0, 0] }, GLOW * 0.8);
    W.add(rbox(0.07, 0.15, 0.08, 0.025), wd, { p: [0, -0.04, -0.02], r: [-0.3, 0, 0] });
    W.add(rbox(0.05, 0.12, 0.06, 0.02), wd, { p: [0, -0.03, 0.38] });
    W.add(rbox(0.065, 0.05, 0.09, 0.015), wd, { p: [0, 0.185, 0.08] });
    WG.add(rbox(0.05, 0.034, 0.012, 0.005), gl, { p: [0, 0.205, 0.13] }, GLOW);
    for (const s of [1, -1]) WG.add(rbox(0.012, 0.022, 0.3, 0.008), gl, { p: [s * 0.062, 0.12, 0.12] }, GLOW);
    muzzleR = [0, 0.09, 0.76];
    // tech cuff on the right wrist
    const FG = B.g('foreArmR');
    const cuffRing = tor(d.armR * 1.25, 0.022, Math.PI * 2, 22);
    cuffRing.rotateX(Math.PI / 2);
    FG.add(cuffRing, gl, { p: [0, -d.foreArm * 0.8, 0] }, GLOW);
  }
  yield;

  // Alpha 1.9.7 (CRAX): the brass wind-up key on his back (its own bone — it turns slowly, and fast when he winds the
  // clock) and two brass gears beside it on the tunic
  if (look.accessories.includes('windkey')) {
    const K = B.t('key');
    const KG = B.g('key');
    const shaft = cyl(0.022, 0.022, 0.12, 10);
    shaft.rotateX(Math.PI / 2);
    K.add(shaft, look.weaponDark, { p: [0, 0, -0.06] });
    K.add(cyl(0.04, 0.04, 0.02, 12), look.weaponDark, { p: [0, 0, -0.01], r: [Math.PI / 2, 0, 0] });
    for (const ss of [1, -1]) {
      const bow = tor(0.06, 0.016, Math.PI * 2, 18);
      K.add(bow, look.top.accent, { p: [ss * 0.07, 0, -0.13] });
    }
    K.add(rbox(0.05, 0.03, 0.03, 0.01), look.top.accent, { p: [0, 0, -0.13] });
    KG.add(sph(0.014, 8, 6), look.glow, { p: [0, 0, -0.135] }, GLOW * 0.7);
  }
  if (look.accessories.includes('gears')) {
    const T = B.t('torso');
    const h = d.torsoH;
    for (const [x, y, r] of [
      [0.12, 0.42, 0.05],
      [-0.1, 0.5, 0.036],
    ] as [number, number, number][]) {
      const z = -torsoR(d, h * y) * d.depth - 0.008;
      T.add(cyl(r, r, 0.014, 10), look.weaponDark, { p: [x, h * y, z], r: [Math.PI / 2, 0, 0] });
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        T.add(rbox(0.014, 0.014, 0.014, 0.003), look.weaponDark, { p: [x + Math.cos(a) * (r + 0.006), h * y + Math.sin(a) * (r + 0.006), z], r: [0, 0, a] });
      }
    }
  }

  // Alpha 1.8.8 (NEON RUNNER): thin neon strips down the front of the shins
  if (look.accessories.includes('neon_strips')) {
    for (const bone of ['shinL', 'shinR'] as const) {
      B.g(bone).add(rbox(0.014, d.shin * 0.42, 0.014, 0.004), look.top.trim, { p: [0, -d.shin * 0.42, d.legR * 0.98 + 0.006] }, GLOW * 0.8);
    }
  }
  // Alpha 1.8.8: PRIME SHOP skins dress the weapon up. Decoration only, added after the weapon: the
  // muzzle points above stay exactly the base weapon's (shots start where they always did).
  if (look.weaponDeco === 'neon' && look.weapon === 'twin_blasters') {
    for (const bone of ['weaponR', 'weaponL'] as const) {
      const W = B.t(bone);
      const WG = B.g(bone);
      for (const ss of [1, -1]) WG.add(rbox(0.01, 0.022, 0.26, 0.004), look.top.trim, { p: [ss * 0.069, 0.13, 0.14] }, GLOW);
      W.add(rbox(0.03, 0.06, 0.17, 0.012), look.top.accent, { p: [0, 0.225, 0.1], r: [-0.22, 0, 0] });
      WG.add(tor(0.06, 0.009, Math.PI * 2, 16), look.top.trim, { p: [0, 0.11, 0.39] }, GLOW * 0.9);
    }
  }
  if (look.weaponDeco === 'gold' && look.weapon === 'boom_cannon') {
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    const gold = look.top.accent;
    for (const z of [0.52, 0.66]) W.add(tor(0.142, 0.02, Math.PI * 2, 22), gold, { p: [0, 0.15, z] });
    W.add(tor(0.136, 0.024, Math.PI * 2, 22), gold, { p: [0, 0.15, 0.71] });
    W.add(rbox(0.3, 0.02, 0.62, 0.008), gold, { p: [0, 0.272, 0.22] });
    for (const ss of [1, -1]) {
      W.add(rbox(0.016, 0.07, 0.5, 0.008), 0xd7dce6, { p: [ss * 0.153, 0.02, 0.28] });
      WG.add(sph(0.034, 12, 10), 0xff2a44, { p: [ss * 0.158, 0.02, 0.48], s: [0.5, 1, 1] }, GLOW * 0.7);
    }
  }

  // Alpha 1.9.5 (STAGE IDOL): the carbine as a stage prop — pearl side plates, a lit heart charm on a short chain
  // under the barrel, a star on the receiver. Decoration only: the muzzle stays the base carbine's.
  if (look.weaponDeco === 'idol' && look.weapon === 'tech_carbine') {
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    for (const ss of [1, -1]) W.add(rbox(0.008, 0.1, 0.34, 0.004), look.top.trim, { p: [ss * 0.064, 0.07, 0.12] });
    for (let i = 0; i < 3; i++) W.add(sph(0.008, 6, 5), 0xe8e2f0, { p: [0, -0.005 - i * 0.022, 0.44] });
    for (const k of [1, -1]) WG.add(sph(0.022, 10, 8), look.top.accent, { p: [k * 0.018, -0.075, 0.44], s: [1, 1, 0.5] }, GLOW);
    WG.add(rbox(0.032, 0.032, 0.014, 0.006), look.top.accent, { p: [0, -0.092, 0.44], r: [0, 0, Math.PI / 4] }, GLOW);
    WG.add(rbox(0.03, 0.03, 0.01, 0.004), 0xfff2a8, { p: [0.0625, 0.12, -0.02], r: [0, Math.PI / 2, Math.PI / 4] }, GLOW * 0.9);
  }
  // Alpha 1.9.5 (STAR PILOT): the rifle in flight livery — orange stripes on the stock and barrel shroud, two small
  // stabiliser fins and a white cheek pad. Decoration only: the muzzle stays the base rifle's.
  if (look.weaponDeco === 'pilot' && look.weapon === 'pulse_rifle') {
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    for (const z of [-0.2, 0.62]) W.add(rbox(z < 0 ? 0.09 : 0.084, 0.03, 0.05, 0.008), look.top.accent, { p: [0, z < 0 ? 0.11 : 0.135, z] });
    for (const ss of [1, -1]) W.add(rbox(0.07, 0.008, 0.1, 0.004), look.top.accent, { p: [ss * 0.07, 0.03, 0.76], r: [0, 0, ss * 0.35] });
    W.add(rbox(0.09, 0.05, 0.14, 0.02), look.top.trim, { p: [0, 0.14, -0.2] });
    WG.add(rbox(0.06, 0.014, 0.014, 0.004), look.glow, { p: [0, 0.135, 0.46] }, GLOW * 0.9);
  }
  // Alpha 1.9.8 (CUE MASTER): the trick pistol of a pool hall — the drum as a black 8-ball (a white spot with an «8» on each
  // side), a mahogany wrap round the barrel between brass rings, brass fins and a chalk-blue tip. Decoration only: the muzzle
  // stays the base ricochet's.
  if (look.weaponDeco === 'billiard' && look.weapon === 'ricochet') {
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    const ball = cyl(0.09, 0.09, 0.124, 18);
    ball.rotateX(Math.PI / 2);
    W.add(ball, 0x101014, { p: [0, 0.12, 0.2] });
    for (const sg of [1, -1]) {
      const spot = cyl(0.04, 0.04, 0.008, 16);
      spot.rotateZ(Math.PI / 2);
      W.add(spot, 0xf2ead8, { p: [sg * 0.091, 0.12, 0.2] });
      for (const dy of [0.011, -0.011]) W.add(tor(0.009, 0.0035, Math.PI * 2, 10), 0x101014, { p: [sg * 0.096, 0.12 + dy, 0.2], r: [0, Math.PI / 2, 0] });
    }
    W.add(rbox(0.084, 0.09, 0.22, 0.028), look.top.trim, { p: [0, 0.14, 0.42] });
    for (const z of [0.31, 0.53]) W.add(rbox(0.09, 0.096, 0.02, 0.008), look.top.accent, { p: [0, 0.14, z] });
    for (const sg of [1, -1]) W.add(rbox(0.014, 0.064, 0.124, 0.005), look.top.accent, { p: [sg * 0.06, 0.15, 0.66], r: [0, sg * 0.45, 0] });
    WG.add(tor(0.046, 0.01, Math.PI * 2, 16), look.glow, { p: [0, 0.14, 0.735] }, GLOW);
  }
  // Alpha 1.9.8 (DUNE MIRAGE): the blaster of a desert courier — copper bands round the body, a leather-wrapped grip,
  // a turquoise gem on each side and a small brass compass on top. Decoration only: the muzzle stays the base stinger's.
  if (look.weaponDeco === 'dune' && look.weapon === 'stinger') {
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    for (const z of [0.0, 0.2]) W.add(rbox(0.142, 0.162, 0.03, 0.012), 0xc8743a, { p: [0, 0.09, z] });
    W.add(rbox(0.08, 0.15, 0.09, 0.026), look.top.trim, { p: [0, -0.06, 0.0], r: [-0.25, 0, 0] });
    for (let k = 0; k < 3; k++) W.add(rbox(0.084, 0.012, 0.094, 0.004), shade(look.top.trim, 1.3), { p: [0, -0.02 - k * 0.04, 0.012 - k * 0.01], r: [-0.25, 0, 0] });
    for (const sg of [1, -1]) WG.add(sph(0.02, 10, 8), look.glow, { p: [sg * 0.068, 0.11, 0.12], s: [0.5, 1, 1] }, GLOW * 0.8);
    const compass = cyl(0.03, 0.03, 0.014, 14);
    W.add(compass, 0xc8a050, { p: [0, 0.205, 0.0] });
    WG.add(rbox(0.004, 0.003, 0.04, 0.002), look.glow, { p: [0, 0.214, 0.0], r: [0, 0.5, 0] }, GLOW * 0.9);
  }

  // Beta 2.7.5 (ACE — BLACK TIE): GOLDEN ACE in evening dress — the frame in black lacquer (weaponColor) under fine platinum
  // engraving (rails and scrolls on both sides), a platinum rib with a gold inlay over the barrel, mother-of-pearl grip
  // panels with a black spade, a glowing champagne medallion on the frame, a second gold crown at the muzzle and a gold
  // lanyard ring. The gold cylinder stays. Decoration only: the muzzle stays the base revolver's.
  if (look.weaponDeco === 'blacktie' && look.weapon === 'revolver') {
    const W = B.t('weaponR');
    const WG = B.g('weaponR');
    const plat = 0xdfe3ea;
    const gold = 0xe7c25a;
    for (const sg of [1, -1]) {
      for (const y of [0.15, 0.06]) W.add(rboxLo(0.004, 0.01, 0.24, 0.002), plat, { p: [sg * 0.051, y, 0.08] });
      for (let k = 0; k < 4; k++) W.add(tor(0.013, 0.0025, Math.PI * 1.4, 8), plat, { p: [sg * 0.052, 0.105, -0.01 + k * 0.055], r: [0, (sg * Math.PI) / 2, k * 0.9] });
      W.add(rbox(0.007, 0.16, 0.068, 0.02), 0xf2ece0, { p: [sg * 0.04, -0.05, -0.04], r: [-0.35, 0, 0] });
      W.add(sph(0.019, 10, 8), 0x0c0c10, { p: [sg * 0.045, -0.045, -0.035], s: [0.3, 1.1, 1], r: [-0.35, 0, 0] });
      WG.add(cyl(0.017, 0.017, 0.006, 12), look.glow, { p: [sg * 0.054, 0.105, 0.0], r: [0, 0, Math.PI / 2] }, GLOW * 0.8);
      for (const z of [0.3, 0.44]) W.add(rboxLo(0.004, 0.008, 0.06, 0.002), plat, { p: [sg * 0.045, 0.13, z] });
    }
    W.add(rboxLo(0.05, 0.012, 0.34, 0.004), plat, { p: [0, 0.197, 0.34] });
    W.add(rboxLo(0.012, 0.006, 0.3, 0.002), gold, { p: [0, 0.205, 0.34] });
    W.add(tor(0.05, 0.011, Math.PI * 2, 16), gold, { p: [0, 0.13, 0.48] });
    W.add(tor(0.02, 0.005, Math.PI * 2, 10), gold, { p: [0, -0.175, -0.11], r: [0, Math.PI / 2, 0] });
  }
  yield;

  // Alpha 1.6.5 — the robot's face lives on its visor: amber eye slots (they blink like eyes),
  // a red «X X» when it is knocked out (powered down), visor brows, a speaker LED for a mouth
  const face = look.robot ? robotFace(look, R, cy) : null;
  const bones = yield* B.buildSteps();
  const geo: RigGeometry = {
    look,
    dims: d,
    bones,
    eyes: (face?.eyes ?? eyes).build()!,
    koEyes: (face?.koEyes ?? koEyes).build()!,
    brows: (face?.brows ?? brows).build()!,
    mouth: (face?.mouth ?? mouth).build()!,
    mouthOpen: (face?.mouthOpen ?? mouthOpen).build()!,
    eyePivot,
    mouthPivot,
    headCenterY: cy,
    muzzleR,
    muzzleL,
    weaponHand: [0, -d.foreArm - d.handR * 0.5, 0.0],
  };
  // Beta 2.3 (Opus): limbs that taper (see taperLimbs) — before the trouser leg is tucked into the boot
  yield;
  if (!RIG_BUILD.legacy21 && !RIG_BUILD.v22) yield* taperLimbs(geo, d);
  // Beta 2.2: the trouser leg tucked into the boot, and the boot's shaft following the shin (see tuckShin, bootMorphs)
  const style = look.pants.style;
  const legR = d.legR * (style === 'cargo' ? 1.18 : style === 'track' ? 1.08 : 0.96);
  if (!RIG_BUILD.legacy21) {
    for (const b of ['shinL', 'shinR'] as const) {
      if (geo.bones[b].toon) tuckShin(geo.bones[b].toon!, d, look);
      yield;
    }
    for (const b of ['footL', 'footR'] as const) {
      if (geo.bones[b].toon) bootMorphs(geo.bones[b].toon!, legR);
      yield;
    }
  }
  // Eye / mouth parts were authored relative to their pivots, so blink and
  // expression scaling happen around the right point.
  geoCache.set(lookId, geo);
  return geo;
}

/**
 * Beta 2.2 — THE BOOT BENDS AT THE ANKLE. Since Beta 2.1 the whole shoe turned on the ankle (a level sole, a planted
 * toe), so its tall upper, laces and collar swung away from the leg — up to 10–20 cm at the collar in a run or a crouch —
 * and the shin and the trouser leg came out through the back of the boot. A real boot bends instead: the shaft stays
 * around the leg, the sole and the toe follow the foot, the instep creases between them.
 *
 * The shape is NOT changed (the same vertices — the model prints of `npm run shop` stay exact). Every vertex gets a
 * weight `w`: 0 for the sole, the heel, the toe and the forefoot, 1 for the shaft around the leg (≥ 19 cm above the
 * sole, behind the instep), smooth between. Eight relative morph targets take a weighted vertex back by the inverse of
 * the foot's turn — Rz(−roll)·Rx(−pitch), exactly (the four cross terms included) — so with the influences the
 * animator sets each frame (FighterAnimator.levelFeet) a vertex of weight 1 sits where the shin carries it. Normals get
 * the same turn (toon shading). `userData.footBox` is the extent of the part that turns with the foot (w < ½): the
 * floor check measures that part — the shaft is where the leg is.
 */
export const BOOT_BEND = { y0: 0.1, y1: 0.19, zBand: 0.1 } as const;

/**
 * Beta 2.2: `legacy21` builds the Beta 2.1 legs (no tucked trouser leg, no bending boot) — for the measuring tools only
 * (scripts/anim-lab.ts --legacy21, the dev foot lab &fix=0), set before the first rig is built; the game never sets it.
 * Beta 2.3: `v22` builds the Beta 2.2 shapes exactly (the jaw and chin spheres, the stubble shell, straight limbs) — for
 * the measuring tools only (npm run boots22 / geo23, anim-lab --v22); the game never sets it either.
 */
export const RIG_BUILD = { legacy21: false, v22: false };

/**
 * Beta 2.3 (Opus) — LIMBS WITH A SHAPE. Until 2.2 every arm and leg segment was a capsule of one thickness, so knees,
 * elbows and wrists were as thick as thighs and biceps («tubes»). Now each limb bone's WHOLE geometry — the sleeve or
 * trouser leg and everything on it: stripes, pockets, straps, cuffs, glowing lines — is narrowed around the bone's axis
 * by a smooth profile along it: the thigh from the hip to a slimmer knee, the shin with a calf and a narrower ankle
 * (inside the boot), the upper arm with a hint of a biceps to a slimmer elbow, the forearm to the wrist and back to full
 * width at the cuff and the glove (the hands keep their size). Lengths, joints and pivots are unchanged; a stripe or a
 * pocket follows the cloth instead of floating off a thinner limb. RIG_BUILD.v22 builds the Beta 2.2 shapes (measuring only).
 */
/** (one bone a step — rigGeometrySteps) */
function* taperLimbs(geo: RigGeometry, d: Dims): Generator<void, void, void> {
  const sm = (e0: number, e1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const bump = (u: number, c: number, w: number) => Math.exp(-(((u - c) / w) ** 2));
  const profiles: [BoneName[], number, (u: number) => number][] = [
    // hip → knee: full at the hip, a little fuller at the upper third, 12 % slimmer at the knee
    [['thighL', 'thighR'], d.thigh, (u) => 1.02 + 0.03 * bump(u, 0.3, 0.2) - 0.14 * sm(0.25, 1.0, u)],
    // knee → ankle: the calf, then slimmer toward the ankle (the boot hides most of it; the tuck keeps it inside)
    [['shinL', 'shinR'], d.shin, (u) => 0.95 + 0.06 * bump(u, 0.3, 0.16) - 0.08 * sm(0.45, 0.8, u)],
    // shoulder → elbow: the shoulder ball untouched, a hint of a biceps, the elbow 9 % slimmer
    [['upperArmL', 'upperArmR'], d.upperArm, (u) => 1 + 0.035 * bump(u, 0.42, 0.16) - 0.09 * sm(0.5, 1.02, u)],
    // elbow → wrist: full at the elbow, 11 % slimmer above the wrist, back to full width at the cuff and the glove
    [['foreArmL', 'foreArmR'], d.foreArm, (u) => 1.02 - 0.13 * sm(0.08, 0.5, u) + 0.11 * sm(0.52, 0.72, u)],
  ];
  for (const [bones, len, f] of profiles) {
    for (const b of bones) {
      for (const g of [geo.bones[b]?.toon, geo.bones[b]?.glow]) {
        if (!g) continue;
        const pos = g.getAttribute('position');
        const nrm = g.getAttribute('normal');
        for (let i = 0; i < pos.count; i++) {
          const u = -pos.getY(i) / len;
          const k = f(u);
          if (k === 1) continue;
          const x = pos.getX(i);
          const z = pos.getZ(i);
          pos.setX(i, x * k);
          pos.setZ(i, z * k);
          if (nrm) {
            // normals by the inverse transpose of (x, y, z) → (k·x, y, k·z): n' = (nx/k, ny − (k'/k)(x·nx + z·nz), nz/k)
            const kdy = -(f(u + 0.01) - f(u - 0.01)) / (0.02 * len); // dk/dy (u grows downward)
            const nx = nrm.getX(i);
            const nz = nrm.getZ(i);
            const mx = nx / k;
            const mz = nz / k;
            const my = nrm.getY(i) - (kdy / k) * (x * nx + z * nz);
            const l = Math.hypot(mx, my, mz) || 1;
            nrm.setXYZ(i, mx / l, my / l, mz / l);
          }
        }
        pos.needsUpdate = true;
        if (nrm) nrm.needsUpdate = true;
        g.computeBoundingSphere();
      }
      yield;
    }
  }
}

/**
 * Beta 2.2 — THE TROUSER LEG GOES INTO THE BOOT. The shin's trouser capsule was built to the floor and wider than the
 * boot's upper for cargo / track trousers and heavy bodies (up to 12.4 cm against 11.7 cm), its bottom 2–5 cm below the
 * sole, and the joggers' and cargo's cuffs inside a tall boot 2–5 cm wider than it: hidden while the boot stood rigid
 * and level, showing through its sides and under the heel as soon as the foot turned. Now everything of the shin below
 * the boot's top (1.5 cm under the collar) is kept inside the boot's upper (its width and length less 6–8 mm), and
 * nothing of the leg goes below the band where the shaft is fixed to the shin (BOOT_BEND.y1 above the ankle) — so
 * however the foot turns, the leg stays inside the boot. A tailored boot (LUCIEN's look) is itself built on the shin:
 * its shaft, turned cuff and strap keep their width — only their bottom is closed inside the shoe.
 */
function tuckShin(g: BufferGeometry, d: Dims, look: LookDef): void {
  const pos = g.getAttribute('position');
  const top = 0.11 + (look.shoes.boots ? 0.27 : 0.17) - 0.015;
  const hx = d.shoeW * 0.45 - 0.008;
  const zb = 0.02 - d.shoeL * 0.39 + 0.008;
  const zf = 0.02 + d.shoeL * 0.39 - 0.008;
  const tailored = look.pants.style === 'tailored';
  for (let i = 0; i < pos.count; i++) {
    let y = pos.getY(i);
    const h = y + d.shin; // height above the ankle
    if (h >= top) continue;
    if (!tailored) {
      pos.setX(i, Math.min(hx, Math.max(-hx, pos.getX(i))));
      pos.setZ(i, Math.min(zf, Math.max(zb, pos.getZ(i))));
    }
    if (h < BOOT_BEND.y1) y = BOOT_BEND.y1 - d.shin;
    pos.setY(i, y);
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
}

function bootWeight(y: number, z: number, legR: number): number {
  const sm = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  // the crease starts in front of the whole collar ring (radius legR·1.05 + its 4 cm tube) and ends 10 cm further on
  const z0 = legR * 1.05 + 0.05;
  return sm(BOOT_BEND.y0, BOOT_BEND.y1, y) * (1 - sm(z0, z0 + BOOT_BEND.zBand, z));
}

function bootMorphs(g: BufferGeometry, legR: number): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const n = pos.count;
  // 0: sin p·(0, z, −y)  1: (cos p − 1)·(0, y, z)  2: sin r·(y, −x, 0)  3: (cos r − 1)·(x, y, 0)
  // 4: sin r sin p·(z, 0, 0)  5: sin r (cos p − 1)·(y, 0, 0)  6: (cos r − 1) sin p·(0, z, 0)  7: (cos r − 1)(cos p − 1)·(0, y, 0)
  const P = Array.from({ length: 8 }, () => new Float32Array(n * 3));
  const N = Array.from({ length: 8 }, () => new Float32Array(n * 3));
  const box = { y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  const put = (T: Float32Array[], i: number, x: number, y: number, z: number, w: number) => {
    const k = i * 3;
    T[0][k + 1] = w * z;
    T[0][k + 2] = -w * y;
    T[1][k + 1] = w * y;
    T[1][k + 2] = w * z;
    T[2][k] = w * y;
    T[2][k + 1] = -w * x;
    T[3][k] = w * x;
    T[3][k + 1] = w * y;
    T[4][k] = w * z;
    T[5][k] = w * y;
    T[6][k + 1] = w * z;
    T[7][k + 1] = w * y;
  };
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const w = bootWeight(y, z, legR);
    put(P, i, x, y, z, w);
    if (nor) put(N, i, nor.getX(i), nor.getY(i), nor.getZ(i), w);
    if (w < 0.5) {
      box.y0 = Math.min(box.y0, y);
      box.y1 = Math.max(box.y1, y);
      box.z0 = Math.min(box.z0, z);
      box.z1 = Math.max(box.z1, z);
    }
  }
  // the outline of the turning part seen from the side (its (y, z) convex hull — exact for a turn about x): the floor
  // check of FighterAnimator.levelFeet measures these few points instead of the box's corners
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) if (bootWeight(pos.getY(i), pos.getZ(i), legR) < 0.5) pts.push([pos.getY(i), pos.getZ(i)]);
  g.userData.footHull = hull2(pts);
  // and its half-width (the sole's), for the roll
  let hw = 0;
  for (let i = 0; i < n; i++) if (bootWeight(pos.getY(i), pos.getZ(i), legR) < 0.5) hw = Math.max(hw, Math.abs(pos.getX(i)));
  g.userData.footHalfWidth = hw;
  g.morphAttributes.position = P.map((a) => new Float32BufferAttribute(a, 3));
  if (nor) g.morphAttributes.normal = N.map((a) => new Float32BufferAttribute(a, 3));
  g.morphTargetsRelative = true;
  g.userData.footBox = box;
}

/** Convex hull of 2D points (Andrew's monotone chain), rounded to 0.1 mm so near-duplicates collapse. */
function hull2(points: [number, number][]): [number, number][] {
  const key = new Set<string>();
  const ps = points
    .map(([a, b]) => [Math.round(a * 1e4) / 1e4, Math.round(b * 1e4) / 1e4] as [number, number])
    .filter(([a, b]) => (key.has(`${a},${b}`) ? false : (key.add(`${a},${b}`), true)))
    .sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (ps.length < 3) return ps;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of ps) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** The influences that put a weight-1 vertex of a boot back on the shin for a foot turned by `pitch` (x) then `roll` (z). */
export function bootInfluences(out: number[], pitch: number, roll: number): void {
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch) - 1;
  const sr = Math.sin(roll);
  const cr = Math.cos(roll) - 1;
  out[0] = sp;
  out[1] = cp;
  out[2] = sr;
  out[3] = cr;
  out[4] = sr * sp;
  out[5] = sr * cp;
  out[6] = cr * sp;
  out[7] = cr * cp;
}

/**
 * Alpha 1.6.5 — the PRIME TRAINING BOT's face parts, authored like the human ones relative to
 * the eye pivot (eyes, KO eyes) and the mouth pivot (mouth, open mouth), so blinking, KO and
 * expressions work unchanged.
 */
function robotFace(look: LookDef, R: number, cy: number): { eyes: PartSet; koEyes: PartSet; brows: PartSet; mouth: PartSet; mouthOpen: PartSet } {
  const z = R * 0.86 + 0.04;
  const eyes = new PartSet();
  const koEyes = new PartSet();
  const brows = new PartSet();
  const mouth = new PartSet();
  const mouthOpen = new PartSet();
  for (const s of [1, -1]) {
    const x = s * R * 0.36;
    eyes.add(rbox(0.17, 0.11, 0.03, 0.05), look.eyes, { p: [x, 0, z] });
    eyes.add(rbox(0.08, 0.035, 0.035, 0.015), 0xfff6d8, { p: [x - s * 0.02, 0.02, z + 0.01] });
    koEyes.add(rbox(0.16, 0.03, 0.03, 0.012), 0xff3b3b, { p: [x, 0, z + 0.01], r: [0, 0, 0.785] });
    koEyes.add(rbox(0.16, 0.03, 0.03, 0.012), 0xff3b3b, { p: [x, 0, z + 0.01], r: [0, 0, -0.785] });
    brows.add(rbox(0.16, 0.022, 0.03, 0.01), shade(look.eyes, 0.55), { p: [x, cy + 0.04 + 0.1, z] });
  }
  // the mouth pivot sits on the face sphere; the robot's speaker LED is on its chin, a bit lower and in front
  mouth.add(rbox(0.14, 0.026, 0.03, 0.012), look.eyes, { p: [0, -0.01, 0.07] });
  mouthOpen.add(rbox(0.2, 0.05, 0.03, 0.02), look.eyes, { p: [0, -0.01, 0.07] });
  return { eyes, koEyes, brows, mouth, mouthOpen };
}

// ------------------------------------------------------------------ rig
export interface FighterRig {
  look: LookDef;
  dims: Dims;
  holo: boolean;
  root: Group;
  body: Group;
  roll: Group;
  hips: Group;
  spine: Group;
  head: Group;
  shoulderL: Group;
  elbowL: Group;
  shoulderR: Group;
  elbowR: Group;
  legL: Group;
  kneeL: Group;
  legR: Group;
  kneeR: Group;
  /** Beta 2.1: the ankles (the shoes) — level with the floor while a foot stands on it. */
  footL: Group;
  footR: Group;
  weaponR: Group | null;
  weaponL: Group | null;
  /** Alpha 1.7: coat tails (Lucien) — null for everyone else. */
  tail: Group | null;
  /** Alpha 1.9.7 (CRAX): the wind-up key on his back and the rifle's crank — null for everyone else. */
  key: Group | null;
  crank: Group | null;
  /** [primary(right), secondary(left)] */
  muzzles: Object3D[];
  /** Centre of the right hand (fist charge effects). */
  handR: Object3D;
  /** Alpha 1.6.1: centre of the left (free / support) hand — thrown cards leave from here. */
  handL: Object3D;
  eyes: Mesh;
  koEyes: Mesh;
  brows: Mesh;
  mouth: Mesh;
  mouthOpen: Mesh;
  toonMat: MeshToonMaterial | null;
  glowMat: MeshBasicMaterial | ShaderMaterial;
  holoMat: ShaderMaterial | null;
  meshes: Mesh[];
}

function boneGroup(name: string, parent: Object3D, pos: V3): Group {
  const g = new Group();
  g.name = name;
  g.position.set(pos[0], pos[1], pos[2]);
  parent.add(g);
  return g;
}

/** Builds a fighter instance. `holo` produces a hologram decoy sharing geometry. */
export function createFighterRig(lookId: string, holo = false): FighterRig {
  const G = getRigGeometry(lookId);
  const d = G.dims;
  const look = G.look;
  const toonMat = holo ? null : makeToonMaterial(look.rim, 0.5);
  const holoMat = holo ? makeHoloMaterial(look.glow) : null;
  const glowMat: MeshBasicMaterial | ShaderMaterial = holo ? holoMat! : makeUnlitVC(1);
  const eyeMat: Material = holo ? holoMat! : makeUnlitVC(1);
  const outline = outlineMaterial();
  const meshes: Mesh[] = [];

  const attach = (bone: BoneName, parent: Object3D) => {
    const bg = G.bones[bone];
    if (bg.toon) {
      const m = new Mesh(bg.toon, holo ? holoMat! : toonMat!);
      m.castShadow = !holo;
      parent.add(m);
      meshes.push(m);
      if (!holo) {
        const o = new Mesh(bg.toon, outline);
        o.castShadow = false;
        parent.add(o);
      }
    }
    if (bg.glow) {
      const m = new Mesh(bg.glow, glowMat);
      parent.add(m);
    }
  };

  const root = new Group();
  root.name = 'fighter-' + lookId;
  const body = boneGroup('body', root, [0, 0, 0]);
  const roll = boneGroup('roll', body, [0, d.hipY, 0]);
  const hips = boneGroup('hips', roll, [0, 0, 0]);
  attach('pelvis', hips);
  const legL = boneGroup('legL', hips, [d.hipW, -0.04, 0]);
  attach('thighL', legL);
  const kneeL = boneGroup('kneeL', legL, [0, -d.thigh, 0]);
  attach('shinL', kneeL);
  const footL = boneGroup('footL', kneeL, [0, -d.shin, 0]);
  attach('footL', footL);
  const legR = boneGroup('legR', hips, [-d.hipW, -0.04, 0]);
  attach('thighR', legR);
  const kneeR = boneGroup('kneeR', legR, [0, -d.thigh, 0]);
  attach('shinR', kneeR);
  const footR = boneGroup('footR', kneeR, [0, -d.shin, 0]);
  attach('footR', footR);
  // (Beta 2.1: a shoe stands on the floor — its shadow is under it anyway; no extra draw calls in the shadow pass)
  for (const f of [footL, footR]) for (const o of f.children) o.castShadow = false;

  // Alpha 1.7: the coat tails swing on their own light bone at the back of the waist
  let tail: Group | null = null;
  if (G.bones.tail.toon) {
    tail = boneGroup('tail', hips, [0, 0.07, -d.pelvisD * 0.46]);
    attach('tail', tail);
  }
  const spine = boneGroup('spine', hips, [0, d.spineY, 0]);
  attach('torso', spine);
  // Alpha 1.9.7 (CRAX): the key sits on the back between the shoulder blades
  let key: Group | null = null;
  if (G.bones.key.toon) {
    // (1.9.7 polish: between the shoulder blades, a little lower — where the free hand reaches it from behind)
    const ky = d.torsoH * 0.53;
    key = boneGroup('key', spine, [0, ky, -torsoR(d, ky) * d.depth - 0.012]);
    attach('key', key);
  }
  const head = boneGroup('head', spine, [0, d.neckY, 0]);
  attach('head', head);
  // 1.9.1: a smaller head is the same head scaled about the neck (the face keeps its proportions)
  if (look.headScale) head.scale.setScalar(look.headScale);
  // 1.9.8 (ACE): a touch longer and leaner face — the head's own proportions on top of headScale (hair and features follow)
  if (look.headShape) {
    const k = look.headScale ?? 1;
    head.scale.set(k * look.headShape.w, k * look.headShape.h, k * look.headShape.w);
  }

  const eyes = new Mesh(G.eyes, eyeMat);
  eyes.position.set(G.eyePivot[0], G.eyePivot[1], G.eyePivot[2]);
  head.add(eyes);
  const koEyes = new Mesh(G.koEyes, eyeMat);
  koEyes.position.copy(eyes.position);
  koEyes.visible = false;
  head.add(koEyes);
  const brows = new Mesh(G.brows, eyeMat);
  head.add(brows);
  const mouth = new Mesh(G.mouth, eyeMat);
  head.add(mouth);
  mouth.position.set(G.mouthPivot[0], G.mouthPivot[1], G.mouthPivot[2]);
  const mouthOpen = new Mesh(G.mouthOpen, eyeMat);
  mouthOpen.position.copy(mouth.position);
  mouthOpen.visible = false;
  head.add(mouthOpen);

  const shoulderL = boneGroup('shoulderL', spine, [d.shoulderX, d.shoulderY, 0]);
  attach('upperArmL', shoulderL);
  const elbowL = boneGroup('elbowL', shoulderL, [0, -d.upperArm, 0]);
  attach('foreArmL', elbowL);
  const shoulderR = boneGroup('shoulderR', spine, [-d.shoulderX, d.shoulderY, 0]);
  attach('upperArmR', shoulderR);
  const elbowR = boneGroup('elbowR', shoulderR, [0, -d.upperArm, 0]);
  attach('foreArmR', elbowR);

  const muzzles: Object3D[] = [];
  let weaponR: Group | null = null;
  let crank: Group | null = null;
  let weaponL: Group | null = null;
  if (G.bones.weaponR.toon) {
    weaponR = boneGroup('weaponR', elbowR, G.weaponHand);
    weaponR.rotation.x = Math.PI / 2;
    attach('weaponR', weaponR);
    // Alpha 1.9.7 (CRAX): the rifle's crank on the right side of the receiver
    if (G.bones.crank.toon) {
      crank = boneGroup('crank', weaponR, [0.066, 0.08, 0.04]);
      attach('crank', crank);
    }
    const mz = new Object3D();
    mz.position.set(...G.muzzleR!);
    weaponR.add(mz);
    muzzles.push(mz);
  }
  if (G.bones.weaponL.toon) {
    weaponL = boneGroup('weaponL', elbowL, G.weaponHand);
    weaponL.rotation.x = Math.PI / 2;
    attach('weaponL', weaponL);
    const mz = new Object3D();
    mz.position.set(...G.muzzleL!);
    weaponL.add(mz);
    muzzles.push(mz);
  }
  if (muzzles.length === 1) muzzles.push(muzzles[0]);
  const handR = new Object3D();
  handR.position.set(...G.weaponHand);
  elbowR.add(handR);
  const handL = new Object3D();
  handL.position.set(...G.weaponHand);
  elbowL.add(handL);

  return {
    look,
    dims: d,
    holo,
    root,
    body,
    roll,
    hips,
    spine,
    head,
    shoulderL,
    elbowL,
    shoulderR,
    elbowR,
    legL,
    kneeL,
    legR,
    kneeR,
    footL,
    footR,
    weaponR,
    weaponL,
    tail,
    key,
    crank,
    muzzles,
    handR,
    handL,
    eyes,
    koEyes,
    brows,
    mouth,
    mouthOpen,
    toonMat,
    glowMat,
    holoMat,
    meshes,
  };
}

export function lookOf(id: string): LookDef {
  return LOOKS[id];
}
