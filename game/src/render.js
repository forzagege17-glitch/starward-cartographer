// render.js — everything the eye sees: layered starfield, nebula washes,
// the star map with its warp lanes, orbiting planets, and the survey ship
// with its engine trail. Pure Canvas 2D, all art procedural.

import { forkRng } from './random.js';
import { SECTOR_HEIGHT, SECTOR_WIDTH, warpFuelCost } from './world.js';

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;
export const MAP_RECT = { x: 16, y: 64, width: 924, height: 492 };
export const LOG_RECT = { x: 16, y: 564, width: 924, height: 140 };
export const PANEL_RECT = { x: 956, y: 64, width: 308, height: 640 };
export const HUD_HEIGHT = 52;

/** Map a sector coordinate into the map viewport. */
export function sectorToScreen(x, y) {
  return {
    x: MAP_RECT.x + (x / SECTOR_WIDTH) * MAP_RECT.width,
    y: MAP_RECT.y + (y / SECTOR_HEIGHT) * MAP_RECT.height,
  };
}

/** Inverse of sectorToScreen, for mouse picking. */
export function screenToSector(x, y) {
  return {
    x: ((x - MAP_RECT.x) / MAP_RECT.width) * SECTOR_WIDTH,
    y: ((y - MAP_RECT.y) / MAP_RECT.height) * SECTOR_HEIGHT,
  };
}

/** Build three parallax star layers and nebula blobs from the seed. */
export function createStarfield(seed) {
  const rng = forkRng(seed, 'sky');
  const layers = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const stars = [];
    const count = 90 + layer * 70;
    for (let i = 0; i < count; i += 1) {
      stars.push({
        x: rng.range(0, VIEW_WIDTH),
        y: rng.range(0, VIEW_HEIGHT),
        radius: rng.range(0.6, 1.1 + layer * 0.7),
        twinkle: rng.range(0, Math.PI * 2),
        hue: rng.pick([210, 45, 0, 260]),
      });
    }
    layers.push({ stars, drift: 1.5 + layer * 2.5 });
  }
  const nebulae = [];
  for (let i = 0; i < 7; i += 1) {
    nebulae.push({
      x: rng.range(80, VIEW_WIDTH - 80),
      y: rng.range(60, VIEW_HEIGHT - 60),
      radius: rng.range(120, 300),
      hue: rng.pick([262, 205, 318, 168, 24]),
      alpha: rng.range(0.05, 0.13),
    });
  }
  return { layers, nebulae };
}

/** Draw deep space: near-black gradient, nebula washes, twinkling stars. */
export function drawBackground(ctx, starfield, time) {
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  gradient.addColorStop(0, '#05070f');
  gradient.addColorStop(0.55, '#0a0e22');
  gradient.addColorStop(1, '#05060d');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  for (const nebula of starfield.nebulae) {
    const wash = ctx.createRadialGradient(nebula.x, nebula.y, 0, nebula.x, nebula.y, nebula.radius);
    wash.addColorStop(0, `hsla(${nebula.hue}, 75%, 55%, ${nebula.alpha})`);
    wash.addColorStop(1, `hsla(${nebula.hue}, 75%, 55%, 0)`);
    ctx.fillStyle = wash;
    ctx.fillRect(nebula.x - nebula.radius, nebula.y - nebula.radius, nebula.radius * 2, nebula.radius * 2);
  }
  for (const layer of starfield.layers) {
    for (const star of layer.stars) {
      const driftX = (star.x + time * layer.drift) % VIEW_WIDTH;
      const alpha = 0.55 + 0.45 * Math.sin(time * 1.7 + star.twinkle);
      ctx.fillStyle = `hsla(${star.hue}, 60%, 88%, ${alpha})`;
      ctx.beginPath();
      ctx.arc(driftX, star.y, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Draw one glowing star with a corona. */
export function drawStar(ctx, x, y, radius, hue, time) {
  const pulse = 1 + 0.06 * Math.sin(time * 2.2 + x * 0.05);
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 4.2 * pulse);
  glow.addColorStop(0, `hsla(${hue}, 90%, 78%, 0.85)`);
  glow.addColorStop(0.35, `hsla(${hue}, 85%, 60%, 0.28)`);
  glow.addColorStop(1, `hsla(${hue}, 85%, 60%, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, radius * 4.2 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `hsl(${hue}, 95%, 88%)`;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** Draw one planet body: lit sphere, type markings, optional ring. */
export function drawPlanetBody(ctx, planet, x, y, radius, time) {
  const { hue, saturation, lightness } = planet;
  const sphere = ctx.createRadialGradient(x - radius * 0.4, y - radius * 0.4, radius * 0.15, x, y, radius);
  sphere.addColorStop(0, `hsl(${hue}, ${saturation}%, ${Math.min(88, lightness + 26)}%)`);
  sphere.addColorStop(0.6, `hsl(${hue}, ${saturation}%, ${lightness}%)`);
  sphere.addColorStop(1, `hsl(${hue}, ${saturation}%, ${Math.max(12, lightness - 26)}%)`);
  ctx.fillStyle = sphere;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.clip();
  if (planet.kind === 'gasgiant') {
    for (let band = -2; band <= 2; band += 1) {
      ctx.fillStyle = `hsla(${hue + band * 14}, ${saturation}%, ${lightness + band * 6}%, 0.35)`;
      ctx.fillRect(x - radius, y + band * radius * 0.34 - radius * 0.09, radius * 2, radius * 0.18);
    }
  } else if (planet.kind === 'verdant' || planet.kind === 'oceanic') {
    ctx.fillStyle = `hsla(${hue + 40}, 60%, 42%, 0.5)`;
    ctx.beginPath();
    ctx.ellipse(x - radius * 0.25, y - radius * 0.1, radius * 0.42, radius * 0.24, 0.6, 0, Math.PI * 2);
    ctx.ellipse(x + radius * 0.3, y + radius * 0.3, radius * 0.3, radius * 0.18, -0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (planet.kind === 'barren' || planet.kind === 'arid') {
    ctx.fillStyle = `hsla(${hue}, ${saturation}%, ${Math.max(10, lightness - 18)}%, 0.55)`;
    for (let crater = 0; crater < 4; crater += 1) {
      const cx = x + Math.sin(planet.orbitPhase * 7 + crater * 2.1) * radius * 0.5;
      const cy = y + Math.cos(planet.orbitPhase * 5 + crater * 1.7) * radius * 0.45;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planet.kind === 'frozen') {
    ctx.fillStyle = 'hsla(200, 40%, 92%, 0.65)';
    ctx.beginPath();
    ctx.ellipse(x, y - radius * 0.82, radius * 0.55, radius * 0.2, 0, 0, Math.PI * 2);
    ctx.ellipse(x, y + radius * 0.82, radius * 0.5, radius * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  if (planet.kind === 'gasgiant') {
    ctx.strokeStyle = `hsla(${hue}, 55%, 78%, 0.55)`;
    ctx.lineWidth = Math.max(1.5, radius * 0.09);
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 1.55, radius * 0.42, -0.32, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (planet.anomaly && planet.scanned && !planet.landed) {
    const ringPulse = 1 + 0.18 * Math.sin(time * 3.4);
    ctx.strokeStyle = 'hsla(45, 100%, 68%, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, radius * 1.45 * ringPulse, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Draw the survey ship: sleek hull, glowing canopy, engine flame. */
export function drawShip(ctx, x, y, angle, time, thrusting) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (thrusting) {
    const flame = 10 + 5 * Math.sin(time * 26);
    const flameGrad = ctx.createLinearGradient(-9, 0, -9 - flame, 0);
    flameGrad.addColorStop(0, 'hsla(200, 100%, 85%, 0.95)');
    flameGrad.addColorStop(0.5, 'hsla(215, 100%, 62%, 0.6)');
    flameGrad.addColorStop(1, 'hsla(230, 100%, 55%, 0)');
    ctx.fillStyle = flameGrad;
    ctx.beginPath();
    ctx.moveTo(-8, -3.2);
    ctx.lineTo(-9 - flame, 0);
    ctx.lineTo(-8, 3.2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#dfe9f5';
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(2, -5.5);
  ctx.lineTo(-7, -8.5);
  ctx.lineTo(-5, -2.5);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-5, 2.5);
  ctx.lineTo(-7, 8.5);
  ctx.lineTo(2, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8fb6d9';
  ctx.beginPath();
  ctx.moveTo(13, 0);
  ctx.lineTo(2, -5.5);
  ctx.lineTo(-2, 0);
  ctx.lineTo(2, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd873';
  ctx.beginPath();
  ctx.arc(5.5, 0, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 180, 240, 0.8)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-7, -8.5);
  ctx.lineTo(-11, -12);
  ctx.moveTo(-7, 8.5);
  ctx.lineTo(-11, 12);
  ctx.stroke();
  ctx.restore();
}

/** A small particle system for engine trails, scan rings and bursts. */
export class ParticleField {
  constructor() {
    this.particles = [];
  }

  /** Spawn one fading particle. */
  spawn(x, y, vx, vy, life, hue, size) {
    this.particles.push({ x, y, vx, vy, life, maxLife: life, hue, size });
    if (this.particles.length > 420) this.particles.splice(0, this.particles.length - 420);
  }

  /** Engine exhaust behind the ship. */
  spawnTrail(x, y, angle) {
    const back = angle + Math.PI;
    this.spawn(
      x + Math.cos(back) * 10,
      y + Math.sin(back) * 10,
      Math.cos(back) * 26 + (Math.sin(x * 12.9) * 6),
      Math.sin(back) * 26 + (Math.cos(y * 7.7) * 6),
      0.55, 205, 2.2,
    );
  }

  /** A celebratory burst at a discovery. */
  spawnBurst(x, y, hue) {
    for (let i = 0; i < 26; i += 1) {
      const angle = (i / 26) * Math.PI * 2;
      const speed = 26 + (i % 5) * 11;
      this.spawn(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, 0.8, hue, 2.4);
    }
  }

  /** Advance and draw all particles. */
  updateAndDraw(ctx, dt) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = `hsla(${p.hue}, 95%, 72%, ${alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha + 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Draw the star map: lanes, systems, station marks, shard hints, ship. */
export function drawStarMap(ctx, state, time, hoverIndex, shipPos) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(MAP_RECT.x, MAP_RECT.y, MAP_RECT.width, MAP_RECT.height);
  ctx.clip();
  const { systems, lanes } = state.map;
  const current = systems[state.systemIndex];
  // Warp lanes.
  for (const lane of lanes) {
    const a = sectorToScreen(systems[lane.a].x, systems[lane.a].y);
    const b = sectorToScreen(systems[lane.b].x, systems[lane.b].y);
    const touchesCurrent = lane.a === state.systemIndex || lane.b === state.systemIndex;
    const otherIndex = lane.a === state.systemIndex ? lane.b : lane.a;
    const affordable = touchesCurrent && state.fuel >= warpFuelCost(current, systems[otherIndex]);
    ctx.strokeStyle = touchesCurrent
      ? (affordable ? 'hsla(190, 90%, 65%, 0.55)' : 'hsla(0, 70%, 60%, 0.4)')
      : 'hsla(220, 40%, 60%, 0.16)';
    ctx.lineWidth = touchesCurrent ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (touchesCurrent) {
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      ctx.fillStyle = affordable ? 'hsla(190, 90%, 80%, 0.9)' : 'hsla(0, 75%, 72%, 0.9)';
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${warpFuelCost(current, systems[otherIndex])}⛽`, midX, midY - 4);
    }
  }
  // Systems.
  systems.forEach((system, index) => {
    const pos = sectorToScreen(system.x, system.y);
    const selected = index === state.selectedSystem;
    const hovered = index === hoverIndex;
    if (selected || hovered) {
      ctx.strokeStyle = selected ? 'hsla(45, 100%, 68%, 0.95)' : 'hsla(200, 80%, 75%, 0.6)';
      ctx.lineWidth = selected ? 2 : 1.2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, system.starRadius + 11 + Math.sin(time * 3) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawStar(ctx, pos.x, pos.y, system.starRadius, system.starHue, time + index);
    // Planet pips under the star.
    system.planets.forEach((planet, pi) => {
      const px = pos.x + (pi - (system.planets.length - 1) / 2) * 9;
      const py = pos.y + system.starRadius + 9;
      ctx.fillStyle = planet.landed
        ? 'hsla(140, 60%, 60%, 0.95)'
        : planet.scanned
          ? `hsl(${planet.hue}, ${planet.saturation}%, ${planet.lightness + 12}%)`
          : 'hsla(220, 25%, 62%, 0.55)';
      ctx.beginPath();
      ctx.arc(px, py, 2.6, 0, Math.PI * 2);
      ctx.fill();
    });
    if (system.hasStation) {
      ctx.fillStyle = 'hsla(160, 80%, 65%, 0.95)';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚓', pos.x + system.starRadius + 8, pos.y - system.starRadius - 2);
    }
    if (system.beaconHint && state.upgrades.scanner >= 2 && !system.planets.some((p) => p.landed && p.beaconShard)) {
      ctx.fillStyle = 'hsla(45, 100%, 68%, 0.95)';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('◆', pos.x - system.starRadius - 9, pos.y - system.starRadius - 2);
    }
    ctx.fillStyle = system.charted ? 'rgba(232, 240, 255, 0.95)' : 'rgba(160, 175, 205, 0.75)';
    ctx.font = `${selected ? '700' : '600'} 11.5px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(system.charted ? system.name : 'Uncharted', pos.x, pos.y + system.starRadius + 24);
  });
  // Ship.
  const shipAngle = -0.5 + Math.sin(time * 0.7) * 0.14;
  drawShip(ctx, shipPos.x, shipPos.y, shipAngle, time, true);
  ctx.restore();
  ctx.strokeStyle = 'rgba(110, 150, 220, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(MAP_RECT.x + 0.5, MAP_RECT.y + 0.5, MAP_RECT.width - 1, MAP_RECT.height - 1);
}

/** Planet screen position inside the system view at a given time. */
export function planetScreenPosition(system, planetIndex, time) {
  const planet = system.planets[planetIndex];
  const centerX = MAP_RECT.x + MAP_RECT.width / 2;
  const centerY = MAP_RECT.y + MAP_RECT.height / 2;
  const angle = planet.orbitPhase + time * planet.orbitSpeed;
  return {
    x: centerX + Math.cos(angle) * planet.orbitRadius * 1.55,
    y: centerY + Math.sin(angle) * planet.orbitRadius * 0.82,
    centerX,
    centerY,
  };
}

/** Draw the in-system view: central star, orbit rings, planets, ship. */
export function drawSystemView(ctx, state, time, hoverPlanet, shipPos, scanPulse) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(MAP_RECT.x, MAP_RECT.y, MAP_RECT.width, MAP_RECT.height);
  ctx.clip();
  const system = state.map.systems[state.systemIndex];
  const centerX = MAP_RECT.x + MAP_RECT.width / 2;
  const centerY = MAP_RECT.y + MAP_RECT.height / 2;
  drawStar(ctx, centerX, centerY, system.starRadius * 2.6, system.starHue, time);
  ctx.fillStyle = 'rgba(232, 240, 255, 0.95)';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(system.name, centerX, MAP_RECT.y + 30);
  if (system.hasStation) {
    const stationAngle = time * 0.12;
    const sx = centerX + Math.cos(stationAngle) * 62;
    const sy = centerY + Math.sin(stationAngle) * 40;
    ctx.fillStyle = 'hsla(160, 80%, 65%, 0.95)';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText('⚓', sx, sy);
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillText(system.stationName, sx, sy + 15);
  }
  system.planets.forEach((planet, index) => {
    ctx.strokeStyle = 'hsla(220, 45%, 65%, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, planet.orbitRadius * 1.55, planet.orbitRadius * 0.82, 0, 0, Math.PI * 2);
    ctx.stroke();
    const pos = planetScreenPosition(system, index, time);
    if (index === state.selectedPlanet || index === hoverPlanet) {
      ctx.strokeStyle = index === state.selectedPlanet ? 'hsla(45, 100%, 68%, 0.95)' : 'hsla(200, 80%, 75%, 0.6)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, planet.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawPlanetBody(ctx, planet, pos.x, pos.y, planet.radius, time);
    ctx.fillStyle = 'rgba(232, 240, 255, 0.92)';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(planet.name, pos.x, pos.y + planet.radius + 15);
    ctx.fillStyle = planet.landed ? 'hsla(140, 65%, 65%, 0.95)' : planet.scanned ? 'hsla(190, 85%, 72%, 0.9)' : 'rgba(160, 175, 205, 0.8)';
    ctx.font = '600 9.5px system-ui, sans-serif';
    ctx.fillText(planet.landed ? 'EXPLORED' : planet.scanned ? planet.typeLabel.toUpperCase() : 'UNSCANNED', pos.x, pos.y + planet.radius + 27);
    if (scanPulse && scanPulse.planetIndex === index) {
      const r = planet.radius + scanPulse.t * 90;
      ctx.strokeStyle = `hsla(190, 95%, 70%, ${Math.max(0, 0.85 - scanPulse.t)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  drawShip(ctx, shipPos.x, shipPos.y, -0.4 + Math.sin(time * 0.8) * 0.12, time, true);
  ctx.restore();
  ctx.strokeStyle = 'rgba(110, 150, 220, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(MAP_RECT.x + 0.5, MAP_RECT.y + 0.5, MAP_RECT.width - 1, MAP_RECT.height - 1);
}
