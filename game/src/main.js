// Boot and the one loop: input is read every frame, the survey advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one) and the renderer paints what is there.
//
// ?seed=N fixes the belt. ?shot=start|play|crisis|end (with &seed=N) stages that survey through
// the real rules instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. window.__VOIDLIGHT__.getSnapshot() reports the live state to the capture script.
import { DILEMMA_CARD, FIELD, STEP } from './config.js';
import { createRandom, createStarField, createDustField } from './random.js';
import { createWorld, formatClock, chartedCount, nextTarget, PHASE_BRIEFING, PHASE_END } from './world.js';
import { ACTION_ANSWER_1, ACTION_ANSWER_2, ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const TURN_RATE = 2.6;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const renderer = createRenderer(canvas);
const chance = createRandom(seed);
const starField = createStarField(chance, 744, 452);
const dust = createDustField(chance, 744, 452, 70);

function announce(message) {
  statusLine.textContent = message;
}

/** Window pixels to the 1280x720 logical playfield, for the dilemma card's click test. */
function toLogical(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
  const offX = (rect.width - FIELD.width * scale) / 2;
  const offY = (rect.height - FIELD.height * scale) / 2;
  return { x: (clientX - rect.left - offX) / scale, y: (clientY - rect.top - offY) / scale };
}

/**
 * The dilemma card's two stacked option rows, in logical coordinates. Geometry comes from
 * DILEMMA_CARD, the same constant render.js draws with, so the row that is drawn is the row a
 * click lands on: row one at y + 88, row two at y + 148, each 52 high and inset 20 from the card.
 */
function optionAt(point, dilemma) {
  if (!dilemma || !point) return null;
  const x = DILEMMA_CARD.x + 20;
  const w = DILEMMA_CARD.w - 40;
  for (let index = 0; index < dilemma.options.length; index += 1) {
    const oy = DILEMMA_CARD.y + 88 + index * 60;
    const oh = 52;
    if (point.x >= x && point.x <= x + w && point.y >= oy && point.y <= oy + oh) return dilemma.options[index].key;
  }
  return null;
}

function snapshot(world) {
  const state = world.state;
  const route = nextTarget(state);
  return {
    phase: state.phase,
    score: state.score,
    fuel: Math.round(state.fuel),
    ore: state.ore,
    data: state.data,
    hull: Math.round(state.hull),
    sitesVisited: chartedCount(state),
    sitesTotal: 5,
    logLines: state.log.length,
    bannerHeadline: state.banner.headline,
    dilemma: state.activeDilemma ? state.activeDilemma.id : null,
    beacon: state.beaconFound,
    clock: formatClock(state.elapsed),
    nextSite: route ? route.site.name : null,
    nextAu: route ? Number(route.au.toFixed(1)) : 0,
    eta: route ? Math.round(route.eta) : 0,
    scan: state.scan.active ? 'sweeping' : state.scan.answer || 'ready',
    shipX: Math.round(state.ship.x),
    shipY: Math.round(state.ship.y),
    angle: Number(state.ship.angle.toFixed(3)),
    sites: state.sites.map((site) => ({
      id: site.id,
      name: site.name,
      x: site.x,
      y: site.y,
      beacon: Boolean(site.beacon),
      surveyed: site.surveyed,
    })),
  };
}

function runShot(name) {
  const world = createWorld(seed);
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, starField, dust, scene);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
  window.__VOIDLIGHT__ = { getSnapshot: () => snapshot(world) };
}

function runGame() {
  const world = createWorld(seed);
  const input = createInput(canvas, toLogical);
  let accumulator = 0;
  let last = performance.now();
  let paused = false;

  window.__VOIDLIGHT__ = { getSnapshot: () => snapshot(world) };

  function handleActions() {
    const actions = input.takeActions();
    const point = input.takePointer();
    const dilemma = world.state.activeDilemma;

    if (actions & ACTION_PAUSE && world.state.phase !== PHASE_END) {
      paused = !paused;
      announce(paused ? 'Paused.' : 'Survey running.');
      return;
    }
    if (dilemma) {
      if (actions & ACTION_ANSWER_1) world.answer('1');
      else if (actions & ACTION_ANSWER_2) world.answer('2');
      else {
        const key = optionAt(point, dilemma);
        if (key) world.answer(key);
      }
      return;
    }
    if (world.state.phase === PHASE_BRIEFING && actions & (ACTION_CONFIRM | ACTION_ANSWER_1 | ACTION_ANSWER_2)) {
      world.begin();
      announce('Survey open. Chart five contacts, then sweep the beacon.');
    }
  }

  function step(dt) {
    const state = world.state;
    const axes = input.axes();
    // A turn is applied to the heading first, then the thrust goes along the heading: a ship, not a
    // cursor. With no thrust the hull keeps its momentum, so a coast reads as drift.
    if (axes.turn !== 0) state.ship.angle += axes.turn * TURN_RATE * dt;
    const controls = {
      thrustX: Math.cos(state.ship.angle) * axes.thrust,
      thrustY: Math.sin(state.ship.angle) * axes.thrust,
      scan: axes.scan,
    };
    const before = state.phase;
    const events = world.step(dt, controls);
    if (state.phase !== before) {
      if (state.phase === PHASE_END) {
        announce(state.beaconFound ? `Survey complete. Score ${state.score}.` : `Survey lost. Score ${state.score}.`);
      } else {
        announce('Survey open.');
      }
    }
    if (state.activeDilemma && before !== state.phase) announce('Decision required. Press 1 or 2.');
    return events;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (!paused && world.state.phase !== PHASE_END) {
      while (accumulator >= STEP) {
        step(STEP);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, starField, dust, null);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && world.state.phase !== PHASE_END) {
      paused = true;
      announce('Paused.');
    }
  });

  announce('Voidlight Survey. Press Enter to open the survey.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
