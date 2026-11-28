import { BoxGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshToonMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import { CARD_TUNING } from '../config/balance';
import type { Side } from '../config/types';
import type { Match } from '../combat/Match';
import type { MatchEvent } from '../combat/types';
import { toonRamp } from './materials';
import type { VFX } from './VFX';
import type { CameraRig } from './CameraRig';

// Beta 2.8 — FLINT's BROADSIDE on screen: the deck CANNON. It rolls up out of the deck beside him when the simulation
// says so (`broadside` · cannon), turns its barrel after the target exactly as the simulation's barrel turns (read from
// FLINT's action every frame), fires with the simulation's shot (`fire`: a kick of the barrel, a red-hot bloom, a cloud
// of black-powder smoke, a shake), stays `linger` s and sinks back with a puff — or sinks at once when the broadside is
// called off (`cancel`: a stun, a knock-out, the end of the fight). One cannon per corner, built once and reused: no
// lights, no textures; it never collides, never blocks a shot and leaves nothing behind. Visual only — the fight never
// reads it.

type Stage = 'hidden' | 'rise' | 'aim' | 'fire' | 'sink';

interface CannonVis {
  root: Group;
  turn: Group;
  body: Group;
  muzzle: Group;
  stage: Stage;
  t: number;
  life: number;
  yaw: number;
}

const RISE = 0.22;
const SINK = 0.26;
const KICK = 0.36;
/** Seconds a cannon may live at most (a missed `fire`/`cancel` can never leave one standing). */
const MAX_LIFE = 3;

const _v = new Vector3();
const _c = new Color();

const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

export class BroadsideFX {
  private readonly cannons: CannonVis[] = [];
  private readonly geos: BufferGeometry[] = [];
  private readonly mats: MeshToonMaterial[] = [];

  constructor(
    root: Group,
    private readonly vfx: VFX,
    private readonly cam: CameraRig,
  ) {
    const toon = (color: number) => {
      const m = new MeshToonMaterial({ color, gradientMap: toonRamp() });
      this.mats.push(m);
      return m;
    };
    const wood = toon(0x6e3f22);
    const woodDark = toon(0x4a2a16);
    const iron = toon(0x2b2e35);
    const brass = toon(0xe0b04a);
    const bore = toon(0x080808);
    const geo = <T extends BufferGeometry>(g: T): T => {
      this.geos.push(g);
      return g;
    };
    const cheek = geo(new BoxGeometry(0.1, 0.34, 0.86));
    const transom = geo(new BoxGeometry(0.36, 0.16, 0.12));
    const axle = geo(new BoxGeometry(0.66, 0.07, 0.07));
    const wheel = geo(new CylinderGeometry(0.17, 0.17, 0.08, 16));
    wheel.rotateZ(Math.PI / 2);
    const hub = geo(new CylinderGeometry(0.05, 0.05, 0.1, 10));
    hub.rotateZ(Math.PI / 2);
    // the barrel: a lathe profile — the cascabel's neck, the breech, a long taper and the muzzle swell (along +Z)
    const prof = [
      [0.001, -0.5],
      [0.11, -0.5],
      [0.16, -0.44],
      [0.155, -0.2],
      [0.13, 0.2],
      [0.105, 0.52],
      [0.128, 0.58],
      [0.128, 0.64],
      [0.07, 0.64],
      [0.07, 0.6],
      [0.001, 0.6],
    ].map(([r, y]) => new Vector2(r, y));
    const barrelGeo = geo(new LatheGeometry(prof, 22));
    barrelGeo.rotateX(Math.PI / 2);
    const ring = geo(new TorusGeometry(0.15, 0.016, 8, 22));
    const ringS = geo(new TorusGeometry(0.125, 0.014, 8, 22));
    const knob = geo(new SphereGeometry(0.065, 12, 10));
    const boreGeo = geo(new CylinderGeometry(0.068, 0.068, 0.01, 16));
    boreGeo.rotateX(Math.PI / 2);
    const trunnion = geo(new CylinderGeometry(0.04, 0.04, 0.42, 10));
    trunnion.rotateZ(Math.PI / 2);

    for (let i = 0; i < 2; i++) {
      const rootG = new Group();
      const turn = new Group();
      const body = new Group();
      rootG.add(turn);
      turn.add(body);
      const add = (g: BufferGeometry, m: MeshToonMaterial, x: number, y: number, z: number, parent: Group = body) => {
        const mesh = new Mesh(g, m);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        parent.add(mesh);
        return mesh;
      };
      for (const s of [1, -1]) {
        add(cheek, wood, s * 0.2, 0.33, -0.02);
        add(wheel, woodDark, s * 0.31, 0.17, 0.28);
        add(wheel, woodDark, s * 0.31, 0.17, -0.3);
        add(hub, brass, s * 0.36, 0.17, 0.28);
        add(hub, brass, s * 0.36, 0.17, -0.3);
      }
      add(transom, wood, 0, 0.26, 0.36);
      add(axle, woodDark, 0, 0.17, 0.28);
      add(axle, woodDark, 0, 0.17, -0.3);
      add(trunnion, iron, 0, 0.6, 0.02);
      const barrel = new Group();
      barrel.position.set(0, 0.62, 0.02);
      barrel.rotation.x = -0.05;
      body.add(barrel);
      add(barrelGeo, iron, 0, 0, 0, barrel);
      for (const z of [-0.36, 0.05, 0.42]) add(z < 0 ? ring : ringS, brass, 0, 0, z, barrel);
      add(knob, iron, 0, 0, -0.56, barrel);
      add(boreGeo, bore, 0, 0, 0.605, barrel);
      const muzzle = new Group();
      muzzle.position.set(0, 0, 0.66);
      barrel.add(muzzle);
      rootG.visible = false;
      root.add(rootG);
      this.cannons.push({ root: rootG, turn, body, muzzle, stage: 'hidden', t: 0, life: 0, yaw: 0 });
    }
  }

  onEvent(e: Extract<MatchEvent, { type: 'broadside' }>, accent: Color): void {
    const c = this.cannons[e.side];
    if (!c) return;
    if (e.what === 'cannon') {
      c.root.position.set(e.x, 0, e.z);
      c.yaw = Math.atan2(e.dx, e.dz);
      c.turn.rotation.y = c.yaw;
      c.stage = 'rise';
      c.t = 0;
      c.life = 0;
      c.root.visible = true;
      c.root.scale.setScalar(0.001);
      // stage magic: a gold spark ring and a puff of smoke out of the deck
      this.vfx.burst(e.x, 0.35, e.z, _c.set(0xffd36a), 18, 4, 0.12, 0.45, 2.4, -1, 2);
      this.vfx.flash(e.x, 0.4, e.z, accent, 0.4, 1.6, 0.18, 2.2);
      this.vfx.powderSmoke(_v.set(e.x, 0.15, e.z), 0, 0, 5, 1.1);
    } else if (e.what === 'fire') {
      c.yaw = Math.atan2(e.dx, e.dz);
      c.turn.rotation.y = c.yaw;
      c.stage = 'fire';
      c.t = 0;
      c.root.scale.setScalar(1);
      c.root.updateMatrixWorld(true);
      const m = c.muzzle.getWorldPosition(_v);
      this.vfx.flash(m.x, m.y, m.z, _c.set(0xff8a2a), 0.5, 2.8, 0.2, 2.6);
      this.vfx.flash(m.x, m.y, m.z, _c.set(0xfff0c0), 0.35, 1.5, 0.11, 2.6);
      this.vfx.cone(m.x, m.y, m.z, e.dx, e.dz, _c.set(0xffa040), 18, 12, 0.4, 0.14, 2.6);
      this.vfx.powderSmoke(m, e.dx, e.dz, 10, 1.8);
      this.vfx.landImpact(e.x, e.z, 0.6, _c.set(0xffa040));
      this.cam.addTrauma(0.24);
      this.cam.kick(0.3);
    } else if (e.what === 'cancel') {
      if (c.stage === 'hidden') return;
      c.stage = 'sink';
      c.t = 0;
      c.root.updateMatrixWorld(true);
      this.vfx.powderSmoke(_v.set(c.root.position.x, 0.3, c.root.position.z), 0, 0, 4, 0.9);
    }
  }

  /** Per frame: the rise and the sink, the barrel following the simulation's own barrel, the kick after the shot. */
  update(dt: number, m: Match | null): void {
    const linger = CARD_TUNING.broadside.linger;
    for (let side = 0; side < this.cannons.length; side++) {
      const c = this.cannons[side];
      if (c.stage === 'hidden') continue;
      c.t += dt;
      c.life += dt;
      if (c.life > MAX_LIFE && c.stage !== 'sink') {
        c.stage = 'sink';
        c.t = 0;
      }
      const a = m?.fighters[side as Side]?.action;
      if ((c.stage === 'rise' || c.stage === 'aim') && a?.kind === 'broadside' && a.stage === 'cannon') {
        let d = a.cyaw - c.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        c.yaw += d * Math.min(1, dt * 18);
        c.turn.rotation.y = c.yaw;
      }
      switch (c.stage) {
        case 'rise': {
          const k = Math.min(1, c.t / RISE);
          c.root.scale.setScalar(Math.max(0.001, easeOutBack(k)));
          c.root.position.y = -0.25 * (1 - k);
          if (k >= 1) {
            c.stage = 'aim';
            c.t = 0;
          }
          break;
        }
        case 'aim':
          c.root.scale.setScalar(1);
          c.root.position.y = 0;
          break;
        case 'fire': {
          // the barrel and the carriage kick back and run out again
          const k = Math.min(1, c.t / KICK);
          const back = Math.sin(Math.min(1, k * 3) * Math.PI * 0.5) * (1 - k);
          c.body.position.z = -0.3 * back;
          c.body.rotation.x = -0.08 * back;
          if (c.t >= Math.max(KICK, linger)) {
            c.stage = 'sink';
            c.t = 0;
            this.vfx.powderSmoke(_v.set(c.root.position.x, 0.25, c.root.position.z), 0, 0, 3, 0.8);
          }
          break;
        }
        case 'sink': {
          const k = Math.min(1, c.t / SINK);
          c.root.scale.setScalar(Math.max(0.001, 1 - k * k));
          c.root.position.y = -0.3 * k;
          if (k >= 1) this.hide(c);
          break;
        }
      }
    }
  }

  /** A new fight, the menus: no cannon anywhere. */
  reset(): void {
    for (const c of this.cannons) this.hide(c);
  }

  /** Whether any cannon is on stage (tests and the lab). */
  get active(): number {
    return this.cannons.filter((c) => c.stage !== 'hidden').length;
  }

  dispose(): void {
    for (const c of this.cannons) c.root.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }

  private hide(c: CannonVis): void {
    c.stage = 'hidden';
    c.root.visible = false;
    c.body.position.set(0, 0, 0);
    c.body.rotation.set(0, 0, 0);
    c.root.position.y = 0;
  }
}
