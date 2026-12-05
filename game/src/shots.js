// shots.js — the screenshot scenes behind ?scene=cover|scan|station|victory.
// Each scene plays the real rules forward with a small autopilot (route by
// lane, refuel and sell at stations, scan and land planets), so every
// frame is a state a real expedition reaches, and the seed fixes it.

import { buyUpgrade, currentSystem, landOnPlanet, maxFuel, refuelShip, repairHull, scanPlanet, sellCargo, warpQuotes, warpToSystem } from './state.js';
import { laneNeighbours } from './world.js';

/** Shortest lane path between two systems, as a list of system indexes. */
export function findLanePath(state, fromIndex, toIndex) {
  if (fromIndex === toIndex) return [fromIndex];
  const visited = new Map([[fromIndex, null]]);
  const queue = [fromIndex];
  while (queue.length) {
    const current = queue.shift();
    for (const next of laneNeighbours(state.map.lanes, current)) {
      if (visited.has(next)) continue;
      visited.set(next, current);
      if (next === toIndex) {
        const path = [toIndex];
        let cursor = current;
        while (cursor !== null) {
          path.unshift(cursor);
          cursor = visited.get(cursor);
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

/** At a station: sell everything, refuel fully, patch the hull, upgrade. */
export function serviceAtStation(state) {
  if (!currentSystem(state).hasStation) return;
  sellCargo(state);
  refuelShip(state, maxFuel(state));
  repairHull(state, 100);
  for (const upgradeId of ['tank', 'cargo', 'plating', 'scanner']) {
    buyUpgrade(state, upgradeId);
  }
  refuelShip(state, maxFuel(state));
}

/** Scan every planet here, then land on the most useful ones. */
export function surveyCurrentSystem(state, landAll = false) {
  const system = currentSystem(state);
  system.planets.forEach((planet, index) => {
    if (!planet.scanned) scanPlanet(state, index);
  });
  const order = system.planets
    .map((planet, index) => ({ planet, index }))
    .filter((entry) => !entry.planet.landed)
    .sort((a, b) => (b.planet.beaconShard ? 1000 : 0) + b.planet.richness - ((a.planet.beaconShard ? 1000 : 0) + a.planet.richness));
  for (const entry of order) {
    const worthLanding = entry.planet.beaconShard
      || (landAll && entry.planet.richness >= 14)
      || (!landAll && entry.planet.richness >= 30)
      || (entry.planet.fuelYield >= 12 && state.fuel < 55);
    if (!worthLanding) continue;
    landOnPlanet(state, entry.index);
    if (state.gameOver) return;
  }
}

/** Warp along a lane path, servicing and surveying as needed. */
export function navigateTo(state, targetIndex, surveyEnRoute = true) {
  let guard = 0;
  while (state.systemIndex !== targetIndex && !state.gameOver && guard < 40) {
    guard += 1;
    const path = findLanePath(state, state.systemIndex, targetIndex);
    if (!path || path.length < 2) return false;
    const nextHop = path[1];
    const quote = warpQuotes(state).find((q) => q.index === nextHop);
    if (!quote) return false;
    if (!quote.affordable) {
      serviceAtStation(state);
      if (state.fuel < quote.fuel) surveyCurrentSystem(state, true);
      serviceAtStation(state);
      if (state.fuel < quote.fuel) return false;
    }
    const result = warpToSystem(state, nextHop);
    if (!result.ok) return false;
    if (surveyEnRoute) surveyCurrentSystem(state, false);
    serviceAtStation(state);
  }
  return state.systemIndex === targetIndex;
}

/** The nearest system that still needs charting or holds an unrecovered shard. */
export function nextSurveyTarget(state) {
  let best = -1;
  let bestLength = Infinity;
  state.map.systems.forEach((system, index) => {
    const needsChart = !system.charted;
    const holdsShard = system.planets.some((p) => p.beaconShard && !p.landed);
    if (!needsChart && !holdsShard) return;
    const path = findLanePath(state, state.systemIndex, index);
    if (path && path.length < bestLength) {
      bestLength = path.length;
      best = index;
    }
  });
  return best;
}

/** Play a full winning expedition with the autopilot (victory scene). */
export function playWinningExpedition(state) {
  let guard = 0;
  surveyCurrentSystem(state, true);
  serviceAtStation(state);
  while (!state.gameOver && guard < 60) {
    guard += 1;
    const target = nextSurveyTarget(state);
    if (target < 0) break;
    if (!navigateTo(state, target, true)) break;
    surveyCurrentSystem(state, true);
    serviceAtStation(state);
  }
  return state.gameOver === 'win';
}

/** Stage the cover: mid-expedition on the star map, warp plotted. */
export function stageCoverScene(state) {
  surveyCurrentSystem(state, true);
  for (let leg = 0; leg < 3; leg += 1) {
    const target = nextSurveyTarget(state);
    if (target < 0) break;
    navigateTo(state, target, true);
    surveyCurrentSystem(state, true);
    serviceAtStation(state);
  }
  // End holding fresh finds so the HUD and log read as an active survey.
  surveyCurrentSystem(state, true);
  const quotes = warpQuotes(state);
  const plotted = quotes.find((q) => q.affordable) || quotes[0];
  if (plotted) state.selectedSystem = plotted.index;
  return 'map';
}

/** Warp hop by hop without ever landing on a shard planet en route. */
export function navigateCarefully(state, targetIndex) {
  let guard = 0;
  while (state.systemIndex !== targetIndex && !state.gameOver && guard < 30) {
    guard += 1;
    const path = findLanePath(state, state.systemIndex, targetIndex);
    if (!path || path.length < 2) return false;
    const quote = warpQuotes(state).find((q) => q.index === path[1]);
    if (!quote) return false;
    if (!quote.affordable) {
      if (currentSystem(state).hasStation) {
        sellCargo(state);
        refuelShip(state, maxFuel(state));
      } else {
        const system = currentSystem(state);
        system.planets.forEach((planet, index) => {
          if (!planet.scanned) scanPlanet(state, index);
        });
        const fuelIndex = system.planets.findIndex((p) => !p.landed && !p.beaconShard && p.fuelYield > 0);
        if (fuelIndex >= 0) landOnPlanet(state, fuelIndex);
      }
      if (state.fuel < quote.fuel) return false;
    }
    if (!warpToSystem(state, path[1]).ok) return false;
  }
  return state.systemIndex === targetIndex;
}

/** Stage the scan scene: the anomaly planet of a shard system, mid-pulse. */
export function stageScanScene(state) {
  // The nearest shard system keeps the approach short and the tanks honest.
  const shardSystem = state.map.shardSystems
    .map((index) => ({ index, path: findLanePath(state, 0, index) }))
    .sort((a, b) => (a.path?.length ?? 99) - (b.path?.length ?? 99))[0].index;
  navigateCarefully(state, shardSystem);
  const system = currentSystem(state);
  const anomalyIndex = system.planets.findIndex((p) => p.anomaly);
  // Survey the neighbours first, top up fuel, then scan the anomaly last
  // so the frame catches the moment of discovery, shard still buried.
  system.planets.forEach((planet, index) => {
    if (index !== anomalyIndex && !planet.scanned) scanPlanet(state, index);
  });
  if (state.fuel < 50) {
    const fuelIndex = system.planets.findIndex((p) => !p.landed && !p.beaconShard && p.fuelYield >= 10);
    if (fuelIndex >= 0) landOnPlanet(state, fuelIndex);
  }
  if (anomalyIndex >= 0) {
    scanPlanet(state, anomalyIndex);
    state.selectedPlanet = anomalyIndex;
  }
  return 'system';
}

/** Stage the station scene: docked with cargo to sell and upgrades ahead. */
export function stageStationScene(state) {
  surveyCurrentSystem(state, true);
  const stationIndex = state.map.systems.findIndex((s, i) => s.hasStation && i !== 0);
  if (stationIndex > 0) {
    // Fly the lane path by hand: refuel only when a hop demands it, so
    // the ship docks with cargo unsold and tanks partly drained.
    let guard = 0;
    while (state.systemIndex !== stationIndex && !state.gameOver && guard < 20) {
      guard += 1;
      const path = findLanePath(state, state.systemIndex, stationIndex);
      if (!path || path.length < 2) break;
      const quote = warpQuotes(state).find((q) => q.index === path[1]);
      if (!quote) break;
      if (!quote.affordable) {
        if (currentSystem(state).hasStation) refuelShip(state, maxFuel(state));
        else surveyCurrentSystem(state, true);
        if (state.fuel < quote.fuel) break;
      }
      if (!warpToSystem(state, path[1]).ok) break;
    }
  }
  // Gather a hold worth selling in the station's own system.
  surveyCurrentSystem(state, true);
  return 'station';
}

/** Stage the victory scene: the completed chart and final score. */
export function stageVictoryScene(state) {
  playWinningExpedition(state);
  return 'end';
}

/** Dispatch a named scene; returns the view to show. */
export function stageShot(name, state) {
  if (name === 'scan') return stageScanScene(state);
  if (name === 'station') return stageStationScene(state);
  if (name === 'victory') return stageVictoryScene(state);
  return stageCoverScene(state);
}
