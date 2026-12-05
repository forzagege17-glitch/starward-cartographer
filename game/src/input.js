// input.js — mouse and keyboard for STARWARD CARTOGRAPHER. Translates
// raw events into game intents (select, warp, scan, land, pause) that
// main.js executes against the state, so input never mutates the game.

import { MAP_RECT, planetScreenPosition, screenToSector, sectorToScreen } from './render.js';
import { buttonAtPoint } from './ui.js';

/** Convert a browser mouse event to logical canvas coordinates. */
export function canvasPoint(canvas, event, viewWidth, viewHeight) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * viewWidth,
    y: ((event.clientY - rect.top) / rect.height) * viewHeight,
  };
}

/** Nearest system index within picking range of a screen point, or -1. */
export function pickSystem(state, x, y) {
  let best = -1;
  let bestDistance = 34;
  state.map.systems.forEach((system, index) => {
    const pos = sectorToScreen(system.x, system.y);
    const distance = Math.hypot(pos.x - x, pos.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

/** Nearest planet index within picking range in the system view, or -1. */
export function pickPlanet(state, x, y, time) {
  const system = state.map.systems[state.systemIndex];
  let best = -1;
  let bestDistance = 42;
  system.planets.forEach((planet, index) => {
    const pos = planetScreenPosition(system, index, time);
    const distance = Math.hypot(pos.x - x, pos.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

/** True when a point lies inside the map viewport. */
export function insideMap(x, y) {
  return x >= MAP_RECT.x && x <= MAP_RECT.x + MAP_RECT.width && y >= MAP_RECT.y && y <= MAP_RECT.y + MAP_RECT.height;
}

/**
 * Move a selection one step in a direction: on the map, the nearest
 * system in that compass direction; in a system, the next planet orbit.
 */
export function moveSelection(state, view, dx, dy) {
  if (view === 'system') {
    const count = state.map.systems[state.systemIndex].planets.length;
    if (count === 0) return;
    const step = dx + dy > 0 ? 1 : -1;
    const current = state.selectedPlanet < 0 ? 0 : state.selectedPlanet;
    state.selectedPlanet = (current + step + count) % count;
    return;
  }
  const from = state.map.systems[state.selectedSystem];
  let best = -1;
  let bestScore = Infinity;
  state.map.systems.forEach((system, index) => {
    if (index === state.selectedSystem) return;
    const vx = system.x - from.x;
    const vy = system.y - from.y;
    const dot = vx * dx + vy * dy;
    if (dot <= 0) return;
    const distance = Math.hypot(vx, vy);
    const score = distance - dot * 0.6;
    if (score < bestScore) {
      bestScore = score;
      best = index;
    }
  });
  if (best >= 0) state.selectedSystem = best;
}

/** Cycle the selection forward (Tab) in the current view. */
export function cycleSelection(state, view) {
  if (view === 'system') {
    const count = state.map.systems[state.systemIndex].planets.length;
    state.selectedPlanet = ((state.selectedPlanet < 0 ? 0 : state.selectedPlanet) + 1) % count;
  } else {
    state.selectedSystem = (state.selectedSystem + 1) % state.map.systems.length;
  }
}

/**
 * Attach mouse and keyboard listeners. Handlers receive intents:
 * { type: 'button', id }, { type: 'select-system', index },
 * { type: 'select-planet', index }, { type: 'key', action }, plus
 * hover updates through onHover({ x, y, system, planet, buttonId }).
 */
export function attachInput(canvas, viewWidth, viewHeight, handlers) {
  canvas.addEventListener('mousemove', (event) => {
    const point = canvasPoint(canvas, event, viewWidth, viewHeight);
    handlers.onHover(point);
  });
  canvas.addEventListener('click', (event) => {
    const point = canvasPoint(canvas, event, viewWidth, viewHeight);
    handlers.onClick(point);
  });
  window.addEventListener('keydown', (event) => {
    const key = event.key;
    const lower = key.toLowerCase();
    let action = null;
    if (key === 'Enter') action = 'confirm';
    else if (key === ' ') action = 'scan';
    else if (key === 'Tab') action = 'cycle';
    else if (key === 'Escape') action = 'pause';
    else if (lower === 'h') action = 'help';
    else if (lower === 'm') action = 'mute';
    else if (lower === 'w' || key === 'ArrowUp') action = 'up';
    else if (lower === 's' || key === 'ArrowDown') action = 'down';
    else if (lower === 'a' || key === 'ArrowLeft') action = 'left';
    else if (lower === 'd' || key === 'ArrowRight') action = 'right';
    if (action) {
      event.preventDefault();
      handlers.onKey(action);
    }
  });
}

/** Resolve a click point to a button id, if it hits an enabled button. */
export function clickedButtonId(buttons, point) {
  const button = buttonAtPoint(buttons, point.x, point.y);
  return button && button.enabled ? button.id : null;
}

/** Sector coordinate under a point, for debugging and tooltips. */
export function sectorUnderPoint(point) {
  return screenToSector(point.x, point.y);
}
