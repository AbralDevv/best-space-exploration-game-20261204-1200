// Drawing only: the world's state in, pixels out. The 1280x720 playfield is scaled to fit the
// window and centred. Every panel, number and label is laid out here in logical pixels, with
// nothing smaller than 18px, so the chart, the resources, the discovery log, the mission
// checklist, the dilemma cards and the victory totals all read at contact-sheet size.
//
// R2 pass (visual only, no rule touched): the hull is now a large readable survey skiff, each
// contact is drawn as a PLACE (ice world, wreck, monolith, gas giant, depot, beacon) rather than a
// dot, the void is lit by a fixed four-blob nebula, and the dilemma card moved to the chart's top
// corner and became a stacked two-row pick so it no longer sits over the ship.
import { AU_PX, DILEMMA_CARD, FIELD, FONT, MAP, MISSION_GOALS, PALETTE, SHIP, SITES } from './config.js';
import {
  beaconOpen,
  chartedCount,
  formatEta,
  nextTarget,
  scanReach,
  PHASE_BRIEFING,
  PHASE_END,
} from './world.js';

const R_PANEL_X = 776;
const R_PANEL_W = 488;
const LOG_LINES = 5;
/** The discovery log: clock column, then the wrapped text column, inside the panel's own border. */
const LOG_TEXT_X = 112;
const LOG_ROW_H = 26;
const LOG_MAX_ROWS = 5;
const LOG_TEXT_W = R_PANEL_W - 18 - LOG_TEXT_X;

/**
 * The victory card: a short band that spans the chart's width only. Its right edge stops 20px short of
 * the resource column (x=776), so no checklist row, log line or meter is ever covered, and its height
 * leaves the chart, the hull and the sites above and below it visible.
 */
const VICTORY = { x: MAP.x, w: R_PANEL_X - 20 - MAP.x, h: 206 };
const VICTORY_SCRIM = 'rgba(3,6,12,0.25)';

/**
 * The four fixed nebula blooms that light the belt. Hardcoded on purpose: the chart is a place with a
 * sky, and a seeded sky would move under the player between sessions. Teal, deep blue, amber and a
 * dusty rose; deliberately no purple, which would be the generic space gradient this game avoids.
 */
const NEBULA = [
  { x: 180, y: 130, r: 190, color: '51,227,200', alpha: 0.16 },
  { x: 620, y: 420, r: 210, color: '63,110,190', alpha: 0.16 },
  { x: 660, y: 90, r: 140, color: '255,180,84', alpha: 0.12 },
  { x: 90, y: 430, r: 150, color: '190,120,140', alpha: 0.12 },
];

/** The visual radius of each kind of place, used for the label offset and the status ring. */
const PLACE_RADIUS = {
  'ICE WORLD': 30,
  DERELICT: 26,
  MONOLITH: 24,
  'GAS GIANT': 44,
  'FUEL DEPOT': 24,
  BEACON: 22,
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A bar with a label and a big number: the resource panels and the hull gauge read from this. */
function meter(ctx, x, y, w, label, value, max, color, unit) {
  ctx.fillStyle = PALETTE.dim;
  ctx.font = `18px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(label, x, y);
  ctx.fillStyle = color;
  ctx.font = `bold 30px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(value)}${unit}`, x + w, y + 2);
  const barY = y + 10;
  ctx.fillStyle = '#152234';
  roundRect(ctx, x, barY, w, 10, 5);
  ctx.fill();
  const fill = Math.max(0, Math.min(1, value / max));
  if (fill > 0) {
    ctx.fillStyle = color;
    roundRect(ctx, x, barY, Math.max(6, w * fill), 10, 5);
    ctx.fill();
  }
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const w = Math.round(window.innerWidth * ratio);
    const h = Math.round(window.innerHeight * ratio);
    canvas.width = w;
    canvas.height = h;
    view.scale = Math.min(w / FIELD.width, h / FIELD.height);
    view.x = (w - FIELD.width * view.scale) / 2;
    view.y = (h - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align = 'left', bold = false) {
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function panel(x, y, w, h, fill = PALETTE.panel, edge = PALETTE.panelEdge) {
    ctx.fillStyle = fill;
    roundRect(ctx, x, y, w, h, 6);
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, h, 6);
    ctx.stroke();
  }

  /** Cut one line short with an ellipsis: even a single long word never crosses the panel edge. */
  function ellipsize(value, maxWidth) {
    let out = String(value);
    ctx.font = `18px ${FONT}`;
    while (out.length > 1 && ctx.measureText(`${out}...`).width > maxWidth) out = out.slice(0, -1);
    return `${out}...`;
  }

  /** Break a log line into as many rows as the panel's inner width needs, none over it. */
  function wrapLine(value, maxWidth) {
    ctx.font = `18px ${FONT}`;
    const words = String(value).split(' ');
    const rows = [];
    let current = '';
    for (const word of words) {
      const candidate = current === '' ? word : `${current} ${word}`;
      if (current === '' || ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        rows.push(current);
        current = word;
      }
    }
    if (current !== '') rows.push(current);
    return rows.map((row) => (ctx.measureText(row).width <= maxWidth ? row : ellipsize(row, maxWidth)));
  }

  // --- the chart's sky -------------------------------------------------------------------------

  /** Paint the four fixed nebula blooms as soft radial washes under the stars. No purple, ever. */
  function drawNebula() {
    for (const bloom of NEBULA) {
      const glow = ctx.createRadialGradient(bloom.x, bloom.y, 0, bloom.x, bloom.y, bloom.r);
      glow.addColorStop(0, `rgba(${bloom.color},${bloom.alpha})`);
      glow.addColorStop(0.55, `rgba(${bloom.color},${bloom.alpha * 0.45})`);
      glow.addColorStop(1, `rgba(${bloom.color},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(bloom.x, bloom.y, bloom.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- one drawing per kind of place -----------------------------------------------------------

  /** KETHRA-3: a pale ice disc with surface bands, a polar cap and a thin atmosphere ring. */
  function drawIceWorld(x, y) {
    const r = 30;
    const body = ctx.createRadialGradient(x - 8, y - 10, 4, x, y, r);
    body.addColorStop(0, '#d7ecf7');
    body.addColorStop(0.65, '#a8cfe6');
    body.addColorStop(1, '#7fb8d9');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // Two darker surface bands, clipped to the disc so the edge stays round.
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(120,170,200,0.55)';
    ctx.beginPath();
    ctx.ellipse(x, y + 4, r * 0.95, 4, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x, y + 15, r * 0.85, 3, 0.12, 0, Math.PI * 2);
    ctx.fill();
    // The polar cap.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.68, r * 0.42, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Atmosphere.
    ctx.strokeStyle = 'rgba(159,212,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** VELLUM: three hull plates at fixed angles, four debris points and one blinking amber lamp. */
  function drawDerelict(x, y, elapsed) {
    const plates = [
      { dx: -10, dy: -8, w: 30, h: 12, turn: -0.5 },
      { dx: 8, dy: 4, w: 26, h: 10, turn: 0.35 },
      { dx: -4, dy: 12, w: 20, h: 9, turn: -0.12 },
    ];
    for (const plate of plates) {
      ctx.save();
      ctx.translate(x + plate.dx, y + plate.dy);
      ctx.rotate(plate.turn);
      ctx.fillStyle = '#2a3648';
      ctx.strokeStyle = '#4a5a70';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-plate.w / 2, -plate.h / 2, plate.w, plate.h);
      ctx.strokeRect(-plate.w / 2, -plate.h / 2, plate.w, plate.h);
      ctx.restore();
    }
    // Debris, in a fixed cross pattern.
    ctx.fillStyle = '#8fa6bd';
    for (const mote of [[-24, -12], [22, -14], [24, 16], [-20, 18]]) {
      ctx.fillRect(x + mote[0], y + mote[1], 3, 3);
    }
    // The one light left on: a slow amber blink.
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(elapsed * 3);
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(x + 6, y - 12, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** ORUN: an upright slab with a teal edge and a faint vertical shaft of light above it. */
  function drawMonolith(x, y) {
    const shaft = ctx.createLinearGradient(x, y - 60, x, y);
    shaft.addColorStop(0, 'rgba(51,227,200,0)');
    shaft.addColorStop(1, 'rgba(51,227,200,0.25)');
    ctx.fillStyle = shaft;
    ctx.fillRect(x - 5, y - 60, 10, 60);
    ctx.fillStyle = '#141c2b';
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.fillRect(x - 6, y - 20, 12, 40);
    ctx.strokeRect(x - 6, y - 20, 12, 40);
  }

  /** THAL FRONT: the hero gas giant, bands + storm swirl + thin ring on the lower right. */
  function drawGasGiant(x, y) {
    const r = 44;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();
    const bands = ['#e8d9b0', '#d9a96a', '#d98a4a', '#7fc4c9', '#e8d9b0'];
    const bandH = (r * 2) / bands.length;
    bands.forEach((color, index) => {
      ctx.fillStyle = color;
      ctx.fillRect(x - r, y - r + index * bandH, r * 2, bandH + 1);
    });
    // A storm spiral in the lower right, drawn as a narrowing arc.
    ctx.strokeStyle = 'rgba(255,107,107,0.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let step = 0; step <= 40; step += 1) {
      const t = step / 40;
      const angle = t * Math.PI * 2.4;
      const radius = 4 + t * 16;
      const px = x + 14 + Math.cos(angle) * radius;
      const py = y + 14 + Math.sin(angle) * radius * 0.55;
      if (step === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
    // The thin ring, crossing in front of the lower half of the disc.
    ctx.save();
    ctx.strokeStyle = 'rgba(232,217,176,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y + 6, r + 16, 12, -0.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** ASHEN DEPOT: a hexagonal hub with three docking arms and two status lights. */
  function drawDepot(x, y) {
    const r = 22;
    ctx.fillStyle = '#1a2a3a';
    ctx.strokeStyle = PALETTE.blue;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let corner = 0; corner < 6; corner += 1) {
      const angle = (corner / 6) * Math.PI * 2 - Math.PI / 2;
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (corner === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Three docking arms with their little tenders.
    const arms = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6];
    ctx.strokeStyle = PALETTE.blue;
    ctx.lineWidth = 2;
    for (const angle of arms) {
      const ax = x + Math.cos(angle) * r;
      const ay = y + Math.sin(angle) * r;
      const bx = x + Math.cos(angle) * (r + 12);
      const by = y + Math.sin(angle) * (r + 12);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.fillStyle = '#1a2a3a';
      ctx.fillRect(bx - 3, by - 3, 6, 6);
    }
    ctx.fillStyle = PALETTE.green;
    ctx.fillRect(x - 8, y - 2, 4, 4);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillRect(x + 4, y - 2, 4, 4);
  }

  /** KETHRA BEACON: a narrow tower with a pulsing amber shaft and a halo. */
  function drawBeacon(x, y, elapsed) {
    const pulse = 0.4 + 0.3 * Math.sin(elapsed * 4);
    ctx.globalAlpha = pulse;
    const shaft = ctx.createLinearGradient(x, y - 80, x, y);
    shaft.addColorStop(0, 'rgba(255,180,84,0)');
    shaft.addColorStop(1, 'rgba(255,180,84,0.9)');
    ctx.fillStyle = shaft;
    ctx.fillRect(x - 4, y - 80, 8, 80);
    ctx.globalAlpha = 1;
    // Halo around the lamp.
    const halo = ctx.createRadialGradient(x, y - 14, 0, x, y - 14, 18);
    halo.addColorStop(0, 'rgba(255,180,84,0.35)');
    halo.addColorStop(1, 'rgba(255,180,84,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y - 14, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#141c2b';
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 2;
    ctx.fillRect(x - 5, y - 20, 10, 34);
    ctx.strokeRect(x - 5, y - 20, 10, 34);
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(x, y - 14, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Dispatch one contact to its place drawing. Pure: state + elapsed, never a clock or a die. */
  function drawPlace(site, elapsed) {
    switch (site.kind) {
      case 'ICE WORLD':
        drawIceWorld(site.x, site.y);
        break;
      case 'DERELICT':
        drawDerelict(site.x, site.y, elapsed);
        break;
      case 'MONOLITH':
        drawMonolith(site.x, site.y);
        break;
      case 'GAS GIANT':
        drawGasGiant(site.x, site.y);
        break;
      case 'FUEL DEPOT':
        drawDepot(site.x, site.y);
        break;
      default:
        drawBeacon(site.x, site.y, elapsed);
        break;
    }
  }

  /** The survey skiff: a large dart with two engine nozzles burning behind it. */
  function drawShip(state) {
    const ship = state.ship;
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);
    // Engine plumes: a gradient tail that breathes with the simulation clock, never the wall clock.
    const flame = 28 + Math.sin(state.elapsed * 22) * 6;
    for (const side of [-7, 7]) {
      const plume = ctx.createLinearGradient(-18, side, -18 - flame, side);
      plume.addColorStop(0, 'rgba(255,196,110,0.95)');
      plume.addColorStop(0.5, 'rgba(255,150,70,0.55)');
      plume.addColorStop(1, 'rgba(255,120,50,0)');
      ctx.fillStyle = plume;
      ctx.beginPath();
      ctx.moveTo(-18, side - 4);
      ctx.lineTo(-18 - flame, side);
      ctx.lineTo(-18, side + 4);
      ctx.closePath();
      ctx.fill();
      // Nozzle glow.
      const glow = ctx.createRadialGradient(-18, side, 0, -18, side, 8);
      glow.addColorStop(0, 'rgba(255,210,140,0.9)');
      glow.addColorStop(1, 'rgba(255,150,70,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(-18, side, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    // The dart: nose at +34, wings swept back to (-20, +/-16), tail notch at (-14,0).
    ctx.fillStyle = '#e9f2fa';
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(34, 0);
    ctx.lineTo(-4, -8);
    ctx.lineTo(-20, -16);
    ctx.lineTo(-14, 0);
    ctx.lineTo(-20, 16);
    ctx.lineTo(-4, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Cockpit.
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(12, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // The selection ring: a thin accent circle around the whole visual ship.
    ctx.strokeStyle = 'rgba(51,227,200,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 40, 0, Math.PI * 2);
    ctx.stroke();
  }

  // --- the chart -------------------------------------------------------------------------------

  function drawChart(state, starField, dust) {
    panel(MAP.x, MAP.y, MAP.w, MAP.h, PALETTE.space);
    ctx.save();
    roundRect(ctx, MAP.x, MAP.y, MAP.w, MAP.h, 6);
    ctx.clip();

    // The far gradient of open space, then the fixed nebula, then the seeded stars and dust.
    const grad = ctx.createLinearGradient(MAP.x, MAP.y, MAP.x + MAP.w, MAP.y + MAP.h);
    grad.addColorStop(0, PALETTE.spaceFar);
    grad.addColorStop(1, PALETTE.space);
    ctx.fillStyle = grad;
    ctx.fillRect(MAP.x, MAP.y, MAP.w, MAP.h);

    drawNebula();

    for (const star of starField) {
      ctx.globalAlpha = star.bright;
      ctx.fillStyle = star.warm ? PALETTE.amber : PALETTE.star;
      // The brightest stars are drawn a pixel or two wider: depth without another pass.
      const size = star.bright > 0.8 ? 3 : star.size;
      ctx.fillRect(MAP.x + star.x, MAP.y + star.y, size, size);
    }
    ctx.globalAlpha = 1;
    for (const mote of dust) {
      ctx.globalAlpha = mote.bright;
      ctx.fillStyle = PALETTE.muted;
      ctx.fillRect(MAP.x + mote.x, MAP.y + mote.y, mote.size, mote.size);
    }
    ctx.globalAlpha = 1;

    // Range rings in AU from the origin buoy.
    ctx.strokeStyle = 'rgba(51,227,200,0.10)';
    ctx.lineWidth = 1;
    for (let ring = 1; ring <= 4; ring += 1) {
      ctx.beginPath();
      ctx.arc(112, 468, ring * 110, 0, Math.PI * 2);
      ctx.stroke();
    }

    // The scan sweep: an expanding ring from the hull, and the answer it prints.
    if (state.scan.active || state.scan.answer) {
      const reach = state.scan.active ? state.scan.ring : scanReach(state);
      ctx.strokeStyle = state.scan.active ? PALETTE.accent : 'rgba(51,227,200,0.35)';
      ctx.lineWidth = state.scan.active ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(state.scan.x, state.scan.y, reach, 0, Math.PI * 2);
      ctx.stroke();
    }

    // The beacon route: a dashed line to the next contact, so the destination reads at a glance.
    const next = nextTarget(state);
    if (next) {
      ctx.strokeStyle = 'rgba(92,184,255,0.5)';
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 9]);
      ctx.beginPath();
      ctx.moveTo(state.ship.x, state.ship.y);
      ctx.lineTo(next.site.x, next.site.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Belt rocks, a little lighter than they were so they read as stone in the lit void.
    for (const rock of state.rocks) {
      ctx.save();
      ctx.translate(rock.x, rock.y);
      ctx.rotate(rock.turn);
      ctx.fillStyle = '#2c3d55';
      ctx.strokeStyle = '#4a6484';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let corner = 0; corner < 7; corner += 1) {
        const angle = (corner / 7) * Math.PI * 2;
        const radius = rock.radius * (0.72 + ((corner * 37) % 11) / 30);
        const px = Math.cos(angle) * radius;
        const py = Math.sin(angle) * radius;
        if (corner === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // The six contacts as places: a drawing per kind, a status ring, then the name beside it.
    for (const site of state.sites) {
      const locked = site.beacon && !beaconOpen(state);
      const done = site.surveyed;
      const color = locked ? PALETTE.dim : done ? PALETTE.green : PALETTE.site;
      const radius = PLACE_RADIUS[site.kind] ?? 24;
      drawPlace(site, state.elapsed);
      // The status ring: green once charted, dim while sealed, pale blue while open.
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(site.x, site.y, radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      if (done) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(site.x + radius + 2, site.y - radius - 2, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      // The name, offset clear of the place's own drawing rather than of a dot.
      const label = site.name;
      ctx.font = `bold 18px ${FONT}`;
      const width = ctx.measureText(label).width;
      const gap = radius + 14;
      const right = site.x + width + gap < MAP.x + MAP.w;
      const lx = right ? site.x + gap : site.x - gap - width;
      const ly = site.y + 6;
      ctx.fillStyle = 'rgba(5,7,14,0.72)';
      ctx.fillRect(lx - 4, ly - 16, width + 8, 22);
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(label, lx, ly);
    }

    // The origin buoy.
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(112, 468, 6, 0, Math.PI * 2);
    ctx.stroke();
    text('ORIGIN', 100, 496, 18, PALETTE.amber, 'center');

    // The hull last, on top of every place: the ship is the one thing that must never be missed.
    drawShip(state);

    ctx.restore();

    // The next-site readout: the destination and how long the hull needs to reach it.
    const route = nextTarget(state);
    ctx.fillStyle = 'rgba(5,7,14,0.82)';
    roundRect(ctx, MAP.x + 10, MAP.y + MAP.h - 44, 430, 34, 5);
    ctx.fill();
    if (route) {
      text(
        `NEXT SITE ${route.au.toFixed(1)} AU - ${formatEta(route.eta)}  ${route.site.name}`,
        MAP.x + 20,
        MAP.y + MAP.h - 20,
        20,
        PALETTE.accent,
        'left',
        true,
      );
    } else {
      text('ALL CONTACTS CHARTED - BEACON ANSWERED', MAP.x + 20, MAP.y + MAP.h - 20, 20, PALETTE.green, 'left', true);
    }
  }

  /** Title on its own line, the mission line under it: the two can never collide. */
  function drawTopBar(state) {
    text('VOIDLIGHT SURVEY', 20, 30, 26, PALETTE.text, 'left', true);
    text('CHART THE SHATTERED BELT - FIND THE BEACON OF KETHRA', 20, 52, 18, PALETTE.muted, 'left');
    // Mission clock from the simulation, never the wall clock.
    const total = Math.floor(state.elapsed);
    const pad = (n) => (n < 10 ? `0${n}` : String(n));
    const clock = `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
    text('SURVEY TIME', 1000, 24, 18, PALETTE.muted, 'right');
    text(clock, 1000, 50, 24, PALETTE.text, 'right', true);
    text('SCORE', 1258, 24, 18, PALETTE.muted, 'right');
    text(String(state.score), 1258, 52, 30, PALETTE.amber, 'right', true);
  }

  function drawResources(state) {
    panel(R_PANEL_X, 60, R_PANEL_W, 128);
    const half = R_PANEL_W / 2 - 24;
    meter(ctx, R_PANEL_X + 18, 84, half, 'FUEL', state.fuel, 100, state.fuel < 25 ? PALETTE.red : PALETTE.amber, '%');
    meter(ctx, R_PANEL_X + R_PANEL_W / 2 + 6, 84, half, 'HULL', state.hull, 100, state.hull < 35 ? PALETTE.red : PALETTE.green, '%');
    meter(ctx, R_PANEL_X + 18, 150, half, 'ORE', state.ore, 300, PALETTE.blue, '');
    meter(ctx, R_PANEL_X + R_PANEL_W / 2 + 6, 150, half, 'DATA', state.data, 200, PALETTE.accent, '');
  }

  function drawChecklist(state) {
    const x = R_PANEL_X;
    const y = 198;
    const w = R_PANEL_W;
    const h = 188;
    panel(x, y, w, h);
    const charted = chartedCount(state);
    text('MISSION CHECKLIST', x + 18, y + 28, 20, PALETTE.muted, 'left', true);
    text(`${charted}/${MISSION_GOALS.length}`, x + w - 18, y + 30, 24, charted === MISSION_GOALS.length ? PALETTE.green : PALETTE.amber, 'right', true);
    MISSION_GOALS.forEach((goal, index) => {
      const site = state.sites.find((entry) => entry.id === goal.siteId);
      const done = Boolean(site && site.surveyed);
      const rowY = y + 56 + index * 26;
      text(done ? '[X]' : '[ ]', x + 18, rowY, 19, done ? PALETTE.green : PALETTE.dim, 'left', true);
      text(goal.label, x + 58, rowY, 19, done ? PALETTE.text : PALETTE.muted, 'left');
    });
    const open = beaconOpen(state);
    text(open ? 'BEACON SIGNAL: OPEN' : 'BEACON SIGNAL: SEALED', x + 18, y + h - 12, 18, open ? PALETTE.green : PALETTE.dim, 'left', true);
  }

  /**
   * The discovery log: every row is wrapped (or ellipsized) to the panel's inner width, so no line
   * can run past the border. The newest entries fill the panel's rows from the top; a block that
   * would spill over the foot is left out rather than clipped.
   */
  function drawLog(state) {
    const x = R_PANEL_X;
    const y = 396;
    const w = R_PANEL_W;
    const h = 200;
    panel(x, y, w, h);
    text('DISCOVERY LOG', x + 18, y + 28, 20, PALETTE.muted, 'left', true);
    const blocks = state.log.slice(-LOG_LINES).map((line) => ({
      clock: line.clock,
      rows: wrapLine(line.text, LOG_TEXT_W),
    }));
    const kept = [];
    let rowCount = 0;
    for (let index = blocks.length - 1; index >= 0; index -= 1) {
      const rows = blocks[index].rows.length;
      if (rowCount + rows > LOG_MAX_ROWS) break;
      kept.unshift(blocks[index]);
      rowCount += rows;
    }
    if (kept.length === 0 && blocks.length > 0) {
      const last = blocks[blocks.length - 1];
      kept.push({ clock: last.clock, rows: last.rows.slice(0, LOG_MAX_ROWS) });
      rowCount = kept[0].rows.length;
    }
    let row = 0;
    for (const block of kept) {
      block.rows.forEach((lineText, index) => {
        const rowY = y + 58 + row * LOG_ROW_H;
        if (index === 0) text(block.clock, x + 18, rowY, 18, PALETTE.accent, 'left');
        text(lineText, x + LOG_TEXT_X, rowY, 18, PALETTE.text, 'left');
        row += 1;
      });
    }
  }

  function drawMinimap(state) {
    const x = R_PANEL_X;
    const y = 606;
    const w = R_PANEL_W;
    const h = 98;
    panel(x, y, w, h);
    text('BELT MINIMAP', x + 14, y + 22, 18, PALETTE.muted, 'left', true);
    const mx = x + 14;
    const my = y + 32;
    const mw = w - 28;
    const mh = h - 42;
    const sx = mw / MAP.w;
    const sy = mh / MAP.h;
    // One scale mark, drawn at the minimap's own x scale: 1 AU of the chart, in miniature, so the
    // dots carry a distance instead of being an unlabelled scatter.
    const auBar = AU_PX * sx;
    ctx.font = `bold 18px ${FONT}`;
    const auLabelW = ctx.measureText('1 AU').width;
    text('1 AU', x + w - 14, y + 22, 18, PALETTE.muted, 'right', true);
    const barRight = x + w - 14 - auLabelW - 10;
    const barLeft = barRight - auBar;
    ctx.strokeStyle = PALETTE.muted;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(barLeft, y + 22);
    ctx.lineTo(barRight, y + 22);
    ctx.moveTo(barLeft, y + 16);
    ctx.lineTo(barLeft, y + 22);
    ctx.moveTo(barRight, y + 16);
    ctx.lineTo(barRight, y + 22);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(mx, my, mw, mh);
    for (const site of state.sites) {
      const px = mx + (site.x - MAP.x) * sx;
      const py = my + (site.y - MAP.y) * sy;
      const locked = site.beacon && !beaconOpen(state);
      ctx.fillStyle = locked ? PALETTE.dim : site.surveyed ? PALETTE.green : PALETTE.site;
      ctx.beginPath();
      ctx.arc(px, py, site.beacon ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const px = mx + (state.ship.x - MAP.x) * sx;
    const py = my + (state.ship.y - MAP.y) * sy;
    // The player's own mark: a bright triangle turned with the hull, labelled, so one dot reads as
    // the ship and the rest as contacts.
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(state.ship.angle);
    ctx.fillStyle = PALETTE.accent;
    ctx.strokeStyle = '#04070d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-5, -5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    ctx.font = `bold 18px ${FONT}`;
    const youW = ctx.measureText('YOU').width;
    const youX = px + 10 + youW > mx + mw ? px - 10 - youW : px + 10;
    const youY = Math.min(my + mh - 2, Math.max(my + 17, py + 6));
    ctx.fillStyle = 'rgba(4,7,13,0.82)';
    ctx.fillRect(youX - 2, youY - 17, youW + 4, 21);
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('YOU', youX, youY);
  }

  /**
   * The dilemma card, up in the chart's top-left corner and small enough to leave the ship and the
   * contacts in view. Geometry comes from DILEMMA_CARD in config.js, the same constant main.js uses
   * for its pointer hit test, so a click always lands on the row that is drawn.
   */
  function drawDilemma(state) {
    const card = state.activeDilemma;
    if (!card) return;
    const { x, y, w, h } = DILEMMA_CARD;
    const pad = 20;
    // A soft shadow instead of a full-field scrim: the survey stays visible behind the card.
    ctx.fillStyle = 'rgba(3,6,12,0.55)';
    roundRect(ctx, x - 6, y - 6, w + 12, h + 12, 10);
    ctx.fill();
    panel(x, y, w, h, '#0d1b2c', PALETTE.amber);
    text(card.title, x + pad, y + 36, 24, PALETTE.amber, 'left', true);
    text(card.prompt, x + pad, y + 64, 20, PALETTE.text, 'left');
    // Two stacked full-width rows, same geometry as main.js optionAt().
    card.options.forEach((option, index) => {
      const ox = x + pad;
      const oy = y + 88 + index * 60;
      const ow = w - pad * 2;
      const oh = 52;
      panel(ox, oy, ow, oh, '#12243a', option.tag === 'RISK' ? PALETTE.red : PALETTE.green);
      text(`[${option.key}] ${option.label}`, ox + 14, oy + 22, 20, PALETTE.text, 'left', true);
      text(`${option.effect} \u00b7 ${option.tag}`, ox + 14, oy + 44, 18, option.tag === 'RISK' ? PALETTE.red : PALETTE.green, 'left');
    });
  }

  /**
   * The banner a discovery or decision lands: large, one second, unmissable. It sits wholly inside
   * the chart, clear of the resource column, and the victory screen never draws it: the victory card
   * carries its own headline and totals, so a second toast would only cover the meters.
   */
  function drawBanner(state) {
    if (state.phase === PHASE_END) return;
    if (!state.banner.headline) return;
    const w = 700;
    const h = 92;
    const x = MAP.x + (MAP.w - w) / 2;
    const y = 92;
    panel(x, y, w, h, 'rgba(9,20,33,0.95)', PALETTE.accent);
    text(state.banner.headline, x + w / 2, y + 40, 26, PALETTE.accent, 'center', true);
    text(state.banner.detail, x + w / 2, y + 72, 22, PALETTE.text, 'center');
  }

  function drawScanAnswer(state) {
    if (state.scan.active) {
      text('SCANNING...', MAP.x + MAP.w / 2, MAP.y + 30, 22, PALETTE.accent, 'center', true);
    } else if (state.scan.answer && !state.activeDilemma) {
      // With the dilemma card up, the card IS the answer: printing the scan line would only collide
      // with it now that the card has moved to the top of the chart.
      text(`SCAN: ${state.scan.answer}`, MAP.x + MAP.w / 2, MAP.y + 30, 20, PALETTE.amber, 'center', true);
    }
  }

  /** The briefing strip: the one line of orders the survey opens with, over the chart's foot. */
  function drawBriefing(state) {
    if (state.phase !== PHASE_BRIEFING) return;
    const w = 744;
    const x = MAP.x;
    const y = MAP.y + MAP.h + 10;
    panel(x, y, w, 132, '#0d1b2c', PALETTE.accent);
    text('SURVEY BRIEFING', x + 20, y + 32, 22, PALETTE.accent, 'left', true);
    text('CHART FIVE CONTACTS, THEN SWEEP THE BEACON OF KETHRA.', x + 20, y + 62, 20, PALETTE.text, 'left', true);
    text('W/S THRUST - A/D TURN - SPACE SCAN - 1/2 ANSWER A DILEMMA', x + 20, y + 92, 19, PALETTE.muted, 'left');
    text('FUEL OUT = ADRIFT. THE ASHEN DEPOT CACHE IS THE FAR REWARD.', x + 20, y + 118, 19, PALETTE.amber, 'left');
  }

  /**
   * The victory card: SURVEY COMPLETE - BEACON FOUND with every total, packed into a short band that
   * spans the chart only (its right edge stops 20px short of the resource column), so the checklist,
   * the log and every meter stay fully readable. The light scrim keeps the card readable without
   * blacking the survey out.
   */
  function drawVictory(state) {
    ctx.fillStyle = VICTORY_SCRIM;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = VICTORY.w;
    const h = VICTORY.h;
    const x = VICTORY.x;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h, '#08131f', state.beaconFound ? PALETTE.accent : PALETTE.red);
    const headline = state.beaconFound ? 'SURVEY COMPLETE - BEACON FOUND' : 'SURVEY LOST';
    const ink = state.beaconFound ? PALETTE.accent : PALETTE.red;
    // The band is narrower than it once was, so the headline takes the largest size of its set that
    // still fits the inner width: as large as the band allows, and never over its edge.
    let headSize = 40;
    for (const candidate of [40, 38, 36, 34]) {
      ctx.font = `bold ${candidate}px ${FONT}`;
      headSize = candidate;
      if (ctx.measureText(headline).width <= w - 32) break;
    }
    text(headline, x + w / 2, y + 40, headSize, ink, 'center', true);
    text(
      state.beaconFound ? 'THE BEACON OF KETHRA ANSWERS. THE BELT IS CHARTED.' : state.failure,
      x + w / 2,
      y + 66,
      20,
      PALETTE.muted,
      'center',
    );
    const rows = [
      ['ORE', String(state.ore)],
      ['DATA', String(state.data)],
      ['FUEL LEFT', `${Math.round(state.fuel)}%`],
      ['HULL', `${Math.round(state.hull)}%`],
      ['SITES', `${chartedCount(state)}/${MISSION_GOALS.length}`],
      ['TIME', `${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}`],
    ];
    const colW = (w - 48) / rows.length;
    rows.forEach((row, index) => {
      const cx = x + 24 + index * colW;
      text(row[0], cx, y + 102, 20, PALETTE.muted, 'left', true);
      text(row[1], cx, y + 138, 34, PALETTE.text, 'left', true);
    });
    text('TOTAL SCORE', x + 24, y + 186, 24, PALETTE.muted, 'left', true);
    text(String(state.score), x + w - 24, y + 190, 56, PALETTE.amber, 'right', true);
  }

  function drawControls(state) {
    const y = MAP.y + MAP.h + 10;
    if (state.phase === PHASE_BRIEFING) return;
    if (state.phase === PHASE_END) return;
    const x = MAP.x;
    const w = 744;
    panel(x, y, w, 132);
    text('FLIGHT', x + 20, y + 30, 20, PALETTE.muted, 'left', true);
    text('W/S THRUST FORE/AFT', x + 20, y + 58, 19, PALETTE.text, 'left');
    text('A/D TURN HULL', x + 20, y + 86, 19, PALETTE.text, 'left');
    text('SPACE SCAN SWEEP', x + 20, y + 114, 19, PALETTE.text, 'left');
    text('ORDERS', x + 300, y + 30, 20, PALETTE.muted, 'left', true);
    text('1 / 2 ANSWER DILEMMA', x + 300, y + 58, 19, PALETTE.text, 'left');
    text('ENTER LAUNCH SURVEY', x + 300, y + 86, 19, PALETTE.text, 'left');
    text('P PAUSE', x + 300, y + 114, 19, PALETTE.text, 'left');
    const state_ = state;
    text('STATUS', x + 580, y + 30, 20, PALETTE.muted, 'left', true);
    text(state_.fuel <= 0 ? 'ADRIFT' : 'DRIVE NOMINAL', x + 580, y + 58, 19, state_.fuel <= 0 ? PALETTE.red : PALETTE.green, 'left', true);
    text(state_.scan.active ? 'SWEEPING' : 'SCAN READY', x + 580, y + 86, 19, PALETTE.accent, 'left');
    text(`${chartedCount(state_)} OF 5 CHARTED`, x + 580, y + 114, 19, PALETTE.text, 'left');
  }

  function draw(state, starField, dust, scene) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.space;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

    drawTopBar(state);
    drawChart(state, starField, dust);
    drawScanAnswer(state);
    drawResources(state);
    drawChecklist(state);
    drawLog(state);
    drawMinimap(state);
    drawControls(state);
    drawBriefing(state);
    drawBanner(state);
    drawDilemma(state);
    if (state.phase === PHASE_END) drawVictory(state);
    return scene;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}
