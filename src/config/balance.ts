// All tunable numbers for the duel live here, separate from implementation.

export const MATCH = {
  /** Fight length in seconds (spec: 60–90, Alpha default 75). */
  duration: 75,
  /** Pre-fight intro / countdown length. */
  introTime: 3.4,
  /** Post-KO / time-up outro before results. */
  outroTime: 2.8,
  /** Fixed simulation step. */
  fixedStep: 1 / 60,
  maxEnergy: 10,
  /** ~1 energy per 1.25 s. */
  energyPerSecond: 0.8,
  startEnergy: 4,
  handSize: 3,
  deckSize: 4,
  /** Minimum delay between two card plays by the same side. */
  cardLockout: 0.3,
  /** Seconds after a card during which the next card can form a combo. */
  comboWindow: 3.0,
  /** HP fraction difference treated as a draw on time-up. */
  drawEpsilon: 0.005,
  fighterRadius: 0.55,
  spawnZ: 4.4,
};

/** Arena footprint (world units). Fighters move inside the inner rounded rect. */
export const ARENA = {
  halfX: 4.6,
  halfZ: 6.6,
  cornerRadius: 1.6,
  /** Inner face of the barrier walls. */
  wallX: 5.3,
  wallZ: 7.3,
  wallCorner: 2.2,
  /** Height projectiles travel at (visual only). */
  shotHeight: 1.05,
  /** Breakable LED speaker stacks embedded in the barrier. */
  props: [
    { x: -2.5, z: -7.3 },
    { x: 2.5, z: -7.3 },
    { x: -5.3, z: -2.9 },
    { x: 5.3, z: -2.9 },
    { x: -5.3, z: 2.9 },
    { x: 5.3, z: 2.9 },
  ],
  propRespawn: 10,
};

/**
 * Alpha 1.7.5 — destructible cover on the floor of GRAVEYARD BROADCAST (the only set with
 * cover; see arenas.config `covers`). Each piece is a capsule on the floor: a round one
 * (`half` 0) or a slab `2·half` long. It stops fighters and shots of both sides, soaks the
 * damage of whatever hits it and goes through four looks: intact → cracked (≤ 2/3 hp) →
 * battered (≤ 1/3) → shattered (0: its collision is gone). Nothing is rebuilt during a fight.
 */
export const COVER_TUNING = {
  tombstone: { hp: 800, radius: 0.26, half: 0.34, height: 1.32 },
  column: { hp: 1200, radius: 0.44, half: 0, height: 1.95 },
  pumpkin: { hp: 450, radius: 0.5, half: 0, height: 1.16 },
  // Alpha 1.9.7 — HOLIDAY BROADCAST: every piece is round (or a capsule) exactly like its body here
  // (heights: above the line of fire, 1.05 m, and never over 2.0 m — the battle camera's view rule of 1.7.5)
  gift: { hp: 600, radius: 0.46, half: 0, height: 1.12 },
  snowgen: { hp: 900, radius: 0.4, half: 0, height: 1.5 },
  clocktower: { hp: 1300, radius: 0.44, half: 0, height: 1.95 },
  console: { hp: 850, radius: 0.27, half: 0.42, height: 1.2 },
  // Alpha 1.9.8 — NEON NEWSROOM (the same rules: the body is the look, above the line of fire, never over 2.0 m):
  // an anchor-desk segment (capsule), a mobile tech panel (a narrow capsule), an equipment rack and a camera pedestal (round)
  newsdesk: { hp: 1000, radius: 0.3, half: 0.55, height: 1.08 },
  techpanel: { hp: 700, radius: 0.24, half: 0.3, height: 1.56 },
  rack: { hp: 1200, radius: 0.4, half: 0, height: 1.8 },
  pedestal: { hp: 650, radius: 0.36, half: 0, height: 1.62 },
  // Beta 2.8 — PIRATE BROADCAST (the same rules; NEON NEWSROOM's body classes in its places): two lashed barrels and a
  // stack of cargo crates (capsules), a ship's capstan and a treasure chest on a barrel (round)
  barrels: { hp: 950, radius: 0.32, half: 0.4, height: 1.12 },
  crates: { hp: 700, radius: 0.26, half: 0.3, height: 1.34 },
  capstan: { hp: 1200, radius: 0.4, half: 0, height: 1.18 },
  chest: { hp: 650, radius: 0.36, half: 0, height: 1.36 },
  /** A knockback into cover faster than this (m/s) slams it. */
  slamSpeed: 5.5,
  /** What the slam does to the cover (the fighter only stops: no extra damage, no stun). */
  slamDamage: 160,
  /** Share of PROP DROP damage a piece of cover under the falling prop takes. */
  propMult: 0.5,
};

/** DIRECTOR'S CUT numbers. Arrays hold one value per shot (1st, 2nd, 3rd). */
export interface CutTuning {
  /** Raised-rifle pose and the "DIRECTOR'S CUT!" alert before the first line. */
  prep: number;
  /** Seconds the warning line tracks the target before it freezes. */
  aim: [number, number, number];
  /** Seconds between the freeze and the shot (the time to DASH or raise a SHIELD). */
  lock: [number, number, number];
  /** Pause after a shot before the next line appears. */
  gap: number;
  /** Half-width of the line (world units). A fighter is hit when its centre is within halfWidth + half its body radius. */
  halfWidth: [number, number, number];
  /** Length of the line from the champion. */
  length: [number, number, number];
  damage: [number, number, number];
  knockback: [number, number, number];
  stun: [number, number, number];
  /** Seconds of the target's current motion the line leads by when it freezes (0 = where it stands). */
  lead: number;
  /** The champion stands open after the third shot. */
  recover: number;
  /** Seconds before the next DIRECTOR'S CUT. */
  cooldown: number;
}

/** Phase 2 DIRECTOR'S CUT (the base card numbers; Alpha 1.3.4: +20% damage, cooldown 9 → 7 s). */
const CUT_P2: CutTuning = {
  prep: 0.55,
  aim: [0.7, 0.55, 0.7],
  lock: [0.62, 0.6, 0.66],
  gap: 0.32,
  halfWidth: [0.55, 0.55, 0.78],
  length: [11, 11, 12],
  damage: [1008, 1008, 1656],
  knockback: [1, 1, 4.5],
  stun: [0, 0, 0.3],
  lead: 0.3,
  recover: 1.0,
  cooldown: 7,
};

export const CARD_TUNING = {
  /** A perfect dodge (reading the attack) refunds energy. */
  /** perfectRefund: energy back on a read dodge. counter*: the next volley after a dash hits harder. */
  dash: { distance: 3.3, duration: 0.24, invuln: 0.45, perfectRefund: 1, counterWindow: 1.6, counterMult: 1.6 },
  power_shot: {
    windup: 0.26,
    telegraph: 0.9,
    /** Fraction of the telegraph after which the AI locks its aim. */
    lockAt: 0.62,
    damage: 600,
    speed: 20,
    radius: 0.5,
    knockback: 3.2,
    range: 15,
  },
  shield: { duration: 2.8, absorb: 1100 },
  smoke: { duration: 5.2, radius: 2.7, missChance: 0.55, aimError: 0.38, damageCut: 0.3 },
  shock: { damage: 220, stun: 1.0, shieldStun: 0.55 },
  overdrive: { duration: 5.0, fireRate: 1.6, damage: 1.2, speed: 1.22 },
  adrenaline: { duration: 2.2, shots: 12, damage: 80, speed: 1.35 },
  knockout: {
    windup: 0.3,
    telegraph: 0.85,
    lockAt: 0.6,
    rushDistance: 5.6,
    rushSpeed: 17,
    damage: 840,
    knockback: 8,
    stun: 0.55,
    hitRange: 1.45,
    wallSlamDamage: 260,
    wallSlamStun: 0.8,
    missRecover: 0.6,
  },
  /**
   * DIRECTOR'S CUT (boss only, Alpha 1.3.3): PRIME BREAKER fires three heavy shots, each
   * along its own warning line. Per shot: the line tracks the target for `aim[i]` s, freezes
   * (lock) and the shot fires `lock[i]` s later along exactly that line — the hit test is the
   * drawn rectangle (`halfWidth[i]`, `length[i]`) at the moment of the shot, nothing else.
   * Each shot hits at most once. Phase 3 of the boss fight overrides these numbers
   * (boss.config.ts). Answers: DASH after the lock (leaves the line, i-frames), SHIELD
   * absorbs, SHOCK / heavy knockback interrupts the sequence.
   */
  directors_cut: CUT_P2,
  // Vega's signature: a charged rail shot. Damage grows with distance travelled
  // (falloff > 1), and it punches through shields.
  charged_shot: {
    windup: 0.42,
    telegraph: 0.95,
    lockAt: 0.6,
    damage: 540,
    /** Damage multiplier reached at full range (1.4 = +40% from afar). */
    farMult: 1.4,
    speed: 40,
    radius: 0.28,
    range: 11,
    knockback: 2.2,
    /** Share of the shot that ignores a shield; a shield it hits always breaks. */
    pierce: 0.5,
  },
  /**
   * Alpha 1.5 — Kai's BANK SHOT: a copper ricochet round aimed so that ONE bounce off a
   * straight barrier wall carries it into where the target is heading. It is a real
   * projectile (dodge / shield / smoke rules as usual): a hit before the bounce deals
   * only `directMult` of the damage; a hit after the bounce is a TRICK SHOT (full damage,
   * crit) and gives Kai `energyRefund` back. It bounces once, then dies at the next wall.
   */
  bank_shot: {
    windup: 0.3,
    telegraph: 0.95,
    lockAt: 0.6,
    damage: 560,
    directMult: 0.45,
    speed: 22,
    radius: 0.32,
    range: 24,
    knockback: 1.6,
    energyRefund: 2,
    /** Keep the bounce point this far from the corners of the straight walls. */
    wallMargin: 0.35,
  },
  /**
   * Alpha 1.5 — Rina's FALSE START: a short feint step (`distance` in `duration`, no
   * invulnerability) that opens a `window`. The first suitable attack (shots, POWER /
   * CHARGED / BANK SHOT, KNOCKOUT charge, DIRECTOR'S CUT shot) landing inside the window
   * misses her and she fires a counter shot back; `invulnAfter` covers the rest of that
   * volley (shotgun pellets). SHOCK, SYSTEM OVERLOAD, poison ticks and wall slams are not
   * evaded. One evade per card; an unused window simply runs out.
   */
  false_start: {
    duration: 0.22,
    distance: 0.95,
    window: 0.7,
    invulnAfter: 0.15,
    counterDamage: 420,
    counterSpeed: 30,
    counterRadius: 0.3,
    counterRange: 12,
  },
  system_overload: {
    duration: 2.8,
    damage: 180,
    dot: 75,
    dotInterval: 0.5,
    fireRateMult: 0.5,
    damageTakenMult: 1.2,
    moveMult: 0.75,
    energyDrain: 3,
  },

  // ------------------------------------------------- Alpha 1.6 — CARD REVOLUTION
  // Numbers are sized against the real economy of a fight: ~0.8 energy/s, auto fire
  // 120–165 DPS, 13 600–16 800 HP, POWER SHOT = 600 for 4 energy (150 per energy point).
  // Every card has a visible tell and an answer; nothing stuns, nothing stacks forever.
  // Checked with `npm run cards` and `npm run decks` (Alpha 1.6 report).

  /**
   * SPOTLIGHT TAG: a small studio spotlight marks the opponent for `duration` s. The next
   * card hit from the tagger (POWER / CHARGED / BANK SHOT, KNOCKOUT, REBOUND DISC, PROP
   * DROP; not SECOND TAKE's echo) deals `mult` — never on top of a combo multiplier (the larger
   * one counts). One hit, no stacking; the opponent's own SMOKE hides them and clears it.
   * (Beta 2.9 FINAL POLISH: the card text no longer names SIDE CAM — gone since 1.6.1.)
   */
  // Beta 2.9: a longer cue and a stronger payoff — the tag was spent on a card hit in 63% of plays (6 s too short to line up the follow-up)
  spotlight_tag: { duration: 7, mult: 1.3 },
  /**
   * SPLIT SHOT: fires one volley of three energy bolts in a fan instead of the regular
   * one (the weapon's own burst / pellets are not multiplied). Strong point blank,
   * weak from afar (`falloff` = damage share at full range).
   */
  // Beta 2.9: a slightly tighter, faster fan — at mid range the outer bolts flew past (114 damage per energy point before)
  split_shot: { bolts: 3, fan: 0.44, damage: 170, speed: 23, radius: 0.24, range: 8.5, falloff: 0.6 },
  /**
   * REBOUND DISC: a spinning disc flies straight out to `reach` m (or a wall), then
   * returns to the thrower. It can hit once on the way out and once on the way back;
   * it never steers towards the target. Gone after `maxTime` s or when caught.
   */
  // Beta 2.9: a wider, quicker disc — 1.28 hits a throw before (94 damage per energy point); still never homes
  rebound_disc: { damage: 240, speed: 14, radius: 0.46, reach: 6.5, minReach: 3, maxTime: 2.6, catchRadius: 0.85, turnRate: 9 },
  /**
   * PROP DROP: the crew drops a foam set piece. A warning circle `radius` m where the
   * opponent is heading (`lead` s), the prop lands `delay` s later. No stun.
   */
  // Beta 2.9 (the owner: «the rival dodges it almost every time»): 55% of drops landed — a 1.4 m circle, 1.0 s to walk
  // out of it at ~4.3 m/s (0.33 s of walking after a 0.2–0.55 s reaction), and nothing at all outside the circle. Now the
  // circle falls a little sooner, a body touching it counts, and the impact sends a SHOCKWAVE `wave` m further: a graze
  // deals ×`waveMult` and a light push. A clean escape takes a decisive move (or a DASH); a lazy one is punished.
  prop_drop: { delay: 0.9, radius: 1.45, lead: 0.55, damage: 540, knockback: 1.8, linger: 0.8, wave: 0.85, waveMult: 0.45, waveKnock: 0.9 },
  /**
   * PULSE PUSH: a short wave in front of the fighter shoves an opponent within `range` m
   * (`force` m/s, decaying at `decay`/s: ~2.4 m) and throws their aim off: the next regular
   * shot comes `aimDelay` s later. No damage, no stun, no wall slam, cards are not touched.
   * Heavy fighters slide less, the champion much less and never during DIRECTOR'S CUT.
   */
  // Beta 2.9: the rival walked straight back (0.65 m gained a push) — a stronger wave (~3 m), a longer aim stagger and
  // a short STAGGER: ×(1 − `staggerSlow`) movement for `stagger` s (the existing slow — the strongest slow counts).
  // The champion is pushed exactly as far as before: 15 × 0.36 = 12 × 0.45 (2.8.5).
  pulse_push: { range: 3.8, force: 15, decay: 5, heavyMult: 0.65, bossMult: 0.36, aimDelay: 0.6, stagger: 0.7, staggerSlow: 0.45 },
  /**
   * GRAVITY NET: a thrown generator opens a slowing field (`slow` = speed factor) for
   * `duration` s where the opponent stands. One per side; never stacks with other slows.
   */
  // Beta 2.9: the rival left a 1.8 m net in 1.4 s on average — a wider, longer, heavier field (it still never roots)
  gravity_net: { flight: 0.3, lead: 0.4, radius: 2.15, duration: 4.2, slow: 0.5, bossSlow: 0.78 },
  /**
   * PRESSURE MINE: thrown in an arc (`flight` s) to where the opponent is heading but never
   * closer than `minGap` m to them; arms after `arm` s, then waits `life` s. Fires once
   * when the opponent steps within `trigger` m. At most `max` per side.
   */
  // Beta 2.9: 28% of plays ever fired — thrown nearer the rival's way, armed sooner, a wider trigger, a harder blast
  // (40% of plays, 44% of mines; a wider trigger or longer lead measured no better: the rest are mines the rival sees and
  // walks around — the counterplay this trap card keeps)
  pressure_mine: { flight: 0.45, lead: 1.0, minGap: 1.3, arm: 0.5, life: 9, trigger: 1.3, damage: 450, shove: 7, max: 2 },
  /**
   * STAGE BARRIER: a 2×`halfLen` m screen across the line to the opponent. Stops projectiles
   * of BOTH sides until `hp` damage or `duration` s. CHARGED SHOT goes through, DIRECTOR'S CUT
   * ignores it. Projectiles only: nobody bumps into it, so nobody can get stuck on it.
   * Alpha 1.6.1 placement: between the fighters at `share` of the distance (`minAhead`..`ahead`
   * m from the owner), never closer than `clear` m to either body. Too close for a screen in
   * between: it rises `behind` m behind the owner as cover to step back to (never inside or
   * behind the opponent, nobody is moved).
   */
  // Beta 2.9: a little wider and tougher (it stopped 8 rival shots a screen; a POWER SHOT + a volley broke it too often)
  stage_barrier: { ahead: 1.6, minAhead: 0.8, share: 0.45, clear: 0.8, behind: 1.1, halfLen: 1.5, duration: 5.5, hp: 1300, thickness: 0.15 },
  /**
   * CABLE SNARE: a fast cable shot. On a hit the opponent stays within `tether` m of the
   * spot for `duration` s (still moves inside, shoots and plays cards). DASH, FALSE START,
   * BACKTRACK or a knockback snap it. Then `immunity` s before it can catch again.
   */
  // Beta 2.9: a faster, slightly thicker cable that bites harder; the tether holds a bit longer and tighter
  cable_snare: { speed: 27, radius: 0.34, range: 9, damage: 90, duration: 2.8, tether: 1.45, bossDuration: 1.4, bossTether: 2.2, immunity: 1.5 },
  /**
   * HOLO DECOY: a glitching hologram `offset` m to the side. The opponent's regular fire
   * goes at it; after the first hit it keeps drawing fire for `soak` s (Alpha 1.6.1: about a
   * second instead of one volley), then pops. Charged attacks, shocks and traps are aimed at
   * the real fighter.
   */
  holo_decoy: { offset: 1.8, duration: 3, soak: 1.0 },
  /**
   * FRAME CATCH — a parry: an energy frame `ahead` m in front for `duration` s. The first enemy
   * projectile that crosses it is destroyed and the frame stays open `window` s more for the
   * rest of that volley (pellets, bursts; at most `maxCatch` shots), then closes. A parried
   * POWER / BANK SHOT gives `refund` energy back (once per card). The parry counts as an evade
   * for the fighter's passive (MOMENTUM, RIPOSTE), once per card. CHARGED SHOT, DIRECTOR'S CUT,
   * KNOCKOUT, traps and shocks are not projectiles it can catch. Remembers the catch `memory` s.
   */
  frame_catch: { duration: 1.5, ahead: 0.9, halfWidth: 0.95, window: 0.35, maxCatch: 6, refund: 1, memory: 3 },
  /**
   * Holds are never endless: GRAVITY NET slows and CABLE SNARE tethers add up; after `holdMax` s
   * of them in a row the fighter breaks free and ignores both for `immune` s. Free time cools the
   * count down (`cool` per second). A pure control deck cannot keep a rival slowed for good.
   */
  hold: { holdMax: 3.2, immune: 4, cool: 0.6 },
  /** BACKTRACK: back to where the fighter stood `lookback` s ago, in `duration` s (no invulnerability). */
  backtrack: { lookback: 1.4, duration: 0.3, sample: 0.1, keep: 2 },
  /**
   * HIGH STAKES: `hpCost` of max HP for `energy` energy. Not below `minHp` HP after the
   * cost; `cooldown` s between uses and `uses` per fight (each Survival wave is a fight,
   * but the HP it costs stays spent).
   */
  high_stakes: { hpCost: 0.02, energy: 4, minHp: 0.3, cooldown: 15, uses: 3 },
  /**
   * Alpha 1.6.1 — SECOND TAKE (replaces SIDE CAM): the fighter's last card attack of the
   * last `window` s (POWER SHOT, BANK SHOT, REBOUND DISC, SPLIT SHOT) is played again as an
   * energy echo from the spot where it was first played: a ghost raises the weapon (`aim` s,
   * tracking), freezes its line (`lock` s of warning) and fires. The echo deals `mult` of the
   * card's base damage, at most `cap` in total, with no combo bonus, no SPOTLIGHT TAG, no
   * TRICK SHOT refund; an echo is never recorded, so it cannot be repeated. One per attack.
   */
  second_take: { window: 8, aim: 0.35, lock: 0.25, retract: 0.45, mult: 0.5, cap: 300, lead: 0.6 },
  /**
   * FREEZE FRAME (Alpha 1.6.1): a time-distortion ring `radius` m around the fighter that MOVES
   * with them for `duration` s. Only the opponent's regular projectiles heading in (towards
   * the fighter) crawl at `speed` of their speed; the fighter's own shots are untouched. Heavy
   * card shots (POWER / CHARGED / BANK SHOT) and the champion's shots keep their speed. A slowed
   * shot is easier to read: it is sidestepped `dodgeMult`× as often. Nothing is absorbed.
   */
  freeze_frame: { radius: 2.3, duration: 4, speed: 0.3, dodgeMult: 2 },

  // ------------------------------------------------- Alpha 1.7 — BLOOD MOON PREMIERE
  /**
   * LUCIEN's BAT BITE: a short predatory coil (`windup`; a rival's would be the longer `telegraph`),
   * then a lunge inside a swarm of bats straight at the opponent — `rushSpeed` m/s, at most
   * `rushDistance` m, bending a little toward a moving target (`turn` rad/s), so a sideways DASH
   * still slips it. Contact within `hitRange`: the bite deals `damage` and opens a BLEED of `bleed`
   * HP/s for `bleedTime` s in `tick`-second ticks. A new bite refreshes the bleed — it never
   * stacks. DASH i-frames, FALSE START and a raised SHIELD stop the bite (and so the bleed); a
   * SHIELD raised later soaks the ticks; a STAGE BARRIER in the way stops the lunge. A miss leaves
   * Lucien open (`missRecover`); after a bite he springs back out of reach. No healing, no
   * invulnerability. The champion bleeds for half as long (BossDef.poise.bleedMult).
   */
  bat_bite: {
    windup: 0.3,
    telegraph: 0.8,
    lockAt: 0.6,
    rushSpeed: 15,
    rushDistance: 5.2,
    turn: 2.2,
    hitRange: 1.3,
    damage: 220,
    bleed: 90,
    bleedTime: 3,
    tick: 0.5,
    knockback: 1.2,
    /** After a bite he springs back `leapDistance` m in `leap` s (no attacks meanwhile). */
    leap: 0.3,
    leapDistance: 1.6,
    missRecover: 0.55,
    /** Damage the swarm deals to a STAGE BARRIER it splashes against. */
    barrierDamage: 260,
  },
  /**
   * Alpha 1.9.7 — CRAX's TWELFTH STRIKE. The key turns and a clock starts: each of his REGULAR shots that lands (a shield,
   * a DASH, a FALSE START or a HOLO DECOY stops the count) moves the hand `marksPerHit` of 12. At twelve the NEXT regular
   * shot that lands strikes the hour: +`damage` and a short push. No homing, no sure hit, no stun: a shield (PERFECT BLOCK)
   * or a DASH answers it. The clock stops `window` s after the key turned and `ready` s after it reached twelve.
   */
  twelfth_strike: { window: 9, marksPerHit: 2, ready: 4.5, damage: 320, knockback: 2.4 },
  /**
   * Alpha 1.9.8 — ACE's MAIN EVENT (PERFECT TAKE): a duel shot from GOLDEN ACE. The player's wind-up (`windup`; a rival's
   * is the longer `telegraph`) carries the stance, the cuff and the golden spotlight — readable, interruptible, like every
   * heavy card shot. One fast, precise round: `damage`, a light push. A HIT (not a shield, a DASH, a FALSE START, a decoy
   * or a cover) gives `energyRefund` back once — a miss gives nothing; a SECOND TAKE never replays it. Sized against POWER
   * SHOT (600 for 4): less damage and no knockdown, the refund pays for precision (net ~2,5 energy for a hit).
   */
  main_event: { windup: 0.62, telegraph: 1.0, lockAt: 0.6, damage: 470, speed: 34, radius: 0.27, range: 11.5, knockback: 1.4, energyRefund: 1.5 },
  /**
   * Beta 2.8 — FLINT's BROADSIDE: a short stance (the player's `windup`; a rival's and a LIVE fighter's the longer
   * `telegraph`), then a BACKFLIP `flipDistance` m away from the target in `flipTime` s (the barrier and cover stop it like a
   * DASH; no i-frames). On landing one MUSKET round (`musket`: a heavy card shot, aimed like every card shot, no lead) —
   * then a deck CANNON appears `cannonSide` m beside him, tracks the target `aim` s (at most `turn` rad/s) and fires one
   * CANNONBALL (`cannon`: stronger, faster, wider, led `cannon.lead` of its flight — more accurate, never sure: a DASH, a
   * SHIELD, a FALSE START, cover or a STAGE BARRIER answer it). The cannon is not an object of the fight: no body, no
   * cover, it blocks nothing and vanishes (`linger` s after the shot, the view only). A stun, a knock-out or the end of
   * the fight before the shot calls the cannon off. Sized by scripts/card-balance.ts (docs/BETA_2_8_DEVELOPMENT_REPORT.md).
   */
  broadside: {
    windup: 0.34,
    telegraph: 0.8,
    lockAt: 0.6,
    flipDistance: 1.5,
    flipTime: 0.46,
    musket: { damage: 210, speed: 27, radius: 0.25, range: 10.5, knockback: 0.6 },
    cannonSide: 0.9,
    aim: 0.5,
    turn: 3.2,
    cannon: { damage: 380, speed: 31, radius: 0.34, range: 12, knockback: 2.0, lead: 0.6 },
    linger: 0.35,
  },

  // ------------------------------------------------- Alpha 1.9.8 — three universal cards
  // Sized against the same economy (0,8 energy/s, POWER SHOT 600 for 4) and against what they would replace: none of
  // them deals damage, none stuns, none stacks with itself (checked with `npm run cards` and `npm run cardsim`).
  /**
   * SHOWTIME — «on cue». For `window` s the NEXT card the fighter plays (any card but SHOWTIME) comes out on cue: its
   * wind-up (a rival's telegraph) takes ×`windupMult` — once. Meanwhile `duration` s of tempo: ×`speed` movement and
   * ×`fireRate` trigger. No energy and no card cost is touched; a second SHOWTIME only renews the cue (nothing stacks).
   */
  showtime: { window: 4, windupMult: 0.6, duration: 3, speed: 1.1, fireRate: 1.15 },
  /**
   * MAGNET PULL — a magnetic pulse at an opponent within `range` m slides them towards the fighter (`force` m/s,
   * decaying like PULSE PUSH — about force / decay m), never closer than `stopAt` m between them. It is the PULSE PUSH
   * slide: the barrier, the cover and the arena wall stop it; a DASH in the air dodges it; a raised SHIELD keeps
   * ×`shieldMult` of it; heavy fighters and the champion slide less. No damage, no stun, one pulse — nothing holds.
   */
  // Beta 2.9: a longer reach and a stronger pull (~2 m instead of ~1.6)
  magnet_pull: { range: 7, force: 10, stopAt: 2.2, shieldMult: 0.5 },
  /**
   * SAFE CUT — «the editor's cut» for `duration` s: lighter hits lose `lightCut`; the FIRST dangerous one (a heavy hit or
   * `threshold`+ damage) is cut to ×`heavyMult`, its push and stun ×`pushMult` — and SAFE CUT ends. Never a dodge (the hit
   * lands, smaller); ticking damage is not cut; a raised SHIELD absorbs first (SAFE CUT never replaces it).
   */
  safe_cut: { duration: 2, lightCut: 0.2, threshold: 250, heavyMult: 0.45, pushMult: 0.5 },
};

export const COMBO_TUNING = {
  counterStrikeMult: 1.5,
  electroBlastMult: 1.5,
  electroBlastStun: 0.9,
  ironRushDamage: 450,
  ironRushRadius: 3.4,
  ironRushKnockback: 5,
  ironRushDurationMult: 1.5,
  phantomDecoyTime: 2.8,
  superstarMult: 1.4,
  // Alpha 1.6 — tactical combos (only JACKPOT multiplies damage, and never on top of another bonus)
  /** SPOTLIGHT: the follow-up leads the marked target fully (no aim error); it can still be dodged. */
  spotlightLead: 1,
  /** TIGHT SPREAD: the fan narrows (radians), so two or three bolts can land. */
  tightFan: 0.26,
  /** BOOMERANG: the disc turns `boomerangPast` m behind the held target instead of at full reach. */
  boomerangPast: 1.0,
  /** SET PIECE: the prop drops right on the held target with a wider circle. */
  setPieceRadius: 1.5,
  /** GRAVITY TRAP: the mine lands inside the net, closer to the target, and arms faster. */
  trapGap: 1.1,
  trapArm: 0.4,
  /** MINE DRIVE: the push bends up to this angle towards your mine and is a little stronger. */
  mineDriveAngle: 0.6,
  mineDriveForce: 1.15,
  /** WALL PUSH: the wave leaves from the barrier (reaches further) and is stronger. */
  wallPushForce: 1.25,
  /** CAMERA LOCK (Alpha 1.6.1: NET / SNARE → SECOND TAKE): the echo leads the held target fully. */
  cameraLockLead: 1,
  /** CATCH & RELEASE: the caught shot is fired back after the DASH (share of its damage, capped). */
  releaseShare: 0.5,
  releaseCap: 220,
  releaseSpeed: 26,
  /** SAFE BET: HIGH STAKES costs this share of its HP price. */
  safeBetCost: 0.5,
  /** ALL IN: OVERDRIVE lasts this much longer. */
  allInTime: 1.5,
  /** INSURANCE: the shield absorbs this much more. */
  insuranceAbsorb: 300,
  /** JACKPOT (HIGH STAKES → SHIELD → POWER SHOT): damage multiplier. */
  jackpotMult: 1.3,
  /** DOUBLE TAKE: the afterimage left at the end of the DASH lasts this long. */
  doubleTakeTime: 1.6,
  /** TIME SLIP: DASH distance multiplier; Alpha 1.6.1: the slow-motion ring also lasts longer. */
  timeSlipDist: 1.3,
  timeSlipExtend: 1.5,
  /** Alpha 1.9.8 — STANDING OVATION (SHOWTIME → MAIN EVENT / POWER SHOT): the shot on cue hits harder. */
  ovationMult: 1.25,
  /** Alpha 1.9.8 — CLOSE-UP (MAGNET PULL → MAIN EVENT / POWER SHOT): the shot leads the pulled target and hits harder. */
  closeUpLead: 0.9,
  closeUpMult: 1.15,
  /** Alpha 1.9.8 — STAR PULL (SHOWTIME → MAGNET PULL): the pulse reaches further (m) and pulls harder. */
  starPullRange: 1.5,
  starPullForce: 1.25,
  /** Alpha 1.9.8 — CLEAN EXIT (SAFE CUT → DASH): a longer dash out of trouble. */
  cleanExitDist: 1.3,
  /** Alpha 1.9.9 — POINT BLANK (MAGNET PULL → SPLIT SHOT): the fan narrows on the pulled target (radians). */
  pointBlankFan: 0.26,
  /** Alpha 1.9.9 — FADE OUT (SMOKE → SAFE CUT): in your own smoke the cut lasts this many times longer. */
  fadeOutTime: 1.5,
  /** Alpha 1.9.9 — ENCORE (SHOWTIME → DASH): energy back for the dash on cue (the cue itself waits for the shot). */
  encoreEnergy: 1,
  /** Alpha 1.9.9 — COUNTER CUT (SAFE CUT took a dangerous hit → a heavy card attack): the answer hits harder. */
  counterCutMult: 1.2,
};

/**
 * Alpha 1.9.9 — COMBO FRESHNESS (the owner's anti-spam rule). The same combo landed again and again loses its BONUS step
 * by step — never the cards' own damage, energy or effects:
 *   * `power[n]` — the share of the combo's bonus when it has already landed `n` times in a row: the 1st and the 2nd at
 *     full strength, then 80 % → 60 % → 40 % (the floor: the combo still triggers, a stale one just adds less).
 *     Chosen with `npm run combos` and the deliberate bot's fights: 70 / 45 / 25 cost a combo-spamming Champion about
 *     7 points of wins on average (Lucien 50 → 33 %), 80 / 60 / 40 about 4 — the spam loses its edge, a good combo
 *     played at the right moment stays good;
 *   * it heals — one step per `healTime` s without that combo, one step for every OTHER combo that lands (`varietyHeal`)
 *     and one step per `playsPerStep` other cards played in between: a loop of the same pair played back to back goes
 *     stale, the same pair between other moves, another combo or a pause recovers (the owner's «смена тактики и
 *     нормальное разнообразие действий»);
 *   * the show: a combo's rating ×power, and from `dullAt` repeats on the audience sighs (`dullRating`, «ОДНООБРАЗНО»).
 * The same rule for the player, every AI, the boss and PRIME LEAGUE (the server replays it: part of SIM_VERSION).
 */
export const COMBO_FRESH = {
  power: [1, 1, 0.8, 0.6, 0.4] as readonly number[],
  healTime: 30,
  varietyHeal: 1,
  /** …and every this many other cards played (no part of that combo, no combo themselves) heal one step too */
  playsPerStep: 2,
  dullAt: 3,
  dullRating: -1.5,
};

export const PASSIVE_TUNING = {
  momentum: { duration: 2.2, speed: 1.35, fireRate: 1.25, cooldown: 3.5 },
  iron_skin: { threshold: 330, duration: 3.0, reduction: 0.4, cooldown: 7 },
  overclock: { energy: 1.0, duration: 3.0, regenMult: 1.3 },
  /** Vega: every Nth auto shot is a marksman shot. */
  deadeye: { every: 4, mult: 1.75 },
  /** Alpha 1.5 — Kai: shots fired while moving sideways (relative to the aim) hit harder. */
  crossfire: { lateral: 0.55, mult: 1.15 },
  /** Alpha 1.5 — Rina: after any successful evade her next volley hits harder (once per cooldown). */
  riposte: { mult: 1.5, cooldown: 3 },
  /**
   * Alpha 1.9.7 — MAINSPRING (CRAX): once a fight, the first time his health drops under `threshold`, the spring rewinds —
   * +`energy` card energy and `duration` s of a faster trigger (×`fireRate`).
   */
  mainspring: { threshold: 0.5, energy: 1, duration: 3, fireRate: 1.2 },
  /**
   * Alpha 1.9.8 — STAR TURN (ACE): `every` regular GOLDEN ACE shots in a row that land light the next one — it deals
   * ×`mult`. A shot that misses, is dodged or is blocked by a shield breaks the run (precision, not volume).
   */
  star_turn: { every: 3, mult: 1.6 },
  /**
   * Beta 2.8 — PRIMED POWDER (FLINT): a regular musket shot fired after at least `rest` s without one (a dash, a card, a
   * stun, out of range — or the first shot of the fight) carries a double charge of powder and deals ×`mult`.
   */
  primed_powder: { rest: 1.8, mult: 1.4 },
};

export const BROADCAST = {
  start: 30,
  /** Passive decay per second: a static fight bleeds viewers. */
  decay: 0.75,
  /** Extra decay when the producer sits idle on full energy. */
  idleDecay: 0.9,
  idleTime: 6,
  dmgToRating: 0.0022,
  heavyHit: 4,
  /** Heavy hits closer together than this are 'seen it' moments: half value. */
  heavyFatigue: 6,
  perfectDodge: 7,
  closeCall: 3,
  perfectBlock: 6,
  block: 0.8,
  interrupt: 8,
  smokeMiss: 1.5,
  decoyPop: 4,
  varietyNew: 2.5,
  comeback: 5,
  wallSlam: 5,
  shockHit: 2,
  /** Each ADRENALINE flurry hit is a small crowd-pleaser. */
  flurryHit: 0.5,
  whiffPunish: 4,
  /** Alpha 1.5: a BANK SHOT landing after its ricochet / a FALSE START reading an attack. */
  trickShot: 5,
  feintRead: 6,
  /** Alpha 1.9.8: ACE's MAIN EVENT landed (PERFECT TAKE) — a little below a ricochet's TRICK SHOT (a straight shot is easier). */
  perfectTake: 4,
  /** Alpha 1.9.8: SAFE CUT took the edge off a dangerous hit (a read, like a block). */
  safeCut: 3,
  /** Alpha 1.6: the same tactical combo again within this many seconds is worth half the show rating. */
  comboRepeat: 15,
  /** Alpha 1.6: SPOTLIGHT TAG paid off / FRAME CATCH stopped a shot / a cable held / a push landed / HIGH STAKES. */
  spotlight: 4,
  frameCatch: 4,
  tether: 2,
  push: 1.5,
  stakes: 2.5,
  koWin: 10,
  finisherHeavy: 10,
  buzzerBeater: 8,
  dominant: 6,
  koLoss: -12,
  takenHeavy: -2,
  enemyCombo: -3,
  /** A shield that blocked nothing / smoke that caused no miss: the audience shrugs. */
  wasted: -2.5,
  /** Repeating the same card back-to-back earns nothing from variety. */
  thresholds: [
    { value: 50, text: 'THE CROWD GOES WILD!' },
    { value: 75, text: 'PRIME TIME MOMENT!' },
    { value: 90, text: 'LEGENDARY BROADCAST!' },
  ],
  finalWeights: { avg: 0.62, peak: 0.18, end: 0.2 },
  /** Viewer counter shown in HUD (cosmetic, derived from rating & fame). */
  baseViewers: 120000,
};

/** Producer pilot profile: how the player's own fighter moves and aims on its own. */
export const PILOT = {
  aimLead: 0.85,
  aimError: 0.05,
  dodgeSkill: 0.55,
};
