// Drawing only: the world's state in, pixels out. The 1280x720 playfield is scaled to fit the
// window and centred. Every panel, number and label is laid out here in logical pixels, with
// nothing smaller than 18px, so the chart, the resources, the discovery log, the mission
// checklist, the dilemma cards and the victory totals all read at contact-sheet size.
import { AU_PX, FIELD, FONT, FONT_TITLE, MAP, MISSION_GOALS, PALETTE, SHIP, SITES } from './config.js';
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

  function drawChart(state, starField, dust) {
    panel(MAP.x, MAP.y, MAP.w, MAP.h, PALETTE.space);
    ctx.save();
    roundRect(ctx, MAP.x, MAP.y, MAP.w, MAP.h, 6);
    ctx.clip();

    // The far gradient of open space, then the seeded stars and dust: the belt is a place, not noise.
    const grad = ctx.createLinearGradient(MAP.x, MAP.y, MAP.x + MAP.w, MAP.y + MAP.h);
    grad.addColorStop(0, PALETTE.spaceFar);
    grad.addColorStop(1, PALETTE.space);
    ctx.fillStyle = grad;
    ctx.fillRect(MAP.x, MAP.y, MAP.w, MAP.h);

    for (const star of starField) {
      ctx.globalAlpha = star.bright;
      ctx.fillStyle = star.warm ? PALETTE.amber : PALETTE.star;
      ctx.fillRect(MAP.x + star.x, MAP.y + star.y, star.size, star.size);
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

    // Belt rocks.
    for (const rock of state.rocks) {
      ctx.save();
      ctx.translate(rock.x, rock.y);
      ctx.rotate(rock.turn);
      ctx.fillStyle = '#243349';
      ctx.strokeStyle = '#3d5675';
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

    // The six charted contacts, by name, each with its kind and its state.
    for (const site of state.sites) {
      const locked = site.beacon && !beaconOpen(state);
      const done = site.surveyed;
      const color = locked ? PALETTE.dim : done ? PALETTE.green : PALETTE.site;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(site.x, site.y, site.beacon ? 11 : 8, 0, Math.PI * 2);
      ctx.stroke();
      if (done) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(site.x, site.y, site.beacon ? 7 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (site.beacon) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(site.x, site.y, 18, 0, Math.PI * 2);
        ctx.stroke();
      }
      const label = site.name;
      ctx.font = `bold 18px ${FONT}`;
      const width = ctx.measureText(label).width;
      const right = site.x + width + 14 < MAP.x + MAP.w;
      const lx = right ? site.x + 14 : site.x - 14 - width;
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

    // The hull: a thrust plume behind it and a hull ring around it.
    const ship = state.ship;
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);
    if (ship.thrusting) {
      const flame = 20 + Math.sin(state.elapsed * 22) * 5;
      const plume = ctx.createLinearGradient(-8, 0, -8 - flame, 0);
      plume.addColorStop(0, 'rgba(255,180,84,0.95)');
      plume.addColorStop(1, 'rgba(255,180,84,0)');
      ctx.fillStyle = plume;
      ctx.beginPath();
      ctx.moveTo(-8, -6);
      ctx.lineTo(-8 - flame, 0);
      ctx.lineTo(-8, 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.text;
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-9, -9);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-9, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, SHIP.radius + 7, 0, Math.PI * 2);
    ctx.stroke();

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
   * The dilemma card: the binary fork answered with 1/2 or a click. It is laid out over the chart
   * column only (x=20, right edge 756), so the checklist rows, the log and every meter at x=776
   * stay uncovered and readable while the dilemma waits for an answer.
   */
  function drawDilemma(state) {
    const card = state.activeDilemma;
    if (!card) return;
    const w = 736;
    const h = 250;
    const x = 20;
    const y = (FIELD.height - h) / 2 + 30;
    const pad = 20;
    const gap = 24;
    const ow = (w - pad * 2 - gap) / 2;
    const oh = 118;
    ctx.fillStyle = 'rgba(5,7,14,0.28)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    panel(x, y, w, h, '#0d1b2c', PALETTE.amber);
    text(card.title, x + pad, y + 40, 24, PALETTE.amber, 'left', true);
    text(card.prompt, x + pad, y + 72, 20, PALETTE.text, 'left');
    card.options.forEach((option, index) => {
      const ox = x + pad + index * (ow + gap);
      const oy = y + 96;
      panel(ox, oy, ow, oh, '#12243a', option.tag === 'RISK' ? PALETTE.red : PALETTE.green);
      text(`[${option.key}] ${option.label}`, ox + 16, oy + 34, 22, PALETTE.text, 'left', true);
      text(option.effect, ox + 16, oy + 64, 18, option.tag === 'RISK' ? PALETTE.red : PALETTE.green, 'left');
      text(option.tag, ox + 16, oy + 96, 18, PALETTE.muted, 'left', true);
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
    } else if (state.scan.answer) {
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
