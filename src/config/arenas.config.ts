// Alpha 1.4 NEW STAGES: the TV studio sets a fight can be broadcast from.
// Pure data. The fighting area (floor size, barrier, spawns, camera, AI) is the same
// on every stage — a stage only changes how the studio looks, its lighting and which
// set pieces stand on the barrier and react to hits. Rendering: src/render/stages/,
// selection rules: src/meta/ArenaSelection.ts. Guide: docs/ARENAS.md.
// Alpha 1.7.5: the one exception is GRAVEYARD BROADCAST — its `covers` stand on the
// fighting floor itself (destructible tombstones, columns and pumpkins; see COVER_TUNING).
// (1.9.7: HOLIDAY BROADCAST; 1.9.8: NEON NEWSROOM; Beta 2.8: PIRATE BROADCAST — the same cover system, their own pieces.)
import { ARENA } from './balance';
import type { ThemeId } from './themes.config';

export type ArenaId = 'original' | 'casino' | 'backlot' | 'haunted' | 'graveyard' | 'holiday' | 'newsroom' | 'pirate';
/** What the player picked: a stage or a random available one. */
export type ArenaPref = ArenaId | 'random';

/** Set pieces on the barrier that react to hits (visual only: no damage, no rating). */
export type PropKind =
  | 'speaker'
  | 'chips'
  | 'neonSign'
  | 'roulette'
  | 'propWall'
  | 'spotlight'
  | 'crate'
  | 'clapper'
  | 'pumpkin'
  | 'gravestone'
  | 'lantern'
  | 'fogGate'
  // Alpha 1.9.7 — HOLIDAY BROADCAST
  | 'giftStack'
  | 'snowLamp'
  | 'clockSign'
  // Alpha 1.9.8 — NEON NEWSROOM
  | 'onAirSign'
  | 'newsCam'
  | 'monitor'
  | 'tallyLamp'
  // Beta 2.8 — PIRATE BROADCAST
  | 'helmWheel'
  | 'shipLantern'
  | 'deckCannon'
  | 'deckBarrel';

export interface ArenaPropDef {
  kind: PropKind;
  /** Position on (or just behind) the barrier: shots that hit the barrier nearby reach it. */
  x: number;
  z: number;
  /** Hits until it breaks. */
  hp: number;
  /** Seconds until it is rebuilt during the same fight (0 = stays broken until the next fight). */
  respawn: number;
  /** Reach around a barrier impact (default: 1.7 for heavy shots, 0.95 for normal ones). */
  radius?: number;
  /** Reactive set piece: never breaks, reacts to every nearby hit after `cooldown` seconds. */
  reactive?: boolean;
  cooldown?: number;
}

/** Alpha 1.7.5: destructible cover on the fighting floor (GRAVEYARD BROADCAST; 1.9.7: HOLIDAY BROADCAST). */
export type CoverKind =
  | 'tombstone'
  | 'column'
  | 'pumpkin'
  // Alpha 1.9.7 — HOLIDAY BROADCAST: a studio gift box, a snow cannon, a clockwork column and a low set console
  | 'gift'
  | 'snowgen'
  | 'clocktower'
  | 'console'
  // Alpha 1.9.8 — NEON NEWSROOM: an anchor desk, a mobile tech panel, an equipment rack, a studio camera pedestal
  | 'newsdesk'
  | 'techpanel'
  | 'rack'
  | 'pedestal'
  // Beta 2.8 — PIRATE BROADCAST: two lashed barrels, a stack of cargo crates, a ship's capstan, a treasure chest on a barrel
  | 'barrels'
  | 'crates'
  | 'capstan'
  | 'chest';

export interface ArenaCoverDef {
  kind: CoverKind;
  /** Centre on the fighting floor. */
  x: number;
  z: number;
  /** A tombstone's turn around Y (rad; 0 = the slab runs along X, its face toward ±Z). */
  yaw?: number;
}

/** Studio lighting of a stage (no extra lights: the renderer's lights are recoloured and dimmed/boosted). */
export interface ArenaLighting {
  hemiSky: number;
  hemiGround: number;
  key: number;
  fillA: number;
  fillB: number;
  rim: number;
  fog: number;
  intensity: { hemi: number; key: number; fill: number; rim: number };
}

export interface ArenaDef {
  id: ArenaId;
  /** Set name, e.g. LUXURY CASINO SET. */
  name: string;
  /** Show title of the set, e.g. HIGH ROLLER SHOWDOWN. */
  show: string;
  /** One-line description for the picker (Russian). */
  description: string;
  availability: { kind: 'permanent' } | { kind: 'seasonal'; themeId: ThemeId; event: string };
  /** Short broadcast caption shown before the fight. */
  caption: string;
  props: ArenaPropDef[];
  /**
   * Alpha 1.7.5: cover standing on the fighting floor — it blocks fighters and shots and
   * can be destroyed (absent = the set is presentation only, as every set before 1.7.5).
   */
  covers?: ArenaCoverDef[];
  lighting: ArenaLighting;
  /**
   * How strongly a seasonal or BOSS FIGHT theme recolours this stage's lights
   * (0 = the stage keeps its own light, 1 = the theme decides, as on the original studio).
   */
  themeTint: number;
  /** The stage already dresses itself for this season (seasonal decor then only adds ambience). */
  nativeSeason?: ThemeId;
  /** Picker card colours (CSS). */
  colors: { a: string; b: string; ink: string };
}

const N = ARENA.wallZ;
const W = ARENA.wallX;
// the middle of each rounded barrier corner (where many stray shots land)
const CX = W - ARENA.wallCorner + ARENA.wallCorner * Math.SQRT1_2;
const CZ = N - ARENA.wallCorner + ARENA.wallCorner * Math.SQRT1_2;

export const ARENAS: Record<ArenaId, ArenaDef> = {
  original: {
    id: 'original',
    name: 'ORIGINAL PRIME ARENA',
    show: 'PRIME TIME: SHOWDOWN',
    description: 'Родной павильон шоу: неоновая арена, трибуны со зрителями и LED-колонки на бортах.',
    availability: { kind: 'permanent' },
    caption: 'NEXT BROADCAST — ORIGINAL PRIME ARENA',
    // the LED speaker stacks of Alpha 1.0: rebuilt 10 s after they break
    props: ARENA.props.map((p) => ({ kind: 'speaker' as const, x: p.x, z: p.z, hp: 1, respawn: ARENA.propRespawn })),
    lighting: {
      hemiSky: 0x9fb6ff,
      hemiGround: 0x3a1f4a,
      key: 0xfff2e0,
      fillA: 0x22d8ff,
      fillB: 0xff6a2a,
      rim: 0x6fe8ff,
      fog: 0x070816,
      intensity: { hemi: 1.35, key: 2.4, fill: 0.85, rim: 1.5 },
    },
    themeTint: 1,
    colors: { a: '#22f0e0', b: '#ff7a1a', ink: '#0a0f28' },
  },

  casino: {
    id: 'casino',
    name: 'LUXURY CASINO SET',
    show: 'HIGH ROLLER SHOWDOWN',
    description: 'Элитный VIP-выпуск: павильон-казино с бархатом, золотом, рулетками и гигантскими фишками.',
    availability: { kind: 'permanent' },
    caption: 'NEXT BROADCAST — LUXURY CASINO SET',
    props: [
      { kind: 'neonSign', x: 0, z: -N - 0.15, hp: 3, respawn: 0, radius: 1.75 },
      { kind: 'chips', x: -2.9, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'chips', x: 2.9, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'chips', x: -CX - 0.1, z: -CZ - 0.1, hp: 1, respawn: 0 },
      { kind: 'chips', x: CX + 0.1, z: -CZ - 0.1, hp: 1, respawn: 0 },
      { kind: 'chips', x: -W - 0.15, z: -2.6, hp: 1, respawn: 0 },
      { kind: 'chips', x: W + 0.15, z: -2.6, hp: 1, respawn: 0 },
      { kind: 'chips', x: -W - 0.15, z: 1.6, hp: 1, respawn: 0 },
      { kind: 'chips', x: W + 0.15, z: 1.6, hp: 1, respawn: 0 },
      { kind: 'roulette', x: -CX - 1.5, z: -CZ - 1.5, hp: 1, respawn: 0, radius: 2.5, reactive: true, cooldown: 0.5 },
      { kind: 'roulette', x: CX + 1.5, z: -CZ - 1.5, hp: 1, respawn: 0, radius: 2.5, reactive: true, cooldown: 0.5 },
    ],
    lighting: {
      hemiSky: 0xffd9b0,
      hemiGround: 0x3a1012,
      key: 0xfff0d6,
      fillA: 0xffb347,
      fillB: 0xd0203a,
      rim: 0xffd27a,
      fog: 0x0d0507,
      intensity: { hemi: 1.25, key: 2.45, fill: 0.85, rim: 1.5 },
    },
    themeTint: 0.45,
    colors: { a: '#ffd76a', b: '#c8102e', ink: '#1a0508' },
  },

  backlot: {
    id: 'backlot',
    name: 'PRIME MOVIE BACKLOT',
    show: 'ACTION TAKE ONE',
    description: 'Съёмочный павильон боевика: улица из фанеры, камеры, краны и прожекторы прямо в кадре.',
    availability: { kind: 'permanent' },
    caption: 'NEXT BROADCAST — PRIME MOVIE BACKLOT',
    props: [
      { kind: 'clapper', x: 0, z: -N - 0.2, hp: 1, respawn: 0, radius: 1.1 },
      { kind: 'propWall', x: -2.6, z: -N - 0.2, hp: 1, respawn: 0, radius: 1.15 },
      { kind: 'propWall', x: 2.6, z: -N - 0.2, hp: 1, respawn: 0, radius: 1.15 },
      { kind: 'spotlight', x: -CX - 0.15, z: -CZ - 0.15, hp: 3, respawn: 0, radius: 1.3, reactive: true, cooldown: 0.45 },
      { kind: 'spotlight', x: CX + 0.15, z: -CZ - 0.15, hp: 3, respawn: 0, radius: 1.3, reactive: true, cooldown: 0.45 },
      { kind: 'propWall', x: -W - 0.2, z: -3, hp: 1, respawn: 0, radius: 1.15 },
      { kind: 'propWall', x: W + 0.2, z: -3, hp: 1, respawn: 0, radius: 1.15 },
      { kind: 'crate', x: -W - 0.2, z: 0.9, hp: 1, respawn: 0 },
      { kind: 'crate', x: W + 0.2, z: 0.9, hp: 1, respawn: 0 },
      { kind: 'crate', x: -W - 0.2, z: 4.1, hp: 1, respawn: 0 },
      { kind: 'crate', x: W + 0.2, z: 4.1, hp: 1, respawn: 0 },
    ],
    lighting: {
      hemiSky: 0x9fb8ff,
      hemiGround: 0x2a1a10,
      key: 0xffd2a0,
      fillA: 0x4a7aff,
      fillB: 0xff8a2a,
      rim: 0x8fd0ff,
      fog: 0x070a14,
      intensity: { hemi: 1.2, key: 2.6, fill: 0.95, rim: 1.4 },
    },
    themeTint: 0.45,
    colors: { a: '#ff9a3a', b: '#3a6aff', ink: '#0a1020' },
  },

  haunted: {
    id: 'haunted',
    name: 'HAUNTED PRIME SET',
    show: 'MIDNIGHT BROADCAST',
    description: 'Мистический павильон Halloween Premiere: бутафорский особняк, сценическая луна, тыквы и туман.',
    availability: { kind: 'seasonal', themeId: 'halloween', event: 'Halloween Premiere' },
    caption: 'NEXT BROADCAST — HAUNTED PRIME SET',
    props: [
      { kind: 'fogGate', x: 0, z: -N - 0.3, hp: 1, respawn: 0, radius: 1.7, reactive: true, cooldown: 2.2 },
      { kind: 'pumpkin', x: -2.4, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'pumpkin', x: 2.4, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'gravestone', x: -CX - 0.15, z: -CZ - 0.15, hp: 2, respawn: 0, radius: 1.1 },
      { kind: 'gravestone', x: CX + 0.15, z: -CZ - 0.15, hp: 2, respawn: 0, radius: 1.1 },
      { kind: 'lantern', x: -W - 0.15, z: -3.4, hp: 1, respawn: 0 },
      { kind: 'lantern', x: W + 0.15, z: -3.4, hp: 1, respawn: 0 },
      { kind: 'pumpkin', x: -W - 0.15, z: -0.6, hp: 1, respawn: 0 },
      { kind: 'pumpkin', x: W + 0.15, z: -0.6, hp: 1, respawn: 0 },
      { kind: 'gravestone', x: -W - 0.2, z: 2.6, hp: 2, respawn: 0, radius: 1.05 },
      { kind: 'gravestone', x: W + 0.2, z: 2.6, hp: 2, respawn: 0, radius: 1.05 },
    ],
    lighting: {
      hemiSky: 0xb8a0ff,
      hemiGround: 0x1a0a24,
      key: 0xe8dcff,
      fillA: 0x8a3dff,
      fillB: 0xff7a1a,
      rim: 0xa6c8ff,
      fog: 0x0a0614,
      intensity: { hemi: 1.2, key: 2.1, fill: 0.95, rim: 1.6 },
    },
    themeTint: 0.35,
    nativeSeason: 'halloween',
    colors: { a: '#b45cff', b: '#ff8a1f', ink: '#0e0618' },
  },

  // Alpha 1.7.5 — the second Halloween set, the first one with cover on the fighting floor.
  // Alpha 1.8.9.5: a PERMANENT set (every day, every mode, RANDOM included). Only the set is permanent: the
  // season's «+2 for a win here» stays in the Halloween event's own rules (events.config.ts earnings.arenaWin),
  // paid by EventManager only while that event really runs.
  graveyard: {
    id: 'graveyard',
    name: 'CURSED CEMETERY SET',
    show: 'GRAVEYARD BROADCAST',
    description: 'Бутафорское кладбище, рождённое на Halloween Premiere: надгробия, колонны и тыквы прямо на арене — укрытия, которые можно разбить.',
    availability: { kind: 'permanent' },
    caption: 'NEXT BROADCAST — CURSED CEMETERY SET',
    props: [
      { kind: 'fogGate', x: 0, z: -N - 0.3, hp: 1, respawn: 0, radius: 1.6, reactive: true, cooldown: 2.2 },
      { kind: 'pumpkin', x: -2.5, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'pumpkin', x: 2.5, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'lantern', x: -CX - 0.15, z: -CZ - 0.15, hp: 1, respawn: 0, radius: 1.05 },
      { kind: 'lantern', x: CX + 0.15, z: -CZ - 0.15, hp: 1, respawn: 0, radius: 1.05 },
      { kind: 'lantern', x: -W - 0.15, z: -2.2, hp: 1, respawn: 0 },
      { kind: 'lantern', x: W + 0.15, z: -2.2, hp: 1, respawn: 0 },
      { kind: 'pumpkin', x: -W - 0.15, z: 1.9, hp: 1, respawn: 0 },
      { kind: 'pumpkin', x: W + 0.15, z: 1.9, hp: 1, respawn: 0 },
    ],
    // point-symmetric (each piece has its twin at (−x, −z)): both corners see the same floor
    covers: [
      { kind: 'pumpkin', x: 0, z: 0 },
      { kind: 'column', x: -2.75, z: -2.3 },
      { kind: 'column', x: 2.75, z: 2.3 },
      { kind: 'tombstone', x: 2.1, z: -3.15, yaw: 0.25 },
      { kind: 'tombstone', x: -2.1, z: 3.15, yaw: 0.25 },
      { kind: 'pumpkin', x: -3.15, z: 0.5 },
      { kind: 'pumpkin', x: 3.15, z: -0.5 },
    ],
    lighting: {
      hemiSky: 0xa8b4ff,
      hemiGround: 0x0a1a1c,
      key: 0xdce8ff,
      fillA: 0x2affd0,
      fillB: 0xff7a1a,
      rim: 0xb070ff,
      fog: 0x050c10,
      intensity: { hemi: 1.15, key: 2.15, fill: 0.95, rim: 1.6 },
    },
    themeTint: 0.3,
    nativeSeason: 'halloween',
    colors: { a: '#3affd0', b: '#ff8a1f', ink: '#06100f' },
  },

  // Alpha 1.9.7 — WINTER SHOWDOWN: the New Year set, open only while the winter theme of the event is on (like the
  // HAUNTED set at Halloween). Destructible cover by the GRAVEYARD system (src/combat/Covers.ts), its own pieces:
  // gift boxes by the centre lane, snow cannons on the flanks, clockwork columns and low set consoles near the corners.
  holiday: {
    id: 'holiday',
    name: 'NEW YEAR STUDIO SET',
    show: 'HOLIDAY BROADCAST',
    description: 'Праздничный эфир WINTER SHOWDOWN: студия перед полуночью — ёлки, гирлянды, часы и подарки прямо на арене. Укрытия можно разбить.',
    availability: { kind: 'seasonal', themeId: 'winter', event: 'Winter Showdown' },
    caption: 'NEXT BROADCAST — NEW YEAR STUDIO SET',
    props: [
      { kind: 'clockSign', x: 0, z: -N - 0.3, hp: 1, respawn: 0, radius: 1.6, reactive: true, cooldown: 2.2 },
      { kind: 'giftStack', x: -2.5, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'giftStack', x: 2.5, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'snowLamp', x: -CX - 0.15, z: -CZ - 0.15, hp: 1, respawn: 0, radius: 1.05 },
      { kind: 'snowLamp', x: CX + 0.15, z: -CZ - 0.15, hp: 1, respawn: 0, radius: 1.05 },
      { kind: 'snowLamp', x: -W - 0.15, z: -2.2, hp: 1, respawn: 0 },
      { kind: 'snowLamp', x: W + 0.15, z: -2.2, hp: 1, respawn: 0 },
      { kind: 'giftStack', x: -W - 0.15, z: 1.9, hp: 1, respawn: 0 },
      { kind: 'giftStack', x: W + 0.15, z: 1.9, hp: 1, respawn: 0 },
    ],
    // point-symmetric (each piece has its twin at (−x, −z)); the centre lane stays open (|x| < 1.24 m); every passage
    // between two pieces leaves ≥ 0.4 m beside a fighter, and the snow cannons and columns stand against the side walls
    // (that side closed, as the cemetery's pumpkins — never a squeeze a fighter could get stuck in)
    covers: [
      { kind: 'gift', x: 1.7, z: 0.35 },
      { kind: 'gift', x: -1.7, z: -0.35 },
      { kind: 'clocktower', x: -3.3, z: -2.55 },
      { kind: 'clocktower', x: 3.3, z: 2.55 },
      { kind: 'console', x: 2.05, z: -3.55, yaw: 0.22 },
      { kind: 'console', x: -2.05, z: 3.55, yaw: 0.22 },
      { kind: 'snowgen', x: -3.55, z: 1.15 },
      { kind: 'snowgen', x: 3.55, z: -1.15 },
    ],
    lighting: {
      hemiSky: 0xb8d4ff,
      hemiGround: 0x120a2a,
      key: 0xf0f4ff,
      fillA: 0x6ad8ff,
      fillB: 0xffc35a,
      rim: 0xff5a7a,
      fog: 0x070a1c,
      intensity: { hemi: 1.15, key: 2.15, fill: 0.95, rim: 1.55 },
    },
    themeTint: 0.25,
    nativeSeason: 'winter',
    colors: { a: '#7fe3ff', b: '#ffcc4d', ink: '#0a0e24' },
  },

  // Alpha 1.9.8 — CONTENT EXPANSION: a PERMANENT set, every day, every mode, RANDOM and PRIME LEAGUE included. A big
  // retro-futuristic TV newsroom: the LED video wall with the live picture, BREAKING NEWS and the ticker, the anchor desk,
  // studio cameras and signal panels — blue, cyan and violet with small red and warm accents. Destructible cover by the
  // GRAVEYARD system (src/combat/Covers.ts), its own pieces: two anchor-desk segments beside the centre lane, mobile tech
  // panels in front of the spawns, equipment racks against the side walls and camera pedestals near the corners.
  newsroom: {
    id: 'newsroom',
    name: 'NEON NEWSROOM',
    show: 'BREAKING SHOWDOWN',
    description: 'Неоновая студия новостей PRIME TIME: LED-стена с прямым эфиром, бегущая строка, стол ведущих и камеры. Укрытия — столы, технические панели, стойки и камеры — можно разбить.',
    availability: { kind: 'permanent' },
    caption: 'NEXT BROADCAST — NEON NEWSROOM',
    props: [
      { kind: 'onAirSign', x: 0, z: -N - 0.3, hp: 1, respawn: 0, radius: 1.6, reactive: true, cooldown: 2.2 },
      { kind: 'monitor', x: -2.6, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'monitor', x: 2.6, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'newsCam', x: -CX - 0.15, z: -CZ - 0.15, hp: 3, respawn: 0, radius: 1.3, reactive: true, cooldown: 0.45 },
      { kind: 'newsCam', x: CX + 0.15, z: -CZ - 0.15, hp: 3, respawn: 0, radius: 1.3, reactive: true, cooldown: 0.45 },
      { kind: 'monitor', x: -W - 0.15, z: -2.2, hp: 1, respawn: 0 },
      { kind: 'monitor', x: W + 0.15, z: -2.2, hp: 1, respawn: 0 },
      { kind: 'tallyLamp', x: -W - 0.15, z: 1.9, hp: 1, respawn: 0 },
      { kind: 'tallyLamp', x: W + 0.15, z: 1.9, hp: 1, respawn: 0 },
    ],
    // point-symmetric (each piece has its twin at (−x, −z)); the centre lane stays open; every passage between two pieces
    // leaves ≥ 0.5 m beside a fighter; between a piece and the barrier a fighter always has ≥ 0.3 m to spare, so nobody
    // can be pinned between the cover and the barrier (the cover pushes out, the barrier pushes back)
    covers: [
      { kind: 'newsdesk', x: 2.2, z: 0.55, yaw: 0.35 },
      { kind: 'newsdesk', x: -2.2, z: -0.55, yaw: 0.35 },
      { kind: 'techpanel', x: 1.75, z: -3.2, yaw: -0.2 },
      { kind: 'techpanel', x: -1.75, z: 3.2, yaw: -0.2 },
      { kind: 'rack', x: -3.35, z: -2.6 },
      { kind: 'rack', x: 3.35, z: 2.6 },
      { kind: 'pedestal', x: 3.3, z: -5.0 },
      { kind: 'pedestal', x: -3.3, z: 5.0 },
    ],
    // blue first: cyan and violet fills, a cool key; the red stays an accent of the set itself (LIVE, BREAKING, tallies)
    lighting: {
      hemiSky: 0x8fb0ff,
      hemiGround: 0x101a48,
      key: 0xeef4ff,
      fillA: 0x22d8ff,
      fillB: 0x6a4dff,
      rim: 0x5ab8ff,
      fog: 0x040a1e,
      intensity: { hemi: 1.2, key: 2.3, fill: 0.85, rim: 1.3 },
    },
    themeTint: 0.35,
    colors: { a: '#3ae6ff', b: '#8a4dff', ink: '#060b22' },
  },

  // Beta 2.8 — PIRATE BROADCAST: a PERMANENT set (every day, every mode, RANDOM, PRIME LEAGUE and LIVE DUELS). Not a ship
  // at sea: PRIME TIME's biggest studio dressed as a pirate ship — the fighting floor is the main deck, the barrier its
  // bulwarks, the stern castle with the helm, masts, rigging and sails stand behind the far barrier, painted theatre waves
  // rock along the sides, and the studio around it all stays in sight (spotlight trusses, LED boards, the live screen in a
  // captain's frame, the audience). Destructible cover by the GRAVEYARD system (src/combat/Covers.ts) in NEON NEWSROOM's
  // proven places and sizes: two lashed barrels beside the centre lane, cargo crates in front of the spawns, ship's capstans
  // against the side walls and treasure chests on barrels near the corners. WINTER SHOWDOWN dresses it in the same scene
  // (garlands on the rigging, lanterns, small trees, gifts, snow) — the cover and the fight never change with the season.
  pirate: {
    id: 'pirate',
    name: 'PIRATE BROADCAST',
    show: 'HIGH SEAS SHOWDOWN',
    description: 'Пиратский эфир PRIME TIME: студия, превращённая в палубу корабля — мачты, паруса, штурвал, пушки и театральные волны вокруг. Укрытия — бочки, ящики, кабестаны и сундуки — можно разбить.',
    availability: { kind: 'permanent' },
    caption: 'NEXT BROADCAST — PIRATE BROADCAST',
    props: [
      { kind: 'helmWheel', x: 0, z: -N - 0.3, hp: 1, respawn: 0, radius: 1.6, reactive: true, cooldown: 2.2 },
      { kind: 'shipLantern', x: -2.6, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'shipLantern', x: 2.6, z: -N - 0.15, hp: 1, respawn: 0 },
      { kind: 'deckCannon', x: -CX - 0.15, z: -CZ - 0.15, hp: 3, respawn: 0, radius: 1.3, reactive: true, cooldown: 0.45 },
      { kind: 'deckCannon', x: CX + 0.15, z: -CZ - 0.15, hp: 3, respawn: 0, radius: 1.3, reactive: true, cooldown: 0.45 },
      { kind: 'shipLantern', x: -W - 0.15, z: -2.2, hp: 1, respawn: 0 },
      { kind: 'shipLantern', x: W + 0.15, z: -2.2, hp: 1, respawn: 0 },
      { kind: 'deckBarrel', x: -W - 0.15, z: 1.9, hp: 1, respawn: 0 },
      { kind: 'deckBarrel', x: W + 0.15, z: 1.9, hp: 1, respawn: 0 },
    ],
    // NEON NEWSROOM's places and body classes (proven passages: ≥ 0.5 m between pieces beside a fighter, ≥ 0.3 m between a
    // piece and the barrier): point-symmetric — each piece has its twin at (−x, −z); the centre lane stays open
    covers: [
      { kind: 'barrels', x: 2.2, z: 0.55, yaw: 0.35 },
      { kind: 'barrels', x: -2.2, z: -0.55, yaw: 0.35 },
      { kind: 'crates', x: 1.77, z: -3.2, yaw: -0.2 },
      { kind: 'crates', x: -1.77, z: 3.2, yaw: -0.2 },
      { kind: 'capstan', x: -3.35, z: -2.6 },
      { kind: 'capstan', x: 3.35, z: 2.6 },
      { kind: 'chest', x: 3.3, z: -5.0 },
      { kind: 'chest', x: -3.3, z: 5.0 },
    ],
    // warm lantern light first: an amber key, a golden fill and a sea-teal fill from the painted waves, a magenta rim of
    // the studio; a little fog of the stage smoke
    lighting: {
      hemiSky: 0xffe2c0,
      hemiGround: 0x1a1020,
      key: 0xfff4e6,
      fillA: 0xffbc66,
      fillB: 0x2ad0c8,
      rim: 0xff5a8a,
      fog: 0x0a0c18,
      intensity: { hemi: 1.15, key: 2.25, fill: 0.9, rim: 1.2 },
    },
    themeTint: 0.3,
    nativeSeason: 'winter',
    colors: { a: '#e8b04a', b: '#8a1f2e', ink: '#120a0c' },
  },
};

export const ARENA_ORDER: ArenaId[] = ['original', 'casino', 'backlot', 'haunted', 'graveyard', 'holiday', 'newsroom', 'pirate'];

export function isArenaId(v: unknown): v is ArenaId {
  return typeof v === 'string' && v in ARENAS;
}

export function arenaById(id: string | null | undefined): ArenaDef {
  return isArenaId(id) ? ARENAS[id] : ARENAS.original;
}
