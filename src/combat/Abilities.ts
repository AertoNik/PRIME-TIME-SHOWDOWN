import { ARENA, CARD_TUNING, COMBO_TUNING, type CutTuning } from '../config/balance';
import type { CardId, ComboDef } from '../config/types';
import { boost, toward } from './ComboSystem';
import { clamp, clampRoundedRect, wrapAngle, type ClampResult } from '../core/math';
import { lineReach, type BankSolution } from './CombatSystem';
import type { BiteAction, BroadsideAction, CutAction, FighterSim, RushAction, WindupAction } from './FighterSim';
import type { Match } from './Match';
import { dm } from '../core/dmath';

const tmp: ClampResult = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
const bank: BankSolution = { dirX: 0, dirZ: 1, bx: 0, bz: 0, bounce: false, len1: 0, len2: 0 };
const aim = { x: 0, z: 0 };

/** Alpha 1.6: the new cards announce their activation (gesture + sound in the view). */
/** Alpha 1.9.9: the card attacks with a wind-up — the ones SHOWTIME's cue speeds up (and the only ones that use it). */
// (Beta 2.8: + FLINT's BROADSIDE — its stance is a wind-up like the others)
const WINDUP_CARDS = new Set<CardId>(['power_shot', 'charged_shot', 'bank_shot', 'knockout', 'bat_bite', 'main_event', 'broadside']);

const CAST_CARDS = new Set<CardId>([
  'spotlight_tag',
  'split_shot',
  'rebound_disc',
  'prop_drop',
  'pulse_push',
  'gravity_net',
  'pressure_mine',
  'stage_barrier',
  'cable_snare',
  'holo_decoy',
  'frame_catch',
  'backtrack',
  'high_stakes',
  'second_take',
  'freeze_frame',
  // Alpha 1.9.8
  'showtime',
  'magnet_pull',
  'safe_cut',
]);

/** Card effects. Every card changes the simulation state — nothing is cosmetic only. */
export class Abilities {
  private m: Match;
  constructor(m: Match) {
    this.m = m;
  }

  execute(f: FighterSim, card: CardId, combo: ComboDef | null, power = 1): void {
    const m = this.m;
    const foe = m.foe(f.side);
    const comboId = combo?.id ?? null;
    // Alpha 1.9.9 — COMBO FRESHNESS: the share of its bonus this combo lands with (read by every combo tuning below)
    const p = combo ? power : 1;
    f.comboPower = p;
    if (CAST_CARDS.has(card)) m.emit({ type: 'cast', side: f.side, card });
    // Alpha 1.9.8 SHOWTIME: the next card after it comes out on cue (its wind-up shorter) — once. Alpha 1.9.9: only a card
    // with a wind-up uses the cue (a SHIELD, a DASH… in between no longer wastes it)
    const onCue = WINDUP_CARDS.has(card) && f.cue > 0;
    if (onCue) {
      f.cue = 0;
      m.emit({ type: 'showtime', side: f.side, what: 'cue', x: f.x, z: f.z });
    }
    switch (card) {
      case 'dash': {
        const t = CARD_TUNING.dash;
        let dir = this.chooseDashDir(f, foe);
        let dist: number = t.distance;
        const fromX = f.x;
        const fromZ = f.z;
        if (comboId === 'phantom_step') m.spawnDecoy(f, COMBO_TUNING.phantomDecoyTime * p);
        // Alpha 1.6 BACKSTAGE: the dash ends behind the fighter's own barrier
        const screen = comboId === 'backstage' ? m.objects.own(f.side, 'barrier') : null;
        if (screen) {
          const bx = screen.x - foe.x;
          const bz = screen.z - foe.z;
          const bl = dm.hypot(bx, bz) || 1;
          const hx = screen.x + (bx / bl) * 1.1 - f.x;
          const hz = screen.z + (bz / bl) * 1.1 - f.z;
          const hl = dm.hypot(hx, hz);
          if (hl > 0.4) {
            dir = { x: hx / hl, z: hz / hl };
            dist = Math.min(dist, hl);
          }
        }
        // Alpha 1.6 TIME SLIP: a longer dash out of the slow-motion zone
        if (comboId === 'time_slip') dist *= boost(COMBO_TUNING.timeSlipDist, p);
        // Alpha 1.9.8 CLEAN EXIT: SAFE CUT, then a longer dash out
        if (comboId === 'clean_exit') dist *= boost(COMBO_TUNING.cleanExitDist, p);
        // Alpha 1.6 CATCH & RELEASE: the caught shot is fired back when the dash lands
        if (comboId === 'catch_release' && f.caught > 0) {
          f.releaseDmg = Math.min(f.caughtDmg * COMBO_TUNING.releaseShare, COMBO_TUNING.releaseCap) * p;
          f.caught = 0;
        }
        // Alpha 1.9.9 ENCORE (SHOWTIME → DASH): energy back, and the cue waits for the shot (a DASH never uses it)
        if (comboId === 'encore') m.hands[f.side].gain(COMBO_TUNING.encoreEnergy * p);
        f.action = { kind: 'dash', t: 0, total: t.duration, dirX: dir.x, dirZ: dir.z, speed: dist / t.duration, style: f.def.dashStyle };
        f.invuln = Math.max(f.invuln, t.invuln);
        f.lastDash = m.time;
        f.counterShots = f.stats.attack.alternate ? 2 : 1;
        f.counterT = t.counterWindow;
        f.readDash =
          foe.action.kind === 'windup' ||
          foe.action.kind === 'rush' ||
          foe.action.kind === 'cut' ||
          foe.action.kind === 'bite' ||
          m.projectiles.some((p) => p.owner !== f.side && p.heavy && p.alive);
        f.stun = 0;
        clampRoundedRect(fromX + dir.x * dist, fromZ + dir.z * dist, ARENA.halfX, ARENA.halfZ, ARENA.cornerRadius, tmp);
        // Alpha 1.7.5: a DASH meets cover on the way — it ends at the piece (the move itself slides round it)
        if (m.covers.live > 0) {
          const free = m.covers.sweep(fromX, fromZ, tmp.x, tmp.z, f.radius);
          if (free < 1) {
            tmp.x = fromX + (tmp.x - fromX) * free;
            tmp.z = fromZ + (tmp.z - fromZ) * free;
          }
        }
        // (the slow-motion ring travels with the fighter on its own; TIME SLIP stretches it)
        if (comboId === 'time_slip') m.objects.extendFreeze(f.side, COMBO_TUNING.timeSlipExtend * p);
        m.emit({ type: 'dash', side: f.side, fromX, fromZ, toX: tmp.x, toZ: tmp.z, style: f.def.dashStyle });
        break;
      }
      case 'power_shot':
      case 'charged_shot':
      case 'bank_shot':
      case 'knockout':
      case 'bat_bite':
      case 'main_event':
      case 'broadside': {
        // (Alpha 1.7: BAT BITE's predatory coil is a windup like the others — readable, interruptible;
        // 1.9.8: so is ACE's MAIN EVENT stance — the cuff, the spotlight, then the shot; Beta 2.8: FLINT's BROADSIDE
        // stance before the backflip)
        const t =
          card === 'power_shot'
            ? CARD_TUNING.power_shot
            : card === 'charged_shot'
              ? CARD_TUNING.charged_shot
              : card === 'bank_shot'
                ? CARD_TUNING.bank_shot
                : card === 'bat_bite'
                  ? CARD_TUNING.bat_bite
                  : card === 'main_event'
                    ? CARD_TUNING.main_event
                    : card === 'broadside'
                      ? CARD_TUNING.broadside
                      : CARD_TUNING.knockout;
        // (Beta 2.7 LIVE DUELS: both people wind up with the telegraph — the same rule for both corners)
        const telegraph = f.side === 1 || m.cfg.live === true;
        const total = (telegraph ? t.telegraph * m.difficulty.telegraphMult : t.windup) * (onCue ? CARD_TUNING.showtime.windupMult : 1);
        // Alpha 1.6: charged attacks aim at the real fighter (a HOLO DECOY only fools regular fire)
        m.combat.windupAim(f, card, comboId, aim);
        let dx = aim.x - f.x;
        let dz = aim.z - f.z;
        if (card === 'bank_shot') {
          // the line points at the bounce point on the barrier, not at the target
          m.combat.bankAim(f, bank, comboId === 'spotlight' ? toward(0.85, COMBO_TUNING.spotlightLead, p) : 0.85);
          dx = bank.dirX;
          dz = bank.dirZ;
        }
        const d = dm.hypot(dx, dz) || 1;
        f.action = {
          kind: 'windup',
          card,
          t: 0,
          total,
          lockAt: telegraph ? t.lockAt : 1,
          locked: false,
          dirX: dx / d,
          dirZ: dz / d,
          combo: comboId,
          power: p,
          telegraph,
        };
        m.emit({ type: 'telegraph', side: f.side, card, duration: total, lockAt: telegraph ? t.lockAt : 1, player: !telegraph });
        break;
      }
      case 'directors_cut': {
        // raised-rifle pose and the alert first; the three lines follow (updateCut)
        const t = this.cutTuning();
        const empowered = t !== CARD_TUNING.directors_cut;
        const dx = f.aimX - f.x;
        const dz = f.aimZ - f.z;
        const d = dm.hypot(dx, dz) || 1;
        f.action = { kind: 'cut', stage: 'prep', shot: 0, t: 0, total: t.prep, dirX: dx / d, dirZ: dz / d, lockedAt: -1, inLaneAtLock: false, tune: t, empowered };
        f.cutCd = t.cooldown + this.cutLength(t);
        m.emit({ type: 'cutStart', side: f.side, prep: t.prep, empowered });
        break;
      }
      case 'false_start': {
        // a short feint step sideways (no invulnerability) and the read window
        const t = CARD_TUNING.false_start;
        const mult = comboId === 'superstar' ? boost(COMBO_TUNING.superstarMult, p) : 1;
        const dir = this.chooseDashDir(f, foe);
        f.action = { kind: 'feint', t: 0, total: t.duration, dirX: dir.x, dirZ: dir.z, speed: t.distance / t.duration };
        f.feint = t.window * (mult > 1 ? 1.2 : 1);
        f.feintMult = mult;
        m.emit({ type: 'feint', side: f.side, x: f.x, z: f.z, dx: dir.x, dz: dir.z, window: f.feint });
        break;
      }
      case 'shield': {
        const t = CARD_TUNING.shield;
        f.shield = t.duration;
        // Alpha 1.6 INSURANCE (HIGH STAKES → SHIELD): a sturdier dome
        f.shieldHp = t.absorb + (comboId === 'insurance' ? COMBO_TUNING.insuranceAbsorb * p : 0);
        f.shieldAbsorbed = 0;
        m.emit({ type: 'shieldUp', side: f.side });
        break;
      }
      case 'smoke': {
        m.spawnSmoke(f);
        break;
      }
      case 'shock': {
        const t = CARD_TUNING.shock;
        const target = foe;
        // Alpha 1.9.9: a SHOCK into the opponent's wind-up or charge is an interrupt — an answer (Match.comboRead)
        const fa = target.action.kind;
        f.readShock = fa === 'windup' || fa === 'rush' || fa === 'cut' || fa === 'bite';
        // Alpha 1.5.5: a rival with a control profile (Zoe) charges a visible bolt instead of an instant hit
        const ctl = f.side === 1 ? m.rival.mods?.control : undefined;
        if (ctl && ctl.shockCharge > 0) {
          f.zap = ctl.shockCharge;
          f.zapCombo = comboId;
          m.emit({ type: 'zapCharge', side: f.side, duration: ctl.shockCharge });
          break;
        }
        if (target.invuln > 0) {
          m.emit({ type: 'shock', side: f.side, fromX: f.x, fromZ: f.z, toX: target.x, toZ: target.z, hit: false });
          target.m.perfects++;
          m.emit({ type: 'dodge', side: target.side, x: target.x, z: target.z, perfect: true, heavy: true });
          m.combat.onEvade(target);
          break;
        }
        let stun: number = t.stun;
        if (target.shield > 0) {
          target.shield = 0;
          target.shieldHp = 0;
          m.emit({ type: 'shieldBreak', side: target.side, x: target.x, z: target.z });
          stun = t.shieldStun;
        }
        m.emit({ type: 'shock', side: f.side, fromX: f.x, fromZ: f.z, toX: target.x, toZ: target.z, hit: true });
        const dx = target.x - f.x;
        const dz = target.z - f.z;
        const d = dm.hypot(dx, dz) || 1;
        m.combat.applyHit(target, f, {
          damage: t.damage * f.outgoingDamageMult(),
          kind: 'shock',
          heavy: false,
          crit: false,
          electric: true,
          combo: comboId,
          knockback: 0,
          stun: 0,
          slowAmount: 0,
          slowDuration: 0,
          dx: dx / d,
          dz: dz / d,
          sure: true,
          projectile: null,
        });
        m.combat.applyStun(target, stun, f.side);
        break;
      }
      case 'overdrive': {
        const t = CARD_TUNING.overdrive;
        const iron = comboId === 'iron_rush';
        // Alpha 1.6 ALL IN (HIGH STAKES → OVERDRIVE): a little longer
        f.overdrive = t.duration * (iron ? boost(COMBO_TUNING.ironRushDurationMult, p) : 1) + (comboId === 'all_in' ? COMBO_TUNING.allInTime * p : 0);
        m.emit({ type: 'buff', side: f.side, buff: 'overdrive', duration: f.overdrive });
        if (iron) {
          f.shield = 0;
          f.shieldHp = 0;
          const dx = foe.x - f.x;
          const dz = foe.z - f.z;
          const d = dm.hypot(dx, dz) || 1;
          const hit = d < COMBO_TUNING.ironRushRadius && !foe.ko;
          m.emit({ type: 'shieldBurst', side: f.side, x: f.x, z: f.z, hit });
          if (hit) {
            m.combat.applyHit(foe, f, {
              damage: COMBO_TUNING.ironRushDamage * p * f.outgoingDamageMult(),
              kind: 'burst',
              heavy: true,
              crit: true,
              electric: false,
              combo: comboId,
              knockback: COMBO_TUNING.ironRushKnockback * p,
              stun: 0,
              slowAmount: 0,
              slowDuration: 0,
              dx: dx / d,
              dz: dz / d,
              sure: true,
              projectile: null,
            });
          }
        }
        break;
      }
      case 'adrenaline': {
        const t = CARD_TUNING.adrenaline;
        const mult = comboId === 'superstar' ? boost(COMBO_TUNING.superstarMult, p) : 1;
        f.adrenalineMult = mult;
        f.adrenalineShots = Math.round(t.shots * mult);
        f.adrenaline = t.duration * mult + 0.3;
        f.adrenalineTimer = 0;
        m.emit({ type: 'buff', side: f.side, buff: 'adrenaline', duration: f.adrenaline });
        break;
      }
      case 'system_overload': {
        const t = CARD_TUNING.system_overload;
        const target = foe;
        if (target.invuln > 0) {
          m.emit({ type: 'overload', side: f.side, x: target.x, z: target.z, hit: false });
          target.m.perfects++;
          m.emit({ type: 'dodge', side: target.side, x: target.x, z: target.z, perfect: true, heavy: true });
          m.combat.onEvade(target);
          break;
        }
        const mult = comboId === 'superstar' ? boost(COMBO_TUNING.superstarMult, p) : 1;
        if (target.shield > 0) {
          target.shield = 0;
          target.shieldHp = 0;
          m.emit({ type: 'shieldBreak', side: target.side, x: target.x, z: target.z });
        }
        target.glitch = t.duration * mult * (target.side === 1 && m.boss ? m.boss.def.poise.glitchMult : 1);
        target.glitchDot = t.dotInterval;
        if (target.action.kind === 'windup' || target.action.kind === 'cut') {
          m.emit({ type: 'interrupt', side: target.side, by: f.side });
          f.m.perfects++;
          this.cancelCut(target);
          target.action = { kind: 'none' };
        }
        target.overdrive = 0;
        m.hands[target.side].drain(t.energyDrain * mult);
        m.emit({ type: 'overload', side: f.side, x: target.x, z: target.z, hit: true });
        const dx = target.x - f.x;
        const dz = target.z - f.z;
        const d = dm.hypot(dx, dz) || 1;
        m.combat.applyHit(target, f, {
          damage: t.damage * mult * f.outgoingDamageMult(),
          kind: 'overload',
          heavy: true,
          crit: mult > 1,
          electric: true,
          combo: comboId,
          knockback: 0,
          stun: 0,
          slowAmount: 0,
          slowDuration: 0,
          dx: dx / d,
          dz: dz / d,
          sure: true,
          projectile: null,
        });
        break;
      }

      // ------------------------------------------------- Alpha 1.6 — CARD REVOLUTION
      case 'spotlight_tag': {
        // the spotlight finds what the fighter can see: not a DASH in the air, not someone in their own smoke
        const t = CARD_TUNING.spotlight_tag;
        const hit = !foe.ko && foe.invuln <= 0 && !m.inOwnSmoke(foe);
        if (hit) {
          foe.tag = t.duration;
          foe.tagBy = f.side;
        }
        m.emit({ type: 'tag', side: f.side, target: foe.side, hit, duration: hit ? t.duration : 0 });
        break;
      }
      case 'split_shot':
        // (Alpha 1.9.9: POINT BLANK narrows the fan too — on the target MAGNET PULL just brought close)
        m.combat.fireSplit(f, comboId === 'tight_spread' || comboId === 'point_blank' ? p : 0);
        break;
      case 'rebound_disc':
        m.combat.fireDisc(f, comboId);
        break;
      case 'prop_drop':
        m.objects.spawnProp(f, comboId);
        break;
      case 'pulse_push':
        m.combat.pulsePush(f, foe, comboId);
        break;
      case 'gravity_net':
        m.objects.spawnNet(f, comboId);
        break;
      case 'pressure_mine':
        m.objects.spawnMine(f, comboId);
        break;
      case 'stage_barrier':
        m.objects.spawnBarrier(f);
        break;
      case 'cable_snare':
        m.combat.fireCable(f);
        break;
      case 'holo_decoy':
        m.spawnHolo(f, foe);
        break;
      case 'frame_catch': {
        const t = CARD_TUNING.frame_catch;
        f.frame = t.duration;
        f.parryHits = 0;
        f.parryRefunded = false;
        f.parryEvaded = false;
        m.emit({ type: 'frame', side: f.side, duration: t.duration });
        break;
      }
      case 'backtrack':
        this.backtrack(f, comboId);
        break;
      case 'high_stakes':
        this.highStakes(f, comboId);
        break;
      case 'second_take':
        m.objects.spawnEcho(f, comboId);
        break;
      case 'freeze_frame':
        m.objects.spawnFreeze(f);
        break;
      // ---- Alpha 1.9.8 — three universal cards
      case 'showtime': {
        const t = CARD_TUNING.showtime;
        f.cue = t.window;
        f.showtime = t.duration;
        m.emit({ type: 'showtime', side: f.side, what: 'on', x: f.x, z: f.z });
        break;
      }
      case 'magnet_pull':
        m.combat.magnetPull(f, foe, comboId);
        break;
      case 'safe_cut':
        // Alpha 1.9.9 FADE OUT (SMOKE → SAFE CUT): in the fighter's own smoke the cut lasts longer
        f.safeCut = CARD_TUNING.safe_cut.duration * (comboId === 'fade_out' ? boost(COMBO_TUNING.fadeOutTime, p) : 1);
        f.safeCutHeavy = true;
        // a new cut has not taken anything yet (COUNTER CUT waits for this one)
        f.cutSaved = false;
        m.emit({ type: 'safeCut', side: f.side, what: 'up', x: f.x, z: f.z });
        break;
      case 'twelfth_strike': {
        // Alpha 1.9.7 — CRAX turns the key: the clock runs, his landed shots move the hand (CombatSystem.clockShot)
        f.clock = CARD_TUNING.twelfth_strike.window;
        f.clockMarks = 0;
        f.clockReady = false;
        f.clockMult = comboId === 'superstar' ? boost(COMBO_TUNING.superstarMult, p) : 1;
        m.emit({ type: 'clock', side: f.side, what: 'wind', marks: 0, x: f.x, z: f.z });
        break;
      }
    }
  }

  /**
   * Alpha 1.6 — BACKTRACK: glide back to where the fighter stood `lookback` s ago (on the
   * floor, never through the barrier). No invulnerability, no health back. DOUBLE TAKE leaves
   * a phantom where the DASH ended; REWIND TRAP arms the fighter's mines; REPLAY erases the
   * opponent's projectiles stuck in the fighter's freeze zone.
   */
  /** Where BACKTRACK would take the fighter right now (also drawn on the floor while the card is in hand). */
  backtrackPoint(f: FighterSim, out: { x: number; z: number }): { x: number; z: number } {
    const t = CARD_TUNING.backtrack;
    const n = f.hist.length / 2;
    let tx = f.x;
    let tz = f.z;
    if (n > 0) {
      let i = Math.max(0, n - 1 - Math.round(t.lookback / t.sample));
      // Alpha 1.7.5: the glide back is a straight line — with cover in the way, the latest point
      // of the tape it can reach in a straight line (none: it stays where it is)
      if (this.m.covers.live > 0) {
        while (i < n && this.m.covers.sweep(f.x, f.z, f.hist[i * 2], f.hist[i * 2 + 1], f.radius) < 1) i++;
      }
      if (i < n) {
        tx = f.hist[i * 2];
        tz = f.hist[i * 2 + 1];
      }
    }
    clampRoundedRect(tx, tz, ARENA.halfX, ARENA.halfZ, ARENA.cornerRadius, tmp);
    out.x = tmp.x;
    out.z = tmp.z;
    return out;
  }

  private backtrack(f: FighterSim, combo: string | null): void {
    const m = this.m;
    const t = CARD_TUNING.backtrack;
    this.backtrackPoint(f, aim);
    const tx = aim.x;
    const tz = aim.z;
    if (combo === 'double_take') m.spawnDecoy(f, COMBO_TUNING.doubleTakeTime * f.comboPower);
    if (combo === 'rewind_trap') m.objects.armMines(f.side);
    if (combo === 'replay') m.objects.erase(f.side);
    const dx = tx - f.x;
    const dz = tz - f.z;
    const d = dm.hypot(dx, dz);
    m.emit({ type: 'rewind', side: f.side, fromX: f.x, fromZ: f.z, toX: tx, toZ: tz, duration: t.duration });
    f.action = { kind: 'rewind', t: 0, total: t.duration, dirX: d > 0.01 ? dx / d : 0, dirZ: d > 0.01 ? dz / d : 0, speed: d / t.duration };
  }

  /** Alpha 1.6 — HIGH STAKES: health for energy (rules in Match.cardRules keep it safe and rare). */
  private highStakes(f: FighterSim, combo: string | null): void {
    const m = this.m;
    const t = CARD_TUNING.high_stakes;
    const cost = Math.round(f.maxHp * t.hpCost * (combo === 'safe_bet' ? toward(1, COMBO_TUNING.safeBetCost, f.comboPower) : 1));
    f.hp = Math.max(1, f.hp - cost);
    if (combo === 'safe_bet') f.caught = 0;
    m.hands[f.side].gain(t.energy);
    f.stakesCd = t.cooldown;
    f.stakesUses++;
    m.emit({ type: 'stakes', side: f.side, hp: cost, energy: t.energy });
  }

  /** Called when a windup finishes. */
  release(f: FighterSim, a: WindupAction): void {
    const m = this.m;
    f.action = { kind: 'none' };
    // Alpha 1.9.9: the freshness the combo had when the card was played (another card may have run in between)
    const p = a.combo ? a.power : 1;
    f.comboPower = p;
    m.emit({ type: 'release', side: f.side, card: a.card });
    let dirX = a.dirX;
    let dirZ = a.dirZ;
    if (!a.locked) {
      m.combat.windupAim(f, a.card, a.combo, aim);
      const dx = aim.x - f.x;
      const dz = aim.z - f.z;
      const d = dm.hypot(dx, dz) || 1;
      dirX = dx / d;
      dirZ = dz / d;
    }
    let mult = 1;
    if (a.combo === 'counter_strike') mult = COMBO_TUNING.counterStrikeMult;
    else if (a.combo === 'electro_blast') mult = COMBO_TUNING.electroBlastMult;
    else if (a.combo === 'superstar') mult = COMBO_TUNING.superstarMult;
    else if (a.combo === 'jackpot') mult = COMBO_TUNING.jackpotMult;
    // Alpha 1.9.8: SHOWTIME → the shot (STANDING OVATION) / MAGNET PULL → the shot (CLOSE-UP)
    else if (a.combo === 'standing_ovation') mult = COMBO_TUNING.ovationMult;
    else if (a.combo === 'close_up') mult = COMBO_TUNING.closeUpMult;
    // Alpha 1.9.9: SAFE CUT took the blow → the answer (COUNTER CUT)
    else if (a.combo === 'counter_cut') mult = COMBO_TUNING.counterCutMult;
    // Alpha 1.9.9 — COMBO FRESHNESS: a stale combo's multiplier eases towards ×1 (the card's own damage stays)
    mult = boost(mult, p);
    const zap = a.combo === 'electro_blast' ? COMBO_TUNING.electroBlastStun * p : 0;

    if (a.card === 'bank_shot') {
      // re-solve the bank path from where Kai stands now (the AI's telegraph keeps its locked line)
      if (!a.locked) {
        m.combat.bankAim(f, bank, a.combo === 'spotlight' ? toward(0.85, COMBO_TUNING.spotlightLead, p) : 0.85);
        dirX = bank.dirX;
        dirZ = bank.dirZ;
      } else {
        dirX = a.dirX;
        dirZ = a.dirZ;
      }
      m.combat.recordTake(f, 'bank_shot');
      m.combat.fireBank(f, dirX, dirZ, CARD_TUNING.bank_shot.damage * mult * f.outgoingDamageMult(), {
        crit: a.combo !== null,
        electric: a.combo === 'electro_blast',
        stun: zap,
        combo: a.combo,
        boost: mult,
      });
      f.fireTimer = Math.max(f.fireTimer, 0.35);
    } else if (a.card === 'power_shot' || a.card === 'charged_shot') {
      const charged = a.card === 'charged_shot';
      m.combat.recordTake(f, a.card);
      const t = charged ? CARD_TUNING.charged_shot : CARD_TUNING.power_shot;
      m.combat.firePower(
        f,
        dirX,
        dirZ,
        t.damage * mult * f.outgoingDamageMult(),
        {
          crit: a.combo !== null,
          electric: a.combo === 'electro_blast',
          stun: zap,
          combo: a.combo,
          boost: mult,
          blind: a.combo === 'blindside',
        },
        charged,
      );
      f.fireTimer = Math.max(f.fireTimer, 0.35);
    } else if (a.card === 'main_event') {
      // Alpha 1.9.8 — ACE's duel shot (PERFECT TAKE: energy back on a landed hit — see CombatSystem)
      m.combat.fireMain(f, dirX, dirZ, CARD_TUNING.main_event.damage * mult * f.outgoingDamageMult(), {
        crit: a.combo !== null,
        electric: a.combo === 'electro_blast',
        stun: zap,
        combo: a.combo,
        boost: mult,
      });
      f.fireTimer = Math.max(f.fireTimer, 0.35);
    } else if (a.card === 'broadside') {
      // Beta 2.8 — FLINT's BROADSIDE: the backflip away from the target (see updateBroadside), the barrier and cover stop
      // it like a DASH; the musket round on landing, then the cannon
      const t = CARD_TUNING.broadside;
      const fromX = f.x;
      const fromZ = f.z;
      clampRoundedRect(fromX - dirX * t.flipDistance, fromZ - dirZ * t.flipDistance, ARENA.halfX, ARENA.halfZ, ARENA.cornerRadius, tmp);
      if (m.covers.live > 0) {
        const free = m.covers.sweep(fromX, fromZ, tmp.x, tmp.z, f.radius);
        if (free < 1) {
          tmp.x = fromX + (tmp.x - fromX) * free;
          tmp.z = fromZ + (tmp.z - fromZ) * free;
        }
      }
      const dist = dm.hypot(tmp.x - fromX, tmp.z - fromZ);
      f.action = { kind: 'broadside', stage: 'flip', t: 0, total: t.flipTime, dirX: -dirX, dirZ: -dirZ, speed: dist / t.flipTime, combo: a.combo, power: p, mult, cx: 0, cz: 0, cyaw: 0 };
      f.facing = dm.atan2(dirX, dirZ);
      m.emit({ type: 'broadside', side: f.side, what: 'flip', x: fromX, z: fromZ, dx: dirX, dz: dirZ, tx: tmp.x, tz: tmp.z });
    } else if (a.card === 'bat_bite') {
      // Alpha 1.7 — the swarm lunge (see updateBite)
      const t = CARD_TUNING.bat_bite;
      f.action = { kind: 'bite', stage: 'rush', t: 0, total: t.rushDistance / t.rushSpeed, dirX, dirZ, speed: t.rushSpeed, combo: a.combo, power: p, dodged: false, feinted: false };
      f.facing = dm.atan2(dirX, dirZ);
      m.emit({ type: 'bite', side: f.side, what: 'rush', x: f.x, z: f.z, dx: dirX, dz: dirZ });
    } else {
      const t = CARD_TUNING.knockout;
      const rush: RushAction = {
        kind: 'rush',
        t: 0,
        total: t.rushDistance / t.rushSpeed,
        dirX,
        dirZ,
        speed: t.rushSpeed,
        combo: a.combo,
        power: p,
        dodged: false,
      };
      f.action = rush;
      f.facing = dm.atan2(dirX, dirZ);
      m.emit({ type: 'rush', side: f.side, x: f.x, z: f.z, dx: dirX, dz: dirZ });
    }
  }

  /** DIRECTOR'S CUT numbers: the boss's current phase (FINAL BROADCAST is sharper), else the base tuning. */
  cutTuning(): CutTuning {
    return this.m.boss?.current.cut ?? CARD_TUNING.directors_cut;
  }

  /** Seconds from the card to the end of the recovery (the cooldown runs after that). */
  cutLength(t: CutTuning): number {
    return t.prep + t.aim[0] + t.aim[1] + t.aim[2] + t.lock[0] + t.lock[1] + t.lock[2] + t.gap * 2 + t.recover;
  }

  /**
   * Where the line goes during 'aim': at what the champion sees of the target. When it
   * freezes it leads the target's current motion by `lead` seconds — a fighter that keeps
   * running the same way walks into it, one that turns or DASHes does not.
   */
  private cutDir(f: FighterSim, a: CutAction, lead: number): void {
    const tx = f.seenX + f.seenVX * lead;
    const tz = f.seenZ + f.seenVZ * lead;
    const dx = tx - f.x;
    const dz = tz - f.z;
    const d = dm.hypot(dx, dz);
    if (d < 0.05) return;
    a.dirX = dx / d;
    a.dirZ = dz / d;
  }

  /**
   * The one hit test of a DIRECTOR'S CUT shot: the rectangle that is drawn on the floor.
   * Origin = the champion, along the frozen direction, `length` long; a body counts as
   * inside when its centre is within halfWidth + half its radius of the centre line.
   */
  inCutLane(f: FighterSim, dirX: number, dirZ: number, halfWidth: number, length: number, x: number, z: number, r: number): number {
    const rx = x - f.x;
    const rz = z - f.z;
    const along = rx * dirX + rz * dirZ;
    const perp = Math.abs(rx * dirZ - rz * dirX);
    if (along < -r * 0.5 || along > length + r * 0.5 || perp > halfWidth + r * 0.5) return -1;
    return along;
  }

  /** Advances DIRECTOR'S CUT (called every fight step while the action runs). */
  updateCut(f: FighterSim, foe: FighterSim, a: CutAction, dt: number): void {
    const m = this.m;
    const t = a.tune;
    a.t += dt;
    switch (a.stage) {
      case 'prep':
        this.cutDir(f, a, 0);
        if (a.t >= a.total) this.cutNextLine(f, a, 0);
        break;
      case 'aim':
        this.cutDir(f, a, 0);
        if (a.t >= a.total) {
          // freeze: lead the target's motion, plus the champion's (small) aim error
          this.cutDir(f, a, t.lead);
          const err = m.rng.range(-1, 1) * m.difficulty.aimError * 0.5;
          if (err !== 0) {
            const c = dm.cos(err);
            const s = dm.sin(err);
            const x = a.dirX * c - a.dirZ * s;
            a.dirZ = a.dirX * s + a.dirZ * c;
            a.dirX = x;
          }
          a.stage = 'lock';
          a.t = 0;
          a.total = t.lock[a.shot];
          a.lockedAt = m.time;
          a.inLaneAtLock = !foe.ko && this.inCutLane(f, a.dirX, a.dirZ, t.halfWidth[a.shot], t.length[a.shot], foe.x, foe.z, foe.radius) >= 0;
          f.facing = dm.atan2(a.dirX, a.dirZ);
          m.emit({ type: 'cutLock', side: f.side, shot: a.shot, dx: a.dirX, dz: a.dirZ, lock: a.total, empowered: a.empowered });
        }
        break;
      case 'lock':
        if (a.t >= a.total) {
          this.fireCut(f, foe, a);
          if (f.action !== a) return; // the shot ended the match
          if (a.shot >= 2) {
            m.emit({ type: 'cutEnd', side: f.side, completed: true });
            f.action = { kind: 'recover', t: 0, total: t.recover };
            f.fireTimer = Math.max(f.fireTimer, t.recover * 0.6);
          } else {
            a.stage = 'gap';
            a.t = 0;
            a.total = t.gap;
          }
        }
        break;
      case 'gap':
        if (a.t >= a.total) this.cutNextLine(f, a, a.shot + 1);
        break;
    }
  }

  private cutNextLine(f: FighterSim, a: CutAction, shot: number): void {
    const t = a.tune;
    a.stage = 'aim';
    a.shot = shot;
    a.t = 0;
    a.total = t.aim[shot];
    a.inLaneAtLock = false;
    this.cutDir(f, a, 0);
    this.m.emit({ type: 'cutAim', side: f.side, shot, aim: a.total, lock: t.lock[shot], halfWidth: t.halfWidth[shot], length: t.length[shot], empowered: a.empowered });
  }

  /** One shot along the frozen line: resolved once, at this instant, against the drawn rectangle. */
  private fireCut(f: FighterSim, foe: FighterSim, a: CutAction): void {
    const m = this.m;
    const t = a.tune;
    const i = a.shot;
    const w = t.halfWidth[i];
    // the line ends at the barrier (the view clips the drawn line the same way)
    const len = lineReach(f.x, f.z, a.dirX, a.dirZ, t.length[i]);
    if (len < t.length[i]) m.hitProps(f.x + a.dirX * len, f.z + a.dirZ * len, true);
    const final = i === 2;
    let outcome: 'hit' | 'blocked' | 'dodged' | 'miss' | 'decoy' = 'miss';
    let end = len;
    const foeAlong = foe.ko ? -1 : this.inCutLane(f, a.dirX, a.dirZ, w, len, foe.x, foe.z, foe.radius);
    // a hologram decoy standing in the line in front of the target takes the shot
    let decoyAlong = Infinity;
    let decoy = null;
    for (const d of m.decoys) {
      if (!d.alive || d.owner === f.side || d.kind !== 'phantom') continue;
      const al = this.inCutLane(f, a.dirX, a.dirZ, w, len, d.x, d.z, 0.5);
      if (al >= 0 && al < decoyAlong) {
        decoyAlong = al;
        decoy = d;
      }
    }
    if (decoy && (foeAlong < 0 || decoyAlong < foeAlong)) {
      m.popDecoy(decoy);
      outcome = 'decoy';
      end = decoyAlong;
    } else if (foeAlong >= 0) {
      if (foe.invuln > 0) {
        outcome = 'dodged';
        foe.m.perfects++;
        m.emit({ type: 'dodge', side: foe.side, x: foe.x, z: foe.z, perfect: true, heavy: true });
        m.combat.onEvade(foe);
      } else {
        const r = m.combat.applyHit(foe, f, {
          damage: t.damage[i] * f.outgoingDamageMult(),
          kind: 'cut',
          heavy: true,
          crit: final,
          electric: false,
          combo: null,
          knockback: t.knockback[i],
          stun: t.stun[i],
          slowAmount: 0,
          slowDuration: 0,
          dx: a.dirX,
          dz: a.dirZ,
          sure: true,
          projectile: null,
        });
        outcome = r === 'hit' ? 'hit' : r === 'blocked' ? 'blocked' : r === 'dodged' ? 'dodged' : 'miss';
        // the beam stops on the body or the shield it struck
        if (outcome === 'hit' || outcome === 'blocked') end = Math.min(len, foeAlong);
      }
    } else if (!foe.ko && a.inLaneAtLock && foe.lastDash >= a.lockedAt) {
      // stepped out of the frozen line with a DASH: a read
      outcome = 'dodged';
      foe.m.perfects++;
      m.emit({ type: 'dodge', side: foe.side, x: foe.x, z: foe.z, perfect: true, heavy: true });
      m.combat.onEvade(foe);
    }
    f.facing = dm.atan2(a.dirX, a.dirZ);
    m.emit({
      type: 'cutShot',
      side: f.side,
      shot: i,
      x: f.x,
      z: f.z,
      ex: f.x + a.dirX * end,
      ez: f.z + a.dirZ * end,
      dx: a.dirX,
      dz: a.dirZ,
      halfWidth: w,
      outcome,
      final,
      empowered: a.empowered,
    });
  }

  /** Calls off a running DIRECTOR'S CUT (interrupt, phase change, KO, match end). Safe to call any time. */
  cancelCut(f: FighterSim): void {
    if (f.action.kind !== 'cut') return;
    f.action = { kind: 'none' };
    this.m.emit({ type: 'cutEnd', side: f.side, completed: false });
  }

  updateRush(f: FighterSim, foe: FighterSim, a: RushAction, dt: number): void {
    const m = this.m;
    const t = CARD_TUNING.knockout;
    // Decoys absorb the charge (a HOLO DECOY does not: the charge is aimed at the real fighter).
    for (const d of m.decoys) {
      if (d.alive && d.kind === 'phantom' && d.owner !== f.side && dm.hypot(d.x - f.x, d.z - f.z) < t.hitRange) {
        m.popDecoy(d);
      }
    }
    // Alpha 1.7.5: a charge into cover smashes into the piece (the full blow) and stops there
    if (m.covers.live > 0 && !a.feinted) {
      const step = a.speed * dt + f.radius * 0.6;
      const cover = m.covers.onLine(f.x, f.z, f.x + a.dirX * step, f.z + a.dirZ * step, 0.05);
      if (cover) {
        let mult = 1;
        if (a.combo === 'counter_strike') mult = COMBO_TUNING.counterStrikeMult;
        else if (a.combo === 'electro_blast') mult = COMBO_TUNING.electroBlastMult;
        else if (a.combo === 'superstar') mult = COMBO_TUNING.superstarMult;
        else if (a.combo === 'counter_cut') mult = COMBO_TUNING.counterCutMult;
        mult = boost(mult, a.power);
        const at = m.covers.contact(cover, f.x, f.z, aim);
        m.covers.damage(cover, t.damage * mult * f.outgoingDamageMult(), at.x, at.z, a.dirX, a.dirZ, true, f.side);
        f.action = { kind: 'recover', t: 0, total: t.missRecover };
        f.vx *= 0.1;
        f.vz *= 0.1;
        return;
      }
    }
    const dist = dm.hypot(foe.x - f.x, foe.z - f.z);
    if (!foe.ko && dist < t.hitRange && !a.feinted) {
      if (foe.invuln > 0) {
        if (!a.dodged) {
          a.dodged = true;
          foe.m.perfects++;
          m.emit({ type: 'dodge', side: foe.side, x: foe.x, z: foe.z, perfect: true, heavy: true });
          m.combat.onEvade(foe);
        }
      } else {
        let mult = 1;
        if (a.combo === 'counter_strike') mult = COMBO_TUNING.counterStrikeMult;
        else if (a.combo === 'electro_blast') mult = COMBO_TUNING.electroBlastMult;
        else if (a.combo === 'superstar') mult = COMBO_TUNING.superstarMult;
        else if (a.combo === 'counter_cut') mult = COMBO_TUNING.counterCutMult;
        mult = boost(mult, a.power);
        const dx = foe.x - f.x;
        const dz = foe.z - f.z;
        const d = dm.hypot(dx, dz) || 1;
        // Push direction blends charge direction and contact normal.
        let kx = a.dirX * 0.6 + (dx / d) * 0.4;
        let kz = a.dirZ * 0.6 + (dz / d) * 0.4;
        const kl = dm.hypot(kx, kz) || 1;
        kx /= kl;
        kz /= kl;
        const r = m.combat.applyHit(foe, f, {
          damage: t.damage * mult * f.outgoingDamageMult(),
          kind: 'knockout',
          heavy: true,
          crit: a.combo !== null,
          electric: a.combo === 'electro_blast',
          combo: a.combo,
          knockback: t.knockback * (a.combo === 'superstar' ? boost(1.25, a.power) : 1),
          stun: t.stun + (a.combo === 'electro_blast' ? COMBO_TUNING.electroBlastStun * a.power : 0),
          slowAmount: 0,
          slowDuration: 0,
          dx: kx,
          dz: kz,
          sure: true,
          projectile: null,
          boost: mult,
        });
        if (r === 'dodged') {
          // FALSE START read the charge: it rushes on past her
          a.feinted = true;
          a.dodged = true;
        } else {
          f.action = { kind: 'recover', t: 0, total: 0.25 };
          f.vx *= 0.2;
          f.vz *= 0.2;
          return;
        }
      }
    }
    if (a.t >= a.total) {
      if (!foe.ko && foe.readDash && m.time - foe.lastDash < 1.0 && !a.dodged) {
        foe.m.perfects++;
        m.emit({ type: 'dodge', side: foe.side, x: foe.x, z: foe.z, perfect: true, heavy: true });
        m.combat.onEvade(foe);
      }
      m.emit({ type: 'whiff', side: f.side, x: f.x, z: f.z });
      f.action = { kind: 'recover', t: 0, total: t.missRecover };
    }
  }

  /**
   * Alpha 1.7 — BAT BITE after the coil: the lunge bends a little toward a moving target (never
   * sharply: a sideways DASH slips it), stops at a STAGE BARRIER in the way, and bites on contact —
   * unless DASH i-frames, FALSE START or a SHIELD answer it. A landed bite opens the bleed and he
   * springs back out of reach; a miss leaves him open.
   */
  /**
   * Beta 2.8 — FLINT's BROADSIDE after the stance: the backflip (`flip`) ends in the musket round; then the deck cannon
   * appears beside him (on his free side, or the other if cover or the barrier is there), its barrel turns after the target
   * for `aim` s and fires the cannonball (`cannon`). The cannon is no object of the fight: a position the ball starts from.
   */
  updateBroadside(f: FighterSim, a: BroadsideAction, dt: number): void {
    const m = this.m;
    const t = CARD_TUNING.broadside;
    a.t += dt;
    const sp = a.combo ? { crit: true, combo: a.combo, boost: a.mult } : {};
    if (a.stage === 'flip') {
      if (a.t < a.total) return;
      f.vx = f.vz = 0;
      // the musket round: aimed like every card shot (at what FLINT sees), no lead
      m.combat.windupAim(f, 'broadside', a.combo, aim);
      let dx = aim.x - f.x;
      let dz = aim.z - f.z;
      let d = dm.hypot(dx, dz) || 1;
      dx /= d;
      dz /= d;
      m.combat.fireBroadsideMusket(f, dx, dz, t.musket.damage * a.mult * f.outgoingDamageMult(), sp);
      // the cannon: on his left (the musket is on the right), else on his right, kept inside the barrier
      const yaw = dm.atan2(dx, dz);
      const lx = dm.cos(yaw);
      const lz = -dm.sin(yaw);
      let placed = false;
      for (const side of [1, -1]) {
        clampRoundedRect(f.x + lx * t.cannonSide * side, f.z + lz * t.cannonSide * side, ARENA.halfX, ARENA.halfZ, ARENA.cornerRadius, tmp);
        if (!tmp.hit && (m.covers.live <= 0 || m.covers.clear(tmp.x, tmp.z, 0.45))) {
          placed = true;
          break;
        }
      }
      if (!placed) clampRoundedRect(f.x + lx * t.cannonSide, f.z + lz * t.cannonSide, ARENA.halfX, ARENA.halfZ, ARENA.cornerRadius, tmp);
      a.cx = tmp.x;
      a.cz = tmp.z;
      m.combat.leadAim(f, t.cannon.speed, t.cannon.lead, aim);
      dx = aim.x - a.cx;
      dz = aim.z - a.cz;
      d = dm.hypot(dx, dz) || 1;
      a.cyaw = dm.atan2(dx / d, dz / d);
      a.stage = 'cannon';
      a.t = 0;
      a.total = t.aim;
      a.speed = 0;
      m.emit({ type: 'broadside', side: f.side, what: 'cannon', x: a.cx, z: a.cz, dx: dm.sin(a.cyaw), dz: dm.cos(a.cyaw) });
      return;
    }
    // the barrel follows the target (led by the ball's flight), at most `turn` rad/s
    m.combat.leadAim(f, t.cannon.speed, t.cannon.lead, aim);
    const want = dm.atan2(aim.x - a.cx, aim.z - a.cz);
    a.cyaw = wrapAngle(a.cyaw + clamp(wrapAngle(want - a.cyaw), -t.turn * dt, t.turn * dt));
    if (a.t < a.total) return;
    const dx = dm.sin(a.cyaw);
    const dz = dm.cos(a.cyaw);
    m.combat.fireBroadsideCannon(f, a.cx + dx * 0.55, a.cz + dz * 0.55, a.cyaw, t.cannon.damage * a.mult * f.outgoingDamageMult(), sp);
    m.emit({ type: 'broadside', side: f.side, what: 'fire', x: a.cx, z: a.cz, dx, dz });
    f.action = { kind: 'none' };
    f.fireTimer = Math.max(f.fireTimer, 0.45);
  }

  /** Beta 2.8: BROADSIDE called off before the cannon fired (a stun, a knock-out, the end of the fight): the cannon vanishes. */
  cancelBroadside(f: FighterSim): void {
    const a = f.action;
    if (a.kind !== 'broadside') return;
    f.action = { kind: 'none' };
    this.m.emit({ type: 'broadside', side: f.side, what: 'cancel', x: a.stage === 'cannon' ? a.cx : f.x, z: a.stage === 'cannon' ? a.cz : f.z, dx: 0, dz: 0 });
  }

  updateBite(f: FighterSim, foe: FighterSim, a: BiteAction, dt: number): void {
    const m = this.m;
    const t = CARD_TUNING.bat_bite;
    a.t += dt;
    if (a.stage === 'leap') {
      if (a.t >= a.total) {
        f.action = { kind: 'none' };
        f.vx *= 0.3;
        f.vz *= 0.3;
      }
      return;
    }
    if (!foe.ko && !a.dodged && !a.feinted) {
      const want = dm.atan2(foe.x - f.x, foe.z - f.z);
      const cur = dm.atan2(a.dirX, a.dirZ);
      const diff = wrapAngle(want - cur);
      if (Math.abs(diff) < Math.PI / 2) {
        const ny = cur + clamp(diff, -t.turn * dt, t.turn * dt);
        a.dirX = dm.sin(ny);
        a.dirZ = dm.cos(ny);
        f.facing = ny;
      }
    }
    // a STAGE BARRIER in the way: the swarm splashes against the screen and the lunge stops
    const step = a.speed * dt + f.radius * 0.6;
    const screen = m.objects.barrierOnLine(f.x, f.z, f.x + a.dirX * step, f.z + a.dirZ * step, 0.05);
    if (screen) {
      m.objects.damageBarrier(screen, t.barrierDamage * f.outgoingDamageMult(), f.x + a.dirX * step, f.z + a.dirZ * step);
      m.emit({ type: 'bite', side: f.side, what: 'barrier', x: f.x + a.dirX * step, z: f.z + a.dirZ * step, dx: a.dirX, dz: a.dirZ });
      f.action = { kind: 'recover', t: 0, total: t.missRecover };
      f.vx *= 0.1;
      f.vz *= 0.1;
      return;
    }
    // Alpha 1.7.5: cover in the way — the swarm splashes against the piece (it takes the bite) and the lunge stops
    if (m.covers.live > 0) {
      const cover = m.covers.onLine(f.x, f.z, f.x + a.dirX * step, f.z + a.dirZ * step, 0.05);
      if (cover) {
        const at = m.covers.contact(cover, f.x, f.z, aim);
        m.covers.damage(cover, t.barrierDamage * f.outgoingDamageMult(), at.x, at.z, a.dirX, a.dirZ, true, f.side);
        m.emit({ type: 'bite', side: f.side, what: 'barrier', x: at.x, z: at.z, dx: a.dirX, dz: a.dirZ });
        f.action = { kind: 'recover', t: 0, total: t.missRecover };
        f.vx *= 0.1;
        f.vz *= 0.1;
        return;
      }
    }
    // a phantom decoy in the way takes the lunge (a HOLO DECOY does not fool a charge)
    for (const d of m.decoys) {
      if (d.alive && d.kind === 'phantom' && d.owner !== f.side && dm.hypot(d.x - f.x, d.z - f.z) < t.hitRange) m.popDecoy(d);
    }
    const dist = dm.hypot(foe.x - f.x, foe.z - f.z);
    if (!foe.ko && dist < t.hitRange && !a.feinted && !a.dodged && !m.objects.barrierOnLine(f.x, f.z, foe.x, foe.z, 0.05) && !m.covers.onLine(f.x, f.z, foe.x, foe.z, 0.05)) {
      if (foe.invuln > 0) {
        // DASHed through the swarm: the lunge rushes on past
        a.dodged = true;
        foe.m.perfects++;
        m.emit({ type: 'dodge', side: foe.side, x: foe.x, z: foe.z, perfect: true, heavy: true });
        m.combat.onEvade(foe);
      } else {
        // SUPERSTAR MOVE (OVERDRIVE → BAT BITE) boosts the bite itself; the bleed stays as it is
        // (1.9.9: a stale SUPERSTAR MOVE's boost eases towards ×1)
        const mult = a.combo === 'superstar' ? boost(COMBO_TUNING.superstarMult, a.power) : 1;
        const dx = foe.x - f.x;
        const dz = foe.z - f.z;
        const d = dm.hypot(dx, dz) || 1;
        const r = m.combat.applyHit(foe, f, {
          damage: t.damage * mult * f.outgoingDamageMult(),
          kind: 'bite',
          heavy: true,
          crit: a.combo !== null,
          electric: false,
          combo: a.combo,
          knockback: t.knockback,
          stun: 0,
          slowAmount: 0,
          slowDuration: 0,
          dx: dx / d,
          dz: dz / d,
          sure: true,
          projectile: null,
          boost: mult,
        });
        if (r === 'dodged') {
          // FALSE START read the lunge
          a.feinted = true;
          a.dodged = true;
        } else {
          if (r === 'hit') {
            m.combat.applyBleed(foe, f);
            m.emit({ type: 'bite', side: f.side, what: 'hit', x: foe.x, z: foe.z, dx: dx / d, dz: dz / d });
            // he springs back out of reach with a flourish (the view plays the bite in the first beat)
            f.action = { kind: 'bite', stage: 'leap', t: 0, total: t.leap, dirX: -dx / d, dirZ: -dz / d, speed: t.leapDistance / t.leap, combo: a.combo, power: a.power, dodged: false, feinted: false };
            return;
          } else {
            // a raised SHIELD stopped the bite (and so the bleed): he recoils off the dome
            if (r === 'blocked') m.emit({ type: 'bite', side: f.side, what: 'blocked', x: foe.x, z: foe.z, dx: dx / d, dz: dz / d });
            f.action = { kind: 'recover', t: 0, total: 0.4 };
          }
          f.vx *= 0.15;
          f.vz *= 0.15;
          return;
        }
      }
    }
    if (a.t >= a.total) {
      if (!foe.ko && foe.readDash && m.time - foe.lastDash < 1.0 && !a.dodged) {
        foe.m.perfects++;
        m.emit({ type: 'dodge', side: foe.side, x: foe.x, z: foe.z, perfect: true, heavy: true });
        m.combat.onEvade(foe);
      }
      m.emit({ type: 'whiff', side: f.side, x: f.x, z: f.z });
      f.action = { kind: 'recover', t: 0, total: t.missRecover };
    }
  }

  /** Pick the safest sideways dash: away from incoming fire and telegraphed lines. */
  chooseDashDir(f: FighterSim, foe: FighterSim): { x: number; z: number } {
    const m = this.m;
    const dx = foe.x - f.x;
    const dz = foe.z - f.z;
    const d = dm.hypot(dx, dz) || 1;
    const ux = dx / d;
    const uz = dz / d;
    const px = -uz;
    const pz = ux;
    const cands = [
      { x: px, z: pz },
      { x: -px, z: -pz },
      { x: px * 0.75 - ux * 0.66, z: pz * 0.75 - uz * 0.66 },
      { x: -px * 0.75 - ux * 0.66, z: -pz * 0.75 - uz * 0.66 },
      { x: px * 0.75 + ux * 0.66, z: pz * 0.75 + uz * 0.66 },
      { x: -px * 0.75 + ux * 0.66, z: -pz * 0.75 + uz * 0.66 },
    ];
    const dist = CARD_TUNING.dash.distance;
    const pref = f.stats.preferredRange;
    let best = cands[0];
    let bestScore = -Infinity;
    for (const c of cands) {
      const l = dm.hypot(c.x, c.z);
      c.x /= l;
      c.z /= l;
      const ex = f.x + c.x * dist;
      const ez = f.z + c.z * dist;
      clampRoundedRect(ex, ez, ARENA.halfX - 0.3, ARENA.halfZ - 0.3, ARENA.cornerRadius, tmp);
      let score = 0;
      // stay on the floor: penalise clamped distance
      score -= dm.hypot(tmp.x - ex, tmp.z - ez) * 3;
      // Alpha 1.7.5: and the part of the dash that cover would swallow (GRAVEYARD)
      if (m.covers.live > 0) score -= (1 - m.covers.sweep(f.x, f.z, tmp.x, tmp.z, f.radius)) * dist * 3;
      // keep a sensible range
      const nd = dm.hypot(foe.x - tmp.x, foe.z - tmp.z);
      score -= Math.abs(nd - pref) * 0.35;
      if (nd < 1.6) score -= 4;
      // dodge the telegraphed line: prefer perpendicular to the attack direction
      const fa = foe.action;
      if (fa.kind === 'windup' || fa.kind === 'rush' || fa.kind === 'cut' || fa.kind === 'bite') {
        const perp = Math.abs(c.x * fa.dirZ - c.z * fa.dirX);
        score += perp * 3;
      }
      // DIRECTOR'S CUT: never land back inside the frozen line
      if (fa.kind === 'cut' && fa.stage === 'lock' && this.inCutLane(foe, fa.dirX, fa.dirZ, fa.tune.halfWidth[fa.shot], fa.tune.length[fa.shot], tmp.x, tmp.z, f.radius) >= 0) score -= 8;
      // dodge incoming projectiles
      for (const p of m.projectiles) {
        if (p.owner === f.side) continue;
        const pl = dm.hypot(p.vx, p.vz) || 1;
        const toX = f.x - p.x;
        const toZ = f.z - p.z;
        const along = (toX * p.vx + toZ * p.vz) / pl;
        if (along < 0 || along > 6) continue;
        const w = p.heavy ? 2.5 : 0.4;
        const perp = Math.abs(c.x * (p.vz / pl) - c.z * (p.vx / pl));
        score += perp * w;
      }
      score += m.rng.range(0, 0.15);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best;
  }
}
