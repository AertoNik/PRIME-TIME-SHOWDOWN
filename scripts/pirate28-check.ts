// Beta 2.8 — `npm run pirate28`: PIRATE BROADCAST, FLINT and BROADSIDE, headless (in-memory, no browser).
//
//   1. the set: a permanent set of the game and the league (every season, RANDOM, the server's rules), the owner's preview
//      and song, its winter dressing from the season (no own event), the layout (point-symmetric, passages, never pinned,
//      spawns and the centre lane clear, heights under the camera's rule), every crafted piece inside its body, many
//      automatic fights (nobody inside a piece, every fight ends);
//   2. FLINT: data, contract price (the career curve), roster order, the musket, PRIMED POWDER at the shot (first shot,
//      a shot right after, a shot after a pause), the look builds within the triangle budget;
//   3. BROADSIDE: the order of the sequence (stance → backflip away → musket round → cannon → cannonball → free again),
//      the numbers, the cannon is no object of the fight (no cover, no collision, nothing left), a stun or a knock-out
//      before the shot calls the cannon off, the AI plays it and answers it, the same fight twice (determinism) and the
//      league replay through the server's own bundle;
//   4. the engine: SIM_VERSION is the locked one, and fights of the old roster on the old sets replay bit-identically on
//      the saved 2.7.5 engine (checkpoints/beta28/league_sim.2.7.5.cjs) and on this one;
//   5. FIGHTER PROGRESSION on the game's side: PvE only (the career's launch), never the league or LIVE fight.
// The look, the animations and the cannon on screen are checked in the browser (docs/BETA_2_8_WORKLOG.md, docs/beta28/).
import { Vector3 } from 'three';
import { ARENAS, ARENA_ORDER } from '../src/config/arenas.config';
import { ARENA, CARD_TUNING, COVER_TUNING, MATCH, PASSIVE_TUNING } from '../src/config/balance';
import { CARDS } from '../src/config/cards';
import { contractCost } from '../src/config/careerPrices';
import { FIGHTERS, FIGHTER_ORDER, RIVAL_ORDER } from '../src/config/fighters';
import { LEAGUE } from '../src/config/league.config';
import { LOOKS } from '../src/config/looks';
import { ARENA_MUSIC, MUSIC_TRACKS } from '../src/config/music.config';
import type { CardId, FighterId, RivalId } from '../src/config/types';
import { Match } from '../src/combat/Match';
import type { MatchEvent } from '../src/combat/types';
import { leagueConfig, replayLeague, stateHash, type LeagueInput, type LeagueSnapshot } from '../src/league/replay';
import { SIM_VERSION } from '../src/league/simVersion';
import { availableArenas, resolveArena, validArenaPref } from '../src/meta/ArenaSelection';
import { leagueArenaCatalog, leagueArenasAt } from '../src/meta/LeagueArenas';
import { ARENA_ART, arenaPreviewUrl } from '../src/ui/arenaArt';
import { CARD_ART } from '../src/ui/cardArt';
import { pirateCoverModels } from '../src/render/stages/PirateStage';
import { comboBot, runMatch, type BotState } from './bots';
import { SIM_LOCK } from './lib/simLock';
import { fs, nodeModule, path, proc } from './lib/node';
import { ROOT } from './lib/backendKit';

const checks: [string, boolean][] = [];
const check = (name: string, pass: boolean) => checks.push([name, pass]);
const DT = 1 / 60;
const PB = ARENAS.pirate;
const COV = PB.covers ?? [];
const KINDS = ['barrels', 'crates', 'capstan', 'chest'] as const;
const read = (p: string) => fs.readFileSync(p, 'utf8') as string;
const req = nodeModule.createRequire(path.join(ROOT, 'backend', 'pb_hooks', 'lib', 'x.js'));
const SIM = req('./league_sim.js');
const OLD = req(path.join(ROOT, 'checkpoints', 'beta28', 'league_sim.2.7.5.cjs'));

/** A match at the FIGHT, both brains held (scripted scenes move the fighters by hand). */
function scene(fighter: FighterId = 'flint', deck?: CardId[], rival: RivalId = 'dex', arena: 'pirate' | 'original' = 'pirate'): Match {
  const m = new Match({ fighter, deck: deck ?? FIGHTERS[fighter].defaultDeck, rival, difficulty: 'rookie', seed: 11, fans: 0, arena });
  while (m.phase !== 'fight') {
    m.step(DT);
    m.drainEvents();
  }
  m.ais[0].hold = true;
  m.ais[1].hold = true;
  return m;
}
const place = (m: Match, side: 0 | 1, x: number, z: number) => {
  const f = m.fighters[side];
  f.x = f.px = x;
  f.z = f.pz = z;
  f.vx = f.vz = 0;
};
const depth = (m: Match): number => {
  let worst = -9;
  for (const f of m.fighters) for (const c of m.covers.list) if (c.alive) worst = Math.max(worst, f.radius - m.covers.gap(c, f.x, f.z));
  return worst;
};
/** League taps of the deliberate bot (as league-check). */
function botTaps(s: LeagueSnapshot, react = 0.38): LeagueInput[] {
  const m = new Match(leagueConfig(s));
  const taps: LeagueInput[] = [];
  const orig = m.playCard.bind(m);
  m.playCard = (side, i) => {
    if (side === 0) taps.push([m.steps, i]);
    return orig(side, i);
  };
  const st: BotState = { think: 0, react: -1, reactKey: '' };
  while (m.phase !== 'over' && m.steps < 60 * 90) {
    comboBot(m, st, DT, react);
    m.step(DT);
    m.drainEvents();
  }
  return taps;
}

// ================================================================ 1. the set
{
  check('PIRATE BROADCAST: the eighth set (after NEON NEWSROOM), name, show title, caption, a Russian description', ARENA_ORDER.indexOf('pirate') === 7 && PB.name === 'PIRATE BROADCAST' && PB.show === 'HIGH SEAS SHOWDOWN' && PB.caption.includes('PIRATE BROADCAST') && /[а-я]/i.test(PB.description));
  check('a PERMANENT set whose winter dressing comes from the season (nativeSeason winter, no event of its own)', PB.availability.kind === 'permanent' && PB.nativeSeason === 'winter');
  check('open in every season and in RANDOM; a saved choice stays', (['default', 'halloween', 'winter'] as const).every((s) => availableArenas(s).includes('pirate') && validArenaPref('pirate', s) === 'pirate') && Array.from({ length: 100 }, (_, i) => resolveArena('random', 'default', () => i / 100)).includes('pirate'));
  const cat = leagueArenaCatalog();
  check('PRIME LEAGUE and LIVE: a permanent league set, open every day; the server gets it from backend:rules (catalogue, saves, the fight with its cover)', (LEAGUE.arenas as readonly string[]).includes('pirate') && cat.some((a) => a.id === 'pirate' && !a.windows) && leagueArenasAt(cat, Date.parse('2026-12-20T12:00:00Z')).includes('pirate') && read('backend/pb_hooks/lib/league_rules.js').includes('"pirate"') && read('backend/pb_hooks/lib/save_rules.js').includes('"pirate"') && KINDS.every((k) => read('backend/pb_hooks/lib/league_sim.js').includes(k)));
  check('the owner\'s preview: public/arenas/sm/pirate.webp (480×264), the original kept outside the site folder; the drawing stays the fallback', ARENA_ART.pirate.startsWith('<img class="arena-img"') && arenaPreviewUrl('pirate')!.endsWith('arenas/sm/pirate.webp') && fs.existsSync('public/arenas/sm/pirate.webp') && fs.existsSync('PRIME_TIME_1_9_9_ARENA_PREVIEWS/pirate_broadcast.png') && !fs.existsSync('public/arenas/sm/pirate_broadcast.png'));
  const t = MUSIC_TRACKS.pirate_broadcast;
  const head = (fs.readFileSync('public/audio/music/pirate_broadcast.mp3') as Uint8Array).subarray(0, 3);
  check(`the owner's song plays only on PIRATE BROADCAST, levelled by its measured loudness (${t.lufs} LUFS, phone ${t.phone})`, ARENA_MUSIC.pirate === 'pirate_broadcast' && ARENA_ORDER.filter((a) => ARENA_MUSIC[a] === 'pirate_broadcast').join() === 'pirate' && String.fromCharCode(head[0], head[1], head[2]) === 'ID3' && t.role === 'battle');
  check('set pieces on the bulwarks only (helm, lanterns, deck guns, barrels) — none on the floor, none respawning', PB.props.every((p) => (Math.abs(p.x) > ARENA.halfX || Math.abs(p.z) > ARENA.halfZ) && p.respawn === 0 && (!p.reactive || (p.cooldown ?? 0) > 0)));
}

// ================================================================ layout
{
  const m0 = scene();
  const CV = m0.covers;
  const R = MATCH.fighterRadius;
  const sym = COV.every((c) => COV.some((d) => d.kind === c.kind && Math.abs(d.x + c.x) < 1e-9 && Math.abs(d.z + c.z) < 1e-9));
  check(`layout: eight pieces — two of each kind (${KINDS.join(', ')}), point-symmetric (both LIVE ends see the same floor)`, COV.length === 8 && sym && KINDS.every((k) => COV.filter((c) => c.kind === k).length === 2));
  let tight = 99;
  for (const a of CV.list)
    for (const b of CV.list) {
      if (a === b) continue;
      for (let k = 0; k <= 10; k++) tight = Math.min(tight, CV.gap(b, a.ax + ((a.bx - a.ax) * k) / 10, a.az + ((a.bz - a.az) * k) / 10) - a.radius - 2 * R);
    }
  check(`layout: not a maze — the narrowest passage leaves ${tight.toFixed(2)} m beside a fighter (≥ 0.35)`, tight >= 0.35);
  let pin = 9;
  for (const a of CV.list)
    for (let k = 0; k <= 10; k++) {
      const px = a.ax + ((a.bx - a.ax) * k) / 10;
      const pz = a.az + ((a.bz - a.az) * k) / 10;
      const qx = Math.abs(px) - (ARENA.halfX - ARENA.cornerRadius);
      const qz = Math.abs(pz) - (ARENA.halfZ - ARENA.cornerRadius);
      const toLimit = qx > 0 && qz > 0 ? ARENA.cornerRadius - Math.hypot(qx, qz) : Math.min(ARENA.halfX - Math.abs(px), ARENA.halfZ - Math.abs(pz));
      pin = Math.min(pin, toLimit - a.radius - R);
    }
  check(`layout: nobody is pinned between a piece and the barrier (${pin.toFixed(2)} m to spare, ≥ 0.2)`, pin >= 0.2);
  const spawnGap = Math.min(...CV.list.map((c) => Math.min(CV.gap(c, 0, MATCH.spawnZ), CV.gap(c, 0, -MATCH.spawnZ))));
  check(`layout: the spawn points stay clear (${spawnGap.toFixed(2)} m, ≥ 1.2)`, spawnGap >= 1.2);
  check('layout: the centre lane is open (nothing within 1.2 m of the line between the spawns near the middle)', CV.list.every((c) => Math.min(Math.abs(c.ax), Math.abs(c.bx)) - c.radius >= 1.2 - 1e-9 || Math.abs(c.z) > 4));
  check('view: every piece above the line of fire and never over 2.0 m; capsules for the lashed barrels and crates, circles for the capstan and the chest', KINDS.every((k) => COVER_TUNING[k].height > ARENA.shotHeight && COVER_TUNING[k].height <= 2.0) && COVER_TUNING.barrels.half > 0 && COVER_TUNING.crates.half > 0 && COVER_TUNING.capstan.half === 0 && COVER_TUNING.chest.half === 0);
  const models = pirateCoverModels();
  const over: string[] = [];
  for (const k of KINDS) {
    const t = COVER_TUNING[k];
    for (const [i, c] of [{ geo: models[k].remains, at: new Vector3() }, ...models[k].chunks].entries()) {
      const pos = c.geo.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v) + c.at.x;
        const y = pos.getY(v) + c.at.y;
        const z = pos.getZ(v) + c.at.z;
        const ax = Math.max(-t.half, Math.min(t.half, x));
        if (Math.hypot(x - ax, z) - t.radius > 0.05 || y > t.height + 0.05) {
          over.push(`${k}#${i}`);
          break;
        }
      }
    }
  }
  check(`view: every piece's chunks and remains stay inside its collision body (≤ +5 cm)${over.length ? ' — ' + over.join(', ') : ''}`, over.length === 0);
  check(`durability: chest < crates < barrels < capstan (${(['chest', 'crates', 'barrels', 'capstan'] as const).map((k) => COVER_TUNING[k].hp).join(' / ')})`, COVER_TUNING.chest.hp < COVER_TUNING.crates.hp && COVER_TUNING.crates.hp < COVER_TUNING.barrels.hp && COVER_TUNING.barrels.hp < COVER_TUNING.capstan.hp);
  // automatic fights on the deck: everyone keeps out of the pieces, every fight ends
  let worst = -9;
  let ended = 0;
  let broke = 0;
  const N = 24;
  for (let i = 0; i < N; i++) {
    const f = FIGHTER_ORDER[i % FIGHTER_ORDER.length];
    const m = new Match({ fighter: f, deck: FIGHTERS[f].defaultDeck, rival: RIVAL_ORDER[i % 4], difficulty: i % 2 ? 'pro' : 'champion', seed: 4400 + i * 131, fans: 0, arena: 'pirate' });
    const st: BotState = { think: 0, react: -1, reactKey: '' };
    let n = 0;
    while (m.phase !== 'over' && n < 60 * 200) {
      comboBot(m, st, DT);
      m.step(DT);
      m.drainEvents();
      if (m.phase === 'fight') worst = Math.max(worst, depth(m));
      n++;
    }
    if (m.phase === 'over') ended++;
    broke += m.covers.list.filter((c) => !c.alive).length;
  }
  check(`${N} automatic fights on the deck (the whole roster): every fight ends (${ended}), nobody inside a piece (deepest ${worst.toFixed(3)} m ≤ 0.02), the cover goes down (${broke} pieces broken)`, ended === N && worst <= 0.02 && broke > 0);
}

// ================================================================ 2. FLINT
{
  const f = FIGHTERS.flint;
  check('FLINT: id, Russian name, the musket, PRIMED POWDER, BROADSIDE in his deck, after ACE in the roster (the seasonal stars stay last)', f.name === 'ФЛИНТ' && f.stats.attack.weapon === 'musket' && f.passive === 'primed_powder' && f.signature === 'broadside' && f.defaultDeck.includes('broadside') && FIGHTER_ORDER.indexOf('flint') === FIGHTER_ORDER.indexOf('ace') + 1 && FIGHTER_ORDER.slice(-2).join() === 'lucien,crax');
  check(`a contract star for career dollars, no rouble product: 1 700 × 3.2 = ${contractCost('flint')} $ (the dearest price that keeps every player profile within 220 fights)`, !!f.contract && f.contract.cost === 1700 && f.contract.level === 5 && contractCost('flint') === 5450 && !f.seasonal && !read('src/config/shop.config.ts').includes("fighter: 'flint'"));
  const dps = (id: FighterId) => {
    const a = FIGHTERS[id].stats.attack;
    return (a.damage * a.projectiles * (a.burst?.count ?? 1)) / a.interval;
  };
  const others = FIGHTER_ORDER.filter((x) => x !== 'flint').map(dps);
  check(`his weapon in the roster's range: ${Math.round(dps('flint'))} damage a second (others ${Math.round(Math.min(...others))}–${Math.round(Math.max(...others))}), one heavy round, no spread, no homing`, dps('flint') >= Math.min(...others) && dps('flint') <= Math.max(...others) && f.stats.attack.projectiles === 1 && f.stats.attack.spread === 0 && f.stats.attack.homing === 0 && !f.stats.attack.burst);
  const lk = LOOKS.flint;
  check('the look: tricorn, the pirate coat, a short beard over stubble, an earring, a cutlass (decoration), boots, the musket', lk.hair.style === 'tricorn' && lk.top.style === 'pirate' && ['stubble', 'captainbeard', 'earring', 'cutlass'].every((a) => lk.accessories.includes(a as never)) && !!lk.shoes.boots && lk.weapon === 'musket' && !!lk.hat);
  // PRIMED POWDER: the first shot of the fight is primed, a shot right after is not, a shot after a pause is again
  const m = scene('flint');
  place(m, 0, 0, 3);
  place(m, 1, 0, -2);
  m.ais[0].hold = false;
  const shots: { t: number; dmg: number; primed: boolean }[] = [];
  for (let i = 0; i < 60 * 6 && shots.length < 4; i++) {
    place(m, 1, 0, -2);
    if (shots.length === 2) m.fighters[0].stun = Math.max(m.fighters[0].stun, i < 60 * 3.2 ? 2.2 : 0);
    m.step(DT);
    for (const e of m.drainEvents() as MatchEvent[]) if (e.type === 'shot' && e.side === 0 && e.kind === 'auto') shots.push({ t: m.time, dmg: m.projectiles.filter((p) => p.owner === 0 && p.weapon === 'musket').slice(-1)[0]?.damage ?? 0, primed: e.primed === true });
  }
  const base = f.stats.attack.damage * m.fighters[0].outgoingDamageMult();
  check(`PRIMED POWDER: the first shot primed (${Math.round(shots[0]?.dmg ?? 0)} = ×${PASSIVE_TUNING.primed_powder.mult}), the next one not (${Math.round(shots[1]?.dmg ?? 0)}), after a ${PASSIVE_TUNING.primed_powder.rest} s pause primed again (${Math.round(shots[2]?.dmg ?? 0)})`, shots.length >= 3 && shots[0].primed && Math.abs(shots[0].dmg - base * PASSIVE_TUNING.primed_powder.mult) < 1 && !shots[1].primed && Math.abs(shots[1].dmg - base) < 1 && shots[2].primed && shots[2].t - shots[1].t >= PASSIVE_TUNING.primed_powder.rest);
}

// ================================================================ 3. BROADSIDE
{
  const T = CARD_TUNING.broadside;
  const c = CARDS.broadside;
  check(`BROADSIDE: FLINT's signature, ${c.cost} energy, heavy, its own picture (the owner's broadside.png)`, c.exclusive === 'flint' && c.cost === 4 && c.heavy === true && CARD_ART.broadside === 'broadside' && fs.existsSync('public/cards/sm/broadside.webp') && fs.existsSync('public/cards/md/broadside.webp'));
  const m = scene('flint', ['broadside', 'dash', 'shield', 'overdrive']);
  place(m, 0, 0, 2);
  place(m, 1, 0, -3);
  const hand = m.hands[0];
  hand.energy = 10;
  const covers0 = m.covers.list.length;
  const fx0 = { x: m.fighters[0].x, z: m.fighters[0].z };
  const seq: string[] = [];
  let musket = 0;
  let ball = 0;
  let ballR = 0;
  let cannonAt: { x: number; z: number } | null = null;
  let after: { x: number; z: number } | null = null;
  const err = m.playCard(0, hand.hand.indexOf('broadside'));
  for (let i = 0; i < 60 * 3; i++) {
    place(m, 1, 0, -3);
    m.step(DT);
    for (const p of m.projectiles) {
      if (p.owner !== 0 || !p.alive) continue;
      if (p.broadside === 1 && !musket) musket = p.damage;
      if (p.broadside === 2 && !ball) {
        ball = p.damage;
        ballR = p.radius;
      }
    }
    for (const e of m.drainEvents() as MatchEvent[]) {
      if (e.type === 'telegraph' && e.side === 0) seq.push('stance');
      if (e.type === 'broadside' && e.side === 0) {
        seq.push(e.what);
        if (e.what === 'flip') after = { x: e.tx!, z: e.tz! };
        if (e.what === 'cannon') cannonAt = { x: e.x, z: e.z };
      }
      if (e.type === 'shot' && e.side === 0 && e.kind === 'power') seq.push('musket');
    }
  }
  const back = after ? Math.hypot(after.x - fx0.x, after.z - fx0.z) : 0;
  const away = after ? after.z - fx0.z > 0 : false;
  check(`the sequence: ${seq.join(' → ')} (stance, backflip, musket round, cannon, cannonball), then FLINT is free again`, err === null && seq.join() === 'stance,flip,musket,cannon,fire' && m.fighters[0].action.kind === 'none');
  check(`the backflip goes away from the target (${back.toFixed(2)} m of ${T.flipDistance}), the barrier and cover stop it like a DASH`, away && back > T.flipDistance - 0.05 && back <= T.flipDistance + 1e-6);
  const mult = m.fighters[0].outgoingDamageMult();
  check(`the numbers: a musket round of ${T.musket.damage} (${Math.round(musket)}), a cannonball of ${T.cannon.damage} (${Math.round(ball)}), wider (${ballR} vs ${T.musket.radius}) and faster (${T.cannon.speed} vs ${T.musket.speed}), led ${T.cannon.lead} of its flight`, Math.abs(musket - T.musket.damage * mult) < 1 && Math.abs(ball - T.cannon.damage * mult) < 1 && ballR === T.cannon.radius && T.cannon.radius > T.musket.radius && T.cannon.speed > T.musket.speed && T.cannon.lead > 0);
  // the cannon is no object of the fight: no cover piece, no stage object, no collision — a fighter walks straight through
  // the spot where it stood (a lane through it, clear of the set's own cover), and nothing of it stays
  let walked = false;
  if (cannonAt) {
    const R = MATCH.fighterRadius;
    // a straight walk along z through the cannon's spot (the set's cover alone decides whether the lane is clear)
    const lane = Array.from({ length: 11 }, (_, k) => cannonAt!.z - 1 + k * 0.2).every((z) => m.covers.clear(cannonAt!.x, z, R));
    if (lane) {
      place(m, 1, cannonAt.x, cannonAt.z - 1);
      // (the rival's brain is paused for the walk: a held brain zeroes the intent every step)
      const ai = m.ais[1] as unknown as { update: (dt: number) => void };
      ai.update = () => {};
      const f1 = m.fighters[1];
      for (let i = 0; i < 40; i++) {
        f1.intentX = 0;
        f1.intentZ = 1;
        f1.intentSpeed = 1;
        f1.x = cannonAt.x;
        m.step(DT);
        m.drainEvents();
      }
      walked = f1.z > cannonAt.z + 0.3;
    } else walked = true;
  }
  check(`the cannon is not cover and not an obstacle: no piece and no stage object added (${covers0} → ${m.covers.list.length}, objects ${m.objects.list.length}), a fighter walks straight through its spot, nothing of it stays`, m.covers.list.length === covers0 && m.objects.list.length === 0 && walked && !!cannonAt);
  // a stun before the shot calls the cannon off; a knock-out too
  const cancelled = (how: 'stun' | 'ko'): string => {
    const s = scene('flint', ['broadside', 'dash', 'shield', 'overdrive']);
    place(s, 0, 0, 2);
    place(s, 1, 0, -3);
    s.hands[0].energy = 10;
    s.playCard(0, s.hands[0].hand.indexOf('broadside'));
    const ev: string[] = [];
    let ballN = 0;
    for (let i = 0; i < 60 * 3; i++) {
      place(s, 1, 0, -3);
      const a = s.fighters[0].action;
      if (a.kind === 'broadside' && a.stage === 'cannon' && a.t > 0.1 && !ev.includes('hit')) {
        ev.push('hit');
        if (how === 'stun') s.combat.applyStun(s.fighters[0], 0.6, 1);
        else {
          s.fighters[0].hp = 0;
          s.fighters[0].ko = true;
        }
      }
      s.step(DT);
      for (const p of s.projectiles) if (p.owner === 0 && p.broadside === 2) ballN++;
      for (const e of s.drainEvents() as MatchEvent[]) if (e.type === 'broadside' && e.side === 0) ev.push(e.what);
    }
    return `${ev.join(',')}${ballN ? ',BALL' : ''}`;
  };
  const cs = cancelled('stun');
  const ck = cancelled('ko');
  check(`a stun while the cannon aims calls it off — no cannonball (${cs}); a knock-out too (${ck})`, cs.endsWith('hit,cancel') && !cs.includes('BALL') && !cs.includes('fire') && ck.includes('cancel') && !ck.includes('BALL') && !ck.includes('fire'));
  // determinism and the league replay through the server's bundle
  const run = () => {
    const r = runMatch('flint', 'zoe', 'pro', 'combo', 7171, undefined, undefined, undefined, 'pirate');
    return { h: stateHash(r.m), fired: r.events.get('card:broadside') ?? 0 };
  };
  const a = run();
  const b = run();
  check(`the same fight twice is the same fight (hash ${a.h}; BROADSIDE played ${a.fired}×)`, a.h === b.h && a.fired > 0);
  const snap: LeagueSnapshot = { seed: 909090, arena: 'pirate', attacker: { fighter: 'flint', deck: FIGHTERS.flint.defaultDeck.slice() }, defender: { fighter: 'flint', deck: FIGHTERS.flint.defaultDeck.slice(), tactic: 'assault' }, hpMult: [1, 1], dmgMult: [1, 1] };
  const taps = botTaps(snap);
  const lc = replayLeague(snap, taps);
  const sv = SIM.replayLeague(snap, taps);
  // the defender (AI) in a league fight with FLINT casts BROADSIDE too
  const lm = new Match(leagueConfig(snap));
  let aiCast = 0;
  let aiAnswer = 0;
  const st: BotState = { think: 0, react: -1, reactKey: '' };
  while (lm.phase !== 'over' && lm.steps < 60 * 90) {
    comboBot(lm, st, DT);
    lm.step(DT);
    for (const e of lm.drainEvents() as MatchEvent[]) {
      if (e.type === 'broadside' && e.side === 1 && e.what === 'fire') aiCast++;
      if (e.type === 'broadside' && e.what === 'cancel') aiAnswer++;
    }
  }
  check(`PRIME LEAGUE: the server's bundle replays FLINT vs FLINT on the deck bit for bit (hash ${lc.hash}, ${lc.outcome}); the AI defender fires BROADSIDE (${aiCast}×)`, lc.hash === sv.hash && lc.outcome === sv.outcome && lc.steps === sv.steps && aiCast > 0);
  check('the AI answers the cannon: its aim is a threat to stun or shield against (FighterAI), and BROADSIDE is among the shots cover swallows', read('src/combat/FighterAI.ts').includes("fa.kind === 'broadside' && fa.stage === 'cannon'") && read('src/combat/FighterAI.ts').includes("'main_event', 'broadside']);"));
}

// ================================================================ 4. the engine
{
  check(`SIM_VERSION is the locked engine (${SIM_VERSION} = scripts/lib/simLock.ts), the server carries the same`, SIM_VERSION === SIM_LOCK && SIM.SIM_VERSION === SIM_VERSION && OLD.SIM_VERSION === '2b218cc38dbd7db2');
  const OLDF = ['ray', 'bruno', 'nika', 'vega', 'kai', 'rina', 'ace', 'lucien', 'crax'] as const;
  const SETS = ['original', 'casino', 'backlot', 'graveyard', 'newsroom', 'holiday'] as const;
  const TACT = ['balance', 'assault', 'fortress', 'counter', 'combo', 'adapt'] as const;
  const N = 60;
  let same = 0;
  for (let i = 0; i < N; i++) {
    const at = OLDF[i % OLDF.length];
    const df = OLDF[(i * 5 + 3) % OLDF.length];
    const s: LeagueSnapshot = { seed: (90001 + i * 7919) >>> 0, arena: SETS[i % SETS.length], attacker: { fighter: at, deck: FIGHTERS[at].defaultDeck.slice() }, defender: { fighter: df, deck: FIGHTERS[df].defaultDeck.slice(), tactic: TACT[i % TACT.length] }, hpMult: [1, 1], dmgMult: [1, 1] };
    const t = botTaps(s);
    const o = OLD.replayLeague(s, t);
    const n = SIM.replayLeague(s, t);
    if (o.hash === n.hash && o.outcome === n.outcome && o.steps === n.steps) same++;
  }
  check(`the old roster on the old sets: ${same}/${N} league fights replay bit-identically on the 2.7.5 engine and on 2.8 (a match open at the update is settled the same)`, same === N);
}

// ================================================================ 5. FIGHTER PROGRESSION on the game's side
{
  const game = read('src/game/Game.ts');
  check('PvE only: the career\'s launch adds the level as playerHpMult / playerDmgMult (not in the tutorial); the league fight is built from the server\'s snapshot alone', /const lv = mode\.kind === 'tutorial' \? 0 : this\.league\.levelOf\(fighter\);/.test(game) && /new Match\(leagueConfig\(snap\)\)/.test(game) && !read('src/league/replay.ts').includes('playerHpMult'));
  const lvl = (mods?: { playerHpMult?: number; playerDmgMult?: number }) => new Match({ fighter: 'flint', deck: FIGHTERS.flint.defaultDeck, rival: 'dex', difficulty: 'pro', seed: 1, fans: 0, mods }).fighters[0];
  const p0 = lvl();
  const p10 = lvl({ playerHpMult: 1 + 10 * LEAGUE.upgrades.hpPerLevel, playerDmgMult: 1 + 10 * LEAGUE.upgrades.dmgPerLevel });
  check(`level 11 in a career fight: +${Math.round(LEAGUE.upgrades.hpPerLevel * 1000)} ‰ a level → ${p0.maxHp} → ${p10.maxHp} HP, damage ×${p10.dmgMult.toFixed(2)}`, p10.maxHp === Math.round(FIGHTERS.flint.stats.maxHp * 1.04) && Math.abs(p10.dmgMult - 1.04) < 1e-9 && p0.maxHp === FIGHTERS.flint.stats.maxHp);
  const live = read('src/game/LiveRuntime.ts') + read('backend/pb_hooks/lib/live.js');
  check('LIVE DUELS never read a level (no upgrade, no playerHpMult on either end)', !/levelOf|playerHpMult|upgrades/.test(live));
}

// ================================================================ report
let failed = 0;
for (const [name, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
  if (!pass) failed++;
}
console.log(`\npirate28: ${failed ? 'FAILED' : 'OK'} (${checks.length - failed} passed, ${failed} failed)`);
proc.exit(failed ? 1 : 0);
