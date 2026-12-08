import { COSMETICS, isCosmeticId, isServerEarned, type CosmeticId } from '../config/cosmetics.config';
import { arenaById, type ArenaId, type ArenaPref } from '../config/arenas.config';
import { MATCH } from '../config/balance';
import { CARDS } from '../config/cards';
import { eventSettings, type EventSettings } from '../config/events.config';
import { FIGHTERS, FIGHTER_ORDER, RIVALS } from '../config/fighters';
import { challengeById, SURVIVAL } from '../config/modes.config';
import { ARENA_MUSIC, MENU_MUSIC, type MusicId } from '../config/music.config';
import { bossById } from '../config/boss.config';
import { bossPhaseFlash, bossPhaseSpots, championThemeFor } from '../config/themes.config';
import type { CardId, Difficulty, FighterId, RivalId, Side } from '../config/types';
import { AudioSystem } from '../audio/AudioSystem';
import { leagueConfig, stateHash, type LeagueInput } from '../league/replay';
import { snapshotOf, type LeagueMatch } from '../net/LeagueApi';
import { Match, type MatchMods } from '../combat/Match';
import { LEAGUE } from '../config/league.config';
import type { CardFailReason, MatchEvent } from '../combat/types';
import { Rng } from '../core/math';
import { arenaAvailable, resolveArena, validArenaPref } from '../meta/ArenaSelection';
import { CareerSystem } from '../meta/CareerSystem';
import type { Collection } from '../meta/Collection';
import { EventManager, type MatchEventOutcome } from '../meta/EventManager';
import { SeasonRuntime } from './SeasonRuntime';
import { MissionRuntime } from './MissionRuntime';
import { GameModes, type SurvivalSummary, type WaveSetup } from '../meta/GameModes';
import { SaveSystem, type CameraMotion } from '../meta/SaveSystem';
import { devShopGrant, Shop } from '../meta/Shop';
import { clearPending, loadPending, resumeDecision, sessionStore } from '../meta/Checkout';
import { inRoster } from '../meta/roster';
import { loadReturn, mergeReturn, readReturnQuery, saveReturn, stripReturnQuery } from '../meta/Payments';
import { checkoutAccount } from '../ui/checkoutUI';
import { Arena } from '../render/Arena';
import { caseRendererBusy } from '../render/caseRenderer';
import { refreshCases } from '../ui/caseUI';
import { BattleView, type TimeFx } from '../render/BattleView';
import { CameraRig } from '../render/CameraRig';
import { ModelCache } from '../render/ModelCache';
import { buildRigGeometrySlice, type FighterRig } from '../render/FighterModel';
import { Vector3, type Object3D } from 'three';
import { drawPortraits, encodePortrait, renderPortraitsAsync } from '../render/PortraitStudio';
import { PORTRAIT_PENDING, fillPortrait } from '../ui/dom';
import { Renderer, type QualitySetting } from '../render/Renderer';
import { PACED_INTERVAL_S, tooEarly } from '../render/framePacing';
import { Showcase } from '../render/Showcase';
import { VFX } from '../render/VFX';
import { BattleHUD } from '../ui/screens/BattleHUD';
import { CareerScreen } from '../ui/screens/CareerScreen';
import { CollectionScreen } from '../ui/screens/CollectionScreen';
import { CardsScreen } from '../ui/screens/CardsScreen';
import { EventsScreen } from '../ui/screens/EventsScreen';
import { MenuScreen } from '../ui/screens/MenuScreen';
import { ModesScreen } from '../ui/screens/ModesScreen';
import { PrepScreen } from '../ui/screens/PrepScreen';
import { ProfileScreen } from '../ui/screens/ProfileScreen';
import { ResultsScreen } from '../ui/screens/ResultsScreen';
import { RosterScreen } from '../ui/screens/RosterScreen';
import { ShopScreen } from '../ui/screens/ShopScreen';
import { SurvivalScreen } from '../ui/screens/SurvivalScreen';
import { TitleScreen } from '../ui/screens/TitleScreen';
import { UIManager } from '../ui/UI';
import { openSaveTools, saveNeedsAttention, showOtherTab, showSaveProblem } from '../ui/saveCare';
import { ThemeManager } from './ThemeManager';
import { FirstBroadcast, TUTORIAL } from './FirstBroadcast';
import { showTutorialChoice } from '../ui/firstRun';
import { isBlockedLandscape, onLandscapeChange } from '../ui/viewport';
import { ACCOUNTS_BUILD, buildBootProfile, networkConfig } from '../net/build';
import { AccountRuntime } from './AccountRuntime';
import { DailyRuntime } from './DailyRuntime';
import { LeagueRuntime, leagueLook } from './LeagueRuntime';
import { ProducerRuntime } from './ProducerRuntime';
import { LeagueResultScreen, LeagueScreen } from '../ui/screens/LeagueScreen';
import type { LiveMatchView } from '../net/LiveApi';
import { LiveRuntime } from './LiveRuntime';
import { LiveResultScreen, LiveScreen } from '../ui/screens/LiveScreen';

export type ScreenName = 'title' | 'menu' | 'roster' | 'prep' | 'career' | 'events' | 'collection' | 'modes' | 'profile' | 'shop' | 'battle' | 'results' | 'survival' | 'league' | 'leagueResult' | 'cards' | 'live' | 'liveResult';

/** Which game mode the current fight belongs to (kept with the match, never global). */
export type ModeSession =
  | { kind: 'classic' }
  | { kind: 'survival'; runId: number; wave: WaveSetup }
  | { kind: 'challenge'; id: string }
  | { kind: 'boss'; id: string }
  /** Alpha 1.6.5 — FIRST BROADCAST: the first-run tutorial (no career, event, mode or deck progress). */
  | { kind: 'tutorial' }
  /** Alpha 1.9.0 — PRIME LEAGUE: a fight the server fixed; nothing of the career is paid, the server settles it. */
  | { kind: 'league'; view: LeagueMatch }
  /** Beta 2.7 — LIVE DUELS: two people, the server's journal; `side` = the corner this player commands. */
  | { kind: 'live'; side: Side; view: LiveMatchView };

/** Everything needed to set up one fight. */
interface LaunchSpec {
  fighter: FighterId;
  deck: CardId[];
  rival: RivalId;
  difficulty: Difficulty;
  mods?: MatchMods;
  boss?: string;
}

/**
 * Developer-only switches, read from the address bar in `npm run dev` only:
 *   ?event=halloween-2026 | winter-preview | none   force an event (manual mode)
 *   ?now=2026-10-25                                 pretend it is this date (auto mode)
 * The published build ignores them, so players cannot change seasons.
 */
function devEventOverrides(): { settings: EventSettings; clock?: () => number } {
  // published build: the config as written, and never preview rewards
  if (!import.meta.env.DEV) return { settings: { ...eventSettings, previewRewards: false } };
  const qs = new URLSearchParams(location.search);
  const ev = qs.get('event');
  const now = qs.get('now');
  const settings: EventSettings = ev ? { mode: 'manual', forcedEventId: ev, previewRewards: true } : eventSettings;
  const t = now ? Date.parse(now.length <= 10 ? now + 'T12:00:00Z' : now) : NaN;
  return Number.isFinite(t) ? { settings, clock: () => t + (performance.now() - bootT) } : { settings };
}
const bootT = performance.now();

// (1.9.8: ACE is a permanent roster star — drawn at boot with the others; the seasonal CRAX is drawn on first use)
const ALL_LOOKS = ['ray', 'bruno', 'nika', 'vega', 'kai', 'rina', 'ace', 'flint', 'lucien', 'dex', 'tank', 'zoe', 'crash', 'vale', 'bot'];

/** Next frame, with a timer fallback in case rAF is throttled or paused. */
const nextFrame = () =>
  new Promise<void>((r) => {
    let done = false;
    const go = () => {
      if (!done) {
        done = true;
        r();
      }
    };
    if (!document.hidden) requestAnimationFrame(go);
    setTimeout(go, 40);
  });

/**
 * The page's save. Alpha 1.8.3: an account opened in a tab the player is looking at takes the profile
 * from another tab of this browser (the newly opened tab plays, the old one stops — PRIME CLOUD 2.0);
 * the guest career keeps the 1.8 rule (the second tab waits).
 */
function bootSave(): SaveSystem {
  const profile = buildBootProfile();
  const visible = typeof document !== 'undefined' && document.visibilityState === 'visible';
  return new SaveSystem({ profile, takeOverLock: profile !== 'guest' && visible });
}

/** Top-level state machine wiring simulation, rendering, UI, audio and career. */
export class Game {
  readonly ui: UIManager;
  readonly audio = new AudioSystem();
  /** Alpha 1.8.1: the guest career, or — in `npm run dev:accounts` — the signed-in account's local copy. */
  readonly save = bootSave();
  /** Alpha 1.8.1: PRIME NETWORK accounts (null in every build without them, e.g. the published game). */
  readonly account: AccountRuntime | null;
  /** 1.8.9: DAILY PRIME STREAK — the streak as the server sees it, and today's reward (through PRIME CLOUD). */
  readonly daily: DailyRuntime;
  /** Alpha 1.9.0 PRIME LEAGUE (the fight's taps, checkpoints, the server's result). */
  readonly league: LeagueRuntime;
  /** Beta 2.7 LIVE DUELS: rooms, the live fight's journal, its server result. */
  readonly live: LiveRuntime;
  /** Alpha 1.9.7 — WINTER SHOWDOWN (R-22): the server's CANDY CANES wallet for this page. */
  readonly season: SeasonRuntime;
  /** Beta 2.6: DAILY MISSIONS — today's five as the server states them, and the career fights reported to it. */
  readonly missions: MissionRuntime;
  /** Alpha 1.9.0 PRIME PRODUCER AVATARS: this page's producer look (the server's). */
  readonly producer: ProducerRuntime;
  readonly career: CareerSystem;
  readonly events: EventManager;
  /** MY COLLECTION (Alpha 1.5): owned cosmetics and achievements (state in save.cosmetics). */
  readonly collection: Collection;
  /** Survival marathon and Prime Challenge rules (Alpha 1.3). */
  readonly modes: GameModes;
  /** Alpha 1.8.8 — PRIME SHOP: item states, the wardrobe of skins, the (closed) purchase request. */
  readonly shop: Shop;
  /** Alpha 1.8.8: the fitting room's zoom (PRIME SHOP only; 1 = the usual framing). */
  showcaseZoom = 1;
  /** A Survival attempt closed at launch because the game was shut mid-run (shown once in the menu). */
  private abandoned: SurvivalSummary | null = null;
  themes!: ThemeManager;
  renderer!: Renderer;
  arena!: Arena;
  vfx!: VFX;
  cam!: CameraRig;
  models = new ModelCache();
  battleView!: BattleView;
  showcase!: Showcase;
  readonly timeFx: TimeFx = { hitstop: 0, slowmo: 0, slowScale: 1 };
  portraits: Record<string, string> = {};
  /** Beta 2.9: portraits asked for and not drawn yet (drawn one a frame, right before the frame's own render). */
  private portraitJobs: { look: string; bust: boolean }[] = [];
  private portraitWait = new Set<string>();

  match: Match | null = null;
  paused = false;
  private matchMeta: { fighter: FighterId; rival: RivalId; difficulty: Difficulty; mode: ModeSession } | null = null;
  /** Event that was running when the current match started (its quests get the result). */
  private matchEventId: string | null = null;
  private seasonCheckT = 0;
  private resultsShown = false;
  /** Alpha 1.9.7: the results screen (the server's CANDY CANES answer arrives after it is shown). */
  private results!: ResultsScreen;
  private acc = 0;
  /** PRIME LEAGUE: the fight's fingerprint taken at the very step it ended (see frame()). */
  private leagueOverHash: number | null = null;
  private last = 0;
  private screen: ScreenName = 'title';
  private stage: HTMLElement;
  private title: TitleScreen;
  hud!: BattleHUD;
  /** Alpha 1.6.5 — FIRST BROADCAST while it runs. */
  private tutorial: FirstBroadcast | null = null;
  private started = false;
  private bootDone = false;
  private debugTimer = new URLSearchParams(location.search).has('timerloop');
  /** Debug: ?speed=4 fast-forwards the simulation (automated checks only). */
  private debugSpeed = Math.max(1, Math.min(8, Number(new URLSearchParams(location.search).get('speed')) || 1));

  constructor(stage: HTMLElement, uiRoot: HTMLElement) {
    this.stage = stage;
    this.career = new CareerSystem(this.save);
    this.events = new EventManager(this.save, devEventOverrides());
    this.collection = this.events.collection;
    this.modes = new GameModes(this.save, this.career, this.events);
    this.shop = new Shop(this.save, this.events, this.collection);
    // development builds only: ?shopgrant=all lends the paid items to this page (in memory, never saved)
    if (import.meta.env.DEV) devShopGrant(new URLSearchParams(location.search).get('shopgrant'));
    // 1.8.8 stage 4: back from Robokassa — noted for after the title screen, the address cleaned
    this.notePayReturn();
    // A marathon interrupted by closing the game ends with the waves it really cleared — only by the
    // tab in charge of a readable save (Alpha 1.8: a second tab must not close the first tab's run)
    this.abandoned = this.save.writable ? this.modes.closeAbandoned() : null;
    // Alpha 1.8: another tab took the profile over — stop here (a running fight pauses first).
    // 1.8.3: for an account under PRIME CLOUD 2.0 that is the account's game session moving to that tab.
    this.save.onLockLost = () => {
      this.pauseForAccount();
      if (this.account?.handlesLocalTakeover()) this.account.onLocalTakeover();
      else showOtherTab(this, true);
    };
    this.ui = new UIManager(uiRoot);
    this.ui.onSoundToggle = () => this.toggleSound();
    this.ui.setSoundIcon(this.save.data.settings.sound);
    this.audio.soundOn = this.save.data.settings.sound;
    this.audio.musicOn = this.save.data.settings.music;
    // Alpha 1.6.3: the menu music downloads while the title screen waits for the first tap
    if (this.save.data.settings.music && this.save.data.settings.sound) this.audio.prefetchMusic(this.menuMusic());
    // Alpha 1.8.1: local test accounts — only when the build has them and the page runs on this computer
    const net = ACCOUNTS_BUILD ? networkConfig() : null;
    this.account = ACCOUNTS_BUILD && net && net.mode !== 'off' ? new AccountRuntime(this, net) : null;
    void this.account?.init();
    // 1.9.0: the producer look follows the signed-in account (loaded from the server, forgotten on a switch)
    this.account?.onChange(() => void this.producer.load());
    this.daily = new DailyRuntime(this);
    this.league = new LeagueRuntime(this);
    this.live = new LiveRuntime(this);
    this.live.readInvite();
    this.season = new SeasonRuntime(this);
    this.missions = new MissionRuntime(this);
    this.producer = new ProducerRuntime(this);
    this.title = new TitleScreen(() => this.onTitleTap());
    this.ui.register('title', this.title);
    // 1.8.8 stage 4: back from Robokassa — the title says which purchase the tap will check
    const payNote = loadReturn(sessionStore());
    if (payNote) this.title.setNote(payNote.result === 'fail' ? `PRIME SHOP · заказ №${payNote.inv}: оплата не завершена — нажмите, чтобы продолжить` : `PRIME SHOP · заказ №${payNote.inv}: нажмите, чтобы проверить покупку`);
    this.ui.show('title');
    window.addEventListener('keydown', (e) => this.onKey(e));
    // iOS Safari only unlocks audio inside certain gestures: retry on any tap.
    const retryAudio = () => {
      if (this.started) this.audio.unlock();
    };
    window.addEventListener('touchend', retryAudio, { passive: true });
    window.addEventListener('click', retryAudio);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.screen === 'battle' && this.match?.phase === 'fight' && !this.paused) this.pause();
      if (!this.debugTimer) this.audio.setHidden(document.hidden);
      if (!document.hidden) this.onReturn();
    });
    // Coming back from the bfcache (iOS back/forward, app switcher) may skip visibilitychange.
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) {
        this.audio.setHidden(false);
        this.onReturn();
      }
    });
    // Phone turned sideways: the rotate overlay covers the game, so stop the fight.
    onLandscapeChange((blocked) => {
      if (blocked && this.screen === 'battle' && this.match?.phase === 'fight' && !this.paused) this.pause();
    });
  }

  /** Tab/app is visible again: fresh frame timing and quality stats, re-fit the layout. */
  private onReturn(): void {
    this.last = performance.now();
    if (!this.bootDone) return;
    this.renderer.resetMonitor(this.last / 1000);
    this.updateLayoutFraming();
  }

  // ------------------------------------------------------------------ boot
  async boot(): Promise<void> {
    this.title.setProgress(0.05);
    try {
      await Promise.race([
        Promise.all([document.fonts.load('900 64px Unbounded', 'PRIME TIME'), document.fonts.load('700 28px Rubik', 'РЕЙТИНГ')]),
        new Promise((r) => setTimeout(r, 2500)),
      ]);
    } catch {
      /* fonts are optional */
    }
    this.title.setProgress(0.15);
    await nextFrame();
    this.renderer = new Renderer(this.stage);
    this.renderer.setQualitySetting(this.save.data.settings.quality);
    this.arena = new Arena(this.renderer);
    this.renderer.scene.add(this.arena.group);
    this.title.setProgress(0.35);
    await nextFrame();
    this.vfx = new VFX(this.renderer.scene);
    this.arena.vfx = this.vfx;
    this.cam = new CameraRig(this.renderer);
    this.applyCameraMotion(this.save.data.settings.camera);
    this.showcase = new Showcase(this.models);
    this.renderer.scene.add(this.showcase.group);
    this.battleView = new BattleView(this.renderer, this.arena, this.vfx, this.cam, this.models, this.timeFx);
    this.battleView.onSalute = () => this.audio.shoot('musket', false, false);
    this.themes = new ThemeManager({ renderer: this.renderer, arena: this.arena, battleView: this.battleView, audio: this.audio, uiRoot: this.ui.root });
    this.themes.apply(this.events.themeId);
    this.themes.setMotion(this.cam.intensity);
    // the menu studio shows the preferred set (a seasonal one only while its season runs)
    this.syncArenaPref();
    this.applyCosmetics();
    this.renderer.onQuality = (q) => this.themes?.setLowQuality(q === 'low');
    for (let i = 0; i < ALL_LOOKS.length; i++) {
      const rig = this.models.get(ALL_LOOKS[i]).rig;
      // Beta 2.5: the fighters this player OWNS are drawn once now, in the look they wear (see warmRig) — the ones the
      // fighter picks of the career and PRIME LEAGUE switch between. Not every fighter: a drawn fighter keeps ≈ 9.5 MB of
      // memory (measured: 14 drawn → +134 MB), which a phone should spend only on what the player really uses.
      const id = ALL_LOOKS[i] as FighterId;
      if (id in FIGHTERS && inRoster(this.save.data, id)) {
        const look = this.fighterLook(id);
        this.warmRig(look === ALL_LOOKS[i] ? rig : this.models.get(look).rig);
      }
      this.title.setProgress(0.4 + (i / ALL_LOOKS.length) * 0.35);
      await nextFrame();
    }
    // Beta 2.5.5: and the career's NEXT rival — the first fight against a rival not drawn yet froze the intro's first
    // frame (≈ 50–60 ms measured, warmed: 7 ms — docs/beta255/perf255.md)
    this.warmNextRival();
    // Beta 2.6.2: and every effect the fights will show (effect pools, card props) — compiled and drawn once here, behind
    // the loading screen: their first show in a fight froze it for 0.2–1 s (docs/BETA_2_6_2_DEVELOPMENT_REPORT.md)
    if (!(import.meta.env.DEV && new URLSearchParams(location.search).has('nofxwarm'))) this.bootWarm = await this.renderer.warmProgramsAsync(nextFrame);
    // Beta 2.9: an owned fighter drawn on first use only (the seasonal CRAX) is warmed now too, like every owned one —
    // its first fight froze the launch for ≈ 230 ms (docs/BETA_2_9_DEVELOPMENT_REPORT.md)
    const owned = FIGHTER_ORDER.filter((id) => inRoster(this.save.data, id));
    for (const id of owned) if (!ALL_LOOKS.includes(id)) this.warmRig(this.models.get(this.fighterLook(id)).rig);
    // the portraits: every look above and what each owned fighter wears (its rig is built and warm by now), the PNG
    // encoded off the main thread (Beta 2.9: was ≈ 55 ms a portrait on it, behind a loading screen that stood still)
    this.portraits = await renderPortraitsAsync(this.renderer, this.models, [...new Set([...ALL_LOOKS, ...owned.map((id) => this.fighterLook(id))])]);
    this.title.setProgress(0.85);
    await nextFrame();

    this.hud = new BattleHUD(this);
    this.renderer.onResize = () => this.updateLayoutFraming();
    this.ui.register('menu', new MenuScreen(this));
    this.ui.register('roster', new RosterScreen(this));
    this.ui.register('prep', new PrepScreen(this));
    this.ui.register('career', new CareerScreen(this));
    this.ui.register('events', new EventsScreen(this));
    this.ui.register('collection', new CollectionScreen(this));
    // Alpha 1.9.8: CARDS — browse and buy cards from the main menu (the deck stays on the prep screen)
    this.ui.register('cards', new CardsScreen(this));
    this.ui.register('modes', new ModesScreen(this));
    this.ui.register('profile', new ProfileScreen(this));
    this.ui.register('shop', new ShopScreen(this));
    this.ui.register('battle', this.hud);
    this.results = new ResultsScreen(this);
    this.ui.register('results', this.results);
    this.ui.register('survival', new SurvivalScreen(this));
    this.ui.register('league', new LeagueScreen(this));
    this.ui.register('leagueResult', new LeagueResultScreen(this));
    this.ui.register('live', new LiveScreen(this));
    this.ui.register('liveResult', new LiveResultScreen(this));

    const f = FIGHTERS[this.save.data.selected];
    this.showcase.show(this.fighterLook(f.id), f.theme.accent);
    this.cam.showcaseShift = 0.05;
    this.cam.showcaseDist = 9.5;
    // Warm up shaders with one render so the first menu frame doesn't hitch.
    this.renderer.render(0.016);
    this.last = performance.now();
    this.loop();
    this.bootDone = true;
    this.title.setReady();
    // Debug: ?autostart jumps straight into a match (used for automated checks).
    const qs = new URLSearchParams(location.search);
    if (qs.has('autostart')) {
      this.onTitleTap();
      this.startMatch();
    }
  }

  /** Desktop shortcuts: 1/2/3 play cards, Esc pauses, Enter/Space starts. */
  private onKey(e: KeyboardEvent): void {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (this.screen === 'title' && (e.key === 'Enter' || e.key === ' ')) {
      this.onTitleTap();
      return;
    }
    if (this.screen !== 'battle') return;
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
      if (this.paused) {
        this.ui.closeModal();
        this.resume();
      } else this.pause();
      return;
    }
    const idx = ['1', '2', '3'].indexOf(e.key);
    if (idx >= 0 && !this.paused) this.hud.tapCard(idx);
  }

  private onTitleTap(): void {
    if (this.started || !this.bootDone) return;
    this.started = true;
    this.audio.unlock();
    this.audio.setSound(this.save.data.settings.sound);
    this.audio.setMusic(this.save.data.settings.music);
    this.audio.ui('confirm');
    // Alpha 1.8.3: an account first gets its current progress from PRIME CLOUD (the tutorial, the
    // menu and every match wait for it) — «PRIME CLOUD · Синхронизация…» meanwhile
    if (this.account) {
      this.account.holdUntilReady(() => this.afterTitle());
      return;
    }
    this.afterTitle();
  }

  private afterTitle(): void {
    // Alpha 1.8: a damaged save, one from a newer version or another open tab comes first
    if (saveNeedsAttention(this)) {
      this.goto('menu');
      showSaveProblem(this);
      return;
    }
    // Alpha 1.6.5: a brand-new player gets FIRST BROADCAST (older careers never do — SaveSystem);
    // 1.8.8: offered, not forced — «ПРОЙТИ ОБУЧЕНИЕ» or «ПРОПУСТИТЬ», both remembered in the save
    if (this.save.data.tutorial === 'pending') {
      this.offerTutorial();
      return;
    }
    this.goto('menu');
    if (this.abandoned) {
      const s = this.abandoned;
      this.abandoned = null;
      this.ui.get<SurvivalScreen>('survival').noticeAbandoned(s);
      return;
    }
    // 1.8.8 stage 4: back from Robokassa (or the tab came back after leaving for it) — the order's screen:
    // the shop asks PRIME NETWORK what really happened (the address alone proves nothing)
    if (loadReturn(sessionStore())) {
      this.goto('shop', { payReturn: true, from: 'menu' });
      return;
    }
    // 1.8.8 stage 3: back from PRIME ID (signing in reloaded the page) — straight to the item the player
    // was buying; a stale note, or one the sign-in did not finish, is simply dropped
    const note = loadPending(sessionStore());
    if (!note) return;
    if (resumeDecision(note, checkoutAccount(this)) === 'wait') clearPending(sessionStore());
    else this.goto('shop', { resume: true, from: note.from });
  }

  /**
   * 1.8.8 stage 4: the server's SuccessURL / FailURL bring the player back with ?prime_pay=success|fail&inv=N.
   * The game notes which order to check (sessionStorage, this tab) and cleans the address, so a reload does
   * not repeat it. Nothing is granted here: the shop asks the server about the order after the title screen.
   */
  /** 1.8.8: this page load is the way back from Robokassa's page (the same browser left for the payment). */
  backFromPayment = false;

  private notePayReturn(): void {
    const q = readReturnQuery(location.search);
    if (!q) return;
    this.backFromPayment = true;
    const store = sessionStore();
    const note = mergeReturn(loadReturn(store), q);
    if (note) saveReturn(store, note);
    try {
      history.replaceState(history.state, '', stripReturnQuery(location.href));
    } catch {
      /* the address keeps the parameters: harmless, the note is used once */
    }
  }

  // ------------------------------------------------------------ navigation
  goto(name: Exclude<ScreenName, 'title' | 'battle' | 'results' | 'survival' | 'leagueResult' | 'liveResult'>, param?: unknown): void {
    if (this.screen === 'battle' || this.screen === 'results' || this.screen === 'survival' || this.screen === 'leagueResult' || this.screen === 'liveResult') this.endBattleView();
    this.screen = name;
    this.refreshSeason();
    this.setChampionStage(false);
    // the selected fighter may have changed: show what that fighter wears
    this.applyCosmetics();
    const f = FIGHTERS[this.save.data.selected];
    this.showcase.show(this.fighterLook(f.id), f.theme.accent);
    this.showcaseZoom = 1;
    this.cam.setMode('showcase', 1.0);
    this.cam.showcaseShift = name === 'roster' ? 0.205 : name === 'menu' ? 0.06 : 0.26;
    this.cam.showcaseDist = name === 'roster' ? 16 : name === 'menu' ? 9.6 : 10;
    this.arena.setScreen({ mode: 'menu', headline: this.save.data.orgName });
    this.audio.playTrack(this.menuMusic());
    this.audio.setCrowd(0.12);
    // Alpha 1.6.5: the winner's applause fades out as the results are left
    this.audio.stopCelebration();
    this.ui.showSoundFab(true);
    this.ui.show(name, param);
    this.frameShowcase();
    // Alpha 1.8.1: an account decision that waited for the end of a fight is asked now
    this.account?.onScreen();
  }

  /** The look a fighter is shown in: the worn PRIME SHOP skin (if owned) or the fighter's own (1.8.8). */
  fighterLook(id: FighterId): string {
    return this.shop.lookFor(id);
  }

  /**
   * A fighter's portrait in the look it is worn in (1.8.8). A skin's portrait is drawn the first time
   * it is needed, so the boot does not build models nobody wears.
   */
  portraitOf(id: FighterId): string | undefined {
    return this.portraitFor(this.fighterLook(id));
  }

  /**
   * A look's portrait, drawn on first use (PRIME SHOP skins); `bust`: the wider PRIME SHOP card framing.
   * Beta 2.9: one not drawn yet is queued (drawn one a frame, the PNG encoded off the main thread) and the screen gets
   * a waiting frame (`PORTRAIT_PENDING` + key → portraitHTML); the picture is put into it when ready. PRIME SHOP's first
   * opening built 8 rigs and encoded 9 PNGs at once: a 1.1 s freeze.
   */
  portraitFor(look: string, bust = false): string | undefined {
    const key = bust ? look + '#bust' : look;
    if (this.portraits[key] || !this.renderer) return this.portraits[key];
    if (!this.portraitWait.has(key)) {
      this.portraitWait.add(key);
      this.portraitJobs.push({ look, bust });
    }
    return PORTRAIT_PENDING + key;
  }

  /** A look's portrait as a real picture (waits for it when it is not drawn yet) — for what draws it itself. */
  async portraitReady(look: string, bust = false): Promise<string | undefined> {
    const key = bust ? look + '#bust' : look;
    if (this.portraits[key] || !this.renderer) return this.portraits[key];
    const c = drawPortraits(this.renderer, this.models, [look], bust)[look];
    if (!c) return undefined;
    return this.portraitDone(key, await encodePortrait(c));
  }

  private portraitDone(key: string, url: string): string {
    this.portraits[key] ??= url;
    this.portraitWait.delete(key);
    fillPortrait(key, this.portraits[key]);
    return this.portraits[key];
  }

  /**
   * One queued portrait: drawn now (just before the frame's render, which then covers the studio's corner). A look
   * whose rig is not built yet has its geometry built a slice a frame, its rig the next frame and its picture the one
   * after — no frame carries more than one of them (and the PNG is encoded by a worker — PortraitStudio).
   */
  private pumpPortraits(): void {
    const job = this.portraitJobs[0];
    const key = job.bust ? job.look + '#bust' : job.look;
    if (!this.portraits[key]) {
      // the look's geometry a few ms a frame (it took 25–240 ms in one piece), then its rig, then the picture
      if (!this.models.has(job.look) && !buildRigGeometrySlice(job.look, 6)) return;
      if (!this.models.has(job.look)) return void this.models.get(job.look);
      // (a look standing on the menu's stage is drawn from its studio copy — PortraitStudio)
      if (this.models.get(job.look).rig.root.parent && !this.models.has(job.look, 'studio')) return void this.models.get(job.look, 'studio');
    }
    this.portraitJobs.shift();
    if (this.portraits[key]) return void this.portraitWait.delete(key);
    const c = drawPortraits(this.renderer, this.models, [job.look], job.bust)[job.look];
    // (a canvas too small to draw in: asked again by the next screen that shows it)
    if (!c) return void this.portraitWait.delete(key);
    void encodePortrait(c).then((url) => this.portraitDone(key, url));
  }

  /**
   * Fit the 3D fighter into the free gap of the menu/roster layout, so it is
   * neither hidden behind panels on short phones nor tiny on tall ones.
   * Alpha 1.8.8: also the PRIME SHOP fitting room, with its zoom (closer: the chest and face move
   * to the middle of the gap).
   */
  frameShowcase(): void {
    const shop = this.screen === 'shop';
    const sel = this.screen === 'menu' ? '.menu .fill.pass' : this.screen === 'roster' ? '.roster .drag-zone' : shop ? '.shop .fit-gap' : null;
    const gap = sel ? (this.ui.root.querySelector(sel) as HTMLElement | null) : null;
    const h = this.renderer.size.h;
    if (!gap || h < 100 || !gap.offsetHeight) return;
    // offsetTop is relative to the screen (= frame) and ignores the slide-in transform.
    let top = gap.offsetTop;
    for (let p = gap.offsetParent as HTMLElement | null; shop && p && !p.classList.contains('shop'); p = p.offsetParent as HTMLElement | null) top += p.offsetTop;
    const gh = gap.offsetHeight;
    const CHAR_H = 2.35; // world units, feet to hair
    const LOOK_H = this.cam.showcaseHeight;
    const K = 1.58; // px per world unit = K * h / distance (fov 34)
    const fill = this.screen === 'roster' ? 0.86 : shop ? 0.78 : 0.9;
    const zoom = shop ? this.showcaseZoom : 1;
    const charPx = Math.min(h * 0.46, Math.max(gh * fill, h * 0.2)) * zoom;
    const dist = Math.min(18, Math.max(zoom > 1 ? 3.4 : 6.5, (K * h * CHAR_H) / charPx));
    const ppu = (K * h) / dist;
    const anchor = CHAR_H * (0.5 + 0.38 * Math.min(1, Math.max(0, (zoom - 1) / 0.85)));
    const feetY = top + gh / 2 + anchor * ppu;
    const lookY = feetY - LOOK_H * ppu;
    this.cam.showcaseDist = dist;
    this.cam.showcaseShift = shop ? Math.max(-0.6, Math.min(0.7, 0.5 - lookY / h)) : Math.max(-0.2, Math.min(0.4, 0.5 - lookY / h));
  }

  private endBattleView(): void {
    this.battleView.teardown();
    this.arena.resetProps();
    this.match = null;
    this.matchMeta = null;
    this.paused = false;
    this.ui.closeModal();
    this.timeFx.hitstop = 0;
    this.timeFx.slowmo = 0;
    this.timeFx.slowScale = 1;
  }

  /**
   * Re-check the event calendar; when a season starts or ends, switch the theme.
   * Never called mid-fight, so a match always finishes in the look it started with.
   */
  refreshSeason(): boolean {
    if (!this.events.refresh()) return false;
    this.themes?.apply(this.events.themeId);
    // Alpha 1.9.7: a secure event began / ended — who may earn its currency on this page
    this.season?.sync();
    if (this.arena) this.syncArenaPref();
    // the event started or ended while the menus are open: the menu music follows it
    if (this.started && this.screen !== 'title' && this.screen !== 'battle' && this.screen !== 'results') this.audio.playTrack(this.menuMusic());
    const e = this.events.active;
    if (this.bootDone) {
      this.ui.toast(e ? `${e.title}: событие началось!` : 'Сезонное событие завершилось. Награды остаются в коллекции.', !!e);
      if (e) this.themes?.sting();
    }
    return true;
  }

  /**
   * BOSS FIGHT dresses the studio in the championship look (lights, banners, UI
   * palette); every other screen and mode shows the current season's theme.
   */
  private setChampionStage(on: boolean): void {
    if (!this.themes) return;
    // layered on top of whichever studio set hosts the fight: base set + championship + season
    if (on) this.themes.apply(championThemeFor(this.events.themeId));
    else if (this.themes.id === 'champion' || this.themes.id === 'champion_halloween') this.themes.apply(this.events.themeId);
  }

  // ---------------------------------------------------------------- arenas
  /** The studio-set preference that can be honoured right now (RANDOM, or an open set). */
  get arenaPref(): ArenaPref {
    return validArenaPref(this.save.data.arena, this.events.themeId);
  }

  /** Arena picker: remember the choice; the menu studio switches to it as a live preview. */
  setArenaPref(pref: ArenaPref): void {
    const p = validArenaPref(pref, this.events.themeId);
    this.save.data.arena = p;
    this.save.save();
    if (p !== 'random') this.arena.setStage(p);
  }

  /**
   * A seasonal set chosen during its season falls back to the original studio when
   * the season is over (the preference is rewritten, nothing else changes). The menu
   * studio follows the preference; RANDOM keeps the current set if it is still open.
   */
  private syncArenaPref(): void {
    const season = this.events.themeId;
    const p = validArenaPref(this.save.data.arena, season);
    if (p !== this.save.data.arena) {
      this.save.data.arena = p;
      this.save.save();
    }
    const cur = this.arena.stageId;
    this.arena.setStage(p !== 'random' ? p : arenaAvailable(arenaById(cur), season) ? cur : 'original');
  }

  /** Which set broadcasts this fight: Survival keeps its run's set, the rest follow the preference. */
  /**
   * Alpha 1.6.3: the menu music — the Halloween Premiere theme only while that event is
   * really active (EventManager's calendar), never because of a screen's decoration.
   */
  private menuMusic(): MusicId {
    // Alpha 1.9.7: by the event's theme (MENU_MUSIC) — Halloween as before, WINTER SHOWDOWN its own song
    const theme = this.events.active?.themeId;
    return (theme && MENU_MUSIC[theme]) || 'prime_menu';
  }

  private stageFor(mode: ModeSession, seed: number): ArenaId {
    // FIRST BROADCAST: the Original Prime Arena, always
    if (mode.kind === 'tutorial') return 'original';
    const season = this.events.themeId;
    if (mode.kind === 'survival') {
      const run = this.modes.activeRun;
      return run && arenaAvailable(arenaById(run.arena), season) ? run.arena : 'original';
    }
    const rng = new Rng(seed ^ 0x51ed27);
    const id = resolveArena(this.save.data.arena, season, () => rng.next());
    // Alpha 1.7.5: the champion is not fought among tombstones — BOSS FIGHT keeps its tuned open floor
    // (the cemetery's Halloween neighbour hosts it instead)
    // (Alpha 1.9.7: HOLIDAY BROADCAST's cover too — its fight goes to the Original Prime Arena; 1.9.8: NEON NEWSROOM's too)
    if (mode.kind === 'boss' && arenaById(id).covers?.length) return id === 'graveyard' ? 'haunted' : 'original';
    return id;
  }

  /**
   * Push equipped cosmetics to the UI and the battle renderer — as `fighter` wears them
   * (Alpha 1.5.5: the producer's common items plus that fighter's own personal ones).
   */
  applyCosmetics(fighter: FighterId = this.save.data.selected): void {
    this.themes?.applyCosmetics(this.collection.effectiveEquipped(fighter));
  }

  /**
   * Alpha 1.9.6: the DAILY STREAK / PRIME LEAGUE exchange items the PRIME NETWORK server names for this account go into
   * MY COLLECTION (only those: the server refuses a cloud save that lists one it does not prove — lib/earned.js). `equip`:
   * a fresh reward is put on at once; one named again after a reload is only added. Returns the items new here.
   */
  grantEarned(ids: readonly string[], source: 'daily' | 'league', equip = false): CosmeticId[] {
    const fresh: CosmeticId[] = [];
    for (const id of ids) {
      if (!isCosmeticId(id) || !isServerEarned(id) || COSMETICS[id].source !== source) continue;
      if (this.collection.grant(id, source === 'daily' ? 'daily-streak' : 'prime-league', undefined, equip)) fresh.push(id);
    }
    if (fresh.length) {
      this.save.save();
      this.applyCosmetics();
    }
    return fresh;
  }

  /** Re-fit the camera to the HUD after layout changes (rotation, address bar, window resize). */
  private updateLayoutFraming(): void {
    if (!this.hud) return;
    if (this.screen === 'menu' || this.screen === 'roster' || this.screen === 'shop') this.frameShowcase();
    const ins = this.hud.measureInsets();
    if (ins) {
      this.cam.hudTop = ins.top;
      this.cam.hudBottom = ins.bottom;
    }
  }

  rivalName(id: RivalId): string {
    return RIVALS[id].name;
  }

  // ---------------------------------------------------------------- battle
  /**
   * Alpha 1.8.3: a match under a PRIME ID needs the account's game session (no-op for the guest
   * career and a 1.8.2 server). True = held back (the reason is shown).
   */
  private accountHolds(retry: () => void): boolean {
    const a = this.account;
    if (!a) return false;
    const why = a.gate();
    if (why) {
      this.audio.ui('deny');
      a.explainGate(why);
      return true;
    }
    // 1.8.3.1: a few seconds since the server last confirmed this page plays: ask once more first
    if (this.freshChecked) this.freshChecked = false;
    else if (a.needsFreshCheck()) {
      void a.confirmFresh().then((w) => {
        if (w) {
          this.audio.ui('deny');
          a.explainGate(w);
          return;
        }
        this.freshChecked = true;
        retry();
      });
      return true;
    }
    return false;
  }
  /** 1.8.3.1: the start in progress was just confirmed by the server (its retry skips the check). */
  private freshChecked = false;

  /** Alpha 1.8.3: the account's session moved elsewhere — a running fight stops here (nothing is paid). */
  pauseForAccount(): void {
    if (this.screen === 'battle' && this.match?.phase === 'fight' && !this.paused) this.paused = true;
  }

  /** Classic Duel: the selected fighter against the career's next opponent (unchanged since Alpha 1.0). */
  /** Beta 2.6.2: what the boot's effects warm-up did (dev measurements). */
  bootWarm: { programs: number; steps: number; ms: number } | null = null;

  /** Rivals already drawn this session (warmed, or fought on stage). */
  private warmedRivals = new Set<string>();

  /**
   * Beta 2.5.5 — the career's next rival is drawn once before its fight (at boot behind the loading screen, then on the
   * results screen when the next rival changes): only the four career rivals, each once a session, and never a rig that
   * is on stage now. The same memory the fight itself would take a moment later.
   */
  private warmNextRival(): void {
    const id = this.save.data.nextRival;
    if (!id || id in FIGHTERS || this.warmedRivals.has(id) || !(ALL_LOOKS as readonly string[]).includes(id)) return;
    const rig = this.models.get(id).rig;
    if (rig.root.parent) return;
    this.warmedRivals.add(id);
    this.warmRig(rig);
  }

  /**
   * Beta 2.5: draws a fighter ONCE, out of sight behind the camera, while the game loads. The GPU sets up a material's
   * pipeline and uploads its buffers on its first real draw — 30–60 ms per fighter (measured; renderer.compile() does not
   * reach that part) — which until 2.4 froze the menu on the first switch to each fighter. After this draw the first
   * frame on stage costs what any frame costs (2–8 ms measured). Nothing is visible: the rig stands 30 m behind the camera.
   */
  private warmRig(rig: FighterRig): void {
    // (dev only: ?nowarm loads without it — the A/B of the Beta 2.5 measurements)
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('nowarm')) return;
    const r = this.renderer;
    const root = rig.root;
    const culled: [Object3D, boolean][] = [];
    // Beta 2.6.2: its hidden parts too (the KO eyes, an open mouth, a card's weapon glow …) — each set up on its first
    // show mid-fight until now
    const shown: Object3D[] = [];
    root.traverse((o) => {
      culled.push([o, o.frustumCulled]);
      o.frustumCulled = false;
      if (o !== root && !o.visible) {
        o.visible = true;
        shown.push(o);
      }
    });
    const parent = root.parent;
    const pos = root.position.clone();
    const visible = root.visible;
    r.camera.updateMatrixWorld();
    root.position.copy(r.camera.position).addScaledVector(r.camera.getWorldDirection(new Vector3()), -30);
    root.visible = true;
    r.scene.add(root);
    try {
      r.render(0);
      r.markWarmed(root);
    } catch {
      /* no warm-up — the first frame on stage sets the fighter up, as in 2.4 */
    } finally {
      for (const o of shown) o.visible = false;
      r.scene.remove(root);
      if (parent) parent.add(root);
      root.position.copy(pos);
      root.visible = visible;
      for (const [o, f] of culled) o.frustumCulled = f;
    }
  }

  startMatch(): void {
    if (this.accountHolds(() => this.startMatch())) return;
    const s = this.save.data;
    // 1.8.8: a fighter selected through a purchase that is not confirmed here (offline, refunded) → Ray
    const fighter = inRoster(s, s.selected) ? s.selected : 'ray';
    const difficulty = this.career.difficultyUnlocked(s.difficulty) ? s.difficulty : 'rookie';
    this.launch({ fighter, deck: s.fighters[fighter].deck.slice(), rival: s.nextRival, difficulty }, { kind: 'classic' });
  }

  /** SURVIVAL: start a new marathon with the selected fighter and deck. */
  startSurvival(): void {
    if (this.accountHolds(() => this.startSurvival())) return;
    const s = this.save.data;
    const fighter = s.selected;
    if (!inRoster(s, fighter)) return;
    // safety: an unfinished attempt is closed (and paid) before a new one starts
    const left = this.modes.closeAbandoned();
    if (left) this.ui.toast(`Прошлый марафон закрыт: волн пройдено ${left.cleared}/${SURVIVAL.waves.length}`);
    const eventId = this.events.playable ? this.events.active!.id : null;
    const seed = (s.seed + s.matches * 131 + Math.floor(performance.now())) >>> 0;
    // the set is picked once per attempt (RANDOM too) and kept for every wave
    const rng = new Rng(seed ^ 0x51ed27);
    const arena = resolveArena(s.arena, this.events.themeId, () => rng.next());
    this.modes.startRun(fighter, s.fighters[fighter].deck, eventId, seed, arena);
    this.startSurvivalWave();
  }

  /** SURVIVAL: fight the next wave of the active marathon. */
  startSurvivalWave(): void {
    if (this.accountHolds(() => this.startSurvivalWave())) return;
    const run = this.modes.activeRun;
    if (!run || run.pendingPerk) return;
    const w = this.modes.waveSetup(run);
    this.launch({ fighter: run.fighter, deck: run.deck, rival: w.rival, difficulty: w.difficulty, mods: w.mods }, { kind: 'survival', runId: run.id, wave: w });
    this.arena.setScreen({ headline: w.final ? 'SURVIVAL · FINAL WAVE' : `SURVIVAL · WAVE ${w.index + 1}/${w.total}` });
  }

  /** PRIME CHALLENGE: one special broadcast with its own rules. */
  startChallenge(id: string, difficulty: Difficulty): void {
    if (this.accountHolds(() => this.startChallenge(id, difficulty))) return;
    const def = challengeById(id);
    if (!def) return;
    const s = this.save.data;
    const fighter = s.selected;
    if (!inRoster(s, fighter)) return;
    const diff = this.career.difficultyUnlocked(difficulty) ? difficulty : 'rookie';
    this.launch({ fighter, deck: s.fighters[fighter].deck.slice(), rival: def.rival, difficulty: diff, mods: this.modes.challengeMods(def) }, { kind: 'challenge', id });
    this.arena.setScreen({ headline: def.title });
  }

  /** BOSS FIGHT: the selected fighter against the legendary champion. */
  startBoss(id: string): void {
    if (this.accountHolds(() => this.startBoss(id))) return;
    const def = bossById(id);
    if (!def) return;
    const s = this.save.data;
    const fighter = s.selected;
    if (!inRoster(s, fighter)) return;
    // the champion only takes challengers with a Classic Duel record (or who already beat him)
    const access = this.modes.bossAccess(def.id, fighter);
    if (!access.open) {
      this.audio.ui('deny');
      this.ui.toast(`Вызов откроется после ${access.need} побед в Classic Duel этим бойцом: ${access.wins}/${access.need}`);
      return;
    }
    this.launch(
      { fighter, deck: s.fighters[fighter].deck.slice(), rival: def.rival, difficulty: def.rewards.purseDifficulty, mods: this.modes.bossMods(def), boss: def.id },
      { kind: 'boss', id: def.id },
    );
    this.arena.setSpots(bossPhaseSpots(this.themes.id, 0, def.phases[0].spots));
    this.arena.setScreen({ headline: def.title });
    this.audio.sting('champion');
  }

  /**
   * Alpha 1.6.5 — FIRST BROADCAST: the short first-run tutorial (see FirstBroadcast). Runs for a
   * new player after the first tap, or from Settings → «Пройти обучение» (a replay changes
   * nothing but the tutorial itself). The player's real deck and progress are never touched:
   * the tutorial match brings its own deck and counts for nothing.
   */
  startTutorial(): void {
    this.tutorial?.close();
    const s = this.save.data;
    const fighter = inRoster(s, s.selected) ? s.selected : 'ray';
    this.tutorial = new FirstBroadcast(this);
    this.launch({ fighter, deck: TUTORIAL.deck.slice(), rival: 'bot', difficulty: 'rookie', mods: TUTORIAL.mods }, { kind: 'tutorial' });
    this.arena.setScreen({ headline: 'FIRST BROADCAST' });
  }

  /**
   * Alpha 1.8.8 — «ПЕРВЫЙ ЭФИР»: the menu, with the choice over it. «ПРОЙТИ ОБУЧЕНИЕ» starts the
   * existing FIRST BROADCAST; «ПРОПУСТИТЬ» writes 'skipped' at once (the next visit goes straight
   * to the menu). Closing the page before choosing leaves it 'pending': the choice comes again.
   */
  private offerTutorial(): void {
    this.goto('menu');
    showTutorialChoice(
      this,
      () => this.startTutorial(),
      () => {
        const s = this.save.data;
        if (s.tutorial === 'pending') s.tutorial = 'skipped';
        this.save.save();
        this.goto('menu');
      },
    );
  }

  /** FIRST BROADCAST ended: remember it (a skip never undoes a finished run), back to the menu. */
  endTutorial(how: 'done' | 'skipped'): void {
    if (!this.tutorial) return;
    this.tutorial.close();
    this.tutorial = null;
    const s = this.save.data;
    if (how === 'done' || s.tutorial === 'pending') s.tutorial = how;
    this.save.save();
    this.goto('menu');
  }

  /** «ПРОПУСТИТЬ»: leave the tutorial now, no penalty. */
  skipTutorial(): void {
    if (!this.tutorial) return;
    this.audio.ui('click');
    this.endTutorial('skipped');
  }

  /** The end of the first broadcast: a TV flash and the audience on its feet. */
  tutorialCheer(): void {
    this.renderer.pulseFlash(0xffd76a, 1.2);
    this.audio.celebrate();
  }

  private launch(spec: LaunchSpec, mode: ModeSession): void {
    if (this.screen === 'battle' || this.screen === 'results' || this.screen === 'survival') this.endBattleView();
    this.audio.stopCelebration(0.6);
    const s = this.save.data;
    const { fighter, rival, difficulty } = spec;
    const seed = (s.seed + s.matches * 7919 + Math.floor(performance.now())) >>> 0;
    // studio set first, then the BOSS FIGHT / season dressing on top of it
    const stage = this.stageFor(mode, seed);
    const switched = this.arena.setStage(stage);
    this.setChampionStage(mode.kind === 'boss');
    // Beta 2.8 — FIGHTER PROGRESSION: the fighter's level (the server's, PRIME ID) adds its HP and damage share in PvE —
    // the career and its modes (not the first-broadcast tutorial); league and LIVE fights never come through here
    const lv = mode.kind === 'tutorial' ? 0 : this.league.levelOf(fighter);
    const mods: MatchMods | undefined = lv > 0 ? { ...spec.mods, playerHpMult: (spec.mods?.playerHpMult ?? 1) * (1 + lv * LEAGUE.upgrades.hpPerLevel), playerDmgMult: (spec.mods?.playerDmgMult ?? 1) * (1 + lv * LEAGUE.upgrades.dmgPerLevel) } : spec.mods;
    const match = new Match({
      fighter,
      deck: spec.deck,
      rival,
      difficulty,
      seed,
      fans: s.fighters[fighter].fans,
      mods,
      boss: spec.boss,
      arena: stage,
    });
    this.match = match;
    this.matchMeta = { fighter, rival, difficulty, mode };
    this.applyCosmetics(fighter);
    // Survival reports to the seasonal event once per attempt (see GameModes), not per wave.
    this.matchEventId = mode.kind !== 'survival' && mode.kind !== 'tutorial' && this.events.playable ? this.events.active!.id : null;
    this.resultsShown = false;
    this.paused = false;
    this.acc = 0;
    this.timeFx.hitstop = 0;
    this.timeFx.slowmo = 0;
    this.timeFx.slowScale = 1;
    this.showcase.hide();
    // 1.8.8: the player's fighter in its worn PRIME SHOP skin (looks only — the fight is the same)
    this.battleView.setup(match, [this.fighterLook(fighter), null]);
    // TV caption of the set: when it changes, and on every new set except between Survival waves
    const showStage = mode.kind !== 'tutorial' && (switched || (stage !== 'original' && !(mode.kind === 'survival' && mode.wave.index > 0)));
    this.hud.setup(match, mode, { stage: showStage, halloween: this.themes.id === 'champion_halloween' });
    this.cam.setMode('battle', 1.9);
    this.cam.finishShift = 0.04;
    this.cam.finishDist = 7.5;
    this.screen = 'battle';
    this.ui.showSoundFab(false);
    this.ui.show('battle');
    this.updateLayoutFraming();
    // Alpha 1.6.3: the champion's theme always wins; otherwise the music of the studio set
    this.audio.playTrack(spec.boss ? 'victor_boss' : ARENA_MUSIC[stage]);
    this.audio.crowd(1);
    // Started while the phone is sideways (overlay visible): wait paused.
    if (isBlockedLandscape()) this.pause();
  }

  /**
   * Alpha 1.9.0 PRIME LEAGUE: the fight the SERVER fixed — its seed, set and both sides (the defender is a real
   * participant's saved fighter, deck and AI director tactic). `held`: taps the server already holds (a fight resumed
   * after a reload): they are replayed at once, without pictures, and the fight goes on live from there.
   */
  launchLeague(view: LeagueMatch, held: LeagueInput[] = []): void {
    if (this.screen === 'battle' || this.screen === 'results' || this.screen === 'survival' || this.screen === 'leagueResult') this.endBattleView();
    this.audio.stopCelebration(0.6);
    const snap = snapshotOf(view);
    const stage = snap.arena;
    const switched = this.arena.setStage(stage);
    this.setChampionStage(false);
    const match = new Match(leagueConfig(snap));
    if (held.length) {
      // catch up to the last tap the server holds (no rendering: the same steps the server will replay)
      const until = held[held.length - 1][0];
      let k = 0;
      const over = () => match.phase === 'over';
      while (!over() && match.steps <= until) {
        while (k < held.length && held[k][0] <= match.steps) {
          if (held[k][1] < 0) match.forfeit();
          else match.playCard(0, held[k][1]);
          k++;
        }
        if (over()) break;
        match.step(MATCH.fixedStep);
        match.drainEvents();
      }
    }
    const mode: ModeSession = { kind: 'league', view };
    this.leagueOverHash = match.phase === 'over' ? stateHash(match) : null;
    this.match = match;
    this.matchMeta = { fighter: view.attacker.fighter, rival: 'dex', difficulty: 'pro', mode };
    this.applyCosmetics(view.attacker.fighter);
    this.matchEventId = null;
    this.resultsShown = false;
    this.paused = false;
    this.acc = 0;
    this.timeFx.hitstop = 0;
    this.timeFx.slowmo = 0;
    this.timeFx.slowScale = 1;
    this.showcase.hide();
    // looks are rendering only: the player's worn skin, the defender's chosen one (or its own — 1.9.3: also for a
    // skin this game does not know or that is not the fighter's)
    this.battleView.setup(match, [this.fighterLook(view.attacker.fighter), leagueLook(view.defender.fighter, view.defender.look)]);
    this.hud.setup(match, mode, { stage: switched || stage !== 'original', halloween: false });
    this.cam.setMode('battle', 1.9);
    this.cam.finishShift = 0.04;
    this.cam.finishDist = 7.5;
    this.screen = 'battle';
    this.ui.showSoundFab(false);
    this.ui.show('battle');
    this.updateLayoutFraming();
    this.audio.playTrack(ARENA_MUSIC[stage]);
    this.audio.crowd(1);
    if (isBlockedLandscape()) this.pause();
  }

  /**
   * Beta 2.7 LIVE DUELS: the fight of the server's snapshot, run by the session's LiveDriver on the server's journal.
   * A fight already running (a reload, a late start) is caught up without pictures first.
   */
  launchLive(view: LiveMatchView): void {
    const d = this.live.session?.driver;
    if (!d) return;
    if (this.screen === 'battle' || this.screen === 'results' || this.screen === 'survival' || this.screen === 'leagueResult' || this.screen === 'liveResult') this.endBattleView();
    this.audio.stopCelebration(0.6);
    const stage = view.snapshot.arena;
    this.arena.setStage(stage);
    this.setChampionStage(false);
    if (d.lag() > 0) {
      d.advance(d.lag(), 0);
      d.match.drainEvents();
    }
    const match = d.match;
    const mode: ModeSession = { kind: 'live', side: view.side, view };
    const sides = view.snapshot.sides;
    this.match = match;
    this.matchMeta = { fighter: sides[view.side].fighter, rival: 'dex', difficulty: 'pro', mode };
    this.applyCosmetics(sides[view.side].fighter);
    this.matchEventId = null;
    this.resultsShown = false;
    this.paused = false;
    this.acc = 0;
    this.timeFx.hitstop = 0;
    this.timeFx.slowmo = 0;
    this.timeFx.slowScale = 1;
    this.showcase.hide();
    this.battleView.setup(match, [leagueLook(sides[0].fighter, sides[0].look), leagueLook(sides[1].fighter, sides[1].look)], view.side);
    // (Beta 2.7.1: a live duel always names its set in the intro — the players chose it, the server decided)
    this.hud.setup(match, mode, { stage: true, halloween: false });
    this.cam.setMode('battle', 1.9);
    this.cam.finishShift = 0.04;
    this.cam.finishDist = 7.5;
    this.screen = 'battle';
    this.ui.showSoundFab(false);
    this.ui.show('battle');
    this.updateLayoutFraming();
    this.audio.playTrack(ARENA_MUSIC[stage]);
    this.audio.crowd(1);
  }

  /** Beta 2.7 LIVE DUELS: an entry came for a step already shown — the fight rebuilt from the journal, swapped in. */
  liveRebuild(): void {
    const d = this.live.session?.driver;
    if (!d || this.matchMeta?.mode.kind !== 'live' || !this.match) return;
    const m = d.rebuild();
    this.match = m;
    this.battleView.rebind(m);
    this.hud.rebind(m);
  }

  /** Beta 2.7 LIVE DUELS: the server settled the match (it may end earlier than this screen: a surrender, a drop). */
  liveEnded(view: LiveMatchView): void {
    const mode = this.matchMeta?.mode;
    if (this.screen === 'battle' && mode?.kind === 'live' && mode.view.id === view.id && !this.resultsShown) {
      this.resultsShown = true;
      const r = view.result;
      this.enterResultsView(!r || r.winner < 0 ? 'draw' : r.winner === view.side ? 'win' : 'loss', true);
    }
    if (this.screen === 'results' || this.screen === 'liveResult' || this.screen === 'live') this.ui.show('liveResult');
  }

  /** Beta 2.7 LIVE DUELS: the room closed (the friend left, it expired) — the LIVE screen tells why. */
  liveClosed(why: string): void {
    if (this.screen === 'live') this.ui.show('live', { closed: why });
  }

  /** Beta 2.7: the screen now (the LIVE screens repaint only while they are shown). */
  get currentScreen(): ScreenName {
    return this.screen;
  }

  /** Beta 2.7 LIVE DUELS: the live match on screen (the result screen shows it until the server's result arrives). */
  get liveView(): LiveMatchView | null {
    const mode = this.matchMeta?.mode;
    return mode && mode.kind === 'live' ? mode.view : null;
  }

  /** Beta 2.7: the side this screen's player commands (LIVE DUELS: 0 or 1; every other mode: 0). */
  get viewSide(): Side {
    const mode = this.matchMeta?.mode;
    return mode && mode.kind === 'live' ? mode.side : 0;
  }

  /** Beta 2.7 LIVE DUELS: a played card waits for the server's journal (the HUD keeps it lit meanwhile). */
  livePending(deckIndex: number): boolean {
    return deckIndex >= 0 && this.live.pending(deckIndex);
  }

  /**
   * Beta 2.7 LIVE DUELS: the tap is checked against what this screen shows (energy, cooldown, the fighter's state —
   * the same rules, nothing changed) and sent to the server; the card goes on air when the journal brings it back.
   */
  private playLiveCard(index: number): CardFailReason | null {
    const m = this.match;
    const mode = this.matchMeta?.mode;
    if (!m || !mode || mode.kind !== 'live') return 'phase';
    const side = mode.side;
    const hand = m.hands[side];
    const card = hand.hand[index];
    if (!card || m.phase !== 'fight' || m.fighters[side].ko) return 'phase';
    if (this.live.pending(hand.deck.indexOf(card))) return 'cooldown';
    if (hand.lockout > 0) return 'cooldown';
    if (hand.energy < CARDS[card].cost) return 'energy';
    const rules = m.cardRules(side, card, m.combos.detect(side, card, m.time));
    if (rules.fail) return rules.fail;
    return this.live.play(index) ? null : 'cooldown';
  }

  playCard(index: number): CardFailReason | null {
    if (this.matchMeta?.mode.kind === 'live') return this.playLiveCard(index);
    if (!this.match || this.paused) return 'phase';
    // PRIME LEAGUE: every tap that reaches the fight is recorded with the step it came before (the server replays them)
    if (this.matchMeta?.mode.kind === 'league') this.league.tap(this.match.steps, index);
    return this.match.playCard(0, index);
  }

  pause(): void {
    if (!this.match || this.screen !== 'battle' || this.match.phase === 'over' || this.paused) return;
    this.paused = true;
    this.audio.ui('click');
    const render = () => {
      const s = this.save.data.settings;
      // Alpha 1.6.5: in FIRST BROADCAST the pause offers to skip the tutorial instead of a forfeit
      const tut = this.matchMeta?.mode.kind === 'tutorial';
      this.ui.modal(
        `<div class="h1">Пауза</div>
         <div class="toggle-row"><span>Звук</span><button class="switch ${s.sound ? 'on' : ''}" data-t="sound"></button></div>
         <div class="toggle-row"><span>Музыка</span><button class="switch ${s.music ? 'on' : ''}" data-t="music"></button></div>
         <div class="toggle-row"><span>Полоски здоровья над бойцами</span><button class="switch ${s.headHp ? 'on' : ''}" data-t="headHp" role="switch" aria-checked="${s.headHp}" aria-label="Полоски здоровья над бойцами"></button></div>
         <div class="modal-actions">
           <button class="btn teal wide" data-a="resume">Продолжить</button>
           ${
             tut
               ? '<button class="btn ghost wide" data-a="skip">Пропустить обучение</button>'
               : this.matchMeta?.mode.kind === 'live'
                 ? '<p class="muted live-pause-note">Живая дуэль не останавливается: бой идёт, пока открыто это окно.</p><button class="btn ghost wide" data-a="help">Как играть</button><button class="btn ghost wide" data-a="forfeit">Сдаться</button>'
                 : '<button class="btn ghost wide" data-a="help">Как играть</button><button class="btn ghost wide" data-a="forfeit">Выйти из боя</button>'
           }
         </div>`,
        (root, close) => {
          root.addEventListener('click', (e) => {
            const t = e.target as HTMLElement;
            const tg = t.closest('[data-t]') as HTMLElement | null;
            if (tg) {
              if (tg.dataset.t === 'sound') this.toggleSound();
              else if (tg.dataset.t === 'headHp') this.toggleHeadHp();
              else this.toggleMusic();
              render();
              return;
            }
            const a = (t.closest('[data-a]') as HTMLElement | null)?.dataset.a;
            if (a === 'resume') {
              close();
              this.resume();
            } else if (a === 'skip') {
              close();
              this.paused = false;
              this.skipTutorial();
            } else if (a === 'help') {
              this.openHelp(() => this.pause());
            } else if (a === 'forfeit') {
              close();
              const kind = this.matchMeta?.mode.kind;
              // Beta 2.5.5: leaving is allowed at any second; a career fight left is a technical loss with nothing paid
              // (REWARDS.forfeit) — the rule is said before, simply: finishing a fight always pays more than leaving it
              const none = ' Без гонорара, фанатов, репутации и прогресса целей — выгоднее довести бой до конца.';
              const text =
                kind === 'live'
                  ? 'Бой засчитают как поражение — победа другу. Комната останется открытой: можно сыграть ещё.'
                  : kind === 'league'
                  ? 'Бой будет засчитан как поражение. Сервер запишет выход в журнал эфира.'
                  : kind === 'survival'
                  ? 'Марафон закончится. Награда — только за уже пройденные волны.'
                  : kind === 'challenge'
                    ? 'Испытание не будет пройдено: технический проигрыш.' + none
                    : kind === 'boss'
                      ? 'Чемпион сохранит титул: технический проигрыш.' + none
                      : 'Бой будет засчитан как технический проигрыш.' + none;
              this.confirm(kind === 'live' ? 'Сдаться?' : 'Выйти из боя?', text, kind === 'live' ? 'Сдаться' : 'Выйти', () => {
                this.paused = false;
                // LIVE: the server ends the match (its result comes back to both screens); the shown fight is not touched
                if (kind === 'live') {
                  void this.live.surrender().catch(() => undefined);
                  return;
                }
                if (this.matchMeta?.mode.kind === 'league' && this.match) this.league.forfeitTap(this.match.steps);
                this.match?.forfeit();
              }, () => {
                this.paused = false;
                this.pause();
              });
            }
          });
        },
        false,
      );
    };
    render();
  }

  resume(): void {
    this.paused = false;
    this.last = performance.now();
    this.audio.ui('click');
  }

  private finishMatch(): void {
    const m = this.match;
    if (!m || !m.result || !this.matchMeta || this.resultsShown) return;
    this.resultsShown = true;
    const meta = this.matchMeta;
    const mode = meta.mode;
    // Alpha 1.6.5: FIRST BROADCAST ends on its own («ГОТОВ К ЭФИРУ!» → menu): no results, no
    // career, money, fans, rating, Classic wins, boss access, events or modes — nothing counts
    if (mode.kind === 'tutorial') return;
    // Alpha 1.8.3: the account's game session moved to another device mid-fight — nothing is paid here
    if (this.account?.rewardsBlocked()) {
      this.paused = true;
      this.account.explainGate('superseded');
      return;
    }
    if (!this.save.data.hintsSeen) {
      this.save.data.hintsSeen = true;
      this.save.save();
    }
    // Beta 2.7 LIVE DUELS (after the session check, like the league): nothing of the career is paid; the SERVER replays the journal and its result is shown
    if (mode.kind === 'live') {
      void this.live.session?.finish();
      const w = m.winner;
      this.enterResultsView(w === null ? 'draw' : w === mode.side ? 'win' : 'loss', true);
      this.ui.show('liveResult');
      return;
    }
    if (mode.kind === 'survival') {
      const wave = this.modes.recordWave(mode.runId, m.result, m.fighters[0].hpFrac);
      this.enterResultsView(m.result.outcome);
      this.ui.show('survival', wave ? { kind: wave.summary ? 'summary' : 'intermission', wave, summary: wave.summary, result: m.result, mode } : { kind: 'menu' });
      return;
    }
    // Alpha 1.9.0 PRIME LEAGUE (after the session check: a page that lost the game session sends nothing — the server
    // then settles the fight from its checkpoint): nothing of the career is paid; the SERVER replays the taps
    if (mode.kind === 'league') {
      this.league.localHash = this.leagueOverHash ?? stateHash(m);
      // no victory / defeat sting yet: the result screen plays it once the SERVER confirmed the outcome
      this.enterResultsView(m.result.outcome, true);
      // Beta 2.6.1: the look the fighter fought in (PRIME SHARE's poster)
      this.ui.show('leagueResult', { view: mode.view, local: m.result, look: this.fighterLook(mode.view.attacker.fighter) });
      return;
    }
    let challenge = null;
    let boss = null;
    let outcome;
    const stageBefore = this.career.stage().index;
    if (mode.kind === 'boss') {
      const def = bossById(mode.id)!;
      outcome = this.career.applyMatch(m.result, meta.fighter, meta.difficulty, meta.rival, {
        moneyMult: def.rewards.moneyMult,
        moneyLabel: 'Легендарный эфир',
        rotateRival: false,
      });
      boss = this.modes.recordBoss(mode.id, m.result, meta.fighter);
      outcome.levelAfter = this.career.level().level;
      if (boss?.cosmeticNew) this.applyCosmetics(meta.fighter);
    } else if (mode.kind === 'challenge') {
      const def = challengeById(mode.id)!;
      outcome = this.career.applyMatch(m.result, meta.fighter, meta.difficulty, meta.rival, {
        moneyMult: def.moneyMult,
        moneyLabel: 'Высокие ставки',
        rotateRival: false,
      });
      challenge = this.modes.recordChallenge(mode.id, m.result, meta.fighter);
      outcome.levelAfter = this.career.level().level;
    } else {
      outcome = this.career.applyMatch(m.result, meta.fighter, meta.difficulty, meta.rival, { classic: true });
    }
    // a boss win or a challenge clear (recorded after the match) can complete a career stage too
    outcome.newStage = this.career.newStageSince(stageBefore);
    // (Alpha 1.7.5: the set counts too — a real win on GRAVEYARD BROADCAST pays its small season bonus;
    // the event id is used up here, so a match never pays twice)
    const eventOutcome: MatchEventOutcome | null = this.events.applyMatch(this.matchEventId, m.result, meta.difficulty, m.cfg.arena);
    this.matchEventId = null;
    this.enterResultsView(m.result.outcome);
    this.ui.show('results', { result: m.result, outcome, event: eventOutcome, challenge, boss, ...meta });
    // Beta 2.6 DAILY MISSIONS: the finished career fight goes to the server, which counts it for today's missions (an
    // exit counts nothing there; offline it waits in a small queue). A mission it completed is announced — its mini
    // case waits in the daily window.
    if (mode.kind === 'classic' || mode.kind === 'challenge' || mode.kind === 'boss') {
      void this.missions.report(m.result, { fighter: meta.fighter, rival: meta.rival, difficulty: meta.difficulty, mode: mode.kind }, (titles) => {
        this.ui.toast(titles.length === 1 ? `Задание выполнено: ${titles[0]} — мини-кейс ждёт` : `Выполнено заданий: ${titles.length} — мини-кейсы ждут`);
        void refreshCases(this);
      });
    }
    // Beta 2.5.5: the rival just fought is drawn already; the next one is drawn now, on the still results screen
    if (meta.rival) this.warmedRivals.add(meta.rival);
    setTimeout(() => {
      if (this.screen === 'results') this.warmNextRival();
    }, 1200);
    // Alpha 1.9.7 (R-22): a secure event's fight goes to the server, which pays it; the results show its answer
    if (eventOutcome?.secure && !eventOutcome.secure.guest)
      void this.season.report(eventOutcome).then((r) => {
        if (this.screen === 'results') this.results.seasonConfirmed(r);
      });
  }

  /** Shared after-fight presentation: camera on the winner, results music, win/loss sting. */
  private enterResultsView(outcome: 'win' | 'loss' | 'draw', quiet = false): void {
    this.screen = 'results';
    // Lift the celebrating winner above the results panels.
    this.cam.finishShift = 0.35;
    this.cam.finishDist = 18.5;
    this.ui.showSoundFab(true);
    // the fight music fades out under the sting; the menu music decodes meanwhile and comes in after it
    this.audio.playTrack(null);
    this.audio.prepareMusic(this.menuMusic());
    if (quiet) {
      /* PRIME LEAGUE: the sting comes with the server's confirmation (LeagueResultScreen) */
    } else if (outcome === 'win') this.audio.victory();
    else if (outcome === 'loss') this.audio.defeat();
    else this.audio.reaction(2);
    setTimeout(() => {
      if (this.screen === 'results') this.audio.playTrack(this.menuMusic());
    }, 3000);
  }

  // -------------------------------------------------------------- settings
  toggleSound(): void {
    const s = this.save.data.settings;
    s.sound = !s.sound;
    this.audio.unlock();
    this.audio.setSound(s.sound);
    this.ui.setSoundIcon(s.sound);
    this.save.save();
    if (s.sound) this.audio.ui('click');
  }

  /** The small HP bars over the fighters (device setting, off by default); a running fight follows at once. */
  toggleHeadHp(): void {
    const s = this.save.data.settings;
    s.headHp = !s.headHp;
    this.save.save();
    this.hud.setHeadHp(s.headHp);
    this.audio.ui('click');
  }

  toggleMusic(): void {
    const s = this.save.data.settings;
    s.music = !s.music;
    this.audio.setMusic(s.music);
    this.save.save();
  }

  applyCameraMotion(c: CameraMotion): void {
    this.cam.intensity = c === 'full' ? 1 : c === 'reduced' ? 0.45 : 0;
    this.themes?.setMotion(this.cam.intensity);
  }

  setCameraMotion(c: CameraMotion): void {
    this.save.data.settings.camera = c;
    this.save.save();
    this.applyCameraMotion(c);
  }

  setQuality(q: QualitySetting): void {
    this.save.data.settings.quality = q;
    this.save.save();
    this.renderer.setQualitySetting(q);
  }

  openSettings(): void {
    const render = () => {
      const s = this.save.data.settings;
      const qBtn = (q: QualitySetting, label: string) => `<button class="${s.quality === q ? 'on' : ''}" data-q="${q}">${label}</button>`;
      const camBtn = (c: CameraMotion, label: string) => `<button class="${s.camera === c ? 'on' : ''}" data-cam="${c}">${label}</button>`;
      // 1.9.7: visit analytics (Yandex Metrika) — only while public/metrika.js is switched on; the visitor's choice
      const pa = analytics();
      const ym = pa ? pa.choice() === 'granted' : false;
      const ymRow = pa
        ? `<div class="toggle-row"><span>Аналитика посещений<small class="muted" style="display:block;font-size:11px">Яндекс Метрика · <a href="${pa.page()}" target="_blank" rel="noopener" style="color:var(--teal)">подробнее</a></small></span><button class="switch ${ym ? 'on' : ''}" data-t="ym" role="switch" aria-checked="${ym}" aria-label="Аналитика посещений"></button></div>`
        : '';
      this.ui.modal(
        `<div class="h1">Настройки</div>
         <div class="toggle-row"><span>Звук</span><button class="switch ${s.sound ? 'on' : ''}" data-t="sound"></button></div>
         <div class="toggle-row"><span>Музыка</span><button class="switch ${s.music ? 'on' : ''}" data-t="music"></button></div>
         <div class="toggle-row"><span>Полоски здоровья над бойцами</span><button class="switch ${s.headHp ? 'on' : ''}" data-t="headHp" role="switch" aria-checked="${s.headHp}" aria-label="Полоски здоровья над бойцами"></button></div>
         ${ymRow}
         <div style="padding:12px 0 4px" class="label">Качество графики</div>
         <div class="seg-control" style="grid-template-columns:repeat(4,1fr)">${qBtn('auto', 'Авто')}${qBtn('high', 'Высок.')}${qBtn('medium', 'Средн.')}${qBtn('low', 'Низк.')}</div>
         <div style="padding:12px 0 4px" class="label">Движение камеры</div>
         <div class="seg-control">${camBtn('full', 'Полное')}${camBtn('reduced', 'Сниженное')}${camBtn('off', 'Без тряски')}</div>
         <div class="muted" style="font-size:11px;margin-top:6px">Сейчас: ${this.renderer.quality === 'high' ? 'высокое' : this.renderer.quality === 'medium' ? 'среднее' : 'низкое'}${this.renderer.frameInterval > 0 ? ' · ровные 30 кадров/с' : ''}${this.save.persistent ? '' : ' · ⚠ сохранения недоступны в этом режиме браузера'}</div>
         <div class="modal-actions">
           <button class="btn ghost wide" data-a="help">Как играть</button>
           <button class="btn ghost wide" data-a="tutorial">Пройти обучение</button>
           <button class="btn ghost wide" data-a="savetools">Сохранение и копии</button>
           <button class="btn ghost wide" data-a="reset">Сбросить прогресс</button>
           <button class="btn teal wide" data-a="close">Готово</button>
         </div>`,
        (root, close) => {
          root.addEventListener('click', (e) => {
            const t = e.target as HTMLElement;
            const tg = t.closest('[data-t]') as HTMLElement | null;
            if (tg) {
              if (tg.dataset.t === 'sound') this.toggleSound();
              else if (tg.dataset.t === 'headHp') this.toggleHeadHp();
              else if (tg.dataset.t === 'ym') {
                const a = analytics();
                if (!a) return;
                this.audio.ui('click');
                if (a.choice() === 'granted') {
                  a.decline();
                  if (a.running()) this.ui.toast('Аналитика выключена. Cookie Метрики удалены; полностью — после перезагрузки страницы.');
                } else a.allow();
              }
              else this.toggleMusic();
              render();
              return;
            }
            const cb = t.closest('[data-cam]') as HTMLElement | null;
            if (cb) {
              this.audio.ui('click');
              this.setCameraMotion(cb.dataset.cam as CameraMotion);
              render();
              return;
            }
            const qb = t.closest('[data-q]') as HTMLElement | null;
            if (qb) {
              this.audio.ui('click');
              this.setQuality(qb.dataset.q as QualitySetting);
              render();
              return;
            }
            const a = (t.closest('[data-a]') as HTMLElement | null)?.dataset.a;
            if (a === 'close') {
              this.audio.ui('click');
              close();
            } else if (a === 'help') {
              this.openHelp(() => this.openSettings());
            } else if (a === 'savetools') {
              // Alpha 1.8: safety copies, export and import of the save
              this.audio.ui('click');
              openSaveTools(this, () => this.openSettings());
            } else if (a === 'tutorial') {
              // Alpha 1.6.5: FIRST BROADCAST once more — no rewards, the real deck stays as it is
              this.audio.ui('confirm');
              close();
              this.startTutorial();
            } else if (a === 'reset') {
              // Alpha 1.8: nothing to reset while this tab may not write (another tab / a newer save)
              if (!this.save.writable) {
                this.audio.ui('click');
                close();
                showSaveProblem(this);
                return;
              }
              const inAccount = this.save.profile !== 'guest' ? ' Это карьера аккаунта: сброс уйдёт и в облако (прежняя версия останется в резервной копии на сервере).' : '';
              this.confirm('Сбросить прогресс?', 'Деньги, бойцы, фанаты и цели будут удалены. Перед сбросом прогресс сохранится в резервную копию (Настройки → Сохранение и копии).' + inAccount, 'Сбросить', () => {
                // the tutorial already seen is not forced again after a reset
                const seen = this.save.data.tutorial !== 'pending';
                this.save.reset();
                if (seen) {
                  this.save.data.tutorial = 'done';
                  this.save.save();
                }
                this.applyCosmetics();
                this.ui.toast('Прогресс сброшен. Новый сезон начинается!');
                this.goto('menu');
              });
            }
          });
        },
      );
    };
    render();
  }

  openHelp(back: () => void): void {
    this.ui.modal(
      `<div class="h1">Как играть</div>
       <div class="scroll" style="max-height:calc(var(--app-h) * 0.52);font-size:13px;line-height:1.45;color:#c8d0f4">
         <p><b style="color:var(--teal)">Вы — продюсер.</b> Боец сам двигается, стреляет и уклоняется. Вы управляете тактикой с помощью карт.</p>
         <p><b style="color:var(--teal)">Энергия</b> копится сама (≈1 в 1.25 с, максимум 10). Карты стоят 2–6. В руке 3 карты, четвёртая ждёт в очереди.</p>
         <p><b style="color:var(--gold)">Комбо:</b> карта с меткой «КОМБО ▸» начинает связку. Сыграйте её, и вторая карта засветится золотом — успейте сыграть её за ${MATCH.comboWindow} секунды. DASH → POWER SHOT, SHOCK → POWER SHOT, SHIELD → OVERDRIVE, SMOKE → DASH, OVERDRIVE → фирменная.</p>
         <p><b style="color:#ff8a8a">Карта не сработала?</b> Над ней появится причина: не хватает энергии, боец оглушён или занят.</p>
         <p><b style="color:#ff8a7a">Красная зона</b> — соперник заряжает мощный удар. DASH уклоняется, SHIELD блокирует, SHOCK прерывает заряд. Удачные реакции дают бонус рейтинга.</p>
         <p><b style="color:var(--pink)">Рейтинг шоу</b> растёт за комбо, идеальные уклонения и блоки, мощные попадания, разнообразие приёмов и эффектный финиш. Простой и бездействие снижают его. Рейтинг определяет гонорар и новых фанатов.</p>
         <p><b style="color:var(--teal)">Карьера:</b> зарабатывайте деньги и репутацию, подписывайте новых бойцов, открывайте сложность «Профи» и «Чемпион».</p>
         <p><b style="color:var(--gold)">Режимы эфира:</b> кроме обычной дуэли есть <b>SURVIVAL</b> — пять боёв подряд одним бойцом, здоровье переносится между волнами, после каждой победы выбирается бонус, <b>PRIME CHALLENGE</b> — спецвыпуски с особыми правилами и наградой за первое прохождение — и <b>BOSS FIGHT</b>: бой с легендарным чемпионом в три фазы, победа только нокаутом. Вход — кнопка «Режимы эфира» в меню.</p>
         <p><b style="color:var(--btn-a)">События:</b> в праздничные сезоны в меню появляется раздел «События» с заданиями, сезонными жетонами, бесплатными косметическими наградами и сезонными бойцами (на Halloween Premiere — вампир LUCIEN). Полученные награды и бойцы остаются у вас навсегда.</p>
       </div>
       <div class="modal-actions"><button class="btn teal wide" data-a="ok">Понятно</button></div>`,
      (root) => {
        root.querySelector('[data-a="ok"]')!.addEventListener('click', () => {
          this.audio.ui('click');
          this.ui.closeModal();
          back();
        });
      },
      false,
    );
  }

  confirm(title: string, text: string, okLabel: string, onOk: () => void, onCancel?: () => void): void {
    this.ui.modal(
      `<div class="h1">${title}</div><p class="center muted" style="font-size:13px;line-height:1.4">${text}</p>
       <div class="modal-actions"><button class="btn wide" data-a="ok">${okLabel}</button><button class="btn ghost wide" data-a="cancel">Отмена</button></div>`,
      (root, close) => {
        root.querySelector('[data-a="ok"]')!.addEventListener('click', () => {
          this.audio.ui('confirm');
          close();
          onOk();
        });
        root.querySelector('[data-a="cancel"]')!.addEventListener('click', () => {
          this.audio.ui('click');
          close();
          onCancel?.();
        });
      },
      false,
    );
  }

  // ------------------------------------------------------------------ loop
  private loop = (): void => {
    const now = performance.now();
    // Beta 2.5.5: paced to an even 30 fps (the automatic quality on a device that struggles at its lowest — see
    // src/render/framePacing.ts): a refresh that comes too early is skipped, the frame waits for the next one
    if (tooEarly((now - this.last) / 1000, Math.max(this.renderer.frameInterval, this.coveredInterval()))) {
      this.scheduleNext();
      return;
    }
    const dtReal = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.frame(dtReal, now / 1000);
    this.scheduleNext();
  };

  /**
   * Beta 2.7 — a studio the screen covers (the dark scrim of LIVE DUELS, PRIME LEAGUE and the modes: rooms, lobbies,
   * lists a player may keep open for minutes) is drawn at an even 30 fps instead of every refresh: the same picture
   * behind the scrim, half the GPU work. Never during a fight or its results (no match then), never in the main menu
   * or the shop (the studio is the picture there); the interface itself (CSS) keeps the display's rate.
   */
  private coveredInterval(): number {
    if (this.match) return 0;
    return this.screen === 'live' || this.screen === 'league' || this.screen === 'modes' ? PACED_INTERVAL_S : 0;
  }

  /** rAF when visible, with a watchdog timer so the game never freezes if rAF stalls. */
  private scheduleNext(): void {
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      this.loop();
    };
    if (document.hidden || this.debugTimer) {
      setTimeout(run, 16);
      return;
    }
    requestAnimationFrame(run);
    setTimeout(run, 40);
  }

  private frame(dtReal: number, nowSec: number): void {
    this.renderer.monitor(dtReal, nowSec);
    // Beta 2.7 LIVE DUELS: the fight follows the SERVER's clock (LiveDriver) — never paused, never slowed down
    const liveD = this.matchMeta?.mode.kind === 'live' ? (this.live.session?.driver ?? null) : null;
    if (liveD) {
      if (liveD.late) this.liveRebuild();
      this.timeFx.hitstop = 0;
      this.timeFx.slowmo = 0;
    }
    let scale = 1;
    if (this.timeFx.hitstop > 0) {
      this.timeFx.hitstop -= dtReal;
      scale = 0.03;
    } else if (this.timeFx.slowmo > 0) {
      this.timeFx.slowmo -= dtReal;
      scale = this.timeFx.slowScale;
      if (this.timeFx.slowmo <= 0) this.timeFx.slowScale = 1;
    }
    const m = this.match;
    const paused = !liveD && (this.paused || this.ui.modalOpen);
    const dt = paused ? 0 : dtReal * scale * this.debugSpeed;
    let alpha = 1;
    if (m && liveD && liveD.match === m) {
      // far behind (the app was in the background, a slow phone): the missing steps run at once, without pictures
      const lag = liveD.lag();
      if (lag > 45) {
        liveD.advance(lag - 3, 0);
        m.drainEvents();
      }
      liveD.advance(8, dtReal * 1000);
      alpha = 1;
    } else if (m && !paused) {
      this.acc += dt;
      const step = MATCH.fixedStep;
      let n = 0;
      const maxSteps = 8 * this.debugSpeed;
      while (this.acc >= step && n < maxSteps) {
        m.step(step);
        this.acc -= step;
        n++;
        // PRIME LEAGUE: the server's replay stops at the step the fight ended; a slow frame runs a few steps at once
        // and the ones after «over» still move the bodies — so the fingerprint is taken right there
        if (this.leagueOverHash === null && m.phase === 'over' && this.matchMeta?.mode.kind === 'league') this.leagueOverHash = stateHash(m);
      }
      if (n >= maxSteps) this.acc = 0;
      alpha = this.acc / step;
    }
    if (m && this.battleView.active) {
      this.battleView.update(dt, alpha);
      const events = m.drainEvents();
      for (const e of events) {
        this.handleEvent(e);
        this.tutorial?.onEvent(e);
      }
      this.tutorial?.update(paused ? 0 : dtReal);
      this.audio.intensity = m.broadcast.rating / 100;
      if (liveD) this.hud.setLiveNet(this.live.net());
      // Alpha 1.6.4: a quiet murmur, rising only a little with the show; small swells while the fight runs
      this.audio.crowdTick(m.phase === 'fight', m.broadcast.rating / 100);
      if (this.matchMeta?.mode.kind === 'league' && m.phase === 'fight') this.league.tick(m.steps);
      if (m.phase === 'over' && !this.resultsShown) this.finishMatch();
    } else {
      this.showcase.update(dtReal);
      const p = this.showcase.group.position;
      this.cam.update(dtReal, p, p);
      // seasons start/end on their own: check the calendar now and then outside fights
      this.seasonCheckT -= dtReal;
      if (this.seasonCheckT <= 0 && this.bootDone && this.screen !== 'title' && this.screen !== 'results') {
        this.seasonCheckT = 30;
        if (this.refreshSeason() && (this.screen === 'menu' || this.screen === 'events')) this.ui.show(this.screen);
      }
    }
    this.arena.update(dtReal, !!m && dt === 0);
    // (Beta 2.7.5: the cosmetic effects follow the quality the renderer runs at — AUTO's own steps included)
    this.vfx.detail = this.renderer.quality === 'high' ? 2 : this.renderer.quality === 'medium' ? 1 : 0;
    this.vfx.update(dt === 0 && m ? 0 : m ? dt : dtReal, this.renderer.camera);
    this.vfx.setViewport(this.renderer.size.h * this.renderer.renderer.getPixelRatio(), this.renderer.camera.fov);
    this.ui.update(dtReal);
    // Nothing to see in a background tab: skip the GPU work. Beta 2.4: nor under a case opening — the show covers the
    // whole frame with its own (opaque) stage, so one 3D picture is drawn at a time (the game goes on updating)
    // Beta 2.9: a queued portrait — never while a fight runs (a rig built mid-fight is a hitch)
    if (this.portraitJobs.length && !document.hidden && !caseRendererBusy() && m?.phase !== 'fight') this.pumpPortraits();
    if (!document.hidden && !caseRendererBusy()) this.renderer.render(dtReal);
  }

  private handleEvent(e: MatchEvent): void {
    this.battleView.onEvent(e);
    this.hud.onEvent(e);
    const a = this.audio;
    switch (e.type) {
      case 'shot':
        if (e.kind === 'zap') a.electric(0.35, 0.3);
        else a.shoot(e.weapon, e.kind === 'power' || e.kind === 'bank' || e.kind === 'split', e.side !== this.viewSide);
        break;
      case 'zapCharge':
        a.zapCharge(e.duration);
        break;
      case 'hit':
        if (e.kind !== 'dot' && e.kind !== 'bleed') a.hit(e.heavy, e.crit, e.side === this.viewSide);
        // Alpha 1.6.4: the crowd answers a crit / combo hit; a plain heavy hit only gets an «oh!» now and then
        if (e.heavy && e.source === this.viewSide) a.crowd(e.crit || e.combo ? 2 : 1);
        break;
      case 'card':
        a.card(e.card);
        break;
      case 'block':
        a.block(e.perfect);
        break;
      case 'shieldBreak':
        a.shieldBreak();
        break;
      case 'propBreak':
      case 'propHit': {
        // studio-set pieces: each kind sounds like what it is (chips, plywood, stone…)
        const p = this.match?.props[e.index];
        if (p) a.prop(p.kind, e.type === 'propBreak', e.type === 'propHit' && e.heavy);
        break;
      }
      case 'cover': {
        // Alpha 1.7.5: cover on the floor sounds like the set's own stone and pumpkins (no new sounds):
        // every crack, break and heavy blow is heard; a plain chip only shows (no rattle under fire)
        const c = this.match?.covers.list[e.index];
        // (1.9.8 NEON NEWSROOM: the desk sounds like the backlot's wood, the panel and the rack like a neon sign, the
        // pedestal like a studio lamp — still no new sounds)
        if (c && (e.what !== 'hit' || e.heavy))
          a.prop(
            // (Beta 2.8 PIRATE BROADCAST: barrels, crates, the capstan and the chest are wood like the backlot's crates)
            c.kind === 'pumpkin' ? 'pumpkin' : c.kind === 'newsdesk' || c.kind === 'barrels' || c.kind === 'crates' || c.kind === 'capstan' || c.kind === 'chest' ? 'crate' : c.kind === 'techpanel' || c.kind === 'rack' ? 'neonSign' : c.kind === 'pedestal' ? 'spotlight' : 'gravestone',
            e.what === 'break',
            e.heavy || c.kind === 'column' || c.kind === 'rack' || c.kind === 'capstan',
          );
        break;
      }
      case 'dodge':
        a.dodge(e.perfect);
        if (e.perfect && e.side === this.viewSide) a.crowd(2);
        break;
      case 'miss':
        a.miss();
        break;
      case 'stun':
        a.stun();
        break;
      case 'combo':
        if (e.side === this.viewSide) a.combo(e.combo === 'superstar' || e.combo === 'electro_blast');
        break;
      case 'impact':
        if (e.kind === 'shield') a.deflect(e.heavy);
        break;
      case 'wallSlam':
        a.wallSlam();
        break;
      case 'passive':
        a.passive();
        break;
      case 'countdown':
        a.countdown(e.n);
        break;
      case 'ko':
        a.ko(e.side !== this.viewSide);
        break;
      // Alpha 1.6.4: the fight just ended (KO / time up / forfeit) — its music fades out from here
      case 'phase':
        if (e.phase === 'outro') a.endMatchMusic();
        break;
      case 'timeUp':
        a.countdown(0);
        break;
      case 'interrupt':
        a.electric(0.3, 0.25);
        break;
      case 'whiff':
        a.ooh();
        break;
      // Alpha 1.5: BANK SHOT and FALSE START
      case 'bank':
        a.bank();
        break;
      case 'trickShot':
        a.trickShot();
        break;
      // Alpha 1.9.8 — ACE: the duel shot landed / the star shot is ready
      case 'perfectTake':
        a.perfectTake();
        break;
      case 'starTurn':
        if (e.what === 'ready' && e.side === this.viewSide) a.starTurn();
        break;
      // Alpha 1.9.8 — the three new cards
      case 'showtime':
        if (e.what === 'on') a.showtime();
        break;
      case 'magnet':
        a.magnet(e.hit);
        break;
      case 'safeCut':
        if (e.what !== 'end') a.safeCut(e.what === 'cut');
        break;
      case 'feintCounter':
        a.feintCounter();
        break;
      case 'telegraph':
        // the champion's SPOTLIGHT SHOT gets its own warning sting
        if (e.side === 1 && this.match?.boss && e.card === 'charged_shot') a.bossWarn();
        // Alpha 1.9.8 — ACE's MAIN EVENT: the cuff, the follow-spot switching on
        if (e.card === 'main_event') a.mainEvent();
        break;
      case 'cutStart':
        a.cutStart(e.empowered);
        break;
      case 'cutAim':
        a.cutAim(e.aim, e.shot);
        break;
      case 'cutLock':
        a.cutLock(e.lock);
        break;
      case 'cutShot':
        a.cutShot(e.final, e.empowered);
        if (e.final && e.outcome === 'hit') this.timeFx.hitstop = Math.max(this.timeFx.hitstop, 0.08);
        break;
      // Alpha 1.6 — CARD REVOLUTION
      case 'tagHit':
        a.cardFx('tagHit');
        break;
      case 'push':
        if (e.hit) a.cardFx('push');
        break;
      case 'object':
        if (e.kind === 'net' && e.what === 'land') a.cardFx('netLand');
        else if (e.kind === 'mine' && e.what === 'arm') a.cardFx('mineArm');
        else if (e.kind === 'mine' && e.what === 'trigger') a.cardFx('mineBoom');
        else if (e.kind === 'barrier' && e.what === 'hit') a.cardFx('barrierHit');
        else if (e.kind === 'barrier' && e.what === 'break') a.cardFx('barrierBreak');
        else if (e.kind === 'prop' && e.what === 'land') a.cardFx('propLand');
        else if (e.kind === 'echo' && e.what === 'lock') a.cardFx('echoLock');
        else if (e.kind === 'echo' && e.what === 'fire') a.cardFx('echoFire');
        break;
      case 'tether':
        a.cardFx('tether');
        break;
      case 'tetherEnd':
        if (e.broke) a.cardFx('snap');
        break;
      case 'frameCatch':
        a.cardFx(e.first ? 'parry' : 'frameCatch');
        break;
      case 'disc':
        if (e.what === 'catch') a.cardFx('discCatch');
        break;
      case 'erase':
        a.cardFx('erase');
        break;
      // Alpha 1.7 — LUCIEN: the cane's swish, the swarm lunge, the bite
      case 'strike':
        a.caneSwish(e.variant);
        break;
      // Beta 2.8 — FLINT's BROADSIDE: the cannon appears, fires, or is called off (the backflip has its own whoosh)
      case 'broadside':
        if (e.what === 'flip') a.card('dash');
        else a.broadside(e.what);
        break;
      case 'bite':
        if (e.what === 'rush') a.batRush();
        else if (e.what === 'hit') a.bite();
        else if (e.what === 'barrier') a.cardFx('barrierHit');
        break;
      // Alpha 1.9.7 — CRAX: the clock's ticks, the struck hour, a clock that ran down (the key-turn is card())
      case 'clock':
        if (e.what === 'tick' || e.what === 'ready') a.clockTick(e.what === 'ready');
        else if (e.what === 'strike' || e.what === 'blocked') a.clockChime(e.what === 'blocked');
        else if (e.what === 'stop') a.clockStop();
        break;
      case 'bossPhase': {
        const ph = this.match?.boss?.def.phases[e.phase - 1];
        a.bossPhase(e.phase);
        this.timeFx.slowmo = 0.9;
        this.timeFx.slowScale = 0.35;
        this.renderer.pulseFlash(bossPhaseFlash(this.themes.id, e.phase), 4);
        this.cam.addTrauma(0.5);
        if (ph) this.arena.setSpots(bossPhaseSpots(this.themes.id, e.phase - 1, ph.spots));
        break;
      }
      default:
        break;
    }
  }
}

/** 1.9.7: public/metrika.js (outside the bundle) — the visit analytics, present only while the owner switched it on. */
interface PrimeAnalyticsApi {
  enabled: boolean;
  choice(): 'granted' | 'denied' | null;
  allow(): boolean;
  decline(): boolean;
  running(): boolean;
  page(): string;
}
function analytics(): PrimeAnalyticsApi | null {
  const a = (window as unknown as { PrimeAnalytics?: PrimeAnalyticsApi }).PrimeAnalytics;
  return a && a.enabled === true ? a : null;
}
