// The four screenshot scenes behind ?shot=start|play|crisis|end&seed=N. Each one plays the REAL
// rules forward in a fixed order - fly, sweep, answer, dock - so the frame is a survey that could
// actually happen and the same seed always charts the same frame. Nothing here draws; it returns
// which overlay the renderer should add (the briefing, the storm card, the victory totals).
import { SHIP, STEP } from './config.js';
import { PHASE_END, PHASE_BRIEFING, PHASE_SURVEY } from './world.js';

/** Thrust toward one point; this is how the staged hull covers ground and burns fuel. */
function thrustToward(world, x, y, seconds) {
  const steps = Math.max(1, Math.round(seconds / STEP));
  for (let index = 0; index < steps; index += 1) {
    const ship = world.state.ship;
    const dx = x - ship.x;
    const dy = y - ship.y;
    const length = Math.hypot(dx, dy) || 1;
    world.step(STEP, { thrustX: dx / length, thrustY: dy / length });
  }
}

/**
 * Burn fuel while steering clear of the nearest rock: the survey is running thin on purpose, and
 * a pilot in that state spends the drive dodging rather than flying straight through the belt.
 */
function evadeBurn(world, seconds) {
  const steps = Math.max(1, Math.round(seconds / STEP));
  for (let index = 0; index < steps; index += 1) {
    const ship = world.state.ship;
    let nearest = null;
    let nearestGap = Infinity;
    for (const rock of world.state.rocks) {
      const gap = Math.hypot(rock.x - ship.x, rock.y - ship.y) - rock.radius;
      if (gap < nearestGap) {
        nearestGap = gap;
        nearest = rock;
      }
    }
    let dx = 0;
    let dy = -1;
    if (nearest !== null && nearestGap < 150) {
      dx = ship.x - nearest.x;
      dy = ship.y - nearest.y;
    } else {
      dx = Math.cos(world.state.elapsed * 1.7);
      dy = Math.sin(world.state.elapsed * 1.7);
    }
    const length = Math.hypot(dx, dy) || 1;
    world.step(STEP, { thrustX: dx / length, thrustY: dy / length });
  }
}

/** One scan sweep from where the hull floats: opens a dilemma or lands the site's discovery. */
function sweep(world) {
  const steps = Math.ceil((SHIP.scanSeconds + 0.8) / STEP);
  for (let index = 0; index < steps; index += 1) {
    const hadDilemma = world.state.activeDilemma !== null;
    world.step(STEP, { scan: true });
    if (!hadDilemma && world.state.activeDilemma !== null) return;
    if (index > 0 && !world.state.scan.active) return;
  }
}

/** Fly to a site's neighbourhood, hold position, and sweep it. */
function survey(world, siteId, burnSeconds) {
  const site = world.state.sites.find((entry) => entry.id === siteId);
  if (!site) return;
  thrustToward(world, site.x, site.y, burnSeconds);
  world.teleport(siteId, -46, 30);
  sweep(world);
}

/** A short coast so the last discovery's banner is still on screen in the frame. */
function coast(world, seconds) {
  const steps = Math.max(1, Math.round(seconds / STEP));
  for (let index = 0; index < steps; index += 1) world.step(STEP, {});
}

/**
 * Stage one of the four scenes on `world` (already built from the shot's seed) and report the
 * overlay the renderer should draw over the chart: 'briefing', 'survey' or 'end'.
 */
export function stageShot(name, world) {
  const scene = name === 'play' || name === 'crisis' || name === 'end' ? name : 'start';
  if (scene === 'start') {
    // The briefing: full tanks, one log line, the chart untouched. The player flies from here.
    coast(world, 0.5);
    return { phase: PHASE_BRIEFING, scene };
  }

  world.begin();
  survey(world, 'kethra3', 2.0);
  if (scene === 'play') {
    survey(world, 'orun', 2.0);
    survey(world, 'vellum', 2.2);
    coast(world, 0.5);
    return { phase: PHASE_SURVEY, scene };
  }

  survey(world, 'orun', 2.0);
  survey(world, 'vellum', 2.2);
  world.answer('1');

  if (scene === 'crisis') {
    evadeBurn(world, 6.0);
    survey(world, 'thal', 1.4);
    coast(world, 0.7);
    return { phase: PHASE_SURVEY, scene };
  }

  // The end scene: ride the storm, tap the far depot's cache, spend the drive down, then the
  // beacon answers because all five contacts are charted.
  survey(world, 'thal', 1.2);
  world.answer('1');
  survey(world, 'ashen', 2.0);
  evadeBurn(world, 24.0);
  survey(world, 'beacon', 1.2);
  coast(world, 0.6);
  return { phase: world.state.phase === PHASE_END ? PHASE_END : PHASE_SURVEY, scene };
}
