// Headless checks for Alpha 1.8.8 — PRIME SHOP (npm run shop): the catalog of seven items, honest
// prices and no payment, ownership kept apart from trying on and from the save, the server's save
// rules, the two skins (base fighters untouched, same skeleton, muzzles and animation), the four
// shop cosmetics and LUCIEN's seasonal states on fixture clocks. In-memory saves, no browser.
import { Vector3 } from 'three';
import { COSMETICS, type CosmeticId } from '../src/config/cosmetics.config';
import { EVENTS } from '../src/config/events.config';
import { FIGHTERS } from '../src/config/fighters';
import { LOOKS } from '../src/config/looks';
import {
  BUNDLE_ITEMS,
  SALE_ITEMS,
  SHOP_CATEGORIES,
  SHOP_ITEMS,
  SHOP_PRICES_RUB,
  SHOP_PRICE_STATUS,
  SHOP_PROMOS,
  SHOP_PRICES_APPROVED_LATER,
  MINOR_PURCHASES,
  approvedPriceRub,
  receiptNameOf,
  rubToKop,
  SHOP_SALES_OPEN,
  SKINS,
  SKU_OF_COSMETIC,
  SKU_OF_SKIN,
  type ShopSku,
  type SkinId,
} from '../src/config/shop.config';
import { Rng } from '../src/core/math';
import { GOODS_R5, OFFER_R6_PLAN, SHOP_OFFERS, currentOffer, offerSells } from '../src/config/offer.config';
import { RARITY_LABEL, RARITY_ORDER } from '../src/config/cosmetics.config';
import { devGrant, ownsPaid, paidSource, setEntitlements } from '../src/meta/entitlements';
import { EventManager } from '../src/meta/EventManager';
import { defaultSave, sanitize, type SaveData, type SaveSystem } from '../src/meta/SaveSystem';
import { Shop } from '../src/meta/Shop';
import { DASH_FX, VICTORY_FX } from '../src/render/cosmeticFx';
import { EYESHADE, getRigGeometry } from '../src/render/FighterModel';
import { defaultInput, FighterAnimator, type AnimInput } from '../src/render/FighterAnimator';
import { defForLook, ModelCache } from '../src/render/ModelCache';
import type { FighterRig } from '../src/render/FighterModel';
import { canonicalJSON, cloudCopyOf, readCloudText } from '../src/net/cloudSave';
import { olderSave, save176 } from './lib/fixtures';
import { rigPrint } from './lib/rigPrint';
import { cp, fs, nodeModule, os, path, proc } from './lib/node';
import { ROOT } from './lib/backendKit';

/* eslint-disable @typescript-eslint/no-explicit-any */

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? ' — ' + detail : ''}`);
}
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8') as string;

class MemSave {
  data: SaveData = defaultSave();
  saves = 0;
  save(): void {
    this.saves++;
    this.data = sanitize(JSON.parse(JSON.stringify(this.data))); // round-trip like localStorage
  }
  get persistent(): boolean {
    return true;
  }
  reset(): void {
    this.data = defaultSave();
  }
}
const T = (iso: string) => Date.parse(iso);
const OFFER_AT = '2026-11-07T12:00:00Z';
function world(at: string, data?: SaveData) {
  const store = new MemSave();
  if (data) store.data = data;
  let now = T(at);
  const events = new EventManager(store as unknown as SaveSystem, { clock: () => now });
  // 1.9.7: the offer revisions are read at a fixed moment — 07.11.2026 12:00 UTC, revision 4 in force (the day these
  // expectations were written); they no longer move with the real date (revision 5 took effect on 08.11.2026)
  const shop = new Shop(store as unknown as SaveSystem, events, events.collection, { offerClock: () => T(OFFER_AT) });
  return { store, events, shop, col: events.collection, setNow: (iso: string) => ((now = T(iso)), events.refresh()) };
}
// the seven items sold since 1.8.8 / 1.9.4 (approved prices) …
const ALL_SKUS: ShopSku[] = ['skin_ray_neon_runner', 'skin_bruno_casino_boss', 'fx_prime_broadcast', 'fx_phantom_dash', 'fx_golden_confetti', 'fx_vhs_card_frame', 'fighter_lucien'];
// … and Alpha 1.9.5 Part 1: two skins, six effects (prices PROPOSED) and three Halloween items sold after their season
const NEW_SKINS_195: ShopSku[] = ['skin_nika_stage_idol', 'skin_vega_star_pilot'];
const NEW_FX_195: ShopSku[] = ['fx_studio_spotlights', 'fx_neon_fireworks', 'fx_glitch_dash', 'fx_comet_trail', 'fx_arcade_frame', 'fx_holo_foil'];
const SEASON_195: ShopSku[] = ['season_halloween_cards', 'season_spooky_broadcast', 'season_pumpkin_victory'];
const NEW_195: ShopSku[] = [...NEW_SKINS_195, ...NEW_FX_195, ...SEASON_195];
const CATALOG_ORDER: ShopSku[] = ['skin_ray_neon_runner', 'skin_bruno_casino_boss', ...NEW_SKINS_195, 'fx_prime_broadcast', 'fx_phantom_dash', 'fx_golden_confetti', 'fx_vhs_card_frame', ...NEW_FX_195, ...SEASON_195, 'fighter_lucien'];
// … and Alpha 1.9.7: WINTER SHOWDOWN's four items and CRAX, sold after their season — NO price yet (the owner's decision)
const WINTER_197: ShopSku[] = ['season_clockwork_gold', 'season_candy_comet', 'season_frostlight_live', 'season_midnight_confetti', 'fighter_crax'];
const PAID: CosmeticId[] = ['frame_prime_broadcast', 'dash_prime_phantom', 'victory_golden_confetti', 'card_vhs'];
// … and Alpha 1.9.8 — CONTENT EXPANSION: two epic skins (KAI, RINA), 149 ₽ each, right after the 1.9.5 skins
const SKINS_198: ShopSku[] = ['skin_kai_cue_master', 'skin_rina_dune_mirage'];
const CATALOG_198: ShopSku[] = [...CATALOG_ORDER.slice(0, 4), ...SKINS_198, ...CATALOG_ORDER.slice(4), ...WINTER_197];
// … and Beta 2.7.5: ACE — BLACK TIE, the second legendary skin (189 ₽, the owner's approval of 27.11.2026), after the skins
const SKINS_275: ShopSku[] = ['skin_ace_black_tie'];
const CATALOG_275: ShopSku[] = [...CATALOG_198.slice(0, 6), ...SKINS_275, ...CATALOG_198.slice(6)];

// ------------------------------------------------------------------ the catalog
{
  check('catalog: the seven approved items, the eleven of 1.9.5 Part 1, the two skins of 1.9.8 and BLACK TIE of 2.7.5 (after the other skins) and the five of WINTER SHOWDOWN (1.9.7), in catalog order', SHOP_ITEMS.length === 26 && SHOP_ITEMS.map((i) => i.sku).join() === CATALOG_275.join());
  check('catalog: sku ids are unique', new Set(SHOP_ITEMS.map((i) => i.sku)).size === 26);
  // Beta 2.7.5 — the owner's brief «BETA 2.7.5 VFX REWORK & LEGENDARY ACE»: one LEGENDARY skin of ACE for 189 ₽ (final)
  const bt = SHOP_ITEMS.find((i) => i.sku === 'skin_ace_black_tie');
  check('2.7.5 BLACK TIE: one new skin of ACE — LEGENDARY, 189 ₽, APPROVED (27.11.2026), a new arrival on the shop\'s front, a 3D look (fitting room «model»), the test price 10 ₽', !!bt && bt.rarity === 'legendary' && bt.category === 'skins' && bt.skin === 'ace_black_tie' && bt.fighter === 'ace' && bt.preview === 'model' && bt.isNew === true && bt.featured === true && SHOP_PRICES_RUB.skin_ace_black_tie === 189 && SHOP_PRICE_STATUS.skin_ace_black_tie === 'approved' && approvedPriceRub('skin_ace_black_tie') === 189 && SHOP_PRICES_APPROVED_LATER.skin_ace_black_tie === '2026-11-27' && SKINS.ace_black_tie.fighter === 'ace' && SKINS.ace_black_tie.look === 'ace_black_tie');
  check('2.7.5 BLACK TIE: sold under the universal offer in force (№ 7, no list) like every priced item — in no list of revisions 1–5; a buyer of 14–17 may buy it (189 ≤ 299 ₽ an item); its receipt name is a look\'s', SHOP_OFFERS.filter((o) => o.revision <= 5).every((o) => !offerSells(o, 'skin_ace_black_tie')) && offerSells(SHOP_OFFERS.find((o) => o.revision === 7)!, 'skin_ace_black_tie') && 189 <= MINOR_PURCHASES.itemMaxRub && receiptNameOf(bt!) === 'Цифровой облик бойца ACE: BLACK TIE для игры PRIME TIME: SHOWDOWN');
  check('2.7.5 BLACK TIE: its own look built on ACE (base), the same revolver — never a recolour: its own jacket (blacktie), hair (sidepart), shoes, accessory (watch) and the revolver\'s decoration', LOOKS.ace_black_tie.base === 'ace' && LOOKS.ace_black_tie.weapon === LOOKS.ace.weapon && LOOKS.ace_black_tie.top.style === 'blacktie' && LOOKS.ace.top.style !== 'blacktie' && LOOKS.ace_black_tie.hair.style === 'sidepart' && LOOKS.ace.hair.style !== 'sidepart' && LOOKS.ace_black_tie.weaponDeco === 'blacktie' && LOOKS.ace_black_tie.accessories.includes('watch') && Object.values(LOOKS).filter((l) => l.top.style === 'blacktie').length === 1);
  // 1.9.8 — the owner's brief of 13.11.2026, section 5
  const k198 = SHOP_ITEMS.filter((i) => SKINS_198.includes(i.sku));
  check('1.9.8 skins: exactly two — KAI: CUE MASTER and RINA: DUNE MIRAGE, epic, 149 ₽ each, APPROVED (13.11.2026), new arrivals, a 3D look of an existing fighter (fitting room «model»)', k198.length === 2 && k198.every((i) => i.rarity === 'epic' && i.category === 'skins' && i.preview === 'model' && i.isNew === true && SHOP_PRICES_RUB[i.sku] === 149 && SHOP_PRICE_STATUS[i.sku] === 'approved' && approvedPriceRub(i.sku) === 149 && SHOP_PRICES_APPROVED_LATER[i.sku] === '2026-11-13') && SKINS.kai_cue_master.fighter === 'kai' && SKINS.rina_dune_mirage.fighter === 'rina');
  check('1.9.8 skins: their own looks built on the fighter (base), the same weapon — never a recolour (their own cut, accessories and weapon decoration)', LOOKS.kai_cue_master.base === 'kai' && LOOKS.rina_dune_mirage.base === 'rina' && LOOKS.kai_cue_master.weapon === LOOKS.kai.weapon && LOOKS.rina_dune_mirage.weapon === LOOKS.rina.weapon && LOOKS.kai_cue_master.top.style !== LOOKS.kai.top.style && LOOKS.rina_dune_mirage.top.style !== LOOKS.rina.top.style && !!LOOKS.kai_cue_master.weaponDeco && !!LOOKS.rina_dune_mirage.weaponDeco && Object.values(LOOKS).filter((l) => l.top.style === 'hustler' || l.top.style === 'nomad').length === 2);
  check('1.9.8 skins: sold under the universal offer № 6 (no list) — in no list of revisions 1–5; a buyer of 14–17 may buy them (149 ≤ 299 ₽ an item)', SHOP_OFFERS.filter((o) => o.revision <= 5).every((o) => SKINS_198.every((s) => !offerSells(o, s))) && SKINS_198.every((s) => offerSells({ ...OFFER_R6_PLAN, url: '', sha256: '', effectiveFrom: '2026-11-13' }, s)) && 149 <= MINOR_PURCHASES.itemMaxRub);
  check('1.9.8 skins: the receipt name of a look («Цифровой облик бойца …»), the winter items and every other price unchanged', k198.every((i) => receiptNameOf(i) === `Цифровой облик бойца ${i.name} для игры PRIME TIME: SHOWDOWN`) && WINTER_197.map((s) => SHOP_PRICES_RUB[s]).join() === '49,59,69,69,249' && [...ALL_SKUS, ...NEW_195].map((s) => SHOP_PRICES_RUB[s]).join() === '99,149,49,49,49,49,249,149,149,69,69,59,59,49,49,49,49,59');
  check('1.9.7 WINTER SHOWDOWN after the season: the owner\'s prices (Р-25, 12.11.2026) — CRAX 249, CLOCKWORK GOLD 49, CANDY COMET 59, FROSTLIGHT LIVE 69, MIDNIGHT CONFETTI 69 ₽, approved; in no list of revisions 1–5; WINTER CHAMPION has no sku', WINTER_197.map((s) => SHOP_PRICES_RUB[s]).join() === '49,59,69,69,249' && WINTER_197.every((s) => SHOP_PRICE_STATUS[s] === 'approved' && approvedPriceRub(s) === SHOP_PRICES_RUB[s] && SHOP_PRICES_APPROVED_LATER[s] === '2026-11-12' && SHOP_OFFERS.filter((o) => o.revision <= 5).every((o) => Array.isArray(o.items) && !o.items.includes(s))) && !SHOP_ITEMS.some((i) => i.cosmetic === 'title_winter_champion'));
  // 1.9.7 (the owner, 13.11.2026): revision 6 is UNIVERSAL — no list of goods; the shop's catalog and approved prices decide
  // (before the owner's approval revision 6 is only planned; at the release legal:release registers it — both states pass)
  const r5 = SHOP_OFFERS.find((o) => o.revision === 5)!;
  const r6 = SHOP_OFFERS.find((o) => o.revision === 6);
  check(`1.9.7 revision 6 (${r6 ? 'registered at the release' : 'prepared, not registered'}): universal terms — no Appendix list (items absent), sells characters, the same limits for 14–17 as № 5${r6 ? '; revision 5 kept at offer-r5.html' : '; its date is the release\'s'}`, !('items' in OFFER_R6_PLAN) && !('effectiveFrom' in OFFER_R6_PLAN) && OFFER_R6_PLAN.revision === 6 && OFFER_R6_PLAN.fighters === true && OFFER_R6_PLAN.minors === true && JSON.stringify(OFFER_R6_PLAN.minorLimits) === JSON.stringify(r5.minorLimits) && (r6 ? !r6.items && /legal\/ru\/offer(-r6)?\.html$/.test(r6.url) && (/legal\/ru\/offer\.html$/.test(r6.url) || SHOP_OFFERS.some((o) => o.revision === 7 && /legal\/ru\/offer\.html$/.test(o.url))) && /legal\/ru\/offer-r5\.html$/.test(r5.url) && /^[0-9a-f]{64}$/.test(r6.sha256) : /legal\/ru\/offer\.html$/.test(r5.url)));
  check('1.9.7 a universal revision sells any catalog item with an approved price; a listed revision only its list (offerSells)', offerSells({ ...OFFER_R6_PLAN, url: '', sha256: '', effectiveFrom: '2026-11-20' }, 'fighter_crax') && offerSells({ ...OFFER_R6_PLAN, url: '', sha256: '', effectiveFrom: '2026-11-20' }, 'season_midnight_confetti') && !offerSells(r5, 'fighter_crax'));
  check('1.9.7 promotions: none configured yet; a promotion is checked when the server rules are built (an approved item, lower price, real window)', SHOP_PROMOS.length === 0 && /SHOP_PROMOS \$\{p\.sku\}: an approved item, a lower whole-kopeck price/.test(read('scripts/backend.ts')) && /function promoKop\(sku, t\)/.test(read('backend/pb_hooks/lib/payments.js')));
  check(
    'catalog: the names',
    SHOP_ITEMS.map((i) => i.name).join('|') ===
      'RAY: NEON RUNNER|BRUNO: CASINO BOSS|NIKA: STAGE IDOL|VEGA: STAR PILOT|KAI: CUE MASTER|RINA: DUNE MIRAGE|ACE: BLACK TIE|PRIME BROADCAST|PHANTOM DASH|GOLDEN CONFETTI|VHS CARD FRAME|STUDIO SPOTLIGHTS|NEON FIREWORKS|GLITCH DASH|COMET TRAIL|ARCADE CABINET|HOLO FOIL|HALLOWEEN CARD STYLE|SPOOKY BROADCAST|PUMPKIN VICTORY|LUCIEN: THE NIGHT STAR|CLOCKWORK GOLD|CANDY COMET|FROSTLIGHT LIVE|MIDNIGHT CONFETTI|CRAX: THE MIDNIGHT GUARD',
  );
  // 1.9.5: one item, one id — the Halloween items sold after the season are the exchange's own cosmetics
  const exch = new Set(EVENTS.flatMap((e) => e.shop.map((x) => x.cosmetic)));
  check('1.9.5 catalog: the seasonal effects are the exchange\'s own items (same cosmetic ids, source «season») — no copy, no second id', SEASON_195.every((s) => { const c = SHOP_ITEMS.find((i) => i.sku === s)!.cosmetic!; return exch.has(c) && COSMETICS[c].source === 'season' && !COSMETICS[c].paid; }) && new Set(SHOP_ITEMS.map((i) => i.cosmetic).filter(Boolean)).size === SHOP_ITEMS.filter((i) => i.cosmetic).length);
  // 1.9.5 (Р-18, Р-19 — the owner, 06.11.2026): the eleven prices APPROVED; sold only under an offer revision that lists them
  check('1.9.5 prices: the eleven new items APPROVED by the owner on 06.11.2026 — NIKA 149, VEGA 149, SPOTLIGHTS 69, FIREWORKS 69, GLITCH 59, COMET 59, ARCADE 49, HOLO 49, HALLOWEEN CARD 49, SPOOKY 49, PUMPKIN VICTORY 59 ₽', NEW_195.every((s) => SHOP_PRICE_STATUS[s] === 'approved' && approvedPriceRub(s) === SHOP_PRICES_RUB[s] && SHOP_PRICES_APPROVED_LATER[s] === '2026-11-06') && NEW_195.map((s) => SHOP_PRICES_RUB[s]).join() === '149,149,69,69,59,59,49,49,49,49,59');
  // (Р-20 approved 06.11.2026: revision 5 registered for 08.11.2026 09:00 Moscow time — the exact moment)
  check('1.9.5 the new items are in no revision 1–4 (Appendix 1) — only in revision 5 (GOODS_R5 = the whole catalog), in force from 2026-11-08T06:00:00Z; the seven of № 4 keep their prices', SHOP_OFFERS.filter((o) => o.revision <= 4).every((o) => NEW_195.every((s) => !offerSells(o, s))) && SHOP_OFFERS.find((o) => o.revision === 4)!.items!.join() === ALL_SKUS.join() && GOODS_R5.join() === CATALOG_ORDER.join() && SHOP_OFFERS.find((o) => o.revision === 5)?.items === GOODS_R5 && SHOP_OFFERS.find((o) => o.revision === 5)?.effectiveFrom === '2026-11-08T06:00:00Z' && ALL_SKUS.map((s) => SHOP_PRICES_RUB[s]).join() === '99,149,49,49,49,49,249');
  check('1.9.5 PURPLE PHANTOM is not in PRIME SHOP (an exclusive Halloween reward), PHANTOM DASH unchanged (49 ₽, its own id)', !SHOP_ITEMS.some((i) => i.cosmetic === 'dash_phantom') && SHOP_ITEMS.find((i) => i.sku === 'fx_phantom_dash')!.cosmetic === 'dash_prime_phantom' && SHOP_PRICES_RUB.fx_phantom_dash === 49);
  // (Beta 2.0: + «bundles» — only the bundles are in it, every single item stays in one of the three)
  check('catalog: three item categories (skins, effects, fighters) + bundles, every single item in one of the three, the bundles in theirs, none empty', SHOP_CATEGORIES.map((c) => c.id).join() === 'skins,effects,fighters,bundles' && SHOP_ITEMS.every((i) => ['skins', 'effects', 'fighters'].includes(i.category)) && BUNDLE_ITEMS.every((b) => b.category === 'bundles' && !!b.bundle) && SHOP_CATEGORIES.every((c) => SALE_ITEMS.some((i) => i.category === c.id)));
  check('catalog: every card has a type line, a description and what changes', SHOP_ITEMS.every((i) => i.kind && i.desc.length > 40 && i.highlights.length >= 3));
  check('catalog: skins point to existing fighters, cosmetics to PRIME SHOP items (or 1.9.5: an exchange\'s seasonal item) in the collection, LUCIEN to the seasonal star', SHOP_ITEMS.every((i) => (i.skin ? SKINS[i.skin].fighter === i.fighter && i.category === 'skins' : i.cosmetic ? ((COSMETICS[i.cosmetic].paid === true && COSMETICS[i.cosmetic].source === 'shop') || (exch.has(i.cosmetic) && COSMETICS[i.cosmetic].source === 'season')) && i.category === 'effects' : (i.fighter === 'lucien' || i.fighter === 'crax') && !!FIGHTERS[i.fighter].seasonal)));
  check('catalog: each sku sells one thing (lookups both ways)', PAID.every((c) => SHOP_ITEMS.find((i) => i.sku === SKU_OF_COSMETIC[c])?.cosmetic === c) && Object.values(SKINS).every((s) => SHOP_ITEMS.find((i) => i.sku === SKU_OF_SKIN[s.id])?.skin === s.id));
  // 1.8.8 final: the owner approved six prices on 23.10.2026 (item by item); LUCIEN's stays only proposed
  check('prices: approved by the owner item by item — RAY 99, BRUNO 149, PRIME BROADCAST 49, PHANTOM DASH 49, GOLDEN CONFETTI 49, VHS CARD FRAME 49 ₽', ALL_SKUS.map((s) => SHOP_PRICES_RUB[s]).join() === '99,149,49,49,49,49,249' && ALL_SKUS.filter((s) => s !== 'fighter_lucien').every((s) => SHOP_PRICE_STATUS[s] === 'approved' && approvedPriceRub(s) === SHOP_PRICES_RUB[s]));
  check('prices: LUCIEN 249 ₽ APPROVED by the owner on 05.11.2026 (1.9.4) — the documents name that day apart from the six of 23.10.2026; sold only after his event and under an offer that sells characters (the server checks)', SHOP_PRICE_STATUS.fighter_lucien === 'approved' && approvedPriceRub('fighter_lucien') === 249 && SHOP_PRICES_APPROVED_LATER.fighter_lucien === '2026-11-05');
  check('this release may sell (1.8.9: the server\'s LIVE mode and PRIME_SHOP_SALES decide) and the offer link points to the real installed page (public/legal/ru/offer.html)', SHOP_SALES_OPEN === true && SHOP_OFFERS.every((o) => fs.existsSync(path.join(ROOT, 'public', o.url.replace(/^https:\/\/primetimeshowdown\.online\//, '')))) && (currentOffer() === null || /\/legal\/ru\/offer(-r\d+)?\.html$/.test(currentOffer()!.url)));
  const w = world('2026-10-22T12:00:00Z');
  check('prices: the shop shows the approved price («99 ₽», «149 ₽», «49 ₽») — and «ПОКА НЕ В ПРОДАЖЕ» while real sales are closed', SHOP_ITEMS.filter((i) => (!i.fighter || i.skin) && ALL_SKUS.includes(i.sku)).every((i) => w.shop.state(i).price === `${SHOP_PRICES_RUB[i.sku]} ₽` && w.shop.state(i).status === 'soon' && w.shop.state(i).chip === 'ПОКА НЕ В ПРОДАЖЕ'), SHOP_ITEMS.map((i) => w.shop.state(i).price).join('|'));
  check('1.9.5 an approved new item waiting for its revision: its approved price, «ПОКА НЕ В ПРОДАЖЕ», not selling — and not listed on the official site (Shop.listed)', [...NEW_SKINS_195, ...NEW_FX_195].every((s) => { const it = SHOP_ITEMS.find((i) => i.sku === s)!; const st = w.shop.state(it); return st.price === `${SHOP_PRICES_RUB[s]} ₽` && st.status === 'soon' && st.chip === 'ПОКА НЕ В ПРОДАЖЕ' && !w.shop.selling(s) && w.shop.awaitsOffer(it) && !w.shop.listed(it); }));
  // …a server that sells everything else, with no charge for them (the 1.9.5 server under revision 4): the note names the revision
  const live = Object.fromEntries(SHOP_ITEMS.map((i) => [i.sku, rubToKop(approvedPriceRub(i.sku))]));
  const charge = Object.fromEntries(SHOP_ITEMS.map((i) => [i.sku, offerSells(currentOffer(T(OFFER_AT)), i.sku) ? rubToKop(approvedPriceRub(i.sku)) : null]));
  w.shop.setServer({ selling: true, env: 'live', pricesKop: live, chargeKop: charge });
  const nk = w.shop.state(SHOP_ITEMS.find((i) => i.sku === 'skin_nika_stage_idol')!);
  check('1.9.5 …on a live server selling the rest: «ПОКА НЕ В ПРОДАЖЕ 149 ₽», the note says the offer revision with this item opens it — never «sales are closed»', nk.status === 'soon' && nk.price === '149 ₽' && /вступит в силу редакция оферты PRIME SHOP с этим товаром/.test(nk.note) && !/Продажи PRIME SHOP пока не открыты/.test(nk.note), nk.note);
  w.shop.setServer(null);
  // no fake payment: a purchase request never succeeds, never grants, never creates anything
  const before = JSON.stringify(w.store.data);
  const refusals = ALL_SKUS.flatMap((s) => [w.shop.requestPurchase(s, false), w.shop.requestPurchase(s, true)]);
  check('purchase: every request is refused with a reason (guest and signed in), nothing is owned after it', refusals.every((r) => r.ok === false && r.message.length > 10) && ALL_SKUS.every((s) => !ownsPaid(s)));
  check('purchase: a request writes nothing to the save', JSON.stringify(w.store.data) === before && w.store.saves === 0);
  const shopTs = read('src/meta/Shop.ts');
  const screenTs = read('src/ui/screens/ShopScreen.ts');
  // (1.8.8 stage 4: payments live in PRIME CHECKOUT and the server — the shop itself stays free of them)
  const noComments = (t: string) => t.replace(/^\s*(\/\/|\*).*$/gm, '');
  check('no payment code in the shop itself: no network, no payment provider, no entitlement setter (PRIME CHECKOUT and the server do that)', !/fetch\(|XMLHttpRequest|auth\.robokassa|robokassa\.js|RK\.|setEntitlements\(/i.test(noComments(screenTs)) && !/fetch\(|XMLHttpRequest|auth\.robokassa|robokassa\.js|RK\.|setEntitlements\(/i.test(noComments(shopTs)));
  check('no free-grant button: devGrant only from the dev-build hook (?shopgrant), never from a screen', !/devGrant|devShopGrant/.test(screenTs) && /import\.meta\.env\.DEV\) devShopGrant/.test(read('src/game/Game.ts')) && /if \(!import\.meta\.env\?\.DEV/.test(read('src/meta/entitlements.ts')));
  check('dev grant is inert outside a dev build (here: no Vite env)', devGrant(['skin_ray_neon_runner']) === false && !ownsPaid('skin_ray_neon_runner'));
  // nothing in the game hands a paid item out: the ids appear only in the catalog, the looks and the
  // visual mappings — no event exchange, career stage, boss reward or achievement names them
  const walk = (dir: string): string[] => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e: any) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.ts$/.test(e.name) ? [path.join(dir, e.name)] : []));
  const srcFiles = walk('src');
  // (1.9.5: and the six new PRIME SHOP cosmetics and skins; shopArt.ts maps frames / card styles to their CSS for the previews)
  const paidIds = /frame_prime_broadcast|dash_prime_phantom|victory_golden_confetti|card_vhs|skin_ray_neon_runner|skin_bruno_casino_boss|fx_prime_broadcast|fx_phantom_dash|fx_golden_confetti|fx_vhs_card_frame|frame_arcade|card_holo|dash_glitch|dash_comet|victory_studio_spotlights|victory_neon_fireworks|skin_nika_stage_idol|skin_vega_star_pilot|fx_studio_spotlights|fx_neon_fireworks|fx_glitch_dash|fx_comet_trail|fx_arcade_frame|fx_holo_foil/;
  // (Beta 2.0: effectArt.ts maps the effects to the owner's preview pictures — a picture table, nothing more; checked below)
  // (Beta 2.2 mini hotfix: the frame / card-style map moved from shopArt.ts to styleDemo.ts — the same CSS-name table, used
  // for the real previews in MY COLLECTION and events; checked below like effectArt.ts)
  const allowed = ['src/config/cosmetics.config.ts', 'src/config/shop.config.ts', 'src/config/offer.config.ts', 'src/game/ThemeManager.ts', 'src/render/cosmeticFx.ts', 'src/ui/shopArt.ts', 'src/ui/effectArt.ts', 'src/ui/styleDemo.ts'];
  const leaks = srcFiles.filter((f) => paidIds.test(read(f)) && !allowed.includes(f.split(path.sep).join('/')));
  check('no reward path names a paid item (events, career, boss, achievements, modes)', leaks.length === 0, leaks.join());
  check('the effect preview table only draws: no ownership, grant, save or network code in effectArt.ts', !/grant|entitle|owns|setEquipped|save\.|fetch\(|import .*meta\//i.test(noComments(read('src/ui/effectArt.ts'))));
  check('the frame / card-style preview table only draws: no ownership, grant, save or network code in styleDemo.ts', !/grant|entitle|owns|setEquipped|save\.|fetch\(|import .*meta\//i.test(noComments(read('src/ui/styleDemo.ts'))));
  const setters = srcFiles.filter((f) => /setEntitlements\(|devGrant\(/.test(read(f).replace(/^\s*(\/\/|\*).*$/gm, '')) && !/entitlements\.ts$|Shop\.ts$/.test(f));
  // 1.8.8 stage 4: the one caller of setEntitlements is the accounts layer, with the SERVER's answer for the signed-in PRIME ID
  check('ownership changes only through entitlements.ts: setEntitlements only from AccountRuntime (the server\'s answer), devGrant only from the dev hook', setters.length === 1 && /src[\\/]game[\\/]AccountRuntime\.ts$/.test(setters[0]), setters.join());
}

// ------------------------------------------------------------------ the four cosmetics
{
  const slots = PAID.map((id) => COSMETICS[id].slot).join();
  check('cosmetics: four new ids in the existing slots (frame, dash, victory, card style)', slots === 'broadcastFrame,dashFx,victoryFx,cardStyle');
  check('cosmetics: their own ids — the seasonal PURPLE PHANTOM / PUMPKIN VICTORY / SPOOKY / pumpkin cards stay separate', !PAID.some((id) => ['dash_phantom', 'victory_pumpkin', 'frame_spooky', 'card_pumpkin'].includes(id)) && ['dash_phantom', 'victory_pumpkin', 'frame_spooky', 'card_pumpkin'].every((id) => id in COSMETICS && !COSMETICS[id as CosmeticId].paid));
  check('cosmetics: each plays its own effect (dash → prime, victory → gold), the seasonal ones keep theirs', DASH_FX.dash_prime_phantom === 'prime' && DASH_FX.dash_phantom === 'phantom' && VICTORY_FX.victory_golden_confetti === 'gold' && VICTORY_FX.victory_pumpkin === 'pumpkin');
  const theme = read('src/game/ThemeManager.ts');
  check('cosmetics: the frame and the card style reach the page (data-frame="prime", data-card-style="vhs")', /frame_prime_broadcast'\) root\.dataset\.frame = 'prime'/.test(theme) && /card_vhs'\) root\.dataset\.cardStyle = 'vhs'/.test(theme));
  const css = read('src/styles/main.css');
  check('VHS CARD FRAME: frame only — no rule hides or recolours the cost, the icon or the name', !/data-card-style='vhs'\][^{]*\.(gem|ic)\b[^{]*\{/.test(css) && !/\.vhs-set \.card \.(gem|ic)\b/.test(css) && /data-card-style='vhs'\] \.hand-card\.combo-ready/.test(css));
  check('PRIME BROADCAST: the frame never takes taps and sits on the screen edges', /:root\[data-frame='prime'\] \.bc-frame,[\s\S]{0,80}\{[\s\S]{0,200}pointer-events: none !important;/.test(css));
  const fx = read('src/render/cosmeticFx.ts');
  const bv = read('src/render/BattleView.ts');
  check('effects: pure visuals — the cosmetic effects touch only the VFX pools, not the match', !/Match|FighterSim|combat\//.test(fx.replace(/^\/\/.*$/gm, '')) && /dashBurst\(this\.vfx, rng, s\.dashFx, dc, e\.fromX, e\.fromZ, e\.toX, e\.toZ(, e\.side === this\.me \? this\.after : undefined)?\)/.test(bv));
}

// ------------------------------------------------------------------ ownership vs try-on vs the save
{
  setEntitlements([]);
  const w = world('2026-10-22T12:00:00Z');
  const ray = SHOP_ITEMS[0];
  // 1.9.5: the catalog lists the approved items and the seasonal ones; a proposed item only in development / on staging
  check('guest: sees the ten listed items (seven approved + three seasonal) with an honest state — proposed new items are not listed outside dev / staging', w.shop.states().length === 10 && w.shop.states().every((s) => s.chip && s.price && s.note) && w.shop.states().every((s) => ALL_SKUS.includes(s.item.sku) || SEASON_195.includes(s.item.sku)));
  check('guest: no card says «Приобретено», «НАДЕТО» or «В КОЛЛЕКЦИИ» without real ownership', w.shop.states().every((s) => !s.owned && s.price !== 'Приобретено' && s.chip !== 'НАДЕТО' && s.chip !== 'В КОЛЛЕКЦИИ'));
  check('not owned: a skin cannot be worn, the fighter keeps the standard look', !w.shop.setSkin('ray', 'ray_neon_runner') && w.shop.lookFor('ray') === 'ray' && w.store.saves === 0);
  check('not owned: a shop cosmetic cannot be worn or granted by the collection', !w.col.setEquipped('card_vhs', true) && !w.col.grant('card_vhs', 'prime-shop') && w.col.equipped('cardStyle') === null);
  // a forged save: the wardrobe says «wear it», the collection says «owned» — nothing is honoured
  const forged = defaultSave() as any;
  forged.shop = { skins: { ray: 'ray_neon_runner', bruno: 'bruno_casino_boss' }, equip: { cardStyle: 'card_vhs', dashFx: 'dash_prime_phantom' } };
  forged.cosmetics.owned = ['card_vhs', 'dash_prime_phantom', 'frame_spooky'];
  forged.cosmetics.equipped = { cardStyle: 'card_vhs' };
  const clean = sanitize(JSON.parse(JSON.stringify(forged)));
  check('save: paid ids never stay in cosmetics.owned / equipped (only the earned seasonal item survives)', clean.cosmetics.owned.join() === 'frame_spooky' && !clean.cosmetics.equipped.cardStyle);
  check('save: the wardrobe choices load (kept, they are only choices)', clean.shop.skins.ray === 'ray_neon_runner' && clean.shop.equip.cardStyle === 'card_vhs');
  const fw = world('2026-10-22T12:00:00Z', clean);
  check('forged save: still nothing owned or worn — standard looks, standard slots', fw.shop.lookFor('ray') === 'ray' && fw.shop.lookFor('bruno') === 'bruno' && fw.col.equipped('cardStyle') === null && fw.col.equipped('dashFx') === null && !fw.col.owns('card_vhs'));
  const junk = sanitize({ version: 12, shop: { skins: { ray: 'bruno_casino_boss', nika: 'nope', zz: 'ray_neon_runner' }, equip: { cardStyle: 'dash_prime_phantom', dashFx: 'dash_phantom', title: 'x' }, extra: 1 } });
  check('save: unknown or mismatched skin / item ids are dropped, the save still loads', JSON.stringify(junk.shop) === '{"skins":{},"equip":{}}');
  check('save: an old save without the field gets an empty wardrobe', JSON.stringify(sanitize({ version: 11, money: 10 }).shop) === '{"skins":{},"equip":{}}');
  check('save: the schema version is unchanged by PRIME SHOP', defaultSave().version === 12);

  // the server's purchase list (stage 4) is the only way to own: simulated here with setEntitlements
  setEntitlements(['skin_ray_neon_runner', 'fx_vhs_card_frame']);
  const ow = world('2026-10-22T12:00:00Z');
  check('a confirmed purchase is «Приобретено»; worn it is «НАДЕТО»', paidSource('skin_ray_neon_runner') === 'purchase' && ow.shop.state(ray).price === 'Приобретено' && ow.shop.state(ray).chip === 'В КОЛЛЕКЦИИ');
  check('owned skin: worn, saved once, shown everywhere through lookFor', ow.shop.setSkin('ray', 'ray_neon_runner') && ow.store.saves === 1 && ow.shop.lookFor('ray') === 'ray_neon_runner' && ow.shop.state(ray).status === 'equipped' && ow.shop.state(ray).chip === 'НАДЕТО');
  check('a development test grant is never shown as a purchase (the shop and the collection say «тестовый доступ (dev)»)', /const source = paidSource\(item\.sku\);/.test(read('src/meta/Shop.ts')) && /source === 'dev' \? 'Тестовый доступ \(dev\)'/.test(read('src/meta/Shop.ts')) && /const src = g\.shop\.skinSource\(id\);/.test(read('src/ui/screens/CollectionScreen.ts')) && /paidSource\(SKU_OF_SKIN\[id\]\) \?\?/.test(read('src/meta/Shop.ts')) && /src === 'dev' \? 'Тест \(dev\)'/.test(read('src/ui/screens/CollectionScreen.ts')));
  setEntitlements(['skin_ray_neon_runner', 'fx_vhs_card_frame'], true, 'test');
  check('a right from Robokassa\'s TEST mode (staging, the demonstration) is «Тестовая покупка», never «Приобретено» — in the shop and in the collection', paidSource('skin_ray_neon_runner') === 'test' && ow.shop.state(ray).price === 'Тестовая покупка' && /не покупка/.test(ow.shop.state(ray).note) && /src === 'test' \? 'Тестовая покупка'/.test(read('src/ui/screens/CollectionScreen.ts')));
  setEntitlements(['skin_ray_neon_runner', 'fx_vhs_card_frame']);
  check('owned skin: choosing it again writes nothing new (no duplicate records)', ow.shop.setSkin('ray', 'ray_neon_runner') && ow.store.saves === 1 && Object.keys(ow.store.data.shop.skins).length === 1);
  check('a skin only fits its own fighter', !ow.shop.setSkin('bruno', 'ray_neon_runner' as any) && !ow.shop.setSkin('bruno', 'bruno_casino_boss'));
  check('taking it off returns the standard look', ow.shop.setSkin('ray', null) && ow.shop.lookFor('ray') === 'ray' && !('ray' in ow.store.data.shop.skins));
  ow.shop.setSkin('ray', 'ray_neon_runner');
  check('owned cosmetic: worn in its slot from the wardrobe field, never in save.cosmetics', ow.col.setEquipped('card_vhs', true) && ow.col.equipped('cardStyle') === 'card_vhs' && ow.store.data.shop.equip.cardStyle === 'card_vhs' && !ow.store.data.cosmetics.owned.includes('card_vhs'));
  ow.col.grant('card_pumpkin', 'halloween-2026');
  check('both owned: the player picks the seasonal card style or the shop one (one slot, one item)', ow.col.setEquipped('card_pumpkin', true) && ow.col.equipped('cardStyle') === 'card_pumpkin' && !ow.store.data.shop.equip.cardStyle && ow.col.setEquipped('card_vhs', true) && ow.col.equipped('cardStyle') === 'card_vhs');
  check('the seasonal item stays in the collection whatever is worn', ow.col.owns('card_pumpkin'));
  setEntitlements([]);
  check('entitlement gone (signed out, refund): nothing paid is shown — the standard look, the earned card style is back', ow.shop.lookFor('ray') === 'ray' && ow.col.equipped('cardStyle') === 'card_pumpkin' && ow.store.data.shop.skins.ray === 'ray_neon_runner');
  check('the career is untouched by the wardrobe (money, fighters, decks)', ow.store.data.money === defaultSave().money && JSON.stringify(ow.store.data.fighters) === JSON.stringify(defaultSave().fighters));
  const screen = read('src/ui/screens/ShopScreen.ts');
  const preview = screen.slice(screen.indexOf('private showPreview'), screen.indexOf('private zoom(d'));
  check('try-on writes nothing: the preview only puts a look on the pedestal (no save, no wardrobe, no grant)', /g\.showcase\.show\(look, accent\)/.test(preview) && !/save\(|setSkin|setEquipped|grant|setEntitlements/.test(preview));
  const leave = screen.slice(screen.indexOf('private leaveItem'), screen.indexOf('private endDrag'));
  check('closing the fitting room shows the fighter as really worn again', /this\.g\.showcase\.show\(this\.g\.fighterLook\(sel\)/.test(leave));
}

// ------------------------------------------------------------------ the server keeps paid ids out of a cloud save
{
  const req = nodeModule.createRequire(path.join(ROOT, 'backend', 'pb_hooks', 'lib', 'x.js'));
  const V = req('./validate.js');
  const R = req('./save_rules.js');
  const ok = (o: any) => V.checkSaveText(canonicalJSON(o));
  const base = () => JSON.parse(JSON.stringify(defaultSave()));
  check('server rules: paid cosmetics are not in the save-owned list, only in the wardrobe list', PAID.every((id) => !(id in R.cosmetics) && R.shopCosmetics[id] === COSMETICS[id].slot) && R.skins.ray_neon_runner === 'ray' && R.skins.bruno_casino_boss === 'bruno');
  check('server: the game\'s own save (with the empty wardrobe) is accepted', ok(base()).ok === true);
  const a = base();
  a.shop = { skins: { ray: 'ray_neon_runner' }, equip: { cardStyle: 'card_vhs' } };
  check('server: wardrobe choices are accepted (they grant nothing)', ok(a).ok === true);
  const b = base();
  b.cosmetics.owned = ['card_vhs'];
  check('server: a save claiming a PRIME SHOP item in cosmetics.owned is refused', ok(b).ok === false);
  const c = base();
  c.cosmetics.owned = ['frame_spooky'];
  c.cosmetics.equipped = { broadcastFrame: 'frame_prime_broadcast' };
  check('server: wearing a PRIME SHOP item through cosmetics.equipped is refused', ok(c).ok === false);
  const d = base();
  d.shop = { skins: { bruno: 'ray_neon_runner' }, equip: {} };
  const e = base();
  e.shop = { skins: {}, equip: { dashFx: 'card_vhs' } };
  const f = base();
  f.shop = { skins: {}, equip: {}, owned: ['skin_ray_neon_runner'] };
  check('server: a skin on the wrong fighter, an item in the wrong slot or an «owned» list in the wardrobe is refused', ok(d).ok === false && ok(e).ok === false && ok(f).ok === false);
}

// ------------------------------------------------------------------ compatibility: old saves, PRIME CLOUD, the live server
{
  setEntitlements([]);
  const olds: [string, Record<string, any>][] = [...Array.from({ length: 11 }, (_, i) => [`v${i + 1}`, olderSave(i + 1)] as [string, Record<string, any>]), ['1.7.6 career', save176()]];
  const bad: string[] = [];
  for (const [name, raw] of olds) {
    const d = sanitize(JSON.parse(JSON.stringify(raw)));
    const w = world('2026-10-22T12:00:00Z', d);
    const looksOk = (Object.keys(FIGHTERS) as (keyof typeof FIGHTERS)[]).every((f) => w.shop.lookFor(f) === FIGHTERS[f].look);
    if (JSON.stringify(d.shop) !== '{"skins":{},"equip":{}}' || !looksOk || w.shop.states().length !== 10) bad.push(name);
  }
  check(`old saves (schemas 1–11 and the rich 1.7.6 career): load with an empty wardrobe, every fighter in the standard look, the shop works`, bad.length === 0, bad.join());
  const rich = sanitize(JSON.parse(JSON.stringify(save176())));
  const rw = world('2026-10-22T12:00:00Z', rich);
  // 1.9.7 WINTER SHOWDOWN after the season — what a player sees, by the calendar (production rules: not listed in dev only)
  {
    setEntitlements([]);
    const winterItems = WINTER_197.map((s) => SHOP_ITEMS.find((i) => i.sku === s)!);
    const nov = world('2026-11-20T12:00:00Z');
    check('1.9.7 before WINTER SHOWDOWN\'s announcement (20.11.2026): CRAX and the four items are not in PRIME SHOP yet (no spoiler)', winterItems.every((i) => !nov.shop.listed(i)));
    const ann = world('2026-11-27T12:00:00Z');
    check('1.9.7 from the announcement (7 days before 03.12): listed as seasonal — not sold, never for roubles', winterItems.every((i) => ann.shop.listed(i) && !ann.shop.selling(i.sku) && ['seasonal', 'upcoming'].includes(ann.shop.state(i).status)), winterItems.map((i) => ann.shop.state(i).status).join());
    const dec = world('2026-12-10T12:00:00Z');
    check('1.9.7 during the event: listed, obtained only for CANDY CANES (never sold for roubles)', winterItems.every((i) => dec.shop.listed(i) && !dec.shop.selling(i.sku) && dec.shop.state(i).status !== 'on_sale'), winterItems.map((i) => dec.shop.state(i).status).join());
    const jan = world('2027-01-05T12:00:00Z');
    check('1.9.7 after the event (from 04.01.2027 00:00 MSK), no server known: «ОЖИДАЕТ ПРОДАЖИ» with the approved price — the purchase itself is the server\'s (offer in force, sales, Robokassa)', winterItems.every((i) => jan.shop.listed(i) && !jan.shop.selling(i.sku) && jan.shop.state(i).status === 'after_season' && jan.shop.state(i).price === `${SHOP_PRICES_RUB[i.sku]} ₽`), winterItems.map((i) => jan.shop.state(i).status + ':' + jan.shop.state(i).price).join());
    const edge = world('2027-01-03T20:59:00Z');
    const after = world('2027-01-03T21:00:00Z');
    check('1.9.7 the exact moment: 23:59 MSK on 03.01 still the event, 00:00 MSK on 04.01 after it', winterItems.every((i) => edge.shop.state(i).status !== 'after_season' && after.shop.state(i).status === 'after_season'));
    // the CRAX card after the event names CRAX — the fighter texts were LUCIEN's alone until 13.11
    const crax = winterItems.find((i) => i.sku === 'fighter_crax')!;
    const kop = Object.fromEntries(Object.keys(SHOP_PRICES_RUB).map((k) => [k, rubToKop(approvedPriceRub(k as ShopSku))]));
    jan.shop.setServer({ selling: true, env: 'live', pricesKop: kop, chargeKop: { ...kop, fighter_crax: null } });
    const cw = jan.shop.state(crax);
    jan.shop.setServer({ selling: true, env: 'live', pricesKop: kop, chargeKop: kop });
    const cs = jan.shop.state(crax);
    jan.shop.setServer(null);
    // the live server under the universal revision 6 prices the winter five at any time (its charge map) — before 04.01 the
    // card still never offers roubles: the announcement and the event stay «СЕЗОННЫЙ», a purchase never starts
    for (const [label, wld] of [['announcement', ann], ['event', dec]] as const) {
      wld.shop.setServer({ selling: true, env: 'live', pricesKop: kop, chargeKop: kop });
      const sts = winterItems.map((i) => wld.shop.state(i));
      check(`1.9.7 the ${label} with a live server that prices the winter five (revision 6 in force): no rouble sale — never «В ПРОДАЖЕ», a purchase never starts (the server says seasonal_only too)`, sts.every((s) => s.status !== 'on_sale' && s.chip !== 'В ПРОДАЖЕ') && winterItems.every((i) => wld.shop.requestPurchase(i.sku, true).ok === false), sts.map((s) => s.status).join());
      wld.shop.setServer(null);
    }
    const decNotes = winterItems.filter((i) => dec.shop.state(i).status === 'seasonal').map((i) => dec.shop.state(i).note);
    check('1.9.7 during the event the cards name the event\'s own currency — КАРАМЕЛЬНЫЕ ТРОСТИ, not «жетоны» (CRAX and the four items)', decNotes.length === 5 && decNotes.every((n) => /только за КАРАМЕЛЬНЫЕ ТРОСТИ \(WINTER SHOWDOWN\)/.test(n) && !/жетон/.test(n)), decNotes[0]);
    check('1.9.7 CRAX after the event: the card names CRAX, never LUCIEN — priced but not charged yet (249 ₽, waits for the revision) and on sale once the server charges him («В ПРОДАЖЕ 249 ₽»)', cw.status === 'after_season' && /Покупка Крэкса за 249 ₽/.test(cw.note) && cs.status === 'on_sale' && cs.chip === 'В ПРОДАЖЕ' && cs.price === '249 ₽' && /Крэкса можно открыть/.test(cs.note) && ![cw.note, cs.note].some((n) => /Люсьен/.test(n)), cw.note + ' | ' + cs.note);
  }
  check('old saves: earned seasonal items, LUCIEN and the career stay as they were', rw.events.ownsFighter('lucien') && rw.shop.state(SHOP_ITEMS.find((i) => i.sku === 'fighter_lucien')!).status === 'received' && rich.cosmetics.owned.length === sanitize(JSON.parse(JSON.stringify(save176()))).cosmetics.owned.length && rich.money === save176().money);

  // PRIME CLOUD: the wardrobe goes up and comes back; a forged paid claim in the cloud text is cleaned
  const mine = defaultSave();
  mine.shop = { skins: { ray: 'ray_neon_runner' }, equip: { victoryFx: 'victory_golden_confetti' } };
  const up = cloudCopyOf(JSON.stringify(mine));
  const back = readCloudText(up.text);
  check('PRIME CLOUD: the wardrobe choices travel in the cloud copy and read back the same', back.ok && JSON.stringify(back.ok && back.data.shop) === JSON.stringify(mine.shop));
  const forged = JSON.parse(up.text);
  forged.cosmetics.owned = ['card_vhs', 'victory_golden_confetti'];
  forged.cosmetics.equipped = { cardStyle: 'card_vhs' };
  const fb = readCloudText(JSON.stringify(forged));
  const fw = fb.ok ? world('2026-10-22T12:00:00Z', fb.data) : null;
  check('PRIME CLOUD: a cloud text claiming paid items is read without them — nothing owned, nothing worn', !!fw && fb.ok && !fb.data.cosmetics.owned.some((id) => PAID.includes(id)) && fw.col.equipped('cardStyle') === null && fw.col.equipped('victoryFx') === null);
  check('PRIME CLOUD: «shop» is a known field of 1.8.8 (not kept twice as an unknown one)', fb.ok && !('shop' in fb.extra));

  // the server that is live now (the 1.8.4 bundle in server-bundle/, read in a temp folder — the
  // real server is not contacted): it keeps accepting the new client's saves and refuses paid claims
  const bundle = path.join(ROOT, 'server-bundle', 'prime-server-1.8.4-alpha.tar.gz');
  if (fs.existsSync(bundle)) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prime-184-'));
    try {
      cp.execFileSync('tar', ['-xzf', bundle, '-C', tmp, 'backend/pb_hooks/lib/validate.js', 'backend/pb_hooks/lib/save_rules.js']);
      const req184 = nodeModule.createRequire(path.join(tmp, 'backend', 'pb_hooks', 'lib', 'x.js'));
      const V184 = req184('./validate.js');
      const ok184 = (o: any) => V184.checkSaveText(canonicalJSON(o)).ok === true;
      const plain = JSON.parse(JSON.stringify(defaultSave()));
      const worn = JSON.parse(JSON.stringify(mine));
      const claim = JSON.parse(JSON.stringify(defaultSave()));
      claim.cosmetics.owned = ['card_vhs'];
      // (1.9.7: a save of today's game lists CRAX — a server before 1.9.7 does not know him and refuses it: the 1.9.7
      // server is released before the site; without CRAX the old server still takes the 1.8.8 fields)
      // (1.9.8: the same for ACE — a server before 1.9.8 does not know him; Beta 2.8: and FLINT — the 2.8 server goes first)
      const noCrax = (o: any) => {
        const c = JSON.parse(JSON.stringify(o));
        delete c.fighters.crax;
        delete c.fighters.ace;
        delete c.fighters.flint;
        return c;
      };
      const onlyAce = (o: any) => {
        const c = JSON.parse(JSON.stringify(o));
        delete c.fighters.crax;
        return c;
      };
      check('live 1.8.4 server: accepts a 1.8.8 save, with and without wardrobe choices (no server update needed for them)', ok184(noCrax(plain)) && ok184(noCrax(worn)));
      check('1.9.7: a server before 1.9.7 refuses a save with CRAX («unknown fighter») — the 1.9.7 server goes live BEFORE the site', !ok184(plain));
      check('1.9.8: an old server refuses a save with ACE («unknown fighter») — the 1.9.8 server goes live BEFORE the site', !ok184(onlyAce(plain)));
      const onlyFlint = (o: any) => {
        const c = JSON.parse(JSON.stringify(o));
        delete c.fighters.crax;
        delete c.fighters.ace;
        return c;
      };
      check('Beta 2.8: an old server refuses a save with FLINT («unknown fighter») — the 2.8 server goes live BEFORE the site', !ok184(onlyFlint(plain)));
      check('live 1.8.4 server: refuses a save claiming a PRIME SHOP item (an id it does not know)', !ok184(claim));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  } else check('live 1.8.4 server bundle present for the compatibility check (server-bundle/prime-server-1.8.4-alpha.tar.gz)', false);
}

// ------------------------------------------------------------------ 1.9.5: four tiers of rarity
{
  check('rarity: four tiers in order — НЕОБЫЧНЫЙ, РЕДКИЙ, ЭПИЧЕСКИЙ, ЛЕГЕНДАРНЫЙ', RARITY_ORDER.join() === 'uncommon,rare,epic,legendary' && RARITY_ORDER.map((r) => RARITY_LABEL[r]).join() === 'Необычный,Редкий,Эпический,Легендарный');
  check('rarity: one item, one tier — a PRIME SHOP cosmetic shows the tier of its MY COLLECTION item', SHOP_ITEMS.every((i) => !i.cosmetic || i.rarity === COSMETICS[i.cosmetic].rarity));
  // the owner's honest classification (06.11.2026, docs/ALPHA_1_9_5_PART1_PRE_STAGING_REPORT.md, section 3): by the real
  // visual, items sold before included — prices, rights and fighters unchanged
  const tiers = Object.fromEntries(SHOP_ITEMS.map((i) => [i.sku, i.rarity]));
  const want: Record<string, string> = {
    skin_ray_neon_runner: 'epic',
    skin_bruno_casino_boss: 'legendary',
    skin_nika_stage_idol: 'epic',
    skin_vega_star_pilot: 'epic',
    fx_prime_broadcast: 'rare',
    fx_phantom_dash: 'rare',
    fx_golden_confetti: 'rare',
    fx_vhs_card_frame: 'rare',
    fx_studio_spotlights: 'epic',
    fx_neon_fireworks: 'epic',
    fx_glitch_dash: 'rare',
    fx_comet_trail: 'rare',
    fx_arcade_frame: 'rare',
    fx_holo_foil: 'uncommon',
    season_halloween_cards: 'rare',
    season_spooky_broadcast: 'rare',
    season_pumpkin_victory: 'epic',
    fighter_lucien: 'legendary',
    // 1.9.7: the WINTER SHOWDOWN items keep their MY COLLECTION tiers; CRAX legendary like LUCIEN
    season_clockwork_gold: 'rare',
    season_candy_comet: 'rare',
    season_frostlight_live: 'epic',
    season_midnight_confetti: 'epic',
    fighter_crax: 'legendary',
    // 1.9.8: the owner's brief (13.11.2026, section 5) — both new skins EPIC
    skin_kai_cue_master: 'epic',
    skin_rina_dune_mirage: 'epic',
    // 2.7.5: the owner's brief — BLACK TIE LEGENDARY (the second legendary skin after BRUNO)
    skin_ace_black_tie: 'legendary',
  };
  check('rarity: the approved honest classification of every item — BRUNO (2.7.5: and ACE — BLACK TIE) the legendary skins; RAY, NIKA, VEGA (1.9.8: KAI, RINA) epic; PRIME BROADCAST, PHANTOM DASH, GOLDEN CONFETTI, SPOOKY BROADCAST rare', Object.keys(want).every((k) => tiers[k] === want[k]) && Object.keys(tiers).length === Object.keys(want).length, JSON.stringify(tiers));
  check('rarity: not everything paid is epic or legendary — all four tiers are used', RARITY_ORDER.every((r) => SHOP_ITEMS.some((i) => i.rarity === r)));
  check('rarity: PURPLE PHANTOM rare (an exclusive Halloween reward, not sold), LEGENDARY PRODUCTION rare (the same build as SPOOKY BROADCAST); the titles keep theirs (a title and its own victory screen)', COSMETICS.dash_phantom.rarity === 'rare' && COSMETICS.frame_legendary.rarity === 'rare' && COSMETICS.frame_spooky.rarity === 'rare' && COSMETICS.title_halloween_champion.rarity === 'legendary' && COSMETICS.title_prime_legend.rarity === 'legendary' && COSMETICS.title_prime_star.rarity === 'epic');
  check('rarity: the prices did not move with the tiers (the seven of № 4 and the eleven of 1.9.5)', ALL_SKUS.map((k) => SHOP_PRICES_RUB[k]).join() === '99,149,49,49,49,49,249' && NEW_195.map((k) => SHOP_PRICES_RUB[k]).join() === '149,149,69,69,59,59,49,49,49,49,59');
  const css = read('src/styles/main.css');
  check('rarity: shown in PRIME SHOP, the purchase window, MY COLLECTION and the exchange with one colour per tier (uncommon green)', /\.si\.rar-uncommon,\s*\.sn-item\.rar-uncommon,\s*\.pco-item\.rar-uncommon/.test(css) && /\.col-card\.rarity-uncommon \.cc-rarity/.test(css) && /\.rarity-uncommon \.er-rarity/.test(css) && /\.wr-rar\.r-uncommon/.test(css) && ['src/ui/screens/ShopScreen.ts', 'src/ui/screens/CollectionScreen.ts', 'src/ui/screens/EventsScreen.ts', 'src/ui/checkoutUI.ts'].every((f) => /const RARITY = RARITY_LABEL;/.test(read(f))));
  check('rarity: purely cosmetic — no game, combat or price code reads it', !['src/combat', 'src/core', 'src/league', 'src/meta'].some((d) => fs.readdirSync(path.join(ROOT, d)).some((f: string) => /\.ts$/.test(f) && /\.rarity\b/.test(read(`${d}/${f}`)))) && !/rarity/.test(read('backend/pb_hooks/lib/payments.js')) && !/rarity/.test(read('backend/pb_hooks/lib/checkout.js')));
}

// ------------------------------------------------------------------ the skins
{
  const baseline = JSON.parse(read('scripts/lib/look-baseline.json')).looks23 as Record<string, string>;
  const changed = Object.keys(baseline).filter((id) => rigPrint(id) !== baseline[id]);
  // (Beta 2.2: the baseline was regenerated once on purpose after the boot fix — npm run boots22 proves that only shin
  // vertices inside the boots moved and that the Beta 2.1 build still gives the pre-1.8.8 prints kept in `before22`.
  // Beta 2.3: the head and the limbs were reshaped on purpose — today's prints are `looks23`; npm run geo23 proves that
  // nothing else moved and that the Beta 2.2 build still gives the 2.2 prints kept in `looks`)
  check(`original looks: all ${Object.keys(baseline).length} fighters and rivals have exactly their models (pre-1.8.8, legs tucked into the boots in Beta 2.2, head and limbs reshaped in Beta 2.3)`, changed.length === 0 && Object.keys(baseline).length === 13, changed.join());
  for (const sk of Object.values(SKINS)) {
    const L = LOOKS[sk.look];
    const B = LOOKS[sk.fighter];
    const g = getRigGeometry(sk.look);
    const gb = getRigGeometry(sk.fighter);
    check(`${sk.name}: an alternate look of ${FIGHTERS[sk.fighter].name} — same body, weapon and animation set`, L.base === sk.fighter && L.body === B.body && L.weapon === B.weapon && defForLook(sk.look) === FIGHTERS[sk.fighter]);
    // (the face may differ — eye height, mouth: that is the skin's own face)
    check(`${sk.name}: same skeleton, muzzles and weapon hand as the original`, Object.keys(g.bones).join() === Object.keys(gb.bones).join() && JSON.stringify([g.muzzleR, g.muzzleL, g.weaponHand, g.headCenterY]) === JSON.stringify([gb.muzzleR, gb.muzzleL, gb.weaponHand, gb.headCenterY]));
    const differs = (bone: string) => {
      const x = (g.bones as any)[bone].toon.attributes.position.count;
      const y = (gb.bones as any)[bone].toon.attributes.position.count;
      return x !== y;
    };
    // (1.9.5: NIKA and VEGA keep their recognisable hair — the owner's brief — in new colours; the clothes, the head's
    // accessories and the weapon's decoration are new geometry all the same)
    check(`${sk.name}: really new geometry — clothes, hair and face, hands, weapon (not a recolour)`, rigPrint(sk.look) !== rigPrint(sk.fighter) && differs('torso') && differs('head') && differs('weaponR') && (L.hair.style !== B.hair.style || (L.hair.color !== B.hair.color && L.hair.color2 !== B.hair.color2)) && L.top.style !== B.top.style);
    const tris = (geo: typeof g) => Object.values(geo.bones).reduce((n: number, b: any) => n + [b.toon, b.glow].reduce((m: number, x: any) => m + (x ? (x.index ? x.index.count : x.attributes.position.count) / 3 : 0), 0), 0);
    const vale = tris(getRigGeometry('vale'));
    check(`${sk.name}: mobile budget — ${Math.round(tris(g) / 1000)}k triangles (the original ${Math.round(tris(gb) / 1000)}k, largest existing look ${Math.round(vale / 1000)}k)`, tris(g) < tris(gb) * 1.5 && tris(g) < vale);
  }
  // 1.9.8 polish — CUE MASTER's eyeshade: a slim crescent that stays within the head's width (the first version's flat brim
  // stuck out at the temples) and reaches no more than ~0.15 m beyond KAI's face; the brim itself ~14 % shorter
  {
    const bb = (look: string) => {
      const t = (getRigGeometry(look).bones as any).head.toon;
      t.computeBoundingBox();
      return t.boundingBox;
    };
    const k = bb('kai');
    const c = bb('kai_cue_master');
    check(`CUE MASTER eyeshade: within KAI's head width (${c.max.x.toFixed(3)} ≤ ${k.max.x.toFixed(3)} m), ${(c.max.z - k.max.z).toFixed(3)} m beyond the face, a crescent ≤ 1.36 head radii deep, thin`, c.max.x <= k.max.x + 1e-6 && c.min.x >= k.min.x - 1e-6 && c.max.z - k.max.z <= 0.15 && EYESHADE.reach <= 1.36 && EYESHADE.wide <= 1.05 && EYESHADE.thick < 0.012);
  }

  // animation: a skin moves exactly like its fighter — same random stream, same inputs, same joints
  // and the muzzles in the same places, frame after frame (busy fight, dash, hits, stun, KO, victory)
  const joints = (rig: FighterRig): number[] => {
    const out: number[] = [];
    for (const o of [rig.roll, rig.hips, rig.spine, rig.head, rig.shoulderL, rig.shoulderR, rig.elbowL, rig.elbowR, rig.legL, rig.legR, rig.kneeL, rig.kneeR]) out.push(o.rotation.x, o.rotation.y, o.rotation.z);
    out.push(rig.body.position.x, rig.body.position.y, rig.body.position.z);
    return out;
  };
  const realRandom = Math.random;
  const run = (look: string) => {
    // the rig first (three.js draws random ids while building it), then the same random stream for
    // a fresh animator of each look
    const { rig } = new ModelCache().get(look);
    let seed = 0x9e3779b9;
    Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const def = defForLook(look);
    const anim = new FighterAnimator(rig, def.idleStyle, def.dashStyle, def.victoryStyle);
    const rng = new Rng(4242);
    const inp: AnimInput = defaultInput();
    inp.combat = true;
    inp.maxSpeed = 4.5;
    anim.reset(0);
    const frames: number[][] = [];
    const v = new Vector3();
    let finite = true;
    for (let i = 0; i < 60 * 14; i++) {
      const t = i / 60;
      if (i % 50 === 0) {
        const a = rng.range(-Math.PI, Math.PI);
        inp.vx = Math.sin(a) * rng.range(0, 4.5);
        inp.vz = Math.cos(a) * rng.range(0, 4.5);
        inp.facing = rng.range(-Math.PI, Math.PI);
      }
      inp.x += inp.vx / 60;
      inp.z += inp.vz / 60;
      inp.fireIn = (t % 0.6) - 0.05;
      if (i % 36 === 0) anim.fire(i % 72 === 0 ? 1 : 0, i % 180 === 0);
      if (i % 97 === 0) anim.hit(rng.range(-1, 1), rng.range(-1, 1), i % 194 === 0);
      if (i % 240 === 120) anim.dash(rng.range(-1, 1), rng.range(-1, 1));
      if (i % 300 === 200) anim.cast('throw');
      inp.stunned = t > 6 && t < 7;
      if (i === 60 * 10) anim.ko();
      if (i === 60 * 11) anim.reset(0);
      if (i === 60 * 12) anim.victory(1);
      anim.update(1 / 60, inp);
      rig.root.updateMatrixWorld(true);
      const f = joints(rig);
      for (const m of rig.muzzles) f.push(...m.getWorldPosition(v).toArray());
      f.push(...rig.handR.getWorldPosition(v).toArray());
      if (f.some((x) => !Number.isFinite(x))) finite = false;
      frames.push(f);
    }
    Math.random = realRandom;
    return { frames, finite };
  };
  for (const sk of Object.values(SKINS)) {
    const a = run(sk.fighter);
    const b = run(sk.look);
    let worst = 0;
    for (let i = 0; i < a.frames.length; i++) for (let k = 0; k < a.frames[i].length; k++) worst = Math.max(worst, Math.abs(a.frames[i][k] - b.frames[i][k]));
    check(`${sk.name}: moves exactly like ${FIGHTERS[sk.fighter].name} — joints, hands and muzzles identical through run, fire, dash, card, hits, stun, KO and victory (max diff ${worst.toExponential(1)})`, a.finite && b.finite && worst < 1e-9);
  }
}

// ------------------------------------------------------------------ LUCIEN on fixture clocks
{
  setEntitlements([]);
  const ev = EVENTS.find((e) => e.fighters?.some((f) => f.fighter === 'lucien'))!;
  const lucien = SHOP_ITEMS.find((i) => i.sku === 'fighter_lucien')!;
  const w = world('2026-10-10T12:00:00Z');
  check('LUCIEN: one calendar — the shop reads Halloween Premiere from EventManager', w.events.fighterSeason('lucien')?.event.id === ev.id && ev.start === '2026-10-20T00:00:00Z' && ev.end === '2026-11-04T00:00:00Z');
  check('LUCIEN before the season: a seasonal star, nothing to buy', w.shop.state(lucien).status === 'upcoming' && w.shop.requestPurchase('fighter_lucien', true).ok === false);
  w.setNow('2026-10-22T12:00:00Z');
  const st = w.shop.state(lucien);
  check('LUCIEN during the season: only the old way — 500 PUMPKIN TOKENS, «за рубли не продаётся»', st.status === 'seasonal' && /500 PUMPKIN TOKENS/.test(st.price) && /За рубли не продаётся/.test(st.note));
  check('LUCIEN during the season: the purchase request points to the event, never to money', w.shop.requestPurchase('fighter_lucien', true).code === 'seasonal');
  check('LUCIEN: the token price is still 500 and the opening still works through the event', w.events.fighterOffer('lucien')?.cost === 500 && !w.events.buyFighter('lucien').ok);
  w.events.progress(ev.id).tokens = 500;
  check('LUCIEN opened with tokens during the season: the shop says «ПОЛУЧЕН»', w.events.buyFighter('lucien').ok && w.shop.state(lucien).status === 'received' && w.shop.state(lucien).chip === 'ПОЛУЧЕН');
  w.setNow('2026-11-04T00:00:01Z');
  check('LUCIEN after the season, opened: still «ПОЛУЧЕН», still in the roster, no second offer', w.shop.state(lucien).status === 'received' && w.events.ownsFighter('lucien') && w.events.fighterVisible('lucien') && w.shop.requestPurchase('fighter_lucien', true).code === 'owned');
  const late = world('2026-11-04T00:00:01Z');
  const ls = late.shop.state(lucien);
  // 1.9.4: no server answer here (offline, no PRIME NETWORK): the approved price is shown, nothing is on sale — only the
  // server sells (it prices him only under an offer that sells characters)
  check('LUCIEN after the season, not opened, no server: «ОЖИДАЕТ ПРОДАЖИ» (1.9.5: the seasonal word) with the approved 249 ₽; a purchase never starts without the server', ls.status === 'after_season' && ls.chip === 'ОЖИДАЕТ ПРОДАЖИ' && ls.price === '249 ₽' && !late.shop.selling('fighter_lucien') && late.shop.requestPurchase('fighter_lucien', true).ok === false);
  check('LUCIEN: no second fighter id — the shop item is the same «lucien»', lucien.fighter === 'lucien' && Object.keys(FIGHTERS).filter((k) => k.includes('lucien')).length === 1);
  // 1.9.4 — what PRODUCTION answers today (live, sales open, LUCIEN without a price): the card says why, not «sales closed»
  const cos = Object.fromEntries(ALL_SKUS.map((k) => [k, k === 'fighter_lucien' ? null : rubToKop(approvedPriceRub(k))]));
  late.shop.setServer({ selling: true, env: 'live', pricesKop: cos, chargeKop: cos });
  const ll = late.shop.state(lucien);
  check('1.9.4 LUCIEN after the season on a live server of 1.9.3 (no price for him): «ПОКА НЕ В ПРОДАЖЕ», «Цена уточняется», the note names his price and terms — never «sales are closed»', ll.status === 'after_season' && ll.price === 'Цена уточняется' && /утвердят цену и условия/.test(ll.note) && !/Продажи PRIME SHOP пока не открыты/.test(ll.note) && !late.shop.selling('fighter_lucien'));
  // …once the owner approved his price AND an offer that sells characters is in force, the server sends a charge for him
  const withL = { ...cos, fighter_lucien: 24900 };
  late.shop.setServer({ selling: true, env: 'live', pricesKop: withL, chargeKop: withL });
  const lo = late.shop.state(lucien);
  check('1.9.4 …the server prices him (249 ₽ once approved): «В ПРОДАЖЕ 249 ₽», the paid way through PRIME CHECKOUT', lo.status === 'on_sale' && lo.chip === 'В ПРОДАЖЕ' && lo.price === '249 ₽' && late.shop.selling('fighter_lucien'));
  // …the list price without a charge (approved, but the offer in force does not sell characters): still not on sale
  late.shop.setServer({ selling: true, env: 'live', pricesKop: withL, chargeKop: cos });
  check('1.9.4 …an approved price but no charge (the offer in force does not sell characters yet — the 1.9.4 server today): 249 ₽ shown, not on sale, the note says the offer revision opens it', late.shop.state(lucien).status === 'after_season' && late.shop.state(lucien).price === '249 ₽' && !late.shop.selling('fighter_lucien') && /вступит в силу редакция оферты/.test(late.shop.state(lucien).note));
  // an account that opened him for tokens, or bought him, is never offered him again — whatever the server prices
  const opened = world('2026-11-04T00:00:01Z');
  opened.store.data.fighters.lucien.unlocked = true;
  opened.shop.setServer({ selling: true, env: 'live', pricesKop: withL, chargeKop: withL });
  check('1.9.4 …opened for PUMPKIN TOKENS: «ПОЛУЧЕН» at any server price — no second sale', opened.shop.state(lucien).status === 'received' && opened.shop.requestPurchase('fighter_lucien', true).code === 'owned');
  late.shop.setServer(null);
  setEntitlements(['fighter_lucien']);
  // 1.8.8 stage 4: the paid way is wired — the server's right opens him, the save never holds it
  check('LUCIEN: a paid right (confirmed by the server) opens him in the roster — never written into the save', late.events.ownsFighter('lucien') && late.store.data.fighters.lucien.unlocked === false);
  setEntitlements([]);
}

// ------------------------------------------------------------------ the roster's quick wardrobe (the hanger)
{
  setEntitlements([]);
  const w = world('2026-10-22T12:00:00Z');
  const ray0 = w.shop.wardrobe('ray');
  check('wardrobe: the standard look is first and always available (no rights at all), worn when nothing else is', ray0[0].skin === null && ray0[0].available && ray0[0].worn && ray0[0].look === FIGHTERS.ray.look && ray0[0].source === null);
  check('wardrobe: a skin that is not owned is listed locked and cannot be put on (the save stays untouched)', ray0.length === 2 && ray0[1].skin === 'ray_neon_runner' && !ray0[1].available && !ray0[1].worn && !w.shop.setSkin('ray', 'ray_neon_runner') && w.store.saves === 0 && w.shop.lookFor('ray') === 'ray');
  check('wardrobe: every fighter lists only his own looks (switching fighters switches the list); one with no skins has only the standard look', w.shop.wardrobe('bruno').map((x) => x.skin ?? 'std').join() === 'std,bruno_casino_boss' && (Object.keys(FIGHTERS) as (keyof typeof FIGHTERS)[]).every((f) => w.shop.wardrobe(f).every((x) => x.skin === null || SKINS[x.skin].fighter === f)) && w.shop.wardrobe('nika').length === 1);
  check('wardrobe: built from the skin registry (SKINS), not tied to one skin — every LISTED skin of a fighter is listed (1.9.5: a proposed one only once owned or listed)', (Object.keys(SKINS) as SkinId[]).every((id) => w.shop.wardrobe(SKINS[id].fighter).some((x) => x.skin === id && x.look === SKINS[id].look) === w.shop.listed(SHOP_ITEMS.find((i) => i.skin === id)!)));
  setEntitlements(['skin_ray_neon_runner']);
  check('wardrobe: a purchased skin is available, chosen in one step, saved once and worn everywhere (lookFor)', w.shop.wardrobe('ray')[1].available && w.shop.wardrobe('ray')[1].source === 'purchase' && w.shop.setSkin('ray', 'ray_neon_runner') && w.store.saves === 1 && w.shop.wardrobe('ray')[1].worn && !w.shop.wardrobe('ray')[0].worn && w.shop.lookFor('ray') === 'ray_neon_runner');
  const again = world('2026-10-22T12:00:00Z', JSON.parse(JSON.stringify(w.store.data)));
  check('wardrobe: the choice survives a reload (the same save field the collection and PRIME CLOUD use: shop.skins)', again.shop.lookFor('ray') === 'ray_neon_runner' && again.store.data.shop.skins.ray === 'ray_neon_runner');
  check('wardrobe: the collection and the roster agree — one choice, read back by either (the same Shop methods)', again.shop.skinFor('ray') === 'ray_neon_runner' && again.shop.wardrobe('ray').find((x) => x.worn)!.skin === again.shop.skinFor('ray') && again.shop.setSkin('ray', null) && again.shop.wardrobe('ray')[0].worn && again.shop.lookFor('ray') === 'ray');
  check('wardrobe: another fighter\'s skin is refused by the roster too', !w.shop.setSkin('bruno', 'ray_neon_runner' as any) && !w.shop.setSkin('bruno', 'bruno_casino_boss') && !w.shop.wardrobe('bruno')[1].available);
  // the demonstration (Robokassa's test mode): the right is the server's and lasts only while the server lists it
  setEntitlements(['skin_bruno_casino_boss'], true, 'test');
  check('wardrobe: a demonstration right makes the skin available, marked as a test right (never a purchase)', w.shop.wardrobe('bruno')[1].available && w.shop.wardrobe('bruno')[1].source === 'test' && w.shop.setSkin('bruno', 'bruno_casino_boss') && w.shop.lookFor('bruno') === 'bruno_casino_boss');
  setEntitlements([], true);
  check('wardrobe: the demonstration ended (the right is gone) — the standard look is back at once, the skin is locked again; the stored choice is only a choice', w.shop.lookFor('bruno') === 'bruno' && w.shop.wardrobe('bruno')[0].worn && !w.shop.wardrobe('bruno')[1].available && !w.shop.setSkin('bruno', 'bruno_casino_boss') && w.store.data.shop.skins.bruno === 'bruno_casino_boss');
  // a forged local state: the save says «wear it», nobody owns it — not worn, not offered
  const forged = defaultSave() as any;
  forged.shop = { skins: { ray: 'ray_neon_runner' }, equip: {} };
  const fw = world('2026-10-22T12:00:00Z', sanitize(forged));
  check('wardrobe: a forged save cannot dress the fighter (no right — the standard look is worn and listed as worn)', fw.shop.lookFor('ray') === 'ray' && fw.shop.wardrobe('ray')[0].worn && !fw.shop.wardrobe('ray')[1].available);
  setEntitlements([]);
  // the screen: one wardrobe system, the server's rights, the 3D model in step
  const roster = read('src/ui/screens/RosterScreen.ts');
  const lookAct = roster.slice(roster.indexOf("} else if (act === 'look') {"), roster.indexOf("} else if (act === 'select') {"));
  check('roster: a look is put on only when available AND Shop.setSkin accepts it (else a refusal, nothing written)', /if \(!entry\.available \|\| !g\.shop\.setSkin\(id, skin\)\)/.test(lookAct) && /g\.audio\.ui\('deny'\)/.test(lookAct));
  check('roster: no second wardrobe — no save field, storage or grant of its own (only g.shop.wardrobe / setSkin)', /g\.shop\.wardrobe\(id\)/.test(roster) && !/localStorage|sessionStorage|save\.data\.shop|store\.save|setEntitlements|devGrant/.test(roster));
  check('roster: the 3D fighter is redrawn in the worn look on every render (fighterLook → Shop.lookFor), and again when the rights change', /g\.showcase\.show\(g\.fighterLook\(f\.id\), f\.theme\.accent\)/.test(roster) && /this\.rights !== entitlementsVersion\(\)\) this\.render\(\)/.test(roster) && /fighterLook\(id: FighterId\): string \{\s*return this\.shop\.lookFor\(id\);/.test(read('src/game/Game.ts')));
  check('roster: the hanger only for a fighter with more than the standard look; it never starts the model drag', /looks\.length < 2\s*\? ''/.test(roster) && /closest\('\.nav-arrow, \.wr-hanger'\)/.test(roster));
  check('battle: the fighter enters the fight in the worn look (the same lookFor)', /this\.battleView\.setup\(match, \[this\.fighterLook\(fighter\), null\]\)/.test(read('src/game/Game.ts')));
  check('roster: opening the wardrobe asks the server for the current rights; the listeners are added once (constructor)', /act === 'wardrobe'[\s\S]{0,400}refreshRights\(true\)/.test(roster) && (roster.match(/addEventListener\(/g) ?? []).length === 6 && (roster.match(/onChange\(/g) ?? []).length === 1);
}

// ------------------------------------------------------------------ performance loops (headless)
{
  // the fitting room reuses one rig per look: trying on again and again builds nothing new
  const cache = new ModelCache();
  const first = new Set<unknown>();
  for (const look of ['ray', 'ray_neon_runner', 'bruno', 'bruno_casino_boss', 'lucien']) first.add(cache.get(look).rig);
  let same = true;
  for (let i = 0; i < 200; i++) for (const look of ['ray', 'ray_neon_runner', 'bruno', 'bruno_casino_boss', 'lucien']) if (!first.has(cache.get(look).rig)) same = false;
  check('loop: 200 rounds of switching looks reuse the same five rigs (no new geometry or materials)', same && first.size === 5);
  const geo1 = getRigGeometry('ray_neon_runner');
  check('loop: a skin\'s geometry is built once and cached', getRigGeometry('ray_neon_runner') === geo1);
  // the shop's state and the wardrobe stay cheap and stable over many open/close rounds
  setEntitlements(['skin_ray_neon_runner']);
  const w = world('2026-10-22T12:00:00Z');
  const t0 = performance.now();
  for (let i = 0; i < 2000; i++) {
    w.shop.states();
    w.shop.setSkin('ray', i % 2 ? 'ray_neon_runner' : null);
  }
  const ms = performance.now() - t0;
  check(`loop: 2000 rounds of catalog states + wear/take off stay fast (${ms.toFixed(0)} ms) and leave one clean record`, ms < 3000 && JSON.stringify(w.store.data.shop) === '{"skins":{"ray":"ray_neon_runner"},"equip":{}}');
  setEntitlements([]);
  const scr = read('src/ui/screens/ShopScreen.ts');
  check('screen: listeners are added once (constructor), timers are cleared and late effects check the page token', (scr.match(/addEventListener\(/g) ?? []).length === 6 && /clearTimeout\(this\.autoTimer\)/.test(scr) && /this\.alive !== token/.test(scr));
}

console.log(failed ? `shop: FAILED (${failed} of ${passed + failed})` : `shop: OK (${passed} checks)`);
proc.exitCode = failed ? 1 : 0;
