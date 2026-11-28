// Beta 2.8 — FIGHTER PROGRESSION, FLINT and PIRATE BROADCAST against a REAL server instance (the VPS's PocketBase binary
// and the deployed 2.8 code) on a THROWAWAY COPY of the STAGING data, reached through an SSH tunnel. Never the live
// STAGING or PRODUCTION database: the instance's data folder is a copy that is deleted after the run. Test accounts are
// made through the copy's admin API and removed at the end. Prints no password or token.
//
//   PRIME_REMOTE_PUBLIC=http://127.0.0.1:<tunnel> PRIME_REMOTE_SU_EMAIL=… PRIME_REMOTE_SU_PW=… npx tsx scripts/progression-remote.ts

import PocketBase from 'pocketbase';
import { FIGHTERS } from '../src/config/fighters';
import { LEAGUE, LEAGUE_RULES_VERSION } from '../src/config/league.config';
import { SIM_VERSION } from '../src/league/simVersion';
import { defaultSave } from '../src/meta/SaveSystem';
import { canonicalJSON } from '../src/net/cloudSave';
import { crypto, proc } from './lib/node';

/* eslint-disable @typescript-eslint/no-explicit-any */
const API = proc.env.PRIME_REMOTE_PUBLIC ?? '';
const SU = { email: proc.env.PRIME_REMOTE_SU_EMAIL ?? '', pw: proc.env.PRIME_REMOTE_SU_PW ?? '' };
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(API) || !SU.email || !SU.pw) {
  console.log('usage: PRIME_REMOTE_PUBLIC=http://127.0.0.1:<tunnel to a throwaway instance> PRIME_REMOTE_SU_EMAIL=… PRIME_REMOTE_SU_PW=… npx tsx scripts/progression-remote.ts');
  proc.exit(1);
}
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? ' — ' + detail : ''}`);
}
const PW = 'Remote28' + crypto.randomBytes(8).toString('hex');
const tag = crypto.randomBytes(3).toString('hex');
const op = () => 'r28_' + crypto.randomBytes(6).toString('hex');

async function main(): Promise<void> {
  const admin = new PocketBase(API);
  admin.autoCancellation(false);
  await admin.collection('_superusers').authWithPassword(SU.email, SU.pw);
  const cfg = (await (await fetch(API + '/api/prime/config')).json()) as any;
  check(`the instance runs the 2.8 fight engine and PRIME LEAGUE with tokens (config: league ${cfg.league?.on}, sim ${cfg.league?.sim})`, cfg.league?.on === true && cfg.league?.sim === SIM_VERSION);
  const made: string[] = [];
  const user = async (n: number, fighters: string[]) => {
    const email = `p28-remote-${tag}-${n}@league.test`;
    const u = await admin.collection('users').create({ email, password: PW, passwordConfirm: PW, verified: true });
    made.push(u.id);
    await admin.collection('profiles').create({ user: u.id, nickname: `Pirate${tag}${n}`, nicknameKey: `pirate${tag}${n}` });
    for (const d of ['terms', 'consent']) await admin.collection('consents').create({ user: u.id, doc: d, version: cfg.legal[d].v, lang: 'ru', action: 'register' });
    await admin.collection('consents').create({ user: u.id, doc: 'age', version: 0, lang: 'ru', action: 'declared', ageBand: '18+' });
    const sv: any = defaultSave();
    for (const f of fighters) sv.fighters[f].unlocked = true;
    const text = canonicalJSON(sv);
    await admin.collection('saves').create({ owner: u.id, data: text, schema: 12, hash: crypto.createHash('sha256').update(text, 'utf8').digest('hex'), revision: 1, client: 'p28-remote', reason: 'test' });
    const pb = new PocketBase(API);
    pb.autoCancellation(false);
    await pb.collection('users').authWithPassword(email, PW);
    const call = async (method: string, path: string, body?: unknown) => {
      const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', Authorization: pb.authStore.token }, body: body === undefined ? undefined : JSON.stringify(body) });
      let j: any = null;
      try {
        j = await r.json();
      } catch {
        /* empty */
      }
      return { status: r.status, j };
    };
    return { id: u.id, call };
  };
  try {
    const A = await user(1, ['ray', 'flint']);
    const join = await A.call('POST', '/api/prime/league/join', { accept: true, rules: LEAGUE_RULES_VERSION });
    check('a test PRIME ID joins the league on the copy', join.status === 200 && join.j?.joined === true, JSON.stringify(join.j).slice(0, 200));
    const prof = async () => (await admin.collection('league_profiles').getFullList({ filter: `owner = "${A.id}"` }))[0];
    const p0 = await prof();
    const set = (o: Record<string, unknown>) => admin.collection('league_profiles').update(p0.id, { stats: { ...(p0.stats || {}), bestStep: 0 }, ...o });
    await set({ tokens: 3000, peak: 0, rp: 0 });
    const me0 = (await A.call('GET', '/api/prime/league/me')).j;
    check(`/me: FIGHTER PROGRESSION from the server — step ${me0.progression?.step}, cap level ${(me0.progression?.cap ?? -1) + 1}, prices ${me0.progression?.cost?.join('/')}`, me0.progression?.on === true && me0.progression.step === 1 && me0.progression.cap === 0 && JSON.stringify(me0.progression.cost) === JSON.stringify(LEAGUE.upgrades.cost));
    const r0 = await A.call('POST', '/api/prime/league/upgrade', { fighter: 'flint', op: op() });
    check('step 1: FLINT\'s level 2 is locked (409 rank_locked, need step 3), nothing charged', r0.status === 409 && r0.j?.code === 'rank_locked' && r0.j.need === 3 && (await prof()).tokens === 3000);
    await set({ peak: 650, rp: 650 });
    const same = op();
    const dup = await Promise.all([0, 1, 2].map(() => A.call('POST', '/api/prime/league/upgrade', { fighter: 'flint', op: same })));
    const r2 = await A.call('POST', '/api/prime/league/upgrade', { fighter: 'flint', op: op() });
    check(`step 6: one request sent three times → one level (${LEAGUE.upgrades.cost[0]} tokens); the next level for ${LEAGUE.upgrades.cost[1]}`, dup.filter((r) => r.j?.ok && !r.j.duplicate).length === 1 && r2.j?.level === 2 && (await prof()).tokens === 3000 - LEAGUE.upgrades.cost[0] - LEAGUE.upgrades.cost[1]);
    const t1 = (await prof()).tokens;
    const race = await Promise.all([0, 1, 2, 3, 4].map(() => A.call('POST', '/api/prime/league/upgrade', { fighter: 'flint', op: op() })));
    const won = race.filter((r) => r.status === 200 && r.j?.ok && !r.j.duplicate).length;
    const lvl = (await admin.collection('league_upgrades').getFullList({ filter: `owner = "${A.id}" && fighter = "flint"` }))[0]?.level;
    check(`five requests racing at the cap (level 5 at step 6): ${won} won, level ${lvl + 1} shown, charged once per level (${race.map((r) => r.j?.code ?? r.status).join(',')})`, lvl <= 4 && lvl === 2 + won && (await prof()).tokens === t1 - LEAGUE.upgrades.cost.slice(2, 2 + won).reduce((a, b) => a + b, 0));
    const notOwned = await A.call('POST', '/api/prime/league/upgrade', { fighter: 'ace', op: op() });
    check('a fighter the account does not own → 400 fighter_not_owned', notOwned.status === 400 && notOwned.j?.code === 'fighter_not_owned');
    // a league duel with FLINT and BROADSIDE on PIRATE BROADCAST: the server takes the deck and the set; PvP at ×1
    const start = await A.call('POST', '/api/prime/league/match/start', { mode: 'duel', fighter: 'flint', deck: FIGHTERS.flint.defaultDeck, sim: SIM_VERSION, op: op(), arena: 'pirate' });
    const m = start.j?.match;
    check(`a league duel with FLINT's deck (BROADSIDE in it) on PIRATE BROADCAST is accepted; the snapshot is ×1 on both sides (levels are PvE only): ${m?.arena}, ${m?.hpMult?.join('/')}`, start.status === 200 && m?.arena === 'pirate' && m.attacker.fighter === 'flint' && m.attacker.deck.includes('broadside') && m.attacker.level === 0 && m.hpMult.join() === '1,1' && m.dmgMult.join() === '1,1', JSON.stringify(start.j).slice(0, 200));
    if (m) await A.call('POST', `/api/prime/league/match/${m.id}/finish`, { inputs: [[0, -1]] });
  } finally {
    for (const id of made) {
      for (const c of ['league_upgrades', 'league_ledger', 'league_matches', 'league_profiles', 'league_defense', 'saves', 'save_history', 'consents', 'profiles']) {
        try {
          const rows = await admin.collection(c).getFullList({ filter: c === 'consents' || c === 'profiles' ? `user = "${id}"` : c === 'league_matches' ? `attacker = "${id}"` : `owner = "${id}"` });
          for (const r of rows) await admin.collection(c).delete(r.id);
        } catch {
          /* a collection without that field */
        }
      }
      await admin.collection('users').delete(id).catch(() => null);
    }
    console.log(`  test accounts removed: ${made.length}`);
  }
  console.log(`\nprogression-remote: ${failed ? 'FAILED' : 'OK'} (${passed} passed, ${failed} failed)`);
  proc.exit(failed ? 1 : 0);
}
void main();
