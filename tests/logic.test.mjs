// logic.test.mjs — node:test suite for STARWARD CARTOGRAPHER's rules.
// Run: node --test tests/
import assert from 'node:assert/strict';
import test from 'node:test';

import { generateStarMap, laneNeighbours, warpDayCost, warpFuelCost } from '../game/src/world.js';
import {
  buyUpgrade, checkEndConditions, computeScore, createGameState, currentSystem,
  isStranded, landOnPlanet, maxFuel, refuelShip, scanPlanet, sellCargo,
  warpQuotes, warpToSystem,
} from '../game/src/state.js';
import { resolveEventChoice, rollArrivalEvent } from '../game/src/events.js';
import { findLanePath, playWinningExpedition } from '../game/src/shots.js';

test('world gen is deterministic for a seed', () => {
  const a = generateStarMap('20261206');
  const b = generateStarMap('20261206');
  assert.deepEqual(
    a.systems.map((s) => [s.name, s.x, s.y, s.planets.length]),
    b.systems.map((s) => [s.name, s.x, s.y, s.planets.length]),
  );
  const c = generateStarMap('another-seed');
  assert.notDeepEqual(
    a.systems.map((s) => s.name),
    c.systems.map((s) => s.name),
  );
});

test('sector has 14 systems, 3 shards, stations, full connectivity', () => {
  const map = generateStarMap('20261206');
  assert.equal(map.systems.length, 14);
  const shards = map.systems.flatMap((s) => s.planets).filter((p) => p.beaconShard);
  assert.equal(shards.length, 3);
  assert.ok(map.systems.filter((s) => s.hasStation).length >= 4);
  for (let i = 0; i < map.systems.length; i += 1) {
    assert.ok(findLanePath({ map }, 0, i), `system ${i} reachable`);
  }
});

test('warp fuel and day costs are positive and symmetric', () => {
  const map = generateStarMap('20261206');
  const [a, b] = [map.systems[0], map.systems[1]];
  assert.ok(warpFuelCost(a, b) >= 4);
  assert.equal(warpFuelCost(a, b), warpFuelCost(b, a));
  assert.ok(warpDayCost(a, b) >= 1);
});

test('warp spends fuel, charts the destination, advances days', () => {
  const state = createGameState('20261206', 'standard');
  const quote = warpQuotes(state)[0];
  const fuelBefore = state.fuel;
  const dayBefore = state.day;
  const result = warpToSystem(state, quote.index);
  assert.equal(result.ok, true);
  assert.equal(state.fuel, fuelBefore - quote.fuel);
  assert.equal(state.day, dayBefore + quote.days);
  assert.equal(state.systemsCharted, 2);
  assert.ok(state.log.some((entry) => entry.text.includes('Charted')));
});

test('warp without a lane or fuel is refused', () => {
  const state = createGameState('20261206', 'standard');
  const nonNeighbour = state.map.systems.findIndex((_, i) => i !== 0 && !laneNeighbours(state.map.lanes, 0).includes(i));
  assert.equal(warpToSystem(state, nonNeighbour).ok, false);
  const quote = warpQuotes(state)[0];
  state.fuel = quote.fuel - 1;
  assert.equal(warpToSystem(state, quote.index).reason, 'fuel');
});

test('scan then land collects yields exactly once', () => {
  const state = createGameState('20261206', 'standard');
  const planet = currentSystem(state).planets[0];
  assert.equal(landOnPlanet(state, 0).reason, 'unscanned');
  assert.equal(scanPlanet(state, 0).ok, true);
  assert.equal(scanPlanet(state, 0).reason, 'scanned');
  const dataBefore = state.data;
  const result = landOnPlanet(state, 0);
  assert.equal(result.ok, true);
  assert.equal(state.data, dataBefore + planet.dataYield);
  assert.equal(landOnPlanet(state, 0).reason, 'landed');
});

test('station economy: sell, refuel, upgrade', () => {
  const state = createGameState('20261206', 'standard');
  state.ore = 5;
  state.data = 10;
  const creditsBefore = state.credits;
  const sold = sellCargo(state);
  assert.equal(sold.ok, true);
  assert.equal(state.credits, creditsBefore + 5 * 14 + 10 * 2);
  state.fuel = 10;
  const refuelled = refuelShip(state, 20);
  assert.equal(refuelled.ok, true);
  assert.equal(state.fuel, 30);
  state.credits = 500;
  assert.equal(buyUpgrade(state, 'tank').ok, true);
  assert.equal(maxFuel(state), 140);
});

test('win requires all systems charted and 3 shards', () => {
  const state = createGameState('20261206', 'relaxed');
  state.systemsCharted = state.map.systems.length;
  state.shards = 2;
  assert.equal(checkEndConditions(state), null);
  state.shards = 3;
  assert.equal(checkEndConditions(state), 'win');
  assert.ok(computeScore(state).total > 14 * 100 + 3 * 250);
});

test('lose conditions: hull, time, stranded', () => {
  const hullState = createGameState('20261206', 'standard');
  hullState.hull = 0;
  assert.equal(checkEndConditions(hullState), 'hull');

  const timeState = createGameState('20261206', 'standard');
  timeState.day = timeState.dayLimit + 1;
  assert.equal(checkEndConditions(timeState), 'time');

  const stranded = createGameState('20261206', 'standard');
  stranded.fuel = 0;
  stranded.credits = 0;
  currentSystem(stranded).planets.forEach((p) => { p.landed = true; p.fuelYield = 0; });
  assert.equal(isStranded(stranded), true);
  assert.equal(checkEndConditions(stranded), 'stranded');
});

test('events resolve through choices and log outcomes', () => {
  const state = createGameState('20261206', 'standard');
  let event = null;
  for (let i = 0; i < 200 && !event; i += 1) event = rollArrivalEvent(state);
  assert.ok(event, 'an event eventually rolls');
  const hullBefore = state.hull;
  const result = resolveEventChoice(state, event, event.choices[0].id);
  assert.equal(result.ok, true);
  assert.ok(state.log.length > 1);
  assert.ok(state.hull <= hullBefore);
});

test('autopilot wins a relaxed expedition on the default seed', () => {
  const state = createGameState('20261206', 'relaxed');
  const won = playWinningExpedition(state);
  assert.equal(won, true, `autopilot ended: ${state.gameOver} day ${state.day} charted ${state.systemsCharted} shards ${state.shards}`);
  assert.equal(state.systemsCharted, 14);
  assert.equal(state.shards, 3);
});
