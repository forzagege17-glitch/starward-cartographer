// ui.js — the survey ship's interface: resource HUD, discovery log, context
// panel with action buttons, station services, event choices, title, help
// and score screens. Buttons are data first (buildButtons), drawn second,
// so mouse and keyboard drive the same actions.

import { HUD_HEIGHT, LOG_RECT, MAP_RECT, PANEL_RECT, VIEW_HEIGHT, VIEW_WIDTH } from './render.js';
import { PRICES, UPGRADES, atStation, computeScore, currentSystem, maxCargo, maxFuel, upgradeCost, warpQuotes } from './state.js';
import { warpDayCost, warpFuelCost } from './world.js';

export const VIEW_TITLE = 'title';
export const VIEW_MAP = 'map';
export const VIEW_SYSTEM = 'system';
export const VIEW_STATION = 'station';
export const VIEW_EVENT = 'event';
export const VIEW_HELP = 'help';
export const VIEW_PAUSE = 'pause';
export const VIEW_END = 'end';

const PANEL_X = PANEL_RECT.x + 14;
const PANEL_W = PANEL_RECT.width - 28;

/** Rounded rectangle path helper. */
export function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** Draw one labelled resource bar with its figure. */
export function drawResourceBar(ctx, x, y, width, label, value, max, hue) {
  ctx.fillStyle = 'rgba(190, 205, 235, 0.9)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y);
  ctx.fillStyle = 'rgba(30, 42, 74, 0.9)';
  roundedRect(ctx, x, y + 4, width, 9, 4);
  ctx.fill();
  const fraction = Math.max(0, Math.min(1, value / max));
  ctx.fillStyle = `hsl(${hue}, 80%, ${fraction < 0.25 ? 52 : 60}%)`;
  if (fraction > 0) {
    roundedRect(ctx, x, y + 4, Math.max(6, width * fraction), 9, 4);
    ctx.fill();
  }
  ctx.fillStyle = '#eef3ff';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(`${Math.floor(value)}/${max}`, x, y + 27);
}

/** Draw the top resource HUD: fuel, hull, credits, data, shards, day. */
export function drawHud(ctx, state, muted) {
  ctx.fillStyle = 'rgba(8, 12, 28, 0.88)';
  ctx.fillRect(0, 0, VIEW_WIDTH, HUD_HEIGHT);
  ctx.strokeStyle = 'rgba(110, 150, 220, 0.35)';
  ctx.beginPath();
  ctx.moveTo(0, HUD_HEIGHT + 0.5);
  ctx.lineTo(VIEW_WIDTH, HUD_HEIGHT + 0.5);
  ctx.stroke();
  drawResourceBar(ctx, 18, 14, 150, '⛽ FUEL', state.fuel, maxFuel(state), 205);
  drawResourceBar(ctx, 196, 14, 150, '🛡 HULL', state.hull, 100, state.hull < 30 ? 0 : 150);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(190, 205, 235, 0.9)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('◈ CREDITS', 374, 14);
  ctx.fillStyle = '#ffd873';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(String(state.credits), 374, 38);
  ctx.fillStyle = 'rgba(190, 205, 235, 0.9)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('✦ SURVEY DATA', 470, 14);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(String(state.data), 470, 38);
  ctx.fillStyle = 'rgba(190, 205, 235, 0.9)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('⛏ ORE', 590, 14);
  ctx.fillStyle = '#ffb37a';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(`${state.ore}/${maxCargo(state)}`, 590, 38);
  ctx.fillStyle = 'rgba(190, 205, 235, 0.9)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('◆ BEACON SHARDS', 700, 14);
  ctx.font = '800 19px system-ui, sans-serif';
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i < state.shards ? '#ffd873' : 'rgba(150, 165, 200, 0.4)';
    ctx.fillText('◆', 700 + i * 24, 38);
  }
  ctx.fillStyle = 'rgba(190, 205, 235, 0.9)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('🗺 SYSTEMS', 800, 14);
  ctx.fillStyle = '#eef3ff';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(`${state.systemsCharted}/${state.map.systems.length}`, 800, 38);
  ctx.fillStyle = 'rgba(190, 205, 235, 0.9)';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('☀ DAY', 920, 14);
  ctx.fillStyle = state.day > state.dayLimit - 6 ? '#ff9a8a' : '#eef3ff';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(`${state.day}/${state.dayLimit}`, 920, 38);
  ctx.fillStyle = 'rgba(190, 205, 235, 0.85)';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`seed ${state.seed} · ${muted ? '🔇 muted (M)' : '🔊 sound (M)'}`, VIEW_WIDTH - 16, 22);
  ctx.fillText('H help · Esc pause', VIEW_WIDTH - 16, 40);
}

/** Draw the discovery log: the expedition's running record of finds. */
export function drawDiscoveryLog(ctx, state) {
  ctx.fillStyle = 'rgba(8, 12, 28, 0.82)';
  roundedRect(ctx, LOG_RECT.x, LOG_RECT.y, LOG_RECT.width, LOG_RECT.height, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110, 150, 220, 0.3)';
  ctx.stroke();
  ctx.fillStyle = '#ffd873';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('📜 DISCOVERY LOG', LOG_RECT.x + 12, LOG_RECT.y + 20);
  ctx.fillStyle = 'rgba(190, 205, 235, 0.75)';
  ctx.font = '600 10.5px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${state.discoveries} discoveries`, LOG_RECT.x + LOG_RECT.width - 12, LOG_RECT.y + 20);
  const lines = state.log.slice(-5);
  lines.forEach((entry, i) => {
    const y = LOG_RECT.y + 42 + i * 19;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(140, 170, 230, 0.9)';
    ctx.font = '700 10.5px system-ui, sans-serif';
    ctx.fillText(`Day ${entry.day}`, LOG_RECT.x + 12, y);
    ctx.fillStyle = i === lines.length - 1 ? '#eef3ff' : 'rgba(210, 222, 248, 0.82)';
    ctx.font = '500 12px system-ui, sans-serif';
    ctx.fillText(entry.text, LOG_RECT.x + 64, y);
  });
}

/** Wrap text to a pixel width, returning lines. */
export function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Draw wrapped body text, returning the y after the last line. */
export function drawWrapped(ctx, text, x, y, maxWidth, lineHeight) {
  const lines = wrapText(ctx, text, maxWidth);
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight));
  return y + lines.length * lineHeight;
}

/** Draw one button from the shared button list. */
export function drawButton(ctx, button, hovered) {
  const { x, y, width, height } = button;
  ctx.fillStyle = !button.enabled
    ? 'rgba(34, 42, 66, 0.75)'
    : hovered
      ? 'rgba(58, 92, 160, 0.95)'
      : 'rgba(28, 48, 92, 0.92)';
  roundedRect(ctx, x, y, width, height, 7);
  ctx.fill();
  ctx.strokeStyle = button.primary && button.enabled ? 'rgba(255, 216, 115, 0.9)' : 'rgba(120, 165, 235, 0.5)';
  ctx.lineWidth = button.primary ? 1.8 : 1;
  ctx.stroke();
  ctx.fillStyle = button.enabled ? '#f2f6ff' : 'rgba(160, 172, 200, 0.65)';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(button.label, x + 12, y + (button.detail ? 19 : height / 2 + 4));
  if (button.detail) {
    ctx.fillStyle = button.enabled ? 'rgba(190, 210, 245, 0.85)' : 'rgba(150, 162, 192, 0.55)';
    ctx.font = '500 10.5px system-ui, sans-serif';
    ctx.fillText(button.detail, x + 12, y + 34);
  }
}

/** Build the action buttons for the current view and selection. */
export function buildButtons(state, view) {
  const buttons = [];
  const push = (id, label, detail, y, enabled = true, primary = false) => {
    buttons.push({ id, label, detail, x: PANEL_X, y, width: PANEL_W, height: detail ? 42 : 34, enabled, primary });
    return y + (detail ? 50 : 42);
  };
  if (view === VIEW_TITLE) {
    let y = 470;
    y = push('start-standard', '▶ Begin Survey — Standard', '64 days · balanced', y, true, true);
    y = push('start-relaxed', 'Begin Survey — Relaxed', '84 days · gentle events', y);
    y = push('start-hard', 'Begin Survey — Hard', '50 days · lean tanks', y);
    push('help', 'How to Play', 'Controls and goals', y);
    return buttons;
  }
  if (view === VIEW_END) {
    let y = 520;
    y = push('restart', '↻ New Expedition', 'Same seed, fresh survey', y, true, true);
    push('title', 'Title Screen', '', y);
    return buttons;
  }
  if (view === VIEW_PAUSE) {
    let y = 330;
    y = push('resume', '▶ Resume', '', y, true, true);
    y = push('help', 'How to Play', '', y);
    y = push('restart', '↻ Restart Expedition', '', y);
    push('title', 'Title Screen', '', y);
    return buttons;
  }
  if (view === VIEW_HELP) {
    push('close-help', '← Back', '', 620, true, true);
    return buttons;
  }
  if (view === VIEW_EVENT && state.pendingEvent) {
    let y = 360;
    state.pendingEvent.choices.forEach((choice) => {
      y = push(`event:${choice.id}`, choice.label, choice.detail, y, true, choice.id === 'ride' || choice.id === 'board');
    });
    return buttons;
  }
  if (view === VIEW_STATION) {
    let y = 300;
    const fuelRoom = maxFuel(state) - state.fuel;
    const fuelAfford = Math.floor(state.credits / PRICES.fuelPerUnit);
    y = push('refuel-20', '⛽ Refuel +20', `${Math.min(20, fuelRoom, fuelAfford)} units · ${Math.min(20, fuelRoom, fuelAfford) * PRICES.fuelPerUnit} credits`, y, fuelRoom > 0 && fuelAfford > 0);
    y = push('refuel-full', '⛽ Refuel to Full', `${Math.min(fuelRoom, fuelAfford)} units · ${Math.min(fuelRoom, fuelAfford) * PRICES.fuelPerUnit} credits`, y, fuelRoom > 0 && fuelAfford > 0);
    const hullDamage = 100 - state.hull;
    const hullAfford = Math.floor(state.credits / PRICES.hullPerPoint);
    y = push('repair-25', '🔧 Repair Hull +25', `${Math.min(25, hullDamage, hullAfford)} points · ${Math.min(25, hullDamage, hullAfford) * PRICES.hullPerPoint} credits`, y, hullDamage > 0 && hullAfford > 0);
    const cargoValue = state.ore * PRICES.oreSellPrice + state.data * PRICES.dataSellPrice + state.relics * PRICES.relicSellPrice;
    y = push('sell-cargo', '◈ Sell Cargo & Data', cargoValue > 0 ? `Earn ${cargoValue} credits` : 'Hold is empty', y, cargoValue > 0, cargoValue > 0);
    for (const upgrade of UPGRADES) {
      const level = state.upgrades[upgrade.id];
      const maxed = level >= upgrade.maxLevel;
      const cost = maxed ? 0 : upgradeCost(upgrade, level);
      y = push(`upgrade:${upgrade.id}`, `⬆ ${upgrade.label} Mk ${level + 1}`, maxed ? 'Fully installed' : `${upgrade.blurb} · ${cost} credits`, y, !maxed && state.credits >= cost);
    }
    push('leave-station', '← Undock', '', y + 4);
    return buttons;
  }
  // Map and system views share the context panel.
  let y = 470;
  if (view === VIEW_MAP) {
    const selected = state.map.systems[state.selectedSystem];
    const isCurrent = state.selectedSystem === state.systemIndex;
    if (isCurrent) {
      y = push('enter-system', '🔭 Enter System', 'Scan and land on planets', y, true, true);
      if (selected.hasStation) y = push('open-station', `⚓ Dock at ${selected.stationName}`, 'Fuel, repairs, upgrades', y);
    } else {
      const quote = warpQuotes(state).find((q) => q.index === state.selectedSystem);
      if (quote) {
        y = push('warp', `🚀 Warp to ${selected.charted ? selected.name : 'Uncharted System'}`, `${quote.fuel} fuel · ${quote.days} day${quote.days > 1 ? 's' : ''}${quote.affordable ? '' : ' · NOT ENOUGH FUEL'}`, y, quote.affordable, true);
      } else {
        y = push('warp-none', 'No Direct Lane', 'Warp via a neighbouring system', y, false);
      }
    }
    push('help', 'How to Play (H)', '', y + 2);
    return buttons;
  }
  if (view === VIEW_SYSTEM) {
    const system = currentSystem(state);
    const planet = system.planets[state.selectedPlanet];
    if (planet && !planet.scanned) {
      y = push('scan', `📡 Scan ${planet.name}`, '2 fuel · reveals resources', y, state.fuel >= 2, true);
    } else if (planet && !planet.landed) {
      y = push('land', `🛬 Land on ${planet.name}`, '1 day · collect yields', y, true, true);
    } else if (planet) {
      y = push('landed', '✓ Planet Explored', 'Yields collected', y, false);
    }
    if (system.hasStation) y = push('open-station', `⚓ Dock at ${system.stationName}`, 'Fuel, repairs, upgrades', y);
    push('back-map', '← Star Map', '', y + 2);
    return buttons;
  }
  return buttons;
}

/** Draw the right-hand context panel for map and system views. */
export function drawContextPanel(ctx, state, view, buttons, hoverId) {
  ctx.fillStyle = 'rgba(8, 12, 28, 0.86)';
  roundedRect(ctx, PANEL_RECT.x, PANEL_RECT.y, PANEL_RECT.width, PANEL_RECT.height, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110, 150, 220, 0.3)';
  ctx.stroke();
  ctx.textAlign = 'left';
  if (view === VIEW_MAP) drawMapPanelText(ctx, state);
  else if (view === VIEW_SYSTEM) drawSystemPanelText(ctx, state);
  for (const button of buttons) drawButton(ctx, button, button.id === hoverId);
  ctx.fillStyle = 'rgba(170, 188, 225, 0.75)';
  ctx.font = '500 10.5px system-ui, sans-serif';
  ctx.fillText(view === VIEW_MAP ? 'Click a system · Enter warps · Tab cycles' : 'Click a planet · Space scans · Enter lands', PANEL_X, PANEL_RECT.y + PANEL_RECT.height - 14);
}

/** Panel text describing the selected system on the star map. */
export function drawMapPanelText(ctx, state) {
  const system = state.map.systems[state.selectedSystem];
  const current = currentSystem(state);
  const isCurrent = state.selectedSystem === state.systemIndex;
  let y = PANEL_RECT.y + 34;
  ctx.fillStyle = '#ffd873';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(system.charted ? system.name : 'Uncharted System', PANEL_X, y);
  y += 22;
  ctx.fillStyle = 'rgba(200, 214, 245, 0.9)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText(isCurrent ? '◉ Your ship is here' : system.charted ? 'Charted system' : 'Not yet charted — warp in to survey', PANEL_X, y);
  y += 26;
  ctx.font = '500 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(210, 222, 248, 0.88)';
  const scanned = system.planets.filter((p) => p.scanned).length;
  const landed = system.planets.filter((p) => p.landed).length;
  y = drawWrapped(ctx, `${system.planets.length} planets · ${scanned} scanned · ${landed} explored${system.hasStation ? ` · ⚓ ${system.stationName}` : ''}`, PANEL_X, y, PANEL_W, 16);
  if (state.upgrades.scanner >= 1 && system.charted) {
    const richest = system.planets.filter((p) => !p.landed).sort((a, b) => b.richness - a.richness)[0];
    if (richest && richest.richness > 0) {
      y += 4;
      ctx.fillStyle = 'hsla(190, 90%, 75%, 0.95)';
      y = drawWrapped(ctx, `Deep scan: ${richest.name} reads richest here.`, PANEL_X, y, PANEL_W, 16);
    }
  }
  if (system.beaconHint && state.upgrades.scanner >= 2) {
    y += 4;
    ctx.fillStyle = 'hsla(45, 100%, 72%, 0.95)';
    y = drawWrapped(ctx, '◆ A beacon shard resonates in this system.', PANEL_X, y, PANEL_W, 16);
  }
  if (!isCurrent) {
    const quote = warpQuotes(state).find((q) => q.index === state.selectedSystem);
    y += 8;
    ctx.fillStyle = 'rgba(210, 222, 248, 0.88)';
    ctx.font = '600 12.5px system-ui, sans-serif';
    if (quote) {
      y = drawWrapped(ctx, `Warp lane from ${current.name}: ${quote.fuel} fuel, ${quote.days} day${quote.days > 1 ? 's' : ''}. You carry ${state.fuel} fuel.`, PANEL_X, y, PANEL_W, 17);
    } else {
      y = drawWrapped(ctx, `No direct lane from ${current.name}. Route through a neighbouring system.`, PANEL_X, y, PANEL_W, 17);
    }
  }
  y += 10;
  ctx.fillStyle = 'rgba(170, 188, 225, 0.8)';
  ctx.font = '500 11px system-ui, sans-serif';
  drawWrapped(ctx, 'Goal: chart all 14 systems and recover 3 beacon shards before the day limit. Watch fuel — stations and fuel-rich planets keep you flying.', PANEL_X, y, PANEL_W, 15);
}

/** Panel text describing the selected planet in the system view. */
export function drawSystemPanelText(ctx, state) {
  const system = currentSystem(state);
  const planet = system.planets[state.selectedPlanet];
  let y = PANEL_RECT.y + 34;
  ctx.fillStyle = '#ffd873';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(system.name, PANEL_X, y);
  y += 22;
  ctx.fillStyle = 'rgba(200, 214, 245, 0.9)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText(system.hasStation ? `⚓ ${system.stationName} in orbit` : 'No station in this system', PANEL_X, y);
  y += 30;
  if (!planet) {
    ctx.fillStyle = 'rgba(210, 222, 248, 0.88)';
    ctx.font = '500 12.5px system-ui, sans-serif';
    drawWrapped(ctx, 'Select a planet to scan it. Scanning reveals fuel, ore, survey data and stranger finds; landing collects them.', PANEL_X, y, PANEL_W, 17);
    return;
  }
  ctx.fillStyle = `hsl(${planet.hue}, ${planet.saturation}%, ${planet.lightness + 18}%)`;
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(planet.name, PANEL_X, y);
  y += 20;
  ctx.fillStyle = 'rgba(210, 222, 248, 0.9)';
  ctx.font = '500 12.5px system-ui, sans-serif';
  if (!planet.scanned) {
    const hint = state.upgrades.scanner >= 1
      ? `Deep scan reads ${planet.richness >= 40 ? 'rich' : planet.richness >= 18 ? 'promising' : 'sparse'} signatures.`
      : 'Unscanned. Its yields are unknown until you scan.';
    y = drawWrapped(ctx, hint, PANEL_X, y, PANEL_W, 17);
  } else {
    y = drawWrapped(ctx, `${planet.typeLabel} world${planet.landed ? ' · explored' : ''}.`, PANEL_X, y, PANEL_W, 17);
    y += 6;
    const rows = [
      ['⛽ Fuel deposits', planet.fuelYield],
      ['⛏ Ore seams', planet.oreYield],
      ['✦ Survey data', planet.dataYield],
    ];
    for (const [label, value] of rows) {
      ctx.fillStyle = 'rgba(190, 205, 235, 0.85)';
      ctx.fillText(label, PANEL_X, y);
      ctx.fillStyle = value > 0 ? '#eef3ff' : 'rgba(150, 165, 200, 0.6)';
      ctx.textAlign = 'right';
      ctx.fillText(String(value), PANEL_X + PANEL_W, y);
      ctx.textAlign = 'left';
      y += 19;
    }
    if (planet.relic && !planet.landed) {
      ctx.fillStyle = '#ffd873';
      y = drawWrapped(ctx, '✧ A precursor relic glints below. Land to recover it.', PANEL_X, y + 4, PANEL_W, 16);
    }
    if (planet.anomaly && !planet.landed) {
      ctx.fillStyle = 'hsla(45, 100%, 72%, 0.98)';
      y = drawWrapped(ctx, '◆ Anomalous beacon signal — a shard may be buried here!', PANEL_X, y + 4, PANEL_W, 16);
    }
    if (planet.hazard && !planet.landed) {
      ctx.fillStyle = 'hsla(12, 90%, 70%, 0.95)';
      y = drawWrapped(ctx, '⚠ Rough terrain: landing may damage the hull.', PANEL_X, y + 4, PANEL_W, 16);
    }
  }
}

/** Dim the scene behind a modal overlay. */
export function drawOverlayBackdrop(ctx) {
  ctx.fillStyle = 'rgba(3, 5, 12, 0.72)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
}

/** Draw a centered modal card and return its rect. */
export function drawModalCard(ctx, width, height, title, titleColor = '#ffd873') {
  const x = (VIEW_WIDTH - width) / 2;
  const y = (VIEW_HEIGHT - height) / 2;
  ctx.fillStyle = 'rgba(10, 16, 36, 0.97)';
  roundedRect(ctx, x, y, width, height, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130, 170, 240, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = titleColor;
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, VIEW_WIDTH / 2, y + 42);
  return { x, y, width, height };
}

/** Draw the station services overlay. */
export function drawStationOverlay(ctx, state, buttons, hoverId) {
  drawOverlayBackdrop(ctx);
  const system = currentSystem(state);
  const card = drawModalCard(ctx, 560, 560, `⚓ ${system.stationName}`, 'hsla(160, 80%, 72%, 1)');
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(210, 222, 248, 0.9)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`Fuel ${state.fuel}/${maxFuel(state)} · Hull ${state.hull}/100 · Credits ${state.credits} · Ore ${state.ore} · Data ${state.data} · Relics ${state.relics}`, VIEW_WIDTH / 2, card.y + 72);
  ctx.fillStyle = 'rgba(170, 188, 225, 0.8)';
  ctx.font = '500 11.5px system-ui, sans-serif';
  ctx.fillText(`Fuel ${PRICES.fuelPerUnit} cr/unit · Hull ${PRICES.hullPerPoint} cr/point · Ore sells ${PRICES.oreSellPrice} · Data ${PRICES.dataSellPrice} · Relic ${PRICES.relicSellPrice}`, VIEW_WIDTH / 2, card.y + 92);
  const stationButtons = buttons.map((b, i) => ({ ...b, x: VIEW_WIDTH / 2 - 240, width: 480, y: card.y + 116 + (b.y - buttons[0].y) }));
  for (const button of stationButtons) drawButton(ctx, button, button.id === hoverId);
  return stationButtons;
}

/** Draw the arrival event overlay with its choices. */
export function drawEventOverlay(ctx, state, buttons, hoverId) {
  drawOverlayBackdrop(ctx);
  const event = state.pendingEvent;
  const color = event.kind === 'pirates' ? 'hsla(0, 85%, 72%, 1)' : event.kind === 'ion-storm' ? 'hsla(265, 90%, 78%, 1)' : 'hsla(190, 90%, 74%, 1)';
  const card = drawModalCard(ctx, 560, 430, event.title, color);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(220, 230, 250, 0.95)';
  ctx.font = '500 14px system-ui, sans-serif';
  drawWrapped(ctx, event.body, card.x + 36, card.y + 84, card.width - 72, 20);
  ctx.fillStyle = 'rgba(170, 188, 225, 0.85)';
  ctx.font = '600 11.5px system-ui, sans-serif';
  ctx.fillText(`Fuel ${state.fuel} · Hull ${state.hull} · Credits ${state.credits}`, card.x + 36, card.y + 150);
  const eventButtons = buttons.map((b) => ({ ...b, x: VIEW_WIDTH / 2 - 240, width: 480, y: card.y + 178 + (b.y - buttons[0].y) }));
  for (const button of eventButtons) drawButton(ctx, button, button.id === hoverId);
  return eventButtons;
}

/** Draw the title screen over the star map. */
export function drawTitleScreen(ctx, state, buttons, hoverId, time) {
  ctx.fillStyle = 'rgba(3, 5, 12, 0.55)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd873';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText('STARWARD', VIEW_WIDTH / 2, 150);
  ctx.fillText('CARTOGRAPHER', VIEW_WIDTH / 2, 208);
  ctx.fillStyle = 'rgba(220, 230, 250, 0.95)';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('Chart the Veiled Reach. Recover the three beacon shards. Come home with a map.', VIEW_WIDTH / 2, 248);
  ctx.font = '500 13.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(190, 205, 235, 0.9)';
  ctx.textAlign = 'left';
  drawWrapped(ctx, 'Warp between 14 systems, scan planets for fuel, ore and survey data, sell your finds at stations, and upgrade your ship — before the survey window closes.', VIEW_WIDTH / 2 - 300, 282, 600, 19);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(170, 188, 225, 0.85)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText(`Sector seed ${state.seed} · Mouse + keyboard · Sound on first click`, VIEW_WIDTH / 2, 345);
  const titleButtons = buttons.map((b) => ({ ...b, x: VIEW_WIDTH / 2 - 190, width: 380, y: b.y - 95 }));
  for (const button of titleButtons) drawButton(ctx, button, button.id === hoverId);
  ctx.fillStyle = 'rgba(160, 178, 218, 0.75)';
  ctx.font = '500 11px system-ui, sans-serif';
  ctx.fillText('WASD / arrows select · Enter warp or land · Space scan · Tab cycle · Esc pause', VIEW_WIDTH / 2, 700);
  return titleButtons;
}

/** Draw the end screen: verdict, score breakdown and expedition stats. */
export function drawEndScreen(ctx, state, buttons, hoverId) {
  drawOverlayBackdrop(ctx);
  const score = computeScore(state);
  const won = state.gameOver === 'win';
  const headlines = {
    win: '✦ THE BEACON BURNS AGAIN',
    hull: '✧ LOST WITH ALL HANDS',
    time: '◐ THE WINDOW CLOSED',
    stranded: '◌ STRANDED IN THE DARK',
  };
  const card = drawModalCard(ctx, 580, 520, headlines[state.gameOver] || 'SURVEY ENDED', won ? '#ffd873' : 'hsla(8, 85%, 72%, 1)');
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(220, 230, 250, 0.95)';
  ctx.font = '500 13.5px system-ui, sans-serif';
  const verdicts = {
    win: 'Every system charted, every shard recovered. The Veiled Reach is on the map — because you drew it.',
    hull: 'The hull gave out among the stars. The partial chart still tells a brave story.',
    time: 'The survey window closed before the chart was whole. The Reach keeps its remaining secrets.',
    stranded: 'Tanks dry, no station in reach. A drifting lesson in route planning.',
  };
  ctx.textAlign = 'left';
  drawWrapped(ctx, verdicts[state.gameOver] || '', card.x + 40, card.y + 76, card.width - 80, 19);
  const rows = [
    [`Systems charted (${state.systemsCharted}/${state.map.systems.length})`, score.chartPoints],
    [`Discoveries (${state.discoveries})`, score.discoveryPoints],
    [`Beacon shards (${state.shards}/3)`, score.shardPoints],
    ['Credits remaining', score.creditPoints],
    ['Days to spare bonus', score.dayBonus],
  ];
  let y = card.y + 140;
  ctx.font = '600 13px system-ui, sans-serif';
  for (const [label, value] of rows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(200, 214, 245, 0.9)';
    ctx.fillText(label, card.x + 70, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#eef3ff';
    ctx.fillText(String(value), card.x + card.width - 70, y);
    y += 24;
  }
  ctx.strokeStyle = 'rgba(130, 170, 240, 0.4)';
  ctx.beginPath();
  ctx.moveTo(card.x + 70, y - 8);
  ctx.lineTo(card.x + card.width - 70, y - 8);
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd873';
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText('FINAL SCORE', card.x + 70, y + 18);
  ctx.textAlign = 'right';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText(String(score.total), card.x + card.width - 70, y + 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(170, 188, 225, 0.85)';
  ctx.font = '500 11.5px system-ui, sans-serif';
  ctx.fillText(`Expedition ended on day ${state.day} of ${state.dayLimit} · seed ${state.seed}`, VIEW_WIDTH / 2, y + 48);
  const endButtons = buttons.map((b) => ({ ...b, x: VIEW_WIDTH / 2 - 190, width: 380, y: b.y - 30 }));
  for (const button of endButtons) drawButton(ctx, button, button.id === hoverId);
  return endButtons;
}

/** Draw the help overlay: goal, loop and controls. */
export function drawHelpOverlay(ctx, buttons, hoverId) {
  drawOverlayBackdrop(ctx);
  const card = drawModalCard(ctx, 640, 560, 'HOW TO PLAY');
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(220, 230, 250, 0.95)';
  ctx.font = '500 13px system-ui, sans-serif';
  let y = card.y + 80;
  y = drawWrapped(ctx, 'You are the lone surveyor of the Veiled Reach. Chart all 14 systems and recover the 3 beacon shards hidden at anomaly sites before the day limit — without running dry or breaking the hull.', card.x + 36, y, card.width - 72, 18);
  y += 10;
  const lines = [
    '🗺 STAR MAP — Click a neighbouring system, then WARP. Lanes show fuel cost; longer jumps burn more.',
    '🔭 SYSTEM — Enter a system, click a planet, SCAN to reveal yields, LAND to collect fuel, ore, data and relics.',
    '⚓ STATIONS — Refuel, repair, sell cargo, and buy upgrades: tank, deep scanner, storm plating, cargo hold.',
    '◆ SHARDS — Scan planets for anomalous beacon signals; land where one pulses to recover a shard.',
    '⚠ EVENTS — Ion storms, pirates and derelicts interrupt warps. Your choices cost fuel, hull or credits.',
    '☠ LOSE — Hull at 0, stranded with dry tanks, or the day limit passes.',
  ];
  for (const line of lines) {
    y = drawWrapped(ctx, line, card.x + 36, y, card.width - 72, 17);
    y += 7;
  }
  y += 4;
  ctx.fillStyle = '#ffd873';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.fillText('CONTROLS', card.x + 36, y);
  y += 20;
  ctx.fillStyle = 'rgba(210, 222, 248, 0.9)';
  ctx.font = '500 12px system-ui, sans-serif';
  const controls = [
    'Mouse — click systems, planets and buttons; hover for details',
    'WASD / Arrow keys — move the selection between systems or planets',
    'Enter — warp to the selected system, or land on the selected planet',
    'Space — scan the selected planet',
    'Tab — cycle to the next system or planet',
    'Esc — pause · H — help · M — mute sound',
  ];
  for (const line of controls) {
    ctx.fillText(line, card.x + 36, y);
    y += 18;
  }
  const helpButtons = buttons.map((b) => ({ ...b, x: VIEW_WIDTH / 2 - 120, width: 240, y: card.y + card.height - 64 }));
  for (const button of helpButtons) drawButton(ctx, button, button.id === hoverId);
  return helpButtons;
}

/** Draw the pause overlay. */
export function drawPauseOverlay(ctx, buttons, hoverId) {
  drawOverlayBackdrop(ctx);
  drawModalCard(ctx, 420, 380, '⏸ PAUSED');
  const pauseButtons = buttons.map((b) => ({ ...b, x: VIEW_WIDTH / 2 - 150, width: 300, y: b.y - 110 }));
  for (const button of pauseButtons) drawButton(ctx, button, button.id === hoverId);
  return pauseButtons;
}

/** Find the button under a point, if any. */
export function buttonAtPoint(buttons, x, y) {
  return buttons.find((b) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) || null;
}
