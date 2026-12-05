// events.js — what deep space does back: ion storms, pirate ambushes and
// derelict salvage. Events roll on warp arrival and resolve through
// choices the player picks; every outcome lands in the discovery log.

import { checkEndConditions, logDiscovery, maxCargo, maxFuel } from './state.js';

export const EVENT_ION_STORM = 'ion-storm';
export const EVENT_PIRATES = 'pirates';
export const EVENT_DERELICT = 'derelict';

/** Roll whether an arrival event fires, and which kind. Null means quiet space. */
export function rollArrivalEvent(state) {
  if (state.gameOver) return null;
  if (!state.rng.chance(state.eventRate)) return null;
  const roll = state.rng.next();
  if (roll < 0.4) return buildIonStorm(state);
  if (roll < 0.72) return buildPirateAmbush(state);
  return buildDerelictSalvage(state);
}

/** An ion storm: hull damage, halved per plating level, no choice but to ride it. */
export function buildIonStorm(state) {
  const rawDamage = state.rng.int(8, 20);
  const damage = Math.max(2, Math.round(rawDamage / (1 + state.upgrades.plating)));
  return {
    kind: EVENT_ION_STORM,
    title: 'Ion Storm',
    body: `Charged particles rake the hull as you drop out of warp. Damage ${damage}${state.upgrades.plating ? ' (plating softened the blow)' : ''}.`,
    choices: [{ id: 'ride', label: 'Ride it out', detail: `Hull -${damage}` }],
    damage,
  };
}

/** A pirate ambush: pay the toll, burn fuel fleeing, or fight it out. */
export function buildPirateAmbush(state) {
  const toll = state.rng.int(25, 60);
  const fleeFuel = state.rng.int(10, 18);
  return {
    kind: EVENT_PIRATES,
    title: 'Pirate Ambush',
    body: `A patched raider matches your drift. "Surveyor. Pay ${toll} credits, or we take it in hull."`,
    choices: [
      { id: 'pay', label: `Pay ${toll} credits`, detail: state.credits >= toll ? 'Safe passage' : 'You cannot afford this' },
      { id: 'flee', label: `Burn ${fleeFuel} fuel and flee`, detail: state.fuel >= fleeFuel ? 'A hard burn, no damage' : 'Not enough fuel' },
      { id: 'fight', label: 'Fight them off', detail: 'Risky: hull damage, maybe salvage' },
    ],
    toll,
    fleeFuel,
  };
}

/** A derelict hulk: board it for salvage, or leave it to the dark. */
export function buildDerelictSalvage(state) {
  return {
    kind: EVENT_DERELICT,
    title: 'Derelict Hulk',
    body: 'A silent survey ship tumbles nearby, its beacon long dead. Its hold may still carry fuel, ore or a relic — or a hull-breaching trap.',
    choices: [
      { id: 'board', label: 'Board and salvage', detail: 'Gain supplies; small risk' },
      { id: 'leave', label: 'Leave it drifting', detail: 'No gain, no risk' },
    ],
  };
}

/** Apply the player's chosen resolution and log the outcome. */
export function resolveEventChoice(state, event, choiceId) {
  if (!event) return { ok: false };
  let summary = '';
  if (event.kind === EVENT_ION_STORM) {
    state.hull -= event.damage;
    summary = `Ion storm weathered: hull -${event.damage}.`;
  } else if (event.kind === EVENT_PIRATES) {
    summary = resolvePirateChoice(state, event, choiceId);
  } else if (event.kind === EVENT_DERELICT) {
    summary = resolveDerelictChoice(state, choiceId);
  }
  if (summary) logDiscovery(state, summary);
  checkEndConditions(state);
  return { ok: true, summary };
}

/** Resolve pay / flee / fight against the raider. */
export function resolvePirateChoice(state, event, choiceId) {
  if (choiceId === 'pay') {
    if (state.credits < event.toll) return 'You could not pay; the raider fired anyway: hull -10.';
    state.credits -= event.toll;
    return `Paid the raider ${event.toll} credits and slipped away.`;
  }
  if (choiceId === 'flee') {
    if (state.fuel < event.fleeFuel) {
      state.hull -= 8;
      return 'The burn sputtered; raider fire raked the hull: hull -8.';
    }
    state.fuel -= event.fleeFuel;
    return `Hard burn: escaped for ${event.fleeFuel} fuel.`;
  }
  const damage = state.rng.int(6, 18);
  state.hull -= damage;
  if (state.rng.chance(0.45)) {
    const salvage = state.rng.int(30, 70);
    state.credits += salvage;
    return `Drove the raider off (hull -${damage}) and stripped ${salvage} credits of salvage.`;
  }
  return `Drove the raider off, but took hull -${damage} doing it.`;
}

/** Resolve boarding the derelict: supplies, a relic, or a trap. */
export function resolveDerelictChoice(state, choiceId) {
  if (choiceId !== 'board') return 'Left the hulk to the dark.';
  const roll = state.rng.next();
  if (roll < 0.35) {
    const fuel = Math.min(state.rng.int(10, 24), maxFuel(state) - state.fuel);
    state.fuel += fuel;
    return `Salvaged +${fuel} fuel from the derelict's tanks.`;
  }
  if (roll < 0.6) {
    const ore = Math.min(state.rng.int(3, 7), maxCargo(state) - state.ore);
    state.ore += ore;
    return `Salvaged +${ore} ore from the derelict's hold.`;
  }
  if (roll < 0.8) {
    state.relics += 1;
    state.discoveries += 1;
    return 'Found a precursor relic in the derelict\'s vault.';
  }
  const damage = state.rng.int(5, 12);
  state.hull -= damage;
  return `A trapped airlock blew: hull -${damage}, and the hold was empty.`;
}
