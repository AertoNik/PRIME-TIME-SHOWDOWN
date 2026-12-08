// The game's version, in one place: the title screen shows it, and the save system writes it
// beside every save, backup and export (Alpha 1.8) so a file always says which build made it.
// Keep it equal to "version" in package.json (`npm run primeid` checks that).
export const APP_VERSION = '2.9.0-beta';
/** Title screen credits line. */
// Beta 2.9 (CARD EFFECTS & COMBAT REBALANCE) also carries 2.8.5's closed service console and server work, which the
// players' title line never names; the set they see is still PIRATE BROADCAST.
export const APP_LABEL = 'BETA 2.9 · PIRATE BROADCAST';
