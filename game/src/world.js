// The rules of VOIDLIGHT SURVEY, with no drawing and no browser in it: the survey ship's thrust
// and drift, the belt rocks it can strike, fuel burn, the scan sweep, the six charted contacts,
// the two binary dilemmas, the discovery log and the mission's phases. step() advances one fixed
// step and returns what happened as bit flags, so main.js can react without the rules knowing
// about screens. Chance comes only from the seeded generator handed in at creation, and every
// timestamp comes from the simulation clock, so a seed always charts the same survey.
import {
  AU_PX,
  CRUISE_AU_PER_SEC,
  DILEMMAS,
  DILEMMA_OUTCOMES,
  DISCOVERIES,
  LOG_BASE_SECONDS,
  MAP,
  ORIGIN,
  SCORE,
  SHIP,
  SITES,
  START,
} from './config.js';
import { createRandom } from './random.js';

/** What a step or a player action reports back, as bit flags. */
export const EVENT_DISCOVERY = 1;
export const EVENT_DILEMMA = 2;
export const EVENT_VICTORY = 4;
export const EVENT_FAILED = 8;
export const EVENT_SCAN = 16;
export const EVENT_STRIKE = 32;
export const EVENT_LOCKED = 64;

export const PHASE_BRIEFING = 'briefing';
export const PHASE_SURVEY = 'survey';
export const PHASE_END = 'end';

/** The ship keeps this far inside the chart's edges, so it never hides under a panel border. */
const INSET = 26;
const ROCK_COUNT = 9;
const LOG_MAX_LINES = 40;
const BANNER_SECONDS = 2.6;

const LEFT = MAP.x + INSET;
const RIGHT = MAP.x + MAP.w - INSET;
const TOP = MAP.y + INSET;
const BOTTOM = MAP.y + MAP.h - INSET;

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

/** A simulated clock reading as HH:MM:SS; the only clock the discovery log knows. */
export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const pad = (part) => (part < 10 ? `0${part}` : String(part));
  return `${pad(Math.floor(total / 3600) % 24)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}

/** A flight estimate as m:ss, for the "NEXT SITE 1.2 AU - 0:48" line. */
export function formatEta(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const pad = (part) => (part < 10 ? `0${part}` : String(part));
  return `${Math.floor(total / 60)}:${pad(total % 60)}`;
}

/** How many of the five checklist contacts are charted (the beacon is the win, not a row). */
export function chartedCount(state) {
  let count = 0;
  for (const site of state.sites) if (site.surveyed && !site.beacon) count += 1;
  return count;
}

/** The mission score, straight from the weights in config.js. */
export function scoreOf(state) {
  return (
    state.ore * SCORE.ore +
    state.data * SCORE.data +
    chartedCount(state) * SCORE.site +
    (state.beaconFound ? SCORE.beacon : 0)
  );
}

/** True once all five sites are charted, which opens the beacon to a scan. */
export function beaconOpen(state) {
  return chartedCount(state) >= SITES.filter((site) => !site.beacon).length;
}

/** The scan reach of the hull, widened 40% once the Orun lane is aligned. */
export function scanReach(state) {
  return SHIP.scanRange * (state.shortcut ? 1.4 : 1);
}

/**
 * The contact the route readout points at: the nearest site still to be surveyed, never the
 * beacon until it answers. `au` and `eta` feed the "NEXT SITE" line and the minimap.
 */
export function nextTarget(state) {
  let best = null;
  let bestDistance = Infinity;
  for (const site of state.sites) {
    if (site.surveyed) continue;
    if (site.beacon && !beaconOpen(state)) continue;
    const dx = site.x - state.ship.x;
    const dy = site.y - state.ship.y;
    const distance = Math.hypot(dx, dy);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = site;
    }
  }
  if (best === null) return null;
  const au = bestDistance / AU_PX;
  return { site: best, distance: bestDistance, au, eta: au / CRUISE_AU_PER_SEC };
}

/** The site the hull could sweep from where it floats: nearest unsuveyed contact inside reach. */
export function scanTarget(state) {
  const reach = scanReach(state);
  let best = null;
  let bestDistance = Infinity;
  for (const site of state.sites) {
    if (site.surveyed) continue;
    const distance = Math.hypot(site.x - state.ship.x, site.y - state.ship.y);
    if (distance > reach) continue;
    if (site.beacon && !beaconOpen(state)) continue;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = site;
    }
  }
  return best;
}

export function createWorld(seed) {
  const chance = createRandom(seed);

  const ship = { x: ORIGIN.x, y: ORIGIN.y, vx: 0, vy: 0, angle: -0.6, thrusting: false, strikeTimer: 0 };
  const sites = SITES.map((site) => ({ ...site, surveyed: false }));
  const log = [];
  const rocks = [];
  for (let index = 0; index < ROCK_COUNT; index += 1) {
    rocks.push({
      x: chance.between(MAP.x + 40, MAP.x + MAP.w - 40),
      y: chance.between(MAP.y + 40, MAP.y + MAP.h - 40),
      vx: chance.between(-9, 9),
      vy: chance.between(-9, 9),
      radius: chance.between(7, 15),
      spin: chance.between(-1.4, 1.4),
      turn: chance.between(0, Math.PI * 2),
    });
  }

  const state = {
    seed,
    phase: PHASE_BRIEFING,
    ship,
    rocks,
    sites,
    log,
    fuel: START.fuel,
    ore: START.ore,
    data: START.data,
    hull: START.hull,
    elapsed: 0,
    score: 0,
    activeDilemma: null,
    scannedCount: 0,
    beaconFound: false,
    shortcut: false,
    scan: { active: false, timer: 0, total: SHIP.scanSeconds, x: 0, y: 0, targetId: null, ring: 0, answer: '' },
    banner: { headline: '', detail: '', until: 0 },
    hint: '',
    driftTimer: 0,
    failure: '',
  };

  function clockNow() {
    return LOG_BASE_SECONDS + state.elapsed;
  }

  function pushLog(text) {
    log.push({ clock: formatClock(clockNow()), text });
    if (log.length > LOG_MAX_LINES) log.shift();
  }

  function showBanner(headline, detail) {
    state.banner.headline = headline;
    state.banner.detail = detail;
    state.banner.until = state.elapsed + BANNER_SECONDS;
  }

  function refreshScore() {
    state.score = scoreOf(state);
  }

  function applyYield(yield_) {
    if (yield_.ore) state.ore += yield_.ore;
    if (yield_.data) state.data += yield_.data;
    if (yield_.fuel) state.fuel = clamp(state.fuel + yield_.fuel, 0, 100);
    if (yield_.hull) state.hull = clamp(state.hull + yield_.hull, 0, 100);
  }

  function fail(reason) {
    if (state.phase === PHASE_END) return 0;
    state.phase = PHASE_END;
    state.failure = reason;
    state.fuel = Math.max(0, state.fuel);
    pushLog(reason);
    refreshScore();
    return EVENT_FAILED;
  }

  /** Land a site's single outcome: the numbers, the log line, the banner, the checklist tick. */
  function resolveSite(site) {
    const discovery = DISCOVERIES[site.beacon ? 'beacon' : site.id];
    site.surveyed = true;
    if (site.beacon) {
      state.beaconFound = true;
    } else if (site.id === 'orun') {
      state.shortcut = true;
    }
    applyYield(discovery);
    pushLog(discovery.log);
    showBanner(`DISCOVERY - ${discovery.headline}`, discovery.detail);
    refreshScore();
    if (state.hull <= 0) return fail('HULL BREACH - SURVEY LOST');
    if (site.beacon) {
      state.phase = PHASE_END;
      pushLog('SURVEY COMPLETE - BEACON OF KETHRA FOUND');
      return EVENT_DISCOVERY | EVENT_VICTORY;
    }
    return EVENT_DISCOVERY;
  }

  /** Open a dilemma card instead of resolving a site outright: the player must answer it. */
  function openDilemma(site) {
    state.activeDilemma = DILEMMAS[site.dilemma];
    site.surveyed = false;
    pushLog(`${site.name}: contact resolved to a decision point`);
    refreshScore();
    return EVENT_DILEMMA;
  }

  function begin() {
    if (state.phase !== PHASE_BRIEFING) return;
    state.phase = PHASE_SURVEY;
    pushLog('SURVEY OPEN - six contacts charted, beacon not located');
  }

  /** Answer the active dilemma with '1'/'2' or an option id; applies its outcome and ticks the site. */
  function answer(choice) {
    const dilemma = state.activeDilemma;
    if (!dilemma) return 0;
    const key = String(choice);
    const option = dilemma.options.find((entry) => entry.key === key || entry.id === key);
    if (!option) return 0;
    const outcome = DILEMMA_OUTCOMES[dilemma.id][option.id];
    const site = state.sites.find((entry) => entry.id === dilemma.siteId);
    state.activeDilemma = null;
    if (site) site.surveyed = true;
    applyYield(outcome);
    pushLog(outcome.log);
    showBanner(`DECISION - ${outcome.headline}`, outcome.detail);
    refreshScore();
    if (state.hull <= 0) return fail('HULL BREACH - SURVEY LOST') | EVENT_DILEMMA;
    return EVENT_DILEMMA;
  }

  /** Move the hull alongside a site: the shots stage scenes with it, the player never calls it. */
  function teleport(siteId, offsetX, offsetY) {
    const site = state.sites.find((entry) => entry.id === siteId);
    if (!site) return;
    const ox = offsetX ?? -46;
    const oy = offsetY ?? 34;
    ship.x = clamp(site.x + ox, LEFT, RIGHT);
    ship.y = clamp(site.y + oy, TOP, BOTTOM);
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = Math.atan2(-oy, -ox);
  }

  function step(dt, controls) {
    const thrustX = controls?.thrustX ?? 0;
    const thrustY = controls?.thrustY ?? 0;
    const wantsScan = Boolean(controls?.scan);

    if (state.phase === PHASE_END) return 0;
    if (state.phase === PHASE_BRIEFING) {
      state.elapsed += dt;
      return 0;
    }

    let events = 0;
    state.elapsed += dt;

    const magnitude = Math.hypot(thrustX, thrustY);
    ship.thrusting = false;
    if (magnitude > 0.05 && state.fuel > 0) {
      const nx = thrustX / magnitude;
      const ny = thrustY / magnitude;
      const bite = Math.min(1, magnitude);
      ship.vx += nx * SHIP.thrust * bite * dt;
      ship.vy += ny * SHIP.thrust * bite * dt;
      state.fuel = Math.max(0, state.fuel - SHIP.burnPerSecond * bite * dt);
      ship.angle = Math.atan2(ny, nx);
      ship.thrusting = true;
    }

    // Drift: the hull keeps its momentum and slowly bleeds it, so a coast reads as travel.
    ship.vx -= ship.vx * SHIP.drag * dt;
    ship.vy -= ship.vy * SHIP.drag * dt;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;

    if (ship.x < LEFT) { ship.x = LEFT; ship.vx = Math.abs(ship.vx) * 0.3; }
    if (ship.x > RIGHT) { ship.x = RIGHT; ship.vx = -Math.abs(ship.vx) * 0.3; }
    if (ship.y < TOP) { ship.y = TOP; ship.vy = Math.abs(ship.vy) * 0.3; }
    if (ship.y > BOTTOM) { ship.y = BOTTOM; ship.vy = -Math.abs(ship.vy) * 0.3; }

    // Belt rocks drift on their own and strike the hull if it flies through one.
    if (ship.strikeTimer > 0) ship.strikeTimer = Math.max(0, ship.strikeTimer - dt);
    for (const rock of state.rocks) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.turn += rock.spin * dt;
      if (rock.x < MAP.x + 12) { rock.x = MAP.x + 12; rock.vx = Math.abs(rock.vx); }
      if (rock.x > MAP.x + MAP.w - 12) { rock.x = MAP.x + MAP.w - 12; rock.vx = -Math.abs(rock.vx); }
      if (rock.y < MAP.y + 12) { rock.y = MAP.y + 12; rock.vy = Math.abs(rock.vy); }
      if (rock.y > MAP.y + MAP.h - 12) { rock.y = MAP.y + MAP.h - 12; rock.vy = -Math.abs(rock.vy); }
      if (ship.strikeTimer === 0 && Math.hypot(rock.x - ship.x, rock.y - ship.y) < rock.radius + SHIP.radius) {
        ship.strikeTimer = SHIP.strikeCooldown;
        state.hull = clamp(state.hull - SHIP.strikeDamage, 0, 100);
        const knock = Math.hypot(ship.x - rock.x, ship.y - rock.y) || 1;
        ship.vx += ((ship.x - rock.x) / knock) * 90;
        ship.vy += ((ship.y - rock.y) / knock) * 90;
        pushLog(`BELT STRIKE - hull ${Math.round(state.hull)}%, rock deflected`);
        events |= EVENT_STRIKE;
      }
    }

    // The scan sweep: a held ring that answers with a discovery or a dilemma when it closes.
    if (wantsScan && !state.scan.active && !state.activeDilemma) {
      const target = scanTarget(state);
      state.scan.active = true;
      state.scan.timer = 0;
      state.scan.total = SHIP.scanSeconds;
      state.scan.x = ship.x;
      state.scan.y = ship.y;
      state.scan.targetId = target ? target.id : null;
      state.scan.answer = '';
      events |= EVENT_SCAN;
    }
    if (state.scan.active) {
      state.scan.timer = Math.min(state.scan.total, state.scan.timer + dt);
      state.scan.ring = (state.scan.timer / state.scan.total) * scanReach(state);
      if (state.scan.timer >= state.scan.total) {
        state.scan.active = false;
        const target = state.scan.targetId
          ? state.sites.find((entry) => entry.id === state.scan.targetId)
          : null;
        if (target) {
          state.scan.answer = target.name;
          state.scannedCount += 1;
          if (target.dilemma && !target.surveyed) events |= openDilemma(target);
          else events |= resolveSite(target);
        } else {
          const nearBeacon = state.sites.some(
            (entry) => entry.beacon && !beaconOpen(state) && Math.hypot(entry.x - ship.x, entry.y - ship.y) < scanReach(state),
          );
          state.scan.answer = nearBeacon ? 'BEACON SEALED - CHART FIVE FIRST' : 'NO CONTACT IN RANGE';
          if (nearBeacon) events |= EVENT_LOCKED;
        }
      }
    }

    // Fuel out: the hull coasts, and if it cannot keep way it drifts until the survey is lost.
    if (state.fuel <= 0) {
      if (speed < SHIP.coastMargin * 0.4) {
        state.driftTimer += dt;
        if (state.driftTimer >= SHIP.driftLimit) events |= fail('FUEL EXHAUSTED - ADRIFT, SURVEY LOST');
      } else {
        state.driftTimer = Math.max(0, state.driftTimer - dt * 0.5);
      }
    } else {
      state.driftTimer = 0;
    }

    if (state.hull <= 0) events |= fail('HULL BREACH - SURVEY LOST');
    if (state.banner.until > 0 && state.elapsed > state.banner.until) {
      state.banner.headline = '';
      state.banner.detail = '';
      state.banner.until = 0;
    }

    refreshScore();
    return events;
  }

  refreshScore();
  pushLog('ORIGIN BUOY: drive warm, six contacts charted');

  return { state, step, answer, begin, teleport };
}
