import { FIGHTER_ORDER } from './fighters';
import type { CosmeticId } from './cosmetics.config';
import type { CardId, FighterId } from './types';

// Alpha 1.9.0 — PRIME LEAGUE. The one source of every league number: the game shows them, `npm run backend:rules`
// copies them to backend/pb_hooks/lib/league_rules.js (the server decides with exactly these), `npm run league:sim`
// models them. PROPOSED STARTING SETTINGS — they need the owner's product approval before PRODUCTION
// (docs/PRIME_LEAGUE_BALANCE.md shows the simulation behind each one).

/**
 * Who may fight in PRIME LEAGUE: exactly the roster of the character menu (FIGHTER_ORDER) — fighters a player signs in
 * the career, opens in an event or buys in PRIME SHOP. Career rivals (ДЕКС, ТАНК, ЗОИ, КРАШ — RIVALS), the champion
 * (BOSSES) and any NPC are other entities and never appear here. The server checks ownership on top of this list.
 */
export const LEAGUE_FIGHTERS: readonly FighterId[] = FIGHTER_ORDER;

/** Version of the participation rules a player accepts on joining (a new text = a new number = accept again). */
export const LEAGUE_RULES_VERSION = 1;

// ------------------------------------------------------------------ AI director tactics
export type TacticId = 'assault' | 'balance' | 'fortress' | 'counter' | 'combo' | 'adapt';
export type CardKind = 'attack' | 'control' | 'defense';

export interface TacticDef {
  id: TacticId;
  name: string;
  ru: string;
  en: string;
  descRu: string;
  descEn: string;
  /** Card choice only: a multiplier on the AI's own score of a card of each kind (1 = unchanged). */
  weights: Record<CardKind, number>;
  /** 0..1 how often the director opens one of its combos. */
  comboPlanning: number;
  /** Energy it prefers to keep after a card (it still plays strong cards below it). */
  energyReserve: number;
  /** Multiplier on how often it answers a VISIBLE threat with a card (a charge, a shot on its way). */
  react: number;
  comboHunter: boolean;
  /** PRIME ADAPT: priorities follow the stage of the fight (see adaptWeights). */
  adaptive?: boolean;
}

export const TACTICS: Record<TacticId, TacticDef> = {
  assault: {
    id: 'assault',
    name: 'PRIME ASSAULT',
    ru: 'Штурм эфира',
    en: 'Air Assault',
    descRu: 'Атакующие карты и давление. Меньше бережёт энергию и реже защищается.',
    descEn: 'Attack cards and pressure. Spends energy freely, defends less often.',
    weights: { attack: 1.35, control: 0.9, defense: 0.75 },
    comboPlanning: 0.35,
    energyReserve: 0,
    react: 0.85,
    comboHunter: false,
  },
  balance: {
    id: 'balance',
    name: 'PRIME BALANCE',
    ru: 'Идеальный эфир',
    en: 'Perfect Broadcast',
    descRu: 'Равновесие атаки, защиты и энергии. Хороший выбор для первой защиты.',
    descEn: 'Even attack, defence and energy. A good first defence.',
    weights: { attack: 1, control: 1, defense: 1 },
    comboPlanning: 0.5,
    energyReserve: 1,
    react: 1,
    comboHunter: false,
  },
  fortress: {
    id: 'fortress',
    name: 'PRIME FORTRESS',
    ru: 'Железная оборона',
    en: 'Iron Fortress',
    descRu: 'Щиты, уклонения и выживание. Держит запас энергии на ответ.',
    descEn: 'Shields, dodges and survival. Keeps energy in reserve to answer.',
    weights: { attack: 0.8, control: 1, defense: 1.45 },
    comboPlanning: 0.4,
    energyReserve: 3,
    react: 1.25,
    comboHunter: false,
  },
  counter: {
    id: 'counter',
    name: 'PRIME COUNTER',
    ru: 'Обратный удар',
    en: 'Counterstrike',
    descRu: 'Отвечает на видимые угрозы: прерывает заряды, уходит от выстрелов, ловит на ошибке.',
    descEn: 'Answers visible threats: interrupts charges, slips shots, punishes mistakes.',
    weights: { attack: 0.95, control: 1.25, defense: 1.15 },
    comboPlanning: 0.45,
    energyReserve: 2,
    react: 1.4,
    comboHunter: false,
  },
  combo: {
    id: 'combo',
    name: 'PRIME COMBO',
    ru: 'Мастер комбинаций',
    en: 'Combo Master',
    descRu: 'Собирает связки из карт колоды. Сильнее с колодой, где есть пары для комбо.',
    descEn: 'Builds combos from its deck. Stronger with a deck that has combo pairs.',
    weights: { attack: 1.05, control: 1.05, defense: 0.9 },
    comboPlanning: 0.95,
    energyReserve: 1,
    react: 0.95,
    comboHunter: true,
  },
  adapt: {
    id: 'adapt',
    name: 'PRIME ADAPT',
    ru: 'Режиссёр боя',
    en: 'Fight Director',
    descRu: 'Меняет приоритеты по ходу боя: бережётся при малом HP, давит, когда соперник слаб.',
    descEn: 'Shifts priorities as the fight goes: guards when hurt, presses when the foe is low.',
    weights: { attack: 1, control: 1, defense: 1 },
    comboPlanning: 0.55,
    energyReserve: 1,
    react: 1.1,
    comboHunter: false,
    adaptive: true,
  },
};

export const TACTIC_ORDER: TacticId[] = ['balance', 'assault', 'fortress', 'counter', 'combo', 'adapt'];

/**
 * Beta 2.6 — SMART DEFENSE (src/league/autoDefense.ts): the tactics that suit each fighter's own style, preferred when a
 * new participant's defence is built for them (all tactics of a line-up still differ; a fighter whose choices are taken
 * gets another). From the fighters' styles: Ray mobility, Bruno power and survival, Nika control, Vega precision and
 * timing, Kai angles and ricochets, Rina feints and counters, ACE duel precision, Lucien cane duel, CRAX the wind-up rifle, FLINT the heavy musket.
 */
export const TACTIC_AFFINITY: Record<FighterId, TacticId[]> = {
  ray: ['balance', 'counter', 'adapt'],
  bruno: ['fortress', 'assault', 'balance'],
  nika: ['counter', 'combo', 'adapt'],
  vega: ['counter', 'assault', 'combo'],
  kai: ['combo', 'assault', 'adapt'],
  rina: ['counter', 'combo', 'balance'],
  ace: ['adapt', 'counter', 'assault'],
  lucien: ['assault', 'counter', 'adapt'],
  crax: ['assault', 'fortress', 'combo'],
  // Beta 2.8 — FLINT: heavy musket rounds and a sturdy captain — he holds the deck, then answers with a broadside
  flint: ['fortress', 'assault', 'counter'],
};

/** PRIME ADAPT: the weights for the moment (only what both sides can see: HP and the clock). */
export function adaptWeights(ownHp: number, foeHp: number, time: number): Record<CardKind, number> {
  if (ownHp < 0.4 && ownHp < foeHp) return TACTICS.fortress.weights;
  if (foeHp < 0.35 || (time > 50 && ownHp > foeHp)) return TACTICS.assault.weights;
  if (time < 15) return TACTICS.balance.weights;
  return TACTICS.counter.weights;
}

/** Every card the league allows, by kind (DIRECTOR'S CUT is the boss's — never in a league deck). */
export const CARD_KIND: Partial<Record<CardId, CardKind>> = {
  power_shot: 'attack',
  overdrive: 'attack',
  adrenaline: 'attack',
  knockout: 'attack',
  charged_shot: 'attack',
  bank_shot: 'attack',
  bat_bite: 'attack',
  twelfth_strike: 'attack',
  spotlight_tag: 'attack',
  split_shot: 'attack',
  rebound_disc: 'attack',
  prop_drop: 'attack',
  high_stakes: 'attack',
  second_take: 'attack',
  smoke: 'control',
  shock: 'control',
  system_overload: 'control',
  pulse_push: 'control',
  gravity_net: 'control',
  pressure_mine: 'control',
  stage_barrier: 'control',
  cable_snare: 'control',
  freeze_frame: 'control',
  dash: 'defense',
  shield: 'defense',
  false_start: 'defense',
  holo_decoy: 'defense',
  frame_catch: 'defense',
  backtrack: 'defense',
};

/**
 * The defender's AI skill: movement, aim and dodging exactly like the player's own fighter (PILOT in balance.ts —
 * symmetry), card decisions at a human cadence like a «pro» rival; no hidden bonuses (HP, damage, energy, telegraphs 1).
 */
export const LEAGUE_AI = {
  reactMin: 0.3,
  reactMax: 0.5,
  decideMin: 0.5,
  decideMax: 0.9,
  cardSmarts: 0.75,
};

// ------------------------------------------------------------------------- ranks
export interface RankDef {
  id: string;
  ru: string;
  en: string;
  /** RP where the rank begins. */
  base: number;
  /** Accent colour of the emblem (the game's palette). */
  color: string;
}

export const RANKS: RankDef[] = [
  { id: 'casting', ru: 'КАСТИНГ', en: 'CASTING', base: 0, color: '#8f9bb3' },
  { id: 'first_take', ru: 'ПЕРВЫЙ ДУБЛЬ', en: 'FIRST TAKE', base: 300, color: '#5ec8ff' },
  { id: 'night_air', ru: 'НОЧНОЙ ЭФИР', en: 'LATE NIGHT', base: 700, color: '#7d6bff' },
  { id: 'contender', ru: 'ПРЕТЕНДЕНТ PRIME', en: 'PRIME CONTENDER', base: 1200, color: '#c86bff' },
  { id: 'headliner', ru: 'ХЕДЛАЙНЕР', en: 'HEADLINER', base: 1800, color: '#ff5fa8' },
  { id: 'star', ru: 'ЗВЕЗДА ЭФИРА', en: 'ON-AIR STAR', base: 2500, color: '#ff8a4c' },
  { id: 'icon', ru: 'ИКОНА PRIME', en: 'PRIME ICON', base: 3300, color: '#ffd166' },
  { id: 'legend', ru: 'ЛЕГЕНДА ЭФИРА', en: 'BROADCAST LEGEND', base: 4200, color: '#ffe9a8' },
];

export const DIVISIONS = ['III', 'II', 'I'] as const;

/**
 * The only league numbers the FIGHT itself reads (src/league/replay.ts). Kept apart from LEAGUE so that balance changes
 * (RP, seasons, tokens) never change the fight bundle and its SIM_VERSION — only a change of the fight does.
 */
const FIGHT_FANS = 500;
const FIGHT_MAX_INPUTS = 400;
export const LEAGUE_FIGHT = { fans: FIGHT_FANS, maxInputs: FIGHT_MAX_INPUTS } as const;

export const LEAGUE = {
  /** Hidden skill estimate (matchmaking). */
  mmr: { start: 1000, k: 24, kCalibration: 48, calibrationGames: 10 },
  rp: {
    /** RP for a win against an equal (and lost for a loss) before the catch-up factor. */
    base: 20,
    winMin: 6,
    winMax: 45,
    lossMin: 4,
    lossMax: 40,
    /** RP this MMR «belongs» at: (mmr − 700) × 3 → MMR 800 ≈ 300, 1000 ≈ 900, 1200 ≈ 1500 RP. Faster toward it, slower away. */
    targetFrom: 700,
    targetScale: 3,
    catchUpSpan: 500,
    catchUpMin: 0.6,
    catchUpMax: 1.8,
    /** The first games lose half (a beginner learns without a free fall). Variant C chosen for STAGING (30.10.2026): 25. */
    newcomerGames: 25,
    newcomerLossFactor: 0.5,
  },
  /** PRIME CHALLENGE: needed to enter major rank index ≥ `from`; 3 wins before 2 losses. */
  challenge: { from: 2, wins: 3, losses: 2, failDrop: 60 },
  /**
   * PRIME NETWORK participants (system defenders when no fitting player is there): labelled as such, never in the
   * players' table. Below rank index `rankedBelow` they count at `rpFactor`; from it on they are training only.
   */
  system: { rpFactor: 0.5, rankedBelow: 3 },
  matchmaking: {
    window: [150, 300, 500],
    /** Ranked fights against the same defender's owner per attacker in 24 h. */
    pairPerDay: 3,
    recentAvoid: 3,
  },
  match: {
    /** A started fight is resolved by the server after this many minutes (with what the player sent). */
    ttlMinutes: 15,
    /** The game sends its taps at least this often (seconds) so a lost connection loses nothing. */
    checkpointSeconds: 10,
    /** A finish is refused earlier than the fight could last in real time minus this slack (seconds). */
    realTimeSlack: 8,
    /** Taps per fight at most (energy allows far fewer). */
    maxInputs: FIGHT_MAX_INPUTS,
    /** Starts per account per hour. */
    startsPerHour: 40,
  },
  /** Permanent sets the server picks from (seasonal sets stay out). Alpha 1.9.8: + NEON NEWSROOM (a permanent set). */
  arenas: ['original', 'casino', 'backlot', 'graveyard', 'newsroom', 'pirate'],
  /** League fights are of the standard length. */
  fans: FIGHT_FANS,
  /** PRIME TOKENS (PRIME_LEAGUE_TOKENS=on). Never roubles, never PRIME SHOP. */
  /**
   * Beta 2.5.5: no daily cap on the tokens of the player's own fights (attackPerDay 0 — the server pays every verified
   * fight once), a win 5 (was 6, capped at 60 a day), a loss 1 — a win is worth five losses. Won defences keep their 15 a
   * day: they come from other players' attacks, not from the player's own fights (an alt account could feed them).
   */
  tokens: { win: 5, draw: 2, loss: 1, attackPerDay: 0, defenseWin: 3, defensePerDay: 15, challengeWin: 40 },
  /**
   * Air points (season progress, not a currency). 1.9.6 (scripts/economy-model.ts): a loss 4 → 2 and a draw 6 → 5 — a fight
   * thrown on purpose moves the track little; the fights of a game WEEK (Monday 00:00 Moscow time) give at most
   * `attackPerWeek` (duels, CHALLENGE, RUSH and SQUAD together; a passed CHALLENGE's bonus and won defences count apart),
   * so the track is a season goal and not a weekend's grind.
   */
  air: { win: 10, draw: 5, loss: 2, defenseWin: 2, defensePerDay: 20, challengeWin: 25, rushWin: 6, squadWin: 30, attackPerWeek: 220 },
  season: {
    /**
     * A SUGGESTED start for the model and the tests only. A real server takes the start from PRIME_LEAGUE_SEASON_START
     * (YYYY-MM-DD, 00:00 Moscow time) and without it stays in the pre-season (season 0: RP counts, nothing rolls over) —
     * so a late launch never starts season 1 in the past.
     */
    epoch: '2026-11-01T21:00:00Z',
    lengthDays: 42,
    /** Soft reset at a new season: RP × this, MMR halfway back to the start (× 0.75 of the distance). */
    rpCarry: 0.6,
    mmrCarry: 0.75,
  },
  /**
   * Season track: air points → reward (tokens; titles are league-only, shown in the league). 1.9.6: the same ten tiers and
   * rewards, the thresholds LOWERED (1 300 → 1 000 for the emblem) to fit the weekly cap: a player of ~5 fights on 5 days a
   * week finishes near the season's end, an active one in about 3½ weeks. Only lowered — a tier already reached stays reached,
   * the claims (season:tier) keep their meaning.
   */
  track: [
    { at: 30, tokens: 20 },
    { at: 75, tokens: 30 },
    { at: 140, title: 'ON AIR' },
    { at: 215, tokens: 40 },
    { at: 310, tokens: 50 },
    { at: 415, title: 'ГОЛОС ЭФИРА' },
    { at: 540, tokens: 60 },
    { at: 680, tokens: 80 },
    { at: 830, title: 'ПРАЙМ-ТАЙМ' },
    { at: 1000, emblem: true },
  ] as { at: number; tokens?: number; title?: string; emblem?: boolean }[],
  /**
   * 1.9.6 — the PRIME TOKENS EXCHANGE: league-only collection items for tokens (never roubles, never PRIME SHOP; no fight
   * strength). Each item once per account (the ledger's unique row); the server writes the exchange and proves it to the
   * cloud save (lib/earned.js). PRIME_LEAGUE_EXCHANGE=off switches it off. Prices from the season model: a regular player
   * (~970 tokens a season) takes the first item in his first season, an active one (~3 100) all three.
   */
  // Beta 2.5.5: no daily cap on a fight's tokens any more, so the most active players earn far more (≈ 6 000 a season at
  // 35 fights a day, was ≈ 3 550 under the cap). The first item keeps its price (a regular player, ≈ 890 a season, takes
  // it in about half a season); the next two cost 1 300 / 2 600 (were 900 / 1 600): all three are about one and a half
  // seasons of an active player (economy:check keeps 0.8–1.6) and never under a month even at 35 fights a day
  // (npm run economy:255). Items already taken are kept; prices are never refunded or charged again.
  exchange: [
    { item: 'card_league_ranked', tokens: 500 },
    { item: 'dash_league_arc', tokens: 1300 },
    { item: 'frame_league_arena', tokens: 2600 },
  ] as { item: CosmeticId; tokens: number }[],
  /**
   * Beta 2.8 — FIGHTER PROGRESSION: fighter levels bought with PRIME TOKENS (PRIME_LEAGUE_UPGRADES=on). Shown 1–11, stored
   * 0–10 (`maxLevel`; every fighter starts at 1 = stored 0). A level gives `hpPerLevel` HP and `dmgPerLevel` damage (+4 %
   * each at level 11) — ONLY in PvE (the career and its modes): PRIME LEAGUE and LIVE DUELS always fight at ×1. Sized by
   * headless fights of the whole roster: level 11 may close at most half of the gap between «Чемпион» and «Профи» (63.5 %
   * → 99.3 % wins at level 1; 0.4 % a level gives 80.5 % at «Чемпион», 0.5 % 84.3 %, the old 0.6 % 86 %).
   * `cost[l]`: the tokens for stored level l → l + 1, a progressive table — round to 5 of 25 × 1.32^l (the last level ≈
   * 12× the first). scripts/economy-check.ts holds it to the season incomes of the economy model (42 days: newbie 174,
   * regular 890, active 2 856, most active 5 978): the first level within a newbie's first week, a fighter to level 7
   * in ≤ half a regular player's season, to 11 in ≈ 40 % of an active player's season, the whole roster to 11 in about
   * two seasons of the most active (docs/BETA_2_8_DEVELOPMENT_REPORT.md).
   * `capSteps`: the highest STORED level by the best PRIME LEAGUE step ever reached (steps 1–22: the 8 ranks × divisions
   * III / II / I, LEGEND the 22nd) — every three steps two more levels: steps 3 / 6 / 9 / 12 / 15 → shown 3 / 5 / 7 / 9 / 11.
   * The ranks and their conditions are those of the league (RANKS); nothing about them changes for this.
   */
  upgrades: {
    maxLevel: 10,
    hpPerLevel: 0.004,
    dmgPerLevel: 0.004,
    cost: [25, 35, 45, 55, 75, 100, 130, 175, 230, 305],
    capSteps: [
      [15, 10],
      [12, 8],
      [9, 6],
      [6, 4],
      [3, 2],
      [1, 0],
    ] as [number, number][],
  },
  rush: { length: 5, lives: 2, rpFactor: 0 },
  squad: { size: 3, toWin: 2, rpFactor: 1.2 },
  /** Defense Studio. */
  defense: { slots: 5 },
  /**
   * Beta 2.0 — the defence's share in the producer's progress: reputation (★, the career's XP — the producer levels) for
   * a SERVER-CONFIRMED won defence — a ranked fight a real attacker lost against this account's saved defender. `win` ★
   * a won defence, once per attacker and game day (a second account, a rematch: no more), at most `perDay` ★ a day; a
   * lost defence gives and takes nothing; no RP, tokens or air points change. Moderate on purpose (scripts/economy-model:
   * ~5 % of a regular player's daily ★) — a reason to build a defence, never the way to level. PRIME_LEAGUE_DEFENSE_REP=off
   * switches it off on the server.
   */
  defenseRep: { win: 5, perDay: 25 },
} as const;

/**
 * PRIME NETWORK participants: the network's own studio line-ups (real fighters, their standard decks, a tactic). They
 * defend when no fitting player's defence is there — always labelled «Участник PRIME NETWORK», never in the players'
 * table, RP from them limited (LEAGUE.system). Their strength for RP is the attacker's own MMR (an even match).
 */
export interface SystemDefender {
  id: string;
  name: string;
  nameEn: string;
  fighter: 'ray' | 'bruno' | 'nika' | 'vega' | 'kai' | 'rina';
  deck: CardId[];
  tactic: TacticId;
}

export const SYSTEM_ROSTER: SystemDefender[] = [
  { id: 'net_alpha', name: 'СТУДИЯ «АЛЬФА»', nameEn: 'STUDIO ALPHA', fighter: 'ray', deck: ['dash', 'power_shot', 'shield', 'adrenaline'], tactic: 'balance' },
  { id: 'net_neon', name: 'НЕОН-ЛАБ', nameEn: 'NEON LAB', fighter: 'nika', deck: ['shock', 'power_shot', 'smoke', 'system_overload'], tactic: 'counter' },
  { id: 'net_iron', name: 'ЖЕЛЕЗНЫЙ ЭФИР', nameEn: 'IRON AIR', fighter: 'bruno', deck: ['shield', 'power_shot', 'overdrive', 'knockout'], tactic: 'fortress' },
  { id: 'net_frame', name: 'ТОЧНЫЙ КАДР', nameEn: 'PERFECT FRAME', fighter: 'vega', deck: ['dash', 'shield', 'overdrive', 'charged_shot'], tactic: 'assault' },
  { id: 'net_bounce', name: 'РИКОШЕТ-ТВ', nameEn: 'RICOCHET TV', fighter: 'kai', deck: ['dash', 'shield', 'overdrive', 'bank_shot'], tactic: 'combo' },
  { id: 'net_feint', name: 'ФАЛЬСТАРТ', nameEn: 'FALSE START', fighter: 'rina', deck: ['dash', 'shield', 'overdrive', 'false_start'], tactic: 'adapt' },
];
