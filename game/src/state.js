// state.js — the survey expedition's rules: resources, actions, upgrades,
// win and lose checks. Pure functions over a plain state object, so the
// node test suite exercises the exact code the browser game runs.

import { generateStarMap, laneNeighbours, warpDayCost, warpFuelCost } from './world.js';
import { forkRng } from './random.js';

export const DIFFICULTIES = {
  relaxed: { label: 'Relaxed', dayLimit: 84, startFuel: 90, startCredits: 120, eventRate: 0.22 },
  standard: { label: 'Standard', dayLimit: 64, startFuel: 70, startCredits: 90, eventRate: 0.32 },
  hard: { label: 'Hard', dayLimit: 50, startFuel: 55, startCredits: 70, eventRate: 0.42 },
};

export const SCAN_FUEL_COST = 2;

export const PRICES = {
  fuelPerUnit: 2,
  hullPerPoint: 3,
  oreSellPrice: 14,
  dataSellPrice: 2,
  relicSellPrice: 90,
};

export const UPGRADES = [
  { id: 'tank', label: 'Auxiliary Tank', blurb: '+40 maximum fuel', baseCost: 80, maxLevel: 3 },
  { id: 'scanner', label: 'Deep Scanner', blurb: 'Reveals planet richness from the map', baseCost: 100, maxLevel: 2 },
  { id: 'plating', label: 'Storm Plating', blurb: 'Ion storms deal half hull damage', baseCost: 90, maxLevel: 2 },
  { id: 'cargo', label: 'Expanded Hold', blurb: '+12 ore cargo capacity', baseCost: 70, maxLevel: 3 },
];

/** Cost of the next level of an upgrade. */
export function upgradeCost(upgrade, level) {
  return upgrade.baseCost * (level + 1);
}

/** Maximum fuel with the current tank level. */
export function maxFuel(state) {
  return 100 + state.upgrades.tank * 40;
}

/** Maximum ore the hold carries. */
export function maxCargo(state) {
  return 12 + state.upgrades.cargo * 12;
}

/** Create a fresh expedition state from a seed and difficulty. */
export function createGameState(seed, difficultyId = 'standard') {
  const difficulty = DIFFICULTIES[difficultyId] || DIFFICULTIES.standard;
  const map = generateStarMap(seed);
  const state = {
    seed: String(seed),
    difficulty: difficultyId,
    dayLimit: difficulty.dayLimit,
    eventRate: difficulty.eventRate,
    day: 1,
    map,
    systemIndex: 0,
    selectedSystem: 0,
    selectedPlanet: -1,
    fuel: difficulty.startFuel,
    hull: 100,
    credits: difficulty.startCredits,
    data: 0,
    ore: 0,
    relics: 0,
    shards: 0,
    discoveries: 0,
    systemsCharted: 1,
    upgrades: { tank: 0, scanner: 0, plating: 0, cargo: 0 },
    log: [],
    pendingEvent: null,
    gameOver: null,
    rng: forkRng(seed, 'expedition'),
  };
  logDiscovery(state, `Survey begun at ${map.systems[0].name}. Chart ${map.systems.length} systems and recover 3 beacon shards.`);
  return state;
}

/** The system the ship currently occupies. */
export function currentSystem(state) {
  return state.map.systems[state.systemIndex];
}

/** Append a line to the discovery log (newest kept, capped). */
export function logDiscovery(state, text) {
  state.log.push({ day: state.day, text });
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
}

/** Advance the day counter and re-check the end conditions. */
export function advanceDays(state, days) {
  state.day += days;
  checkEndConditions(state);
}

/** Warp quotes for every lane neighbour of the current system. */
export function warpQuotes(state) {
  const from = currentSystem(state);
  return laneNeighbours(state.map.lanes, state.systemIndex).map((index) => {
    const to = state.map.systems[index];
    return { index, fuel: warpFuelCost(from, to), days: warpDayCost(from, to), affordable: state.fuel >= warpFuelCost(from, to) };
  });
}

/** Warp to a neighbouring system. Returns a result describing what happened. */
export function warpToSystem(state, targetIndex) {
  if (state.gameOver) return { ok: false, reason: 'over' };
  const quote = warpQuotes(state).find((q) => q.index === targetIndex);
  if (!quote) return { ok: false, reason: 'no-lane' };
  if (!quote.affordable) return { ok: false, reason: 'fuel' };
  state.fuel -= quote.fuel;
  state.systemIndex = targetIndex;
  state.selectedSystem = targetIndex;
  state.selectedPlanet = -1;
  const system = currentSystem(state);
  const firstVisit = !system.visited;
  system.visited = true;
  if (!system.charted) {
    system.charted = true;
    state.systemsCharted += 1;
    state.discoveries += 1;
    logDiscovery(state, `Charted ${system.name} (${state.systemsCharted}/${state.map.systems.length} systems).`);
  } else if (firstVisit) {
    logDiscovery(state, `Arrived at ${system.name}.`);
  }
  advanceDays(state, quote.days);
  return { ok: true, firstVisit, fuelSpent: quote.fuel, daysSpent: quote.days };
}

/** Scan a planet in the current system, revealing its yields. Costs fuel. */
export function scanPlanet(state, planetIndex) {
  if (state.gameOver) return { ok: false, reason: 'over' };
  const planet = currentSystem(state).planets[planetIndex];
  if (!planet) return { ok: false, reason: 'none' };
  if (planet.scanned) return { ok: false, reason: 'scanned' };
  if (state.fuel < SCAN_FUEL_COST) return { ok: false, reason: 'fuel' };
  state.fuel -= SCAN_FUEL_COST;
  planet.scanned = true;
  state.discoveries += 1;
  const finds = [];
  if (planet.fuelYield > 0) finds.push(`${planet.fuelYield} fuel`);
  if (planet.oreYield > 0) finds.push(`${planet.oreYield} ore`);
  if (planet.dataYield > 0) finds.push(`${planet.dataYield} survey data`);
  if (planet.relic) finds.push('a precursor relic');
  if (planet.anomaly) finds.push('an anomalous beacon signal');
  logDiscovery(state, `Scanned ${planet.name}: ${finds.length ? finds.join(', ') : 'barren readings'}.`);
  checkEndConditions(state);
  return { ok: true, planet };
}

/** Land on a scanned planet and collect its yields. Costs a day. */
export function landOnPlanet(state, planetIndex) {
  if (state.gameOver) return { ok: false, reason: 'over' };
  const planet = currentSystem(state).planets[planetIndex];
  if (!planet) return { ok: false, reason: 'none' };
  if (!planet.scanned) return { ok: false, reason: 'unscanned' };
  if (planet.landed) return { ok: false, reason: 'landed' };
  planet.landed = true;
  const collected = { fuel: 0, ore: 0, data: 0, relic: false, shard: false, hullDamage: 0 };
  if (planet.fuelYield > 0) {
    collected.fuel = Math.min(planet.fuelYield, maxFuel(state) - state.fuel);
    state.fuel += collected.fuel;
  }
  if (planet.oreYield > 0) {
    collected.ore = Math.min(planet.oreYield, maxCargo(state) - state.ore);
    state.ore += collected.ore;
  }
  if (planet.dataYield > 0) {
    collected.data = planet.dataYield;
    state.data += collected.data;
  }
  if (planet.relic) {
    collected.relic = true;
    state.relics += 1;
    state.discoveries += 1;
    logDiscovery(state, `Recovered a precursor relic on ${planet.name}. Stations pay ${PRICES.relicSellPrice} credits for it.`);
  }
  if (planet.beaconShard) {
    collected.shard = true;
    state.shards += 1;
    state.discoveries += 1;
    logDiscovery(state, `Beacon shard ${state.shards}/3 recovered beneath ${planet.name}!`);
  }
  if (planet.hazard) {
    collected.hullDamage = state.rng.int(4, 12);
    state.hull -= collected.hullDamage;
    logDiscovery(state, `Rough landing on ${planet.name}: hull -${collected.hullDamage}.`);
  }
  const parts = [];
  if (collected.fuel) parts.push(`+${collected.fuel} fuel`);
  if (collected.ore) parts.push(`+${collected.ore} ore`);
  if (collected.data) parts.push(`+${collected.data} data`);
  if (parts.length) logDiscovery(state, `Landed on ${planet.name}: ${parts.join(', ')}.`);
  advanceDays(state, 1);
  return { ok: true, collected };
}

/** True when the ship is at a station system. */
export function atStation(state) {
  return currentSystem(state).hasStation;
}

/** Buy fuel at a station. Returns units bought. */
export function refuelShip(state, unitsWanted) {
  if (!atStation(state) || state.gameOver) return { ok: false, reason: 'no-station' };
  const room = maxFuel(state) - state.fuel;
  const affordable = Math.floor(state.credits / PRICES.fuelPerUnit);
  const units = Math.max(0, Math.min(unitsWanted, room, affordable));
  if (units === 0) return { ok: false, reason: 'cannot' };
  state.fuel += units;
  state.credits -= units * PRICES.fuelPerUnit;
  logDiscovery(state, `Refuelled +${units} at ${currentSystem(state).stationName}.`);
  checkEndConditions(state);
  return { ok: true, units };
}

/** Repair hull at a station. Returns points repaired. */
export function repairHull(state, pointsWanted) {
  if (!atStation(state) || state.gameOver) return { ok: false, reason: 'no-station' };
  const damage = 100 - state.hull;
  const affordable = Math.floor(state.credits / PRICES.hullPerPoint);
  const points = Math.max(0, Math.min(pointsWanted, damage, affordable));
  if (points === 0) return { ok: false, reason: 'cannot' };
  state.hull += points;
  state.credits -= points * PRICES.hullPerPoint;
  logDiscovery(state, `Hull repaired +${points} at ${currentSystem(state).stationName}.`);
  checkEndConditions(state);
  return { ok: true, points };
}

/** Sell all ore, data and relics at a station. Returns credits earned. */
export function sellCargo(state) {
  if (!atStation(state) || state.gameOver) return { ok: false, reason: 'no-station' };
  const earned = state.ore * PRICES.oreSellPrice + state.data * PRICES.dataSellPrice + state.relics * PRICES.relicSellPrice;
  if (earned === 0) return { ok: false, reason: 'empty' };
  logDiscovery(state, `Sold cargo for ${earned} credits (${state.ore} ore, ${state.data} data, ${state.relics} relics).`);
  state.credits += earned;
  state.ore = 0;
  state.data = 0;
  state.relics = 0;
  checkEndConditions(state);
  return { ok: true, earned };
}

/** Buy one level of an upgrade at a station. */
export function buyUpgrade(state, upgradeId) {
  if (!atStation(state) || state.gameOver) return { ok: false, reason: 'no-station' };
  const upgrade = UPGRADES.find((u) => u.id === upgradeId);
  if (!upgrade) return { ok: false, reason: 'unknown' };
  const level = state.upgrades[upgradeId];
  if (level >= upgrade.maxLevel) return { ok: false, reason: 'maxed' };
  const cost = upgradeCost(upgrade, level);
  if (state.credits < cost) return { ok: false, reason: 'credits' };
  state.credits -= cost;
  state.upgrades[upgradeId] = level + 1;
  if (upgradeId === 'tank') state.fuel = Math.min(maxFuel(state), state.fuel + 20);
  logDiscovery(state, `Installed ${upgrade.label} Mk ${level + 1} for ${cost} credits.`);
  checkEndConditions(state);
  return { ok: true, cost };
}

/** True when no move can save the ship: no fuel, no way to get any here. */
export function isStranded(state) {
  if (state.fuel > 0) return false;
  const system = currentSystem(state);
  const canBuyFuel = system.hasStation && state.credits >= PRICES.fuelPerUnit;
  if (canBuyFuel) return false;
  const localFuel = system.planets.some((p) => !p.landed && (p.scanned ? p.fuelYield > 0 : true));
  if (localFuel) return false;
  const canSellForFuel = system.hasStation && (state.ore > 0 || state.data > 0 || state.relics > 0);
  return !canSellForFuel;
}

/** Final score breakdown shown on the end screen. */
export function computeScore(state) {
  const chartPoints = state.systemsCharted * 100;
  const discoveryPoints = state.discoveries * 15;
  const shardPoints = state.shards * 250;
  const creditPoints = state.credits;
  const dayBonus = state.gameOver === 'win' ? Math.max(0, state.dayLimit - state.day) * 10 : 0;
  return {
    chartPoints,
    discoveryPoints,
    shardPoints,
    creditPoints,
    dayBonus,
    total: chartPoints + discoveryPoints + shardPoints + creditPoints + dayBonus,
  };
}

/** Set gameOver when a win or lose condition first holds. */
export function checkEndConditions(state) {
  if (state.gameOver) return state.gameOver;
  if (state.hull <= 0) {
    state.hull = 0;
    state.gameOver = 'hull';
    logDiscovery(state, 'Hull failure. The survey ends in drifting wreckage.');
  } else if (state.systemsCharted >= state.map.systems.length && state.shards >= 3) {
    state.gameOver = 'win';
    logDiscovery(state, 'Sector charted and the beacon made whole. The Veiled Reach has a map at last.');
  } else if (state.day > state.dayLimit) {
    state.gameOver = 'time';
    logDiscovery(state, 'The survey window closed with the chart unfinished.');
  } else if (isStranded(state)) {
    state.gameOver = 'stranded';
    logDiscovery(state, 'Tanks dry and nothing left to burn. Stranded.');
  }
  return state.gameOver;
}
