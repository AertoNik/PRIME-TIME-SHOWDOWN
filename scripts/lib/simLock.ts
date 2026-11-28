// The fight engine's version the checks expect (src/league/simVersion.ts). Beta 2.7 LIVE DUELS changed it on purpose
// (a141348f2a0dea20 → this): the engine file now also carries the live replay and one rule asks `cfg.live`. PRIME
// LEAGUE plays bit-identically on both engines (`npm run live` replays 300 league fights on the 2.6 copy and this one).
// A change of this value must always be a decision of its own — never a side effect.
// Beta 2.8 PIRATE BROADCAST changed it on purpose (2b218cc38dbd7db2 → this): FLINT (the musket, PRIMED POWDER),
// BROADSIDE (the backflip, the musket round, the cannon) and the PIRATE BROADCAST cover. Fights of the old roster on the
// old sets replay bit-identically on the saved 2.7.5 engine (checkpoints/beta28/league_sim.2.7.5.cjs) and on this one
// (npm run pirate28: league fights of the nine old fighters on six sets, same hash, outcome and length).
export const SIM_LOCK = 'dd38f652df8399e3';
