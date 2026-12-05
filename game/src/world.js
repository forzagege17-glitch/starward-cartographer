// world.js — procedural sector generation for STARWARD CARTOGRAPHER.
// Builds the star map the player charts: 14 systems joined by warp lanes,
// each system holding planets with hidden resources, some holding stations,
// and three beacon shards buried at anomaly sites far from home.

import { forkRng } from './random.js';

export const SECTOR_WIDTH = 1000;
export const SECTOR_HEIGHT = 640;
export const SYSTEM_COUNT = 14;
export const BEACON_SHARD_COUNT = 3;

export const SYSTEM_NAMES = [
  'Vesper Reach', 'Kaldun Deep', 'Orison', 'Tammuz Vale', 'Ithaca Drift',
  'Corvane', 'Selene Hollow', 'Brightholm', 'Ondine', 'Marisol Expanse',
  'Fenwick', 'Aurelia', 'Dunmore', 'Ysolt', 'Caldera', 'Nereid Gate',
  'Threnody', 'Hallowmere', 'Vantix', 'Sorrel Prime',
];

export const PLANET_TYPES = [
  { kind: 'verdant', label: 'Verdant', hue: 130, saturation: 55, lightness: 52, fuelChance: 0.35, oreChance: 0.55, dataChance: 0.45, hazard: 0.08 },
  { kind: 'oceanic', label: 'Oceanic', hue: 205, saturation: 70, lightness: 50, fuelChance: 0.55, oreChance: 0.35, dataChance: 0.5, hazard: 0.1 },
  { kind: 'arid', label: 'Arid', hue: 32, saturation: 65, lightness: 52, fuelChance: 0.2, oreChance: 0.7, dataChance: 0.3, hazard: 0.14 },
  { kind: 'frozen', label: 'Frozen', hue: 195, saturation: 35, lightness: 72, fuelChance: 0.45, oreChance: 0.4, dataChance: 0.4, hazard: 0.16 },
  { kind: 'volcanic', label: 'Volcanic', hue: 12, saturation: 80, lightness: 48, fuelChance: 0.3, oreChance: 0.8, dataChance: 0.35, hazard: 0.3 },
  { kind: 'barren', label: 'Barren', hue: 260, saturation: 12, lightness: 55, fuelChance: 0.15, oreChance: 0.5, dataChance: 0.55, hazard: 0.06 },
  { kind: 'gasgiant', label: 'Gas Giant', hue: 285, saturation: 45, lightness: 58, fuelChance: 0.75, oreChance: 0.1, dataChance: 0.3, hazard: 0.05 },
];

const PLANET_SUFFIXES = ['Prime', 'Minor', 'Major', 'Secundus', 'Tertius', 'IV', 'V', 'VI'];

/** Distance between two map points. */
export function mapDistance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Fuel a warp along one lane costs: distance scaled, rounded up. */
export function warpFuelCost(fromSystem, toSystem) {
  return Math.max(4, Math.ceil(mapDistance(fromSystem, toSystem) / 9));
}

/** Days a warp along one lane takes. */
export function warpDayCost(fromSystem, toSystem) {
  return Math.max(1, Math.round(mapDistance(fromSystem, toSystem) / 170));
}

/** Create one planet with hidden yields the player reveals by scanning. */
export function createPlanet(rng, systemName, index) {
  const type = rng.pick(PLANET_TYPES);
  const planet = {
    id: `${systemName}-${index}`,
    name: `${systemName.split(' ')[0]} ${PLANET_SUFFIXES[index % PLANET_SUFFIXES.length]}`,
    kind: type.kind,
    typeLabel: type.label,
    hue: type.hue + rng.int(-12, 12),
    saturation: type.saturation,
    lightness: type.lightness,
    orbitRadius: 70 + index * 46 + rng.range(-8, 8),
    orbitSpeed: rng.range(0.05, 0.16) * (rng.chance(0.5) ? 1 : -1),
    orbitPhase: rng.range(0, Math.PI * 2),
    radius: rng.range(11, 21),
    scanned: false,
    landed: false,
    fuelYield: rng.chance(type.fuelChance) ? rng.int(8, 26) : 0,
    oreYield: rng.chance(type.oreChance) ? rng.int(2, 9) : 0,
    dataYield: rng.chance(type.dataChance) ? rng.int(6, 24) : 0,
    relic: rng.chance(0.16),
    hazard: rng.chance(type.hazard),
    anomaly: false,
    beaconShard: false,
    richness: 0,
  };
  planet.richness = planet.fuelYield + planet.oreYield * 3 + planet.dataYield + (planet.relic ? 25 : 0);
  return planet;
}

/** Create one star system: a star, its planets, maybe a station. */
export function createStarSystem(rng, name, x, y, isHome) {
  const planetCount = isHome ? 3 : rng.int(2, 5);
  const planets = [];
  for (let i = 0; i < planetCount; i += 1) planets.push(createPlanet(rng, name, i));
  return {
    id: name,
    name,
    x,
    y,
    starHue: rng.pick([38, 48, 205, 18, 265]),
    starRadius: rng.range(7, 12),
    planets,
    hasStation: false,
    stationName: '',
    charted: isHome,
    visited: isHome,
    beaconHint: false,
  };
}

/** Scatter system positions with a minimum separation, home near the west edge. */
export function scatterSystemPositions(rng, count) {
  const positions = [{ x: 120, y: SECTOR_HEIGHT / 2 }];
  let guard = 0;
  while (positions.length < count && guard < 4000) {
    guard += 1;
    const candidate = {
      x: rng.range(90, SECTOR_WIDTH - 90),
      y: rng.range(80, SECTOR_HEIGHT - 80),
    };
    if (positions.every((p) => mapDistance(p, candidate) >= 150)) positions.push(candidate);
  }
  return positions;
}

/** Build warp lanes: a spanning tree for connectivity plus a few shortcuts. */
export function buildWarpLanes(systems) {
  const lanes = [];
  const seen = new Set();
  const addLane = (a, b) => {
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (a === b || seen.has(key)) return;
    seen.add(key);
    lanes.push({ a, b });
  };
  // Prim spanning tree from home, so every system is reachable.
  const inTree = new Set([0]);
  while (inTree.size < systems.length) {
    let best = null;
    for (const i of inTree) {
      for (let j = 0; j < systems.length; j += 1) {
        if (inTree.has(j)) continue;
        const d = mapDistance(systems[i], systems[j]);
        if (!best || d < best.d) best = { i, j, d };
      }
    }
    addLane(best.i, best.j);
    inTree.add(best.j);
  }
  // Each system also links to its nearest neighbour outside the tree, when close.
  for (let i = 0; i < systems.length; i += 1) {
    let nearest = -1;
    let nearestD = Infinity;
    for (let j = 0; j < systems.length; j += 1) {
      if (i === j) continue;
      const d = mapDistance(systems[i], systems[j]);
      if (d < nearestD) { nearestD = d; nearest = j; }
    }
    if (nearestD < 260) addLane(i, nearest);
  }
  return lanes;
}

/** Neighbour system indexes reachable from one system along lanes. */
export function laneNeighbours(lanes, systemIndex) {
  const neighbours = [];
  for (const lane of lanes) {
    if (lane.a === systemIndex) neighbours.push(lane.b);
    else if (lane.b === systemIndex) neighbours.push(lane.a);
  }
  return neighbours;
}

/** Place the three beacon shards at anomaly planets in far systems. */
export function placeBeaconShards(rng, systems) {
  const home = systems[0];
  const far = systems
    .map((system, index) => ({ system, index, d: mapDistance(home, system) }))
    .filter((entry) => entry.index !== 0)
    .sort((a, b) => b.d - a.d)
    .slice(0, 7);
  const chosen = rng.shuffled(far).slice(0, BEACON_SHARD_COUNT);
  for (const entry of chosen) {
    const planet = rng.pick(entry.system.planets);
    planet.anomaly = true;
    planet.beaconShard = true;
    planet.dataYield += 20;
    entry.system.beaconHint = true;
  }
  return chosen.map((entry) => entry.index);
}

/** Choose station systems spread across the sector, home included. */
export function placeStations(rng, systems) {
  const order = rng.shuffled(systems.map((_, i) => i).filter((i) => i !== 0));
  const stationIndexes = [0, ...order.slice(0, 3)];
  const stationNames = ['Port Vesper', 'Kaldun Anchorage', 'Orison Yards', 'Selene Depot', 'Brightholm Dock'];
  stationIndexes.forEach((systemIndex, n) => {
    systems[systemIndex].hasStation = true;
    systems[systemIndex].stationName = stationNames[n % stationNames.length];
  });
  return stationIndexes;
}

/** Generate the whole sector deterministically from a seed. */
export function generateStarMap(seed) {
  const rng = forkRng(seed, 'sector');
  const names = rng.shuffled(SYSTEM_NAMES).slice(0, SYSTEM_COUNT);
  const positions = scatterSystemPositions(rng, SYSTEM_COUNT);
  const systems = names.map((name, i) => createStarSystem(rng, name, positions[i].x, positions[i].y, i === 0));
  const lanes = buildWarpLanes(systems);
  placeStations(rng, systems);
  const shardSystems = placeBeaconShards(rng, systems);
  return { seed: String(seed), systems, lanes, shardSystems, homeIndex: 0 };
}
