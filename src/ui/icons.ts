import type { CardId, PassiveId } from '../config/types';

const S = (body: string, vb = '0 0 64 64') =>
  `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;

const STROKE = 'stroke="rgba(0,0,0,0.35)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';

export const CARD_ICONS: Record<CardId, string> = {
  dash: S(
    `<path d="M10 14 L30 32 L10 50 L18 50 L38 32 L18 14 Z" fill="#fff" ${STROKE}/>
     <path d="M28 14 L48 32 L28 50 L38 50 L58 32 L38 14 Z" fill="#fff" ${STROKE}/>
     <rect x="2" y="22" width="10" height="4" rx="2" fill="#fff" opacity=".7"/>
     <rect x="0" y="38" width="8" height="4" rx="2" fill="#fff" opacity=".5"/>`,
  ),
  power_shot: S(
    `<circle cx="38" cy="32" r="15" fill="#fff" ${STROKE}/>
     <circle cx="38" cy="32" r="7" fill="#ffd23a"/>
     <path d="M4 26 L22 28 M2 36 L22 35 M8 46 L24 40 M8 18 L24 24" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"/>
     <path d="M54 12 L57 20 L64 22 L57 25 L54 32 L51 25 L44 22 L51 20 Z" fill="#fff"/>`,
  ),
  shield: S(
    `<path d="M32 4 L54 12 L54 30 C54 44 44 54 32 60 C20 54 10 44 10 30 L10 12 Z" fill="#fff" ${STROKE}/>
     <path d="M32 12 L46 17 L46 30 C46 39 40 46 32 51 Z" fill="#9ad8ff"/>
     <path d="M18 18 L28 15" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/>`,
  ),
  smoke: S(
    `<path d="M14 46 C6 46 4 36 11 33 C9 24 19 19 25 24 C27 14 42 12 45 22 C53 20 60 28 56 35 C63 39 59 48 51 48 Z" fill="#fff" ${STROKE}/>
     <circle cx="22" cy="54" r="4" fill="#fff" opacity=".7"/>
     <circle cx="34" cy="57" r="3" fill="#fff" opacity=".5"/>
     <circle cx="46" cy="54" r="3.5" fill="#fff" opacity=".6"/>`,
  ),
  shock: S(
    `<path d="M36 2 L12 36 L28 36 L22 62 L52 24 L35 24 L44 2 Z" fill="#fff" ${STROKE}/>
     <path d="M34 10 L22 30" stroke="#ffd23a" stroke-width="3" stroke-linecap="round"/>`,
  ),
  overdrive: S(
    `<path d="M32 2 C36 14 50 20 50 38 C50 51 42 60 32 60 C22 60 14 51 14 38 C14 28 20 22 22 14 C26 20 26 26 30 28 C30 18 28 10 32 2 Z" fill="#fff" ${STROKE}/>
     <path d="M32 30 C34 38 42 40 42 48 C42 54 37 58 32 58 C27 58 22 54 22 48 C22 42 28 40 32 30 Z" fill="#ffd23a"/>`,
  ),
  adrenaline: S(
    `<path d="M32 56 C14 44 6 34 6 22 C6 13 13 7 21 7 C26 7 30 10 32 14 C34 10 38 7 43 7 C51 7 58 13 58 22 C58 34 50 44 32 56 Z" fill="#fff" ${STROKE}/>
     <path d="M10 30 L22 30 L27 20 L33 40 L38 26 L41 30 L54 30" fill="none" stroke="#ff3a6a" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`,
  ),
  knockout: S(
    `<path d="M14 26 C14 18 20 14 26 15 L44 15 C52 15 56 21 56 28 L56 40 C56 50 48 56 38 56 L28 56 C20 56 14 50 14 42 Z" fill="#fff" ${STROKE}/>
     <path d="M26 15 L26 30 M36 15 L36 30 M46 16 L46 30" stroke="rgba(0,0,0,0.3)" stroke-width="3" stroke-linecap="round"/>
     <path d="M14 34 C20 34 26 36 28 42" fill="none" stroke="rgba(0,0,0,0.3)" stroke-width="3" stroke-linecap="round"/>
     <path d="M2 18 L8 22 M0 32 L8 32 M2 46 L8 42" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`,
  ),
  system_overload: S(
    `<rect x="14" y="14" width="36" height="36" rx="6" fill="#fff" ${STROKE}/>
     <rect x="23" y="23" width="18" height="18" rx="3" fill="#ff4fd8"/>
     <path d="M20 6 V14 M32 6 V14 M44 6 V14 M20 50 V58 M32 50 V58 M44 50 V58 M6 20 H14 M6 32 H14 M6 44 H14 M50 20 H58 M50 32 H58 M50 44 H58" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
     <rect x="8" y="28" width="22" height="5" fill="#22f0e0" opacity=".9"/>
     <rect x="36" y="36" width="20" height="4" fill="#22f0e0" opacity=".8"/>`,
  ),
  // crosshair with a rail beam punching through
  charged_shot: S(
    `<circle cx="30" cy="32" r="17" fill="none" stroke="#fff" stroke-width="5"/>
     <path d="M30 9 V19 M30 45 V55 M7 32 H17 M43 32 H53" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>
     <circle cx="30" cy="32" r="5" fill="#bff4ff"/>
     <path d="M30 32 L62 32" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/>
     <path d="M48 24 L62 32 L48 40" fill="none" stroke="#bff4ff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`,
  ),
  // Alpha 1.5: BANK SHOT — a round bouncing once off a wall into a target ring
  bank_shot: S(
    `<rect x="52" y="4" width="8" height="56" rx="3" fill="#fff" opacity=".9"/>
     <path d="M6 54 L48 22 L12 8" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="8 5"/>
     <path d="M46 14 L50 22 L41 24" fill="none" stroke="#ffd2a0" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
     <circle cx="48" cy="22" r="5" fill="#ff9a4a" stroke="#fff" stroke-width="2.5"/>
     <circle cx="12" cy="10" r="7" fill="none" stroke="#fff" stroke-width="3.5"/>
     <circle cx="12" cy="10" r="2.5" fill="#ffd2a0"/>`,
  ),
  // Alpha 1.5: FALSE START — two fading afterimages and the real silhouette stepping aside
  false_start: S(
    `<circle cx="16" cy="16" r="7" fill="#fff" opacity=".25"/><path d="M8 52 V34 C8 27 24 27 24 34 V52 Z" fill="#fff" opacity=".25"/>
     <circle cx="28" cy="16" r="7" fill="#fff" opacity=".5"/><path d="M20 52 V34 C20 27 36 27 36 34 V52 Z" fill="#fff" opacity=".5"/>
     <circle cx="46" cy="16" r="7.5" fill="#fff" ${STROKE}/><path d="M37 52 V34 C37 26 55 26 55 34 V52 Z" fill="#fff" ${STROKE}/>
     <path d="M30 40 L44 40 M40 35 L45 40 L40 45" fill="none" stroke="#ff6f61" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  // Alpha 1.7: BAT BITE — a crimson lunge streak, two bats in its wake and a pair of fangs at its point
  bat_bite: S(
    `<path d="M4 46 C18 40 30 36 44 31" stroke="#ff3a5c" stroke-width="7" stroke-linecap="round" opacity=".55"/>
     <path d="M10 50 C22 44 32 40 44 34" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>
     <path d="M6 16 C9 12 13 13 15 16 C16 13 18 12 19 15 C20 12 22 13 23 16 C25 13 29 12 32 16 C27 16 25 19 24 22 C22 20 20 20 19 22 C18 20 16 20 14 22 C13 19 11 16 6 16 Z" fill="#fff" ${STROKE}/>
     <path d="M24 30 C26 27 29 27.5 30.5 29.5 C31.2 27.5 32.4 27 33 29 C33.6 27 34.8 27.5 35.5 29.5 C37 27.5 40 27 42 30 C38.5 30 37 32 36.5 34 C35 32.8 33.6 32.8 33 34 C32.4 32.8 31 32.8 29.5 34 C29 32 27.5 30 24 30 Z" fill="#fff" opacity=".8"/>
     <path d="M40 14 C48 10 58 14 60 24 C61 34 54 42 46 44 C50 38 52 32 50 26 C48 20 44 17 40 14 Z" fill="#fff" ${STROKE}/>
     <path d="M44 22 L47.5 33 L51 22 Z M52 21 L55 30.5 L57.5 20 Z" fill="#ff3a5c"/>
     <circle cx="54" cy="50" r="5" fill="#ff3a5c" opacity=".9"/><circle cx="54" cy="50" r="2" fill="#fff"/>`,
  ),
  // Alpha 1.9.7 — CRAX's TWELFTH STRIKE: a clock face at twelve with a strike burst
  twelfth_strike: S(
    `<circle cx="30" cy="34" r="20" fill="#3a0d1e" stroke="#fff" stroke-width="4"/>
     <g stroke="#ffd36a" stroke-width="3" stroke-linecap="round">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => { const a = (k / 12) * Math.PI * 2; return `<line x1="${30 + Math.sin(a) * 15}" y1="${34 - Math.cos(a) * 15}" x2="${30 + Math.sin(a) * (k % 3 === 0 ? 11 : 13)}" y2="${34 - Math.cos(a) * (k % 3 === 0 ? 11 : 13)}"/>`; }).join('')}</g>
     <path d="M30 34 V18 M30 34 V22" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
     <path d="M48 8 L52 18 L62 20 L53 26 L56 36 L48 30 L40 36 L43 26 L34 20 L44 18 Z" fill="#ffd36a" ${STROKE}/>`,
  ),
  // Alpha 1.9.8 — MAIN EVENT: GOLDEN ACE under a golden spotlight, a star flash at the muzzle (PERFECT TAKE)
  main_event: S(
    `<path d="M14 4 L26 4 L40 40 L4 40 Z" fill="#ffe08a" opacity=".32"/>
     <path d="M15 4 h10" stroke="#ffe08a" stroke-width="4" stroke-linecap="round"/>
     <path d="M10 40 L34 40 L36 34 L44 34 L44 30 L22 30 L18 26 L12 26 L10 30 Z" fill="#fff" ${STROKE}/>
     <circle cx="21" cy="34" r="5.5" fill="#e8c25a" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>
     <path d="M12 40 L8 54 L16 54 L19 44" fill="#fff" ${STROKE}/>
     <path d="M54 32 l2.4 5.6 6 .6 -4.6 4 1.4 5.8 -5.2 -3.1 -5.2 3.1 1.4 -5.8 -4.6 -4 6 -.6 Z" fill="#ffd36a" ${STROKE}/>`,
  ),
  // Beta 2.8 — BROADSIDE: a deck cannon on its carriage firing (a ball and a puff of smoke), a musket flash above
  broadside: S(
    `<circle cx="47" cy="12" r="6" fill="#ffd36a" ${STROKE}/>
     <path d="M41 12 h-10 M44 6 l-6 -4 M44 18 l-6 4" stroke="#ffd36a" stroke-width="3" stroke-linecap="round"/>
     <path d="M8 34 L40 24 L44 34 L12 44 Z" fill="#fff" ${STROKE}/>
     <rect x="38" y="22" width="7" height="14" rx="2" transform="rotate(-18 41 29)" fill="#e8b04a" stroke="rgba(0,0,0,0.35)" stroke-width="2.5"/>
     <path d="M10 46 L36 40 L40 52 L14 56 Z" fill="#a85a2a" ${STROKE}/>
     <circle cx="18" cy="54" r="5" fill="#e8b04a" stroke="rgba(0,0,0,0.35)" stroke-width="2.5"/>
     <circle cx="34" cy="50" r="5" fill="#e8b04a" stroke="rgba(0,0,0,0.35)" stroke-width="2.5"/>
     <circle cx="56" cy="30" r="5" fill="#fff" opacity=".85"/><circle cx="60" cy="40" r="3.5" fill="#fff" opacity=".6"/>`,
  ),
  // Alpha 1.9.8 — SHOWTIME: a director's raised hand and a LIVE lamp, speed lines
  showtime: S(
    `<circle cx="44" cy="16" r="9" fill="#ff4a5c" stroke="rgba(0,0,0,0.35)" stroke-width="3"/>
     <circle cx="44" cy="16" r="3.5" fill="#fff"/>
     <path d="M14 56 L14 30 C14 26 20 26 20 30 L20 22 C20 18 26 18 26 22 L26 20 C26 16 32 16 32 20 L32 24 C32 20 38 20 38 24 L38 42 C38 50 32 56 26 56 Z" fill="#fff" ${STROKE}/>
     <path d="M44 34 h14 M46 42 h12 M48 50 h10" stroke="#ffd36a" stroke-width="4" stroke-linecap="round"/>`,
  ),
  // Alpha 1.9.8 — MAGNET PULL: a horseshoe magnet and three pull arcs
  magnet_pull: S(
    `<path d="M8 10 L22 10 L22 34 C22 42 42 42 42 34 L42 10 L56 10 L56 34 C56 52 8 52 8 34 Z" fill="#fff" ${STROKE}/>
     <rect x="8" y="10" width="14" height="9" fill="#ff5a6a"/><rect x="42" y="10" width="14" height="9" fill="#5aa8ff"/>
     <path d="M20 58 C26 54 38 54 44 58 M24 62 C28 60 36 60 40 62" stroke="#bfe0ff" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  ),
  // Alpha 1.9.8 — SAFE CUT: a film strip cut by a clean diagonal (the editor's splice)
  safe_cut: S(
    `<rect x="6" y="16" width="52" height="32" rx="4" fill="#fff" ${STROKE}/>
     <g fill="#1d4a5a">${[0, 1, 2, 3, 4, 5].map((k) => `<rect x="${10 + k * 8}" y="19" width="4" height="4" rx="1"/><rect x="${10 + k * 8}" y="41" width="4" height="4" rx="1"/>`).join('')}</g>
     <path d="M20 54 L44 10" stroke="#9ef0d0" stroke-width="6" stroke-linecap="round"/>
     <path d="M20 54 L44 10" stroke="#1d4a5a" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 4"/>`,
  ),
  // three warning lines from the champion's rifle, the last one the widest (DIRECTOR'S CUT)
  directors_cut: S(
    `<path d="M10 34 L56 12" stroke="#ff4a3a" stroke-width="4" stroke-linecap="round" stroke-dasharray="7 5"/>
     <path d="M10 34 L58 34" stroke="#ff4a3a" stroke-width="4" stroke-linecap="round" stroke-dasharray="7 5"/>
     <path d="M10 34 L56 56" stroke="#ffd76a" stroke-width="7" stroke-linecap="round"/>
     <circle cx="10" cy="34" r="7" fill="#ffc23a" stroke="#fff" stroke-width="3"/>
     <path d="M8 6 H34 L30 14 H4 Z" fill="#fff"/>
     <path d="M12 6 L8 14 M20 6 L16 14 M28 6 L24 14" stroke="#7a1020" stroke-width="3"/>`,
  ),
  // ------------------------------------------------ Alpha 1.6 — CARD REVOLUTION
  // studio spotlight lighting a target marker
  spotlight_tag: S(
    `<path d="M23 7 L30 17 L58 45 L41 58 Z" fill="#fff" opacity=".32"/>
     <path d="M6 10 L21 3 L28 17 L13 24 Z" fill="#fff" ${STROKE}/>
     <path d="M21 3 L28 17" stroke="#ffd23a" stroke-width="3.5" stroke-linecap="round"/>
     <circle cx="47" cy="49" r="9" fill="none" stroke="#fff" stroke-width="4.5"/>
     <circle cx="47" cy="49" r="3.5" fill="#ffd23a"/>
     <path d="M54 8 L56 14 L62 16 L56 18 L54 24 L52 18 L46 16 L52 14 Z" fill="#fff"/>`,
  ),
  // three tracers fanning out of one muzzle
  split_shot: S(
    `<path d="M17 32 L58 32" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
     <path d="M17 30 L53 11" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
     <path d="M17 34 L53 53" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
     <circle cx="58" cy="32" r="4.5" fill="#d6ffb0"/><circle cx="53" cy="11" r="4" fill="#d6ffb0"/><circle cx="53" cy="53" r="4" fill="#d6ffb0"/>
     <circle cx="11" cy="32" r="8" fill="#fff" ${STROKE}/>`,
  ),
  // a spinning disc on an out-and-back path
  rebound_disc: S(
    `<path d="M8 46 C14 10 50 6 57 28" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="6 5"/>
     <path d="M57 32 C53 48 32 54 15 51" fill="none" stroke="#bff4ff" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="6 5"/>
     <path d="M20 45 L13 51 L21 56" fill="none" stroke="#bff4ff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
     <ellipse cx="36" cy="30" rx="15" ry="9" fill="#fff" ${STROKE}/>
     <ellipse cx="36" cy="30" rx="6" ry="3.5" fill="#38e1ff"/>`,
  ),
  // a foam star falling onto a warning circle
  prop_drop: S(
    `<ellipse cx="32" cy="54" rx="23" ry="7" fill="none" stroke="#fff" stroke-width="3.5" stroke-dasharray="6 4"/>
     <circle cx="32" cy="54" r="3" fill="#ffd23a"/>
     <path d="M32 6 L36.1 16.3 L47.2 17.1 L38.7 24.2 L41.4 34.9 L32 29 L22.6 34.9 L25.3 24.2 L16.8 17.1 L27.9 16.3 Z" fill="#fff" ${STROKE}/>
     <path d="M24 40 V46 M32 38 V47 M40 40 V46" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>`,
  ),
  // a wave rolling forward from the fighter
  pulse_push: S(
    `<circle cx="11" cy="32" r="7" fill="#fff" ${STROKE}/>
     <path d="M21 17 C28 24 28 40 21 47" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
     <path d="M31 11 C40 22 40 42 31 53" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".75"/>
     <path d="M41 6 C52 20 52 44 41 58" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/>
     <path d="M50 32 L62 32 M56 26 L62 32 L56 38" fill="none" stroke="#e2d4ff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  // a glowing floor grid around a dropped generator
  gravity_net: S(
    `<ellipse cx="32" cy="42" rx="27" ry="15" fill="none" stroke="#fff" stroke-width="4"/>
     <path d="M7 42 H57 M14 33 L50 51 M14 51 L50 33 M32 27 V57" stroke="#fff" stroke-width="2.5" opacity=".7"/>
     <circle cx="32" cy="42" r="6" fill="#4dffd2" stroke="#fff" stroke-width="3"/>
     <path d="M32 4 V18 M25 12 L32 19 L39 12" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  // a blinking pulse mine on the floor
  pressure_mine: S(
    `<ellipse cx="32" cy="46" rx="21" ry="8" fill="#fff" ${STROKE}/>
     <path d="M15 44 C17 33 47 33 49 44 Z" fill="#fff" ${STROKE}/>
     <circle cx="32" cy="37" r="4.5" fill="#ff3a5c"/>
     <path d="M21 22 C27 16 37 16 43 22 M14 15 C24 5 40 5 50 15" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".85"/>`,
  ),
  // a translucent stage screen on a lit base stopping a shot
  stage_barrier: S(
    `<rect x="24" y="5" width="20" height="45" rx="3" fill="#cfeaff" ${STROKE}/>
     <path d="M28 13 H40 M28 21 H40 M28 29 H40 M28 37 H40" stroke="#3d8bff" stroke-width="2.5" stroke-linecap="round" opacity=".8"/>
     <rect x="16" y="50" width="36" height="8" rx="3" fill="#fff" ${STROKE}/>
     <path d="M3 28 H15" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
     <circle cx="19" cy="28" r="4.5" fill="#9ad8ff" stroke="#fff" stroke-width="2"/>
     <path d="M14 20 L18 23 M14 36 L18 33" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
  ),
  // a cable shot looping round its catch point
  cable_snare: S(
    `<path d="M7 55 C15 41 21 53 29 39 C35 29 40 37 44 27" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>
     <circle cx="49" cy="19" r="11" fill="none" stroke="#fff" stroke-width="5"/>
     <circle cx="49" cy="19" r="4" fill="#e9ff70"/>
     <circle cx="7" cy="55" r="5.5" fill="#fff" ${STROKE}/>
     <path d="M36 50 A16 6 0 0 0 62 50" fill="none" stroke="#e9ff70" stroke-width="3" stroke-dasharray="4 4"/>`,
  ),
  // the fighter and a scan-lined hologram copy
  holo_decoy: S(
    `<circle cx="42" cy="16" r="8" fill="#bff8ff" opacity=".6"/><path d="M30 57 V37 C30 27 54 27 54 37 V57 Z" fill="#bff8ff" opacity=".6"/>
     <path d="M30 36 H54 M30 43 H54 M30 50 H54" stroke="#fff" stroke-width="2" opacity=".9"/>
     <circle cx="21" cy="18" r="8" fill="#fff" ${STROKE}/><path d="M9 58 V38 C9 28 33 28 33 38 V58 Z" fill="#fff" ${STROKE}/>`,
  ),
  // an energy frame with a caught round
  frame_catch: S(
    `<path d="M8 21 V8 H21 M43 8 H56 V21 M56 43 V56 H43 M21 56 H8 V43" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
     <circle cx="32" cy="32" r="8" fill="#fff" ${STROKE}/>
     <path d="M32 21 V15 M32 43 V49 M21 32 H15 M43 32 H49" stroke="#c6ff4d" stroke-width="3.5" stroke-linecap="round"/>`,
  ),
  // the rewind symbol over a dashed track
  backtrack: S(
    `<path d="M58 14 L35 32 L58 50 Z" fill="#fff" opacity=".55" ${STROKE}/>
     <path d="M35 14 L11 32 L35 50 Z" fill="#fff" ${STROKE}/>
     <path d="M6 58 H58" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-dasharray="4 5"/>
     <circle cx="8" cy="58" r="3.5" fill="#ff7ad9"/>`,
  ),
  // a show chip: health on one side, energy on the other
  high_stakes: S(
    `<circle cx="32" cy="32" r="27" fill="#fff" ${STROKE}/>
     <circle cx="32" cy="32" r="21" fill="none" stroke="#9c1030" stroke-width="4" stroke-dasharray="6 5"/>
     <path d="M21 41 C14 36 11 32 11 28 C11 24 14 22 17 22 C19 22 20.5 23 21 25 C21.5 23 23 22 25 22 C28 22 31 24 31 28 C31 32 28 36 21 41 Z" fill="#ff3a5c"/>
     <path d="M45 18 L35 33 H42 L39 46 L51 30 H44 L48 18 Z" fill="#ffd23a" stroke="#9c1030" stroke-width="1.5" stroke-linejoin="round"/>`,
  ),
  // Alpha 1.6.1: a clapperboard with a replay arrow — take two
  second_take: S(
    `<rect x="7" y="27" width="44" height="29" rx="3" fill="#fff" ${STROKE}/>
     <path d="M6 18 L49 9 L51 18 L8 27 Z" fill="#fff" ${STROKE}/>
     <path d="M15 16 L20 24 M26 14 L31 22 M37 11 L42 20" stroke="#2a1f6b" stroke-width="3"/>
     <text x="29" y="50" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="17" fill="#2a1f6b">2</text>
     <path d="M47 37 A11 11 0 1 1 46 52" fill="none" stroke="#c08cff" stroke-width="4.5" stroke-linecap="round"/>
     <path d="M52 30 L48 38 L56 40 Z" fill="#c08cff"/>`,
  ),
  // a stopwatch frozen on pause
  freeze_frame: S(
    `<circle cx="32" cy="35" r="24" fill="#fff" ${STROKE}/>
     <rect x="27" y="4" width="10" height="7" rx="2" fill="#fff"/>
     <path d="M49 13 L54 8" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
     <rect x="23.5" y="24" width="6" height="22" rx="2" fill="#1e4f8f"/>
     <rect x="34.5" y="24" width="6" height="22" rx="2" fill="#1e4f8f"/>
     <path d="M12 35 H16 M48 35 H52 M32 15 V19 M32 51 V55" stroke="#1e4f8f" stroke-width="2.5" stroke-linecap="round"/>`,
  ),
};

export const PASSIVE_ICONS: Record<PassiveId, string> = {
  momentum: S(
    `<path d="M8 40 L24 40 L30 24 L40 52 L46 34 L56 34" fill="none" stroke="#22f0e0" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>`,
  ),
  iron_skin: S(
    `<path d="M32 4 L54 12 L54 30 C54 44 44 54 32 60 C20 54 10 44 10 30 L10 12 Z" fill="#c8d4ea" stroke="#5a6680" stroke-width="3"/>
     <path d="M22 26 L42 26 M22 36 L42 36" stroke="#5a6680" stroke-width="4" stroke-linecap="round"/>`,
  ),
  overclock: S(
    `<circle cx="32" cy="32" r="22" fill="none" stroke="#ff4fd8" stroke-width="5"/>
     <path d="M32 18 V32 L42 38" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
     <path d="M48 6 L44 16 L52 16 L46 28" fill="none" stroke="#ffd23a" stroke-width="3.5" stroke-linejoin="round"/>`,
  ),
  deadeye: S(
    `<path d="M4 32 C14 16 50 16 60 32 C50 48 14 48 4 32 Z" fill="none" stroke="#9ff0ff" stroke-width="4"/>
     <circle cx="32" cy="32" r="9" fill="none" stroke="#fff" stroke-width="4"/>
     <circle cx="32" cy="32" r="3.5" fill="#5fd8ff"/>
     <path d="M32 6 V16 M32 48 V58" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>`,
  ),
  // Alpha 1.5: CROSSFIRE — a sideways step with a shot across it
  crossfire: S(
    `<path d="M10 44 H40 M32 36 L40 44 L32 52" fill="none" stroke="#13b5a6" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
     <path d="M20 12 L48 34" stroke="#ff9a4a" stroke-width="5" stroke-linecap="round"/>
     <circle cx="52" cy="37" r="6" fill="#fff"/>`,
  ),
  // Alpha 1.7: CANE DUEL — the cane as a blade (a thrust line) and as a blaster (a crimson bolt off its tip)
  duelist: S(
    `<path d="M12 54 L46 20" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
     <circle cx="10" cy="56" r="5.5" fill="#ff4d6d" stroke="#fff" stroke-width="2.5"/>
     <path d="M46 20 L52 14" stroke="#ff4d6d" stroke-width="4" stroke-linecap="round"/>
     <circle cx="56" cy="10" r="5" fill="#ff4d6d"/><circle cx="56" cy="10" r="2" fill="#fff"/>
     <path d="M14 30 C20 22 30 18 40 18" fill="none" stroke="#ffb3c1" stroke-width="3" stroke-linecap="round" stroke-dasharray="5 4"/>`,
  ),
  // Alpha 1.9.7 — CRAX's MAINSPRING: a coiled spring with a wind-up key
  mainspring: S(
    `<path d="M32 32 m-4 0 a4 4 0 1 1 8 0 a8 8 0 1 1 -16 0 a12 12 0 1 1 24 0 a16 16 0 1 1 -32 0" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>
     <path d="M48 46 L56 54 M53 51 l5 -5 a3 3 0 0 1 4 4 l-5 5" stroke="#ffd36a" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  ),
  // Alpha 1.9.8: STAR TURN — three landed shots light a star
  star_turn: S(
    `<circle cx="12" cy="50" r="5" fill="#fff"/><circle cx="26" cy="50" r="5" fill="#fff"/><circle cx="40" cy="50" r="5" fill="#fff"/>
     <path d="M40 6 l4.6 10.4 11.4 1.1 -8.6 7.6 2.5 11.1 -9.9 -5.8 -9.9 5.8 2.5 -11.1 -8.6 -7.6 11.4 -1.1 Z" fill="#ffd36a" ${STROKE}/>`,
  ),
  // Beta 2.8: PRIMED POWDER — a powder horn and a double charge (two sparks)
  primed_powder: S(
    `<path d="M10 20 C24 18 42 26 50 44 L42 50 C34 36 22 30 8 30 Z" fill="#fff" ${STROKE}/>
     <path d="M50 44 L56 52 L46 56 L42 50 Z" fill="#e8b04a" ${STROKE}/>
     <path d="M16 20 C18 26 18 28 16 30" stroke="#e8b04a" stroke-width="3" fill="none"/>
     <path d="M50 8 l2.5 6 6 .5 -4.6 4 1.5 6 -5.4 -3.3 -5.4 3.3 1.5 -6 -4.6 -4 6 -.5 Z" fill="#ffd36a" ${STROKE}/>
     <path d="M32 6 l1.6 3.8 3.9 .4 -3 2.6 .9 3.9 -3.4 -2.1 -3.4 2.1 .9 -3.9 -3 -2.6 3.9 -.4 Z" fill="#ffd36a" ${STROKE}/>`,
  ),
  // Alpha 1.5: RIPOSTE — an arrow turning back on itself
  riposte: S(
    `<path d="M50 14 C30 8 12 20 14 36 C16 50 34 56 48 46" fill="none" stroke="#ff6f61" stroke-width="5" stroke-linecap="round"/>
     <path d="M40 38 L49 46 L38 52" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
     <path d="M44 8 L52 14 L44 20" fill="none" stroke="#ffe3c2" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
};

export const UI_ICONS = {
  money: S(`<path d="M32 8 V56 M42 18 C38 14 26 13 23 20 C19 29 44 28 41 40 C38 50 24 49 20 44" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>`),
  rep: S(`<path d="M32 4 L40 23 L60 24 L44 37 L50 57 L32 46 L14 57 L20 37 L4 24 L24 23 Z" fill="currentColor"/>`),
  fans: S(`<path d="M32 56 C14 44 6 34 6 22 C6 13 13 7 21 7 C26 7 30 10 32 14 C34 10 38 7 43 7 C51 7 58 13 58 22 C58 34 50 44 32 56 Z" fill="currentColor"/>`),
  soundOn: S(`<path d="M8 24 H20 L34 12 V52 L20 40 H8 Z" fill="#fff"/><path d="M42 22 C47 27 47 37 42 42 M48 15 C57 24 57 40 48 49" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`),
  soundOff: S(`<path d="M8 24 H20 L34 12 V52 L20 40 H8 Z" fill="#fff"/><path d="M42 24 L56 40 M56 24 L42 40" stroke="#ff6a7a" stroke-width="5" stroke-linecap="round"/>`),
  gear: S(`<path d="M32 20 A12 12 0 1 0 32.1 20 Z" fill="none" stroke="#fff" stroke-width="6"/><path d="M32 4 V12 M32 52 V60 M4 32 H12 M52 32 H60 M12 12 L18 18 M46 46 L52 52 M12 52 L18 46 M46 18 L52 12" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`),
  back: S(`<path d="M40 10 L18 32 L40 54" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`),
  next: S(`<path d="M24 10 L46 32 L24 54" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`),
  lock: S(`<rect x="12" y="28" width="40" height="30" rx="7" fill="#ffd23a"/><path d="M20 28 V20 C20 6 44 6 44 20 V28" fill="none" stroke="#ffd23a" stroke-width="6"/>`),
  pause: S(`<rect x="14" y="10" width="12" height="44" rx="3" fill="#fff"/><rect x="38" y="10" width="12" height="44" rx="3" fill="#fff"/>`),
  eye: S(`<path d="M4 32 C14 14 50 14 60 32 C50 50 14 50 4 32 Z" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="32" cy="32" r="9" fill="currentColor"/>`),
  trophy: S(`<path d="M18 6 H46 V22 C46 32 40 38 32 38 C24 38 18 32 18 22 Z" fill="#3a2200"/><path d="M18 10 H8 C8 22 14 26 20 26 M46 10 H56 C56 22 50 26 44 26" fill="none" stroke="#3a2200" stroke-width="5"/><path d="M28 38 H36 V48 H44 V56 H20 V48 H28 Z" fill="#3a2200"/>`),
  check: S(`<path d="M12 34 L26 48 L52 18" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`),
  star: S(`<path d="M32 4 L40 23 L60 24 L44 37 L50 57 L32 46 L14 57 L20 37 L4 24 L24 23 Z" fill="#ffd23a"/>`),
  pencil: S(`<path d="M10 54 L14 40 L42 12 L52 22 L24 50 Z" fill="#fff"/><path d="M38 16 L48 26" stroke="#0b1028" stroke-width="4"/>`),
  users: S(`<circle cx="24" cy="22" r="10" fill="#fff"/><path d="M6 54 C6 40 42 40 42 54 Z" fill="#fff"/><circle cx="44" cy="24" r="8" fill="#fff" opacity=".7"/><path d="M40 42 C52 40 60 46 60 54 H46" fill="#fff" opacity=".7"/>`),
  // Beta 2.2: «Пригласить друга» — a person and a plus
  invite: S(`<circle cx="24" cy="21" r="10" fill="#fff"/><path d="M5 54 C5 39 43 39 43 54 Z" fill="#fff"/><path d="M50 18 V38 M40 28 H60" stroke="#22f0e0" stroke-width="6" stroke-linecap="round"/>`),
  // Alpha 1.5: MY COLLECTION — a showcase case with a star
  archive: S(`<rect x="8" y="10" width="48" height="44" rx="6" fill="none" stroke="#fff" stroke-width="5"/><path d="M8 38 H56" stroke="#fff" stroke-width="4"/><path d="M32 15 L35.5 23 L44 23.6 L37.5 29 L39.6 37 L32 32.6 L24.4 37 L26.5 29 L20 23.6 L28.5 23 Z" fill="#ffd23a"/><rect x="18" y="43" width="10" height="6" rx="2" fill="#22f0e0"/><rect x="36" y="43" width="10" height="6" rx="2" fill="#ff4fd8"/>`),
  career: S(`<rect x="8" y="36" width="10" height="20" rx="2" fill="#fff"/><rect x="27" y="24" width="10" height="32" rx="2" fill="#fff"/><rect x="46" y="10" width="10" height="46" rx="2" fill="#22f0e0"/>`),
  bolt: S(`<path d="M36 2 L12 36 L28 36 L22 62 L52 24 L35 24 L44 2 Z" fill="currentColor"/>`),
  film: S(`<rect x="6" y="14" width="40" height="36" rx="6" fill="#fff"/><path d="M46 26 L60 18 V46 L46 38 Z" fill="#fff"/>`),
  // 1.8.9: DAILY PRIME STREAK — a violet gift box tied with a gold ribbon and bow
  gift: S(`<rect x="10" y="29" width="44" height="27" rx="4" fill="#7b4dff"/><rect x="10" y="29" width="44" height="4" fill="rgba(0,0,0,0.22)"/><rect x="6" y="19" width="52" height="12" rx="3.5" fill="#a685ff"/><rect x="28.5" y="19" width="7" height="37" fill="#ffd23a"/><path d="M32 19 C26.5 7.5 13.5 8 16.5 15.5 C18.5 19.5 26 19.5 32 19 Z" fill="#ffd23a"/><path d="M32 19 C37.5 7.5 50.5 8 47.5 15.5 C45.5 19.5 38 19.5 32 19 Z" fill="#ffd23a"/><path d="M21 14.5 C24 13.5 28 16 31 18.5" fill="none" stroke="#b07a00" stroke-width="1.6" opacity=".55"/><path d="M43 14.5 C40 13.5 36 16 33 18.5" fill="none" stroke="#b07a00" stroke-width="1.6" opacity=".55"/><circle cx="32" cy="19" r="3.6" fill="#fff3b0"/><rect x="12" y="21" width="16" height="3" rx="1.5" fill="#fff" opacity=".35"/>`),
  // 1.8.9: the streak's free shield (one missed day forgiven)
  shieldMini: S(`<path d="M32 5 L53 12 V30 C53 43 44 52 32 58 C20 52 11 43 11 30 V12 Z" fill="#22f0e0"/><path d="M32 12 L46 17 V30 C46 39 40 46 32 51 Z" fill="#0a8a9a" opacity=".55"/><path d="M22 31 L29 38 L43 23" fill="none" stroke="#04343a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`),
  // 1.8.8+: the quick wardrobe of the roster — a clothes hanger: a curled hook, the shoulders and the bar, a gold knot
  hanger: S(`<path d="M25 13 C25 8.4 28.2 5 32 5 C35.8 5 39 8 39 12 C39 16.4 32 17.6 32 23 V26.5" fill="none" stroke="#fff" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 26.5 L7.6 43.4 C4.4 45.6 5.9 50.5 9.8 50.5 H54.2 C58.1 50.5 59.6 45.6 56.4 43.4 Z" fill="rgba(255,255,255,0.14)" stroke="#fff" stroke-width="4.6" stroke-linejoin="round"/><circle cx="32" cy="26.5" r="3.8" fill="#ffd23a"/><path d="M15 46 H49" stroke="#22f0e0" stroke-width="2.4" stroke-linecap="round" opacity=".9"/>`),
  // Alpha 1.8.8: PRIME SHOP — a shopping bag with a star
  // Alpha 1.9.8 — CARDS (the main menu's card section): two fanned cards with an energy gem
  cards: S(`<rect x="10" y="14" width="26" height="38" rx="5" transform="rotate(-14 23 33)" fill="currentColor" opacity=".55"/><rect x="26" y="10" width="28" height="42" rx="5" transform="rotate(10 40 31)" fill="currentColor"/><path d="M41 22 L47 31 L41 40 L35 31 Z" fill="#0b0f2e"/>`),
  shop: S(`<path d="M12 22 H52 L48 58 H16 Z" fill="currentColor"/><path d="M23 26 V18 C23 8 41 8 41 18 V26" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><path d="M32 30 L35 37 L42.5 37.6 L36.8 42.4 L38.6 49.6 L32 45.6 L25.4 49.6 L27.2 42.4 L21.5 37.6 L29 37 Z" fill="#0b0f2e"/>`),
};
