import { CARDS } from '../config/cards';
import type { CardId } from '../config/types';
import { cardArtUrl } from './cardArt';
import { CARD_ICONS } from './icons';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export function $(root: ParentNode, sel: string): HTMLElement {
  const e = root.querySelector(sel);
  if (!e) throw new Error('UI element not found: ' + sel);
  return e as HTMLElement;
}

/**
 * A card. Alpha 1.9.9: a card with the owner's picture (cardArt.ts) is that picture — its frame, name and energy gem are
 * drawn on it, so none of them is repeated here; the layers around it carry the bought card style and the states (see
 * cardArt.ts). `big`: the battle hand's larger file. A card without a picture (the boss card) is drawn as before.
 */
export function cardHTML(id: CardId, extra = '', withTag = true, big = false): string {
  const c = CARDS[id];
  const face = cardArtUrl(id, big ? 'md' : 'sm');
  if (face) {
    return `<div class="card pc ${c.exclusive ? 'exclusive' : ''} ${extra}" data-card="${id}" style="--c1:${c.color};--c2:${c.color2}">
    <i class="pc-sh" aria-hidden="true"></i><img class="face" src="${face}" alt="" draggable="false" decoding="async"${big ? '' : ' loading="lazy"'}/><div class="art"></div><span class="vh">${esc(c.name)} · ${c.cost} ⚡</span>
  </div>`;
  }
  return `<div class="card ${c.exclusive ? 'exclusive' : ''} ${c.name.length > 8 ? 'long' : ''} ${extra}" data-card="${id}" style="--c1:${c.color};--c2:${c.color2}">
    <div class="art"><div class="ic">${CARD_ICONS[id]}</div>${withTag ? `<div class="tag">${esc(c.role)}</div>` : ''}<div class="nm">${esc(c.name)}</div></div>
    <div class="gem">${c.cost}</div>
  </div>`;
}

/** Scroll areas of a screen whose position survives an in-place re-render. */
const SCROLLERS = '.scroll';

/**
 * Alpha 1.6 — the "jump to the top" fix. Screens rebuild their markup with innerHTML after
 * a tap (select a card, claim a reward, equip an item…), which replaced their scroll area
 * with a fresh one at scrollTop 0. This sets the new markup and puts every scroll area
 * back where it was (matched in document order, clamped to the new content height).
 * `keep = false` (opening the screen anew) starts at the top as before.
 */
export function setScreenHTML(root: HTMLElement, html: string, keep = true): void {
  const saved = keep ? Array.from(root.querySelectorAll<HTMLElement>(SCROLLERS), (e) => e.scrollTop) : [];
  keepImages(root, () => {
    root.innerHTML = html;
  });
  if (!saved.length) return;
  root.querySelectorAll<HTMLElement>(SCROLLERS).forEach((e, i) => {
    const top = saved[i];
    if (!top) return;
    e.scrollTop = Math.min(top, Math.max(0, e.scrollHeight - e.clientHeight));
  });
}

/**
 * Beta 2.4 final — redraws without blinking pictures. A tap that redraws a screen (a card in the deck, another fighter,
 * a tab) rebuilt every <img> of it, and a NEW image element is painted empty until its picture is decoded again (the
 * cards are lazy and decoded asynchronously; the portraits are large data URLs) — so every card and portrait blinked on
 * each tap in КАРЬЕРА and PRIME LEAGUE, as if the screen were reloading. `apply` sets the new markup; then each new
 * <img> whose markup is EXACTLY an old loaded one's (same src, class, size, every attribute) takes the old element back,
 * already decoded. Nothing that changes is ever kept: a different picture or class is a different markup and stays
 * new. Only images move — buttons and containers are still new elements (see swapToggles: Safari repaints those whole).
 */
export function keepImages(root: HTMLElement, apply: () => void): void {
  // (a picture shown twice — a card in the deck AND in the list — goes back to the same kind of place first)
  const place = (img: Element) => img.closest('[data-act]')?.getAttribute('data-act') ?? '';
  const old = new Map<string, HTMLImageElement[]>();
  for (const img of Array.from(root.getElementsByTagName('img'))) {
    // (a picture still loading, or one that failed, is not worth keeping — the new element loads it as before)
    if (!img.complete || !img.naturalWidth) continue;
    const k = img.outerHTML;
    const list = old.get(k);
    if (list) list.push(img);
    else old.set(k, [img]);
  }
  apply();
  if (!old.size) return;
  let fresh = Array.from(root.getElementsByTagName('img'));
  for (const samePlace of [true, false]) {
    fresh = fresh.filter((img) => {
      const list = old.get(img.outerHTML);
      const i = list ? list.findIndex((o) => !samePlace || place(o) === place(img)) : -1;
      if (i < 0) return true;
      img.replaceWith(list!.splice(i, 1)[0]);
      return false;
    });
  }
}

/**
 * Beta 2.1 — switches a group of toggle buttons (tabs, chips, picks) to a new chosen state by RE-CREATING the buttons
 * whose look changes, never by flipping their class in place. On iPhone Safari an in-place class change of a button
 * inside nested scrolling areas was repainted only in part: the text's rectangle took the new colour while the rest of
 * the rounded button kept the old one (owner's screenshot, 14.11.2026). A new element is always painted whole — the
 * path every screen used before Beta 2.0. The container is untouched, so its horizontal scroll stays where it was;
 * click handlers are delegated (they live on the screens), so a new button needs nothing re-bound. Returns how many
 * buttons were replaced (0 when nothing changed — nothing is repainted at all then).
 */
export function swapToggles(buttons: Iterable<HTMLElement>, isOn: (b: HTMLElement) => boolean, aria: 'aria-selected' | 'aria-pressed' | 'aria-checked' | null = null): number {
  let n = 0;
  for (const b of Array.from(buttons)) {
    const on = isOn(b);
    if (b.classList.contains('on') === on && (!aria || b.getAttribute(aria) === String(on))) continue;
    const parent = b.parentElement;
    const x = parent?.scrollLeft ?? 0;
    const fresh = b.cloneNode(true) as HTMLElement;
    fresh.classList.toggle('on', on);
    if (aria) fresh.setAttribute(aria, String(on));
    const focused = document.activeElement === b;
    b.replaceWith(fresh);
    if (focused) fresh.focus({ preventScroll: true });
    if (parent && parent.scrollLeft !== x) parent.scrollLeft = x;
    n++;
  }
  return n;
}

export function portraitHTML(url: string | undefined, main: string, dark: string, cls = ''): string {
  // Beta 2.9: a portrait still being drawn (Game.portraitFor) — the frame waits, fillPortrait puts the picture in
  if (url?.startsWith(PORTRAIT_PENDING)) return `<div class="portrait ${cls} pending" style="--pc:${main};--pd:${dark}" data-pk="${esc(url.slice(PORTRAIT_PENDING.length))}"></div>`;
  return `<div class="portrait ${cls}" style="--pc:${main};--pd:${dark}">${url ? `<img src="${url}" alt="" draggable="false"/>` : ''}</div>`;
}

/** Beta 2.9: what Game.portraitFor returns for a portrait not drawn yet (followed by its key). */
export const PORTRAIT_PENDING = 'pending:';

/** A portrait is ready: into every frame on the page waiting for it (faded in). */
export function fillPortrait(key: string, url: string): void {
  for (const el of document.querySelectorAll<HTMLElement>('.portrait.pending[data-pk]')) {
    if (el.dataset.pk !== key) continue;
    el.classList.remove('pending');
    delete el.dataset.pk;
    const img = document.createElement('img');
    img.src = url;
    img.alt = '';
    img.draggable = false;
    img.className = 'late';
    el.appendChild(img);
  }
}

/** Animate a number in an element from `from` to `to`. */
export function countUp(e: HTMLElement, from: number, to: number, dur: number, fmt: (n: number) => string, onTick?: () => void): void {
  const start = performance.now();
  let lastTick = 0;
  // timer-driven so it also completes when rAF is throttled
  const step = () => {
    const now = performance.now();
    const t = Math.min(1, (now - start) / (dur * 1000));
    const k = 1 - Math.pow(1 - t, 3);
    e.textContent = fmt(from + (to - from) * k);
    if (onTick && now - lastTick > 70 && t < 1) {
      lastTick = now;
      onTick();
    }
    if (t < 1) setTimeout(step, 16);
  };
  step();
}

export function vibrate(ms: number | number[]): void {
  try {
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (ua && !ua.hasBeenActive) return;
    if ('vibrate' in navigator) navigator.vibrate(ms);
  } catch {
    /* unsupported */
  }
}
