// main.js — STARWARD CARTOGRAPHER boot and game loop. Wires the sector
// simulation (world/state/events) to the canvas (render/ui), input and
// sound, animates warps and scan pulses, and stages the screenshot
// scenes when ?scene= is present.

import { SoundBoard } from './audio.js';
import { resolveEventChoice, rollArrivalEvent } from './events.js';
import { attachInput, clickedButtonId, cycleSelection, insideMap, moveSelection, pickPlanet, pickSystem } from './input.js';
import { ParticleField, VIEW_HEIGHT, VIEW_WIDTH, createStarfield, drawBackground, drawStarMap, drawSystemView, planetScreenPosition, sectorToScreen } from './render.js';
import { stageShot } from './shots.js';
import { buyUpgrade, createGameState, currentSystem, landOnPlanet, refuelShip, repairHull, scanPlanet, sellCargo, warpToSystem } from './state.js';
import { VIEW_END, VIEW_EVENT, VIEW_HELP, VIEW_MAP, VIEW_PAUSE, VIEW_STATION, VIEW_SYSTEM, VIEW_TITLE, buildButtons, drawContextPanel, drawDiscoveryLog, drawEndScreen, drawEventOverlay, drawHelpOverlay, drawHud, drawPauseOverlay, drawStationOverlay, drawTitleScreen } from './ui.js';

const DEFAULT_SEED = '20261206';
const params = new URLSearchParams(window.location.search);
const shotScene = params.get('scene');
const seed = params.get('seed') || DEFAULT_SEED;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const sound = new SoundBoard();
const particles = new ParticleField();
const starfield = createStarfield(seed);

let state = createGameState(seed, shotScene === 'victory' ? 'relaxed' : 'standard');
let view = VIEW_TITLE;
let returnView = VIEW_MAP;
let animTime = 0;
let warpAnim = null;
let scanPulse = null;
let hover = { x: -1, y: -1, system: -1, planet: -1, buttonId: null };
let activeButtons = [];
let lastTimestamp = 0;
let shotFrozen = false;

if (shotScene) {
  view = stageShot(shotScene, state);
  shotFrozen = true;
  animTime = 14.25;
  if (shotScene === 'scan') scanPulse = { planetIndex: state.selectedPlanet, t: 0.35 };
  if (shotScene === 'cover') {
    const pos = shipScreenPosition();
    particles.spawnBurst(pos.x, pos.y, 45);
  }
}

/** Fit the 1280x720 logical view into the window, crisply. */
function resizeCanvas() {
  const scale = Math.min(window.innerWidth / VIEW_WIDTH, window.innerHeight / VIEW_HEIGHT);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(VIEW_WIDTH * scale * dpr);
  canvas.height = Math.round(VIEW_HEIGHT * scale * dpr);
  canvas.style.width = `${Math.round(VIEW_WIDTH * scale)}px`;
  canvas.style.height = `${Math.round(VIEW_HEIGHT * scale)}px`;
  ctx.setTransform(canvas.width / VIEW_WIDTH, 0, 0, canvas.height / VIEW_HEIGHT, 0, 0);
}

/** Where the ship is drawn right now, per view and warp animation. */
function shipScreenPosition() {
  if (warpAnim) {
    const from = sectorToScreen(state.map.systems[warpAnim.fromIndex].x, state.map.systems[warpAnim.fromIndex].y);
    const to = sectorToScreen(state.map.systems[warpAnim.toIndex].x, state.map.systems[warpAnim.toIndex].y);
    const t = Math.min(1, warpAnim.t);
    const eased = t * t * (3 - 2 * t);
    return { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
  }
  if (view === VIEW_SYSTEM || view === VIEW_STATION) {
    const system = currentSystem(state);
    if (state.selectedPlanet >= 0) {
      const pos = planetScreenPosition(system, state.selectedPlanet, animTime);
      return { x: pos.x + 26, y: pos.y - 22 };
    }
    const center = planetScreenPosition(system, 0, animTime);
    return { x: center.centerX + 46, y: center.centerY - 34 };
  }
  const system = currentSystem(state);
  const pos = sectorToScreen(system.x, system.y);
  return {
    x: pos.x + Math.cos(animTime * 0.9) * (system.starRadius + 16),
    y: pos.y + Math.sin(animTime * 0.9) * (system.starRadius + 12),
  };
}

/** Announce a line to assistive tech and mirror the newest log entry. */
function announce(text) {
  statusLine.textContent = text;
}

/** Start a fresh expedition at the chosen difficulty. */
function startExpedition(difficultyId) {
  state = createGameState(seed, difficultyId);
  view = VIEW_MAP;
  warpAnim = null;
  scanPulse = null;
  announce(`Survey begun. Chart ${state.map.systems.length} systems and recover 3 beacon shards in ${state.dayLimit} days.`);
}

/** After any rule change: end screen, or an arrival event, as due. */
function settleAfterAction(allowEvent) {
  if (state.gameOver) {
    view = VIEW_END;
    if (state.gameOver === 'win') sound.playVictory();
    else sound.playDefeat();
    announce(state.log[state.log.length - 1]?.text || 'Survey ended.');
    return;
  }
  if (allowEvent) {
    const event = rollArrivalEvent(state);
    if (event) {
      state.pendingEvent = event;
      view = VIEW_EVENT;
      sound.playAlarm();
      announce(`${event.title}. ${event.body}`);
      return;
    }
  }
  announce(state.log[state.log.length - 1]?.text || '');
}

/** Execute a warp with its travel animation, then settle. */
function doWarp(targetIndex) {
  const fromIndex = state.systemIndex;
  const result = warpToSystem(state, targetIndex);
  if (!result.ok) {
    sound.playAlarm();
    announce(result.reason === 'fuel' ? 'Not enough fuel for that warp.' : 'No warp lane there.');
    return;
  }
  warpAnim = { fromIndex, toIndex: targetIndex, t: 0 };
  sound.playWarpHum();
  view = VIEW_MAP;
}

/** Scan the selected planet with its pulse and ping. */
function doScan() {
  const result = scanPlanet(state, state.selectedPlanet);
  if (!result.ok) return;
  scanPulse = { planetIndex: state.selectedPlanet, t: 0 };
  sound.playScanPing();
  settleAfterAction(false);
}

/** Land on the selected planet and celebrate what it yields. */
function doLand() {
  const result = landOnPlanet(state, state.selectedPlanet);
  if (!result.ok) return;
  const pos = shipScreenPosition();
  particles.spawnBurst(pos.x, pos.y, result.collected.shard ? 45 : 160);
  if (result.collected.shard) sound.playShardFanfare();
  else sound.playPickupChime();
  settleAfterAction(false);
}

/** Run one button action by id. */
function handleButton(id) {
  sound.ensureContext();
  sound.startAmbience();
  if (id.startsWith('start-')) {
    sound.playClick();
    startExpedition(id.slice('start-'.length));
    return;
  }
  if (id.startsWith('event:')) {
    resolveEventChoice(state, state.pendingEvent, id.slice('event:'.length));
    state.pendingEvent = null;
    view = VIEW_MAP;
    sound.playPickupChime();
    settleAfterAction(false);
    return;
  }
  if (id.startsWith('upgrade:')) {
    const result = buyUpgrade(state, id.slice('upgrade:'.length));
    if (result.ok) sound.playTransaction();
    settleAfterAction(false);
    return;
  }
  switch (id) {
    case 'warp':
      doWarp(state.selectedSystem);
      break;
    case 'enter-system':
      view = VIEW_SYSTEM;
      if (state.selectedPlanet < 0) state.selectedPlanet = 0;
      sound.playClick();
      break;
    case 'back-map':
      view = VIEW_MAP;
      sound.playClick();
      break;
    case 'scan':
      doScan();
      break;
    case 'land':
      doLand();
      break;
    case 'open-station':
      returnView = view;
      view = VIEW_STATION;
      sound.playClick();
      break;
    case 'leave-station':
      view = returnView === VIEW_STATION ? VIEW_MAP : returnView;
      sound.playClick();
      break;
    case 'refuel-20':
      if (refuelShip(state, 20).ok) sound.playTransaction();
      settleAfterAction(false);
      break;
    case 'refuel-full':
      if (refuelShip(state, 999).ok) sound.playTransaction();
      settleAfterAction(false);
      break;
    case 'repair-25':
      if (repairHull(state, 25).ok) sound.playTransaction();
      settleAfterAction(false);
      break;
    case 'sell-cargo':
      if (sellCargo(state).ok) sound.playTransaction();
      settleAfterAction(false);
      break;
    case 'help':
      returnView = view;
      view = VIEW_HELP;
      sound.playClick();
      break;
    case 'close-help':
      view = returnView === VIEW_HELP ? VIEW_MAP : returnView;
      sound.playClick();
      break;
    case 'resume':
      view = returnView === VIEW_PAUSE ? VIEW_MAP : returnView;
      sound.playClick();
      break;
    case 'restart':
      startExpedition(state.difficulty);
      break;
    case 'title':
      state = createGameState(seed, 'standard');
      view = VIEW_TITLE;
      break;
    default:
      break;
  }
}

/** Keyboard intents: confirm, scan, cycle, pause, help, mute, move. */
function handleKey(action) {
  sound.ensureContext();
  if (action === 'mute') {
    const muted = sound.toggleMute();
    announce(muted ? 'Sound muted.' : 'Sound on.');
    return;
  }
  if (action === 'pause') {
    if (view === VIEW_PAUSE) view = returnView === VIEW_PAUSE ? VIEW_MAP : returnView;
    else if (view === VIEW_MAP || view === VIEW_SYSTEM || view === VIEW_STATION) {
      returnView = view;
      view = VIEW_PAUSE;
    }
    return;
  }
  if (action === 'help') {
    if (view === VIEW_HELP) view = returnView === VIEW_HELP ? VIEW_MAP : returnView;
    else {
      returnView = view;
      view = VIEW_HELP;
    }
    return;
  }
  if (view === VIEW_TITLE) {
    if (action === 'confirm') startExpedition('standard');
    return;
  }
  if (view !== VIEW_MAP && view !== VIEW_SYSTEM) return;
  if (action === 'up') moveSelection(state, view, 0, -1);
  else if (action === 'down') moveSelection(state, view, 0, 1);
  else if (action === 'left') moveSelection(state, view, -1, 0);
  else if (action === 'right') moveSelection(state, view, 1, 0);
  else if (action === 'cycle') cycleSelection(state, view);
  else if (action === 'scan' && view === VIEW_SYSTEM) doScan();
  else if (action === 'confirm') {
    if (view === VIEW_MAP) {
      if (state.selectedSystem === state.systemIndex) handleButton('enter-system');
      else doWarp(state.selectedSystem);
    } else {
      const planet = currentSystem(state).planets[state.selectedPlanet];
      if (planet && !planet.scanned) doScan();
      else if (planet && !planet.landed) doLand();
    }
  }
}

/** Mouse click: buttons first, then map or planet selection. */
function handleClick(point) {
  sound.ensureContext();
  sound.startAmbience();
  const buttonId = clickedButtonId(activeButtons, point);
  if (buttonId) {
    handleButton(buttonId);
    return;
  }
  if (view === VIEW_MAP && insideMap(point.x, point.y)) {
    const picked = pickSystem(state, point.x, point.y);
    if (picked >= 0) {
      if (picked === state.selectedSystem && picked !== state.systemIndex) doWarp(picked);
      else {
        state.selectedSystem = picked;
        sound.playClick();
      }
    }
  } else if (view === VIEW_SYSTEM && insideMap(point.x, point.y)) {
    const picked = pickPlanet(state, point.x, point.y, animTime);
    if (picked >= 0) {
      state.selectedPlanet = picked;
      sound.playClick();
    }
  }
}

/** Track hover for highlights and the pointer cursor. */
function handleHover(point) {
  hover.x = point.x;
  hover.y = point.y;
  hover.system = view === VIEW_MAP ? pickSystem(state, point.x, point.y) : -1;
  hover.planet = view === VIEW_SYSTEM ? pickPlanet(state, point.x, point.y, animTime) : -1;
  const button = activeButtons.find((b) => point.x >= b.x && point.x <= b.x + b.width && point.y >= b.y && point.y <= b.y + b.height);
  hover.buttonId = button ? button.id : null;
  canvas.style.cursor = button || hover.system >= 0 || hover.planet >= 0 ? 'pointer' : 'default';
}

/** Draw one frame: sky, world view, HUD, log, panel or overlay. */
function drawFrame(dt) {
  drawBackground(ctx, starfield, animTime);
  const shipPos = shipScreenPosition();
  const inSystem = view === VIEW_SYSTEM || (view === VIEW_STATION && returnView === VIEW_SYSTEM);
  if (inSystem) drawSystemView(ctx, state, animTime, hover.planet, shipPos, scanPulse);
  else drawStarMap(ctx, state, animTime, hover.system, shipPos);
  if (!shotFrozen) {
    particles.spawnTrail(shipPos.x, shipPos.y, -0.5);
    particles.updateAndDraw(ctx, dt);
  } else {
    particles.updateAndDraw(ctx, 0);
  }
  drawHud(ctx, state, sound.muted);
  drawDiscoveryLog(ctx, state);
  const buttons = buildButtons(state, view);
  if (view === VIEW_MAP || view === VIEW_SYSTEM) {
    drawContextPanel(ctx, state, view, buttons, hover.buttonId);
    activeButtons = buttons;
  } else if (view === VIEW_TITLE) {
    activeButtons = drawTitleScreen(ctx, state, buttons, hover.buttonId, animTime);
  } else if (view === VIEW_STATION) {
    activeButtons = drawStationOverlay(ctx, state, buttons, hover.buttonId);
  } else if (view === VIEW_EVENT) {
    activeButtons = drawEventOverlay(ctx, state, buttons, hover.buttonId);
  } else if (view === VIEW_END) {
    activeButtons = drawEndScreen(ctx, state, buttons, hover.buttonId);
  } else if (view === VIEW_HELP) {
    activeButtons = drawHelpOverlay(ctx, buttons, hover.buttonId);
  } else if (view === VIEW_PAUSE) {
    activeButtons = drawPauseOverlay(ctx, buttons, hover.buttonId);
  }
}

/** The requestAnimationFrame loop: advance animations, then draw. */
function frame(timestamp) {
  const dt = lastTimestamp ? Math.min(0.05, (timestamp - lastTimestamp) / 1000) : 0.016;
  lastTimestamp = timestamp;
  if (!shotFrozen) {
    animTime += dt;
    if (warpAnim) {
      warpAnim.t += dt / 0.95;
      if (warpAnim.t >= 1) {
        warpAnim = null;
        settleAfterAction(true);
      }
    }
    if (scanPulse) {
      scanPulse.t += dt / 0.9;
      if (scanPulse.t >= 1) scanPulse = null;
    }
  }
  drawFrame(dt);
  requestAnimationFrame(frame);
}

resizeCanvas();
window.addEventListener('resize', resizeCanvas);
attachInput(canvas, VIEW_WIDTH, VIEW_HEIGHT, {
  onClick: handleClick,
  onHover: handleHover,
  onKey: handleKey,
});
announce('Starward Cartographer. Press Enter to begin the survey.');
requestAnimationFrame(frame);
