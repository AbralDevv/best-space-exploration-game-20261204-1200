// Every tuning number, site, colour and label of VOIDLIGHT SURVEY in one place. The playfield is
// a fixed 1280x720 logical area the renderer scales to the window, so no rule depends on screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The chart panel the ship flies in, in logical pixels. */
export const MAP = { x: 16, y: 60, w: 744, h: 452 };

/**
 * The dilemma card's box, in logical pixels. render.js draws it and main.js hit-tests it, both from
 * this one constant, so the row that is drawn is always the row a click lands on. It sits in the
 * chart's top-left corner, short enough to leave the hull and the contacts below it visible.
 */
export const DILEMMA_CARD = { x: 20, y: 68, w: 560, h: 210 };

/** Where the survey ship starts, at the chart's near edge: the origin buoy. */
export const ORIGIN = { x: 112, y: 468 };

/** One astronomical unit in chart pixels: the ring scale the ship's distance readouts use. */
export const AU_PX = 150;

/** The hull's cruise estimate, in AU per simulated second, for the "NEXT SITE x.x AU - 0:48" line. */
export const CRUISE_AU_PER_SEC = 0.08;

/** Simulated mission clock at boot (11:52:00), stamped on every discovery log line. */
export const LOG_BASE_SECONDS = 11 * 3600 + 52 * 60;

export const SHIP = {
  radius: 13,
  thrust: 360,
  maxSpeed: 320,
  drag: 0.55,
  burnPerSecond: 1.0,
  scanRange: 84,
  scanSeconds: 1.25,
  coastMargin: 22,
  driftLimit: 14,
  strikeDamage: 6,
  strikeCooldown: 1.6,
};

export const START = { fuel: 100, ore: 0, data: 0, hull: 100 };

/** Score weights: the totals row of the victory overlay reads straight from these. */
export const SCORE = { ore: 1, data: 2, site: 250, beacon: 750 };

/**
 * The six charted contacts. Five are survey sites (KETHRA-3, VELLUM WRECK, ORUN MONOLITH,
 * THAL FRONT, ASHEN DEPOT) and the sixth, KETHRA BEACON, only answers once all five are surveyed.
 * ASHEN DEPOT sits farthest from the origin buoy: the fuel cache is the reward for going further.
 */
export const SITES = [
  { id: 'kethra3', name: 'KETHRA-3', kind: 'ICE WORLD', x: 250, y: 150 },
  { id: 'vellum', name: 'VELLUM WRECK', kind: 'DERELICT', x: 432, y: 302, dilemma: 'derelict' },
  { id: 'orun', name: 'ORUN MONOLITH', kind: 'MONOLITH', x: 556, y: 126 },
  { id: 'thal', name: 'THAL FRONT', kind: 'GAS GIANT', x: 608, y: 352, dilemma: 'storm' },
  { id: 'ashen', name: 'ASHEN DEPOT', kind: 'FUEL DEPOT', x: 686, y: 486 },
  { id: 'beacon', name: 'KETHRA BEACON', kind: 'BEACON', x: 700, y: 176, beacon: true },
];

/** The five-line mission checklist, in survey order; the beacon is the win, not a checklist row. */
export const MISSION_GOALS = [
  { siteId: 'kethra3', label: 'CHART KETHRA-3 ICE WORLD' },
  { siteId: 'vellum', label: 'INSPECT VELLUM WRECK' },
  { siteId: 'orun', label: 'READ ORUN MONOLITH' },
  { siteId: 'thal', label: 'CROSS THAL FRONT' },
  { siteId: 'ashen', label: 'DOCK AT ASHEN DEPOT' },
];

/** The two binary dilemmas: a real fork the player answers with 1 or 2 (or a click). */
export const DILEMMAS = {
  derelict: {
    id: 'derelict',
    siteId: 'vellum',
    title: 'DILEMMA - VELLUM WRECK',
    prompt: 'DERELICT BEACON PINGING. ORDERS?',
    options: [
      { key: '1', id: 'board', label: 'BOARD IT', effect: '+80 ORE, +10 DATA, HULL -14', tag: 'RISK' },
      { key: '2', id: 'scan', label: 'SCAN FROM AFAR', effect: '+40 DATA, +10 ORE', tag: 'SAFE' },
    ],
  },
  storm: {
    id: 'storm',
    siteId: 'thal',
    title: 'DILEMMA - THAL FRONT',
    prompt: 'STORM WALL AHEAD. FUEL TIGHT. ORDERS?',
    options: [
      { key: '1', id: 'ride', label: 'RIDE THE STORM', effect: '+90 ORE, +25 DATA, HULL -18', tag: 'RISK' },
      { key: '2', id: 'detour', label: 'DETOUR', effect: '+20 DATA, FUEL -14', tag: 'SAFE' },
    ],
  },
};

/** The discovery each single-outcome site yields: headline, detail line and the numbers it moves. */
export const DISCOVERIES = {
  kethra3: {
    headline: 'SUBSURFACE OCEAN',
    detail: '+120 ORE  +40 DATA',
    ore: 120,
    data: 40,
    log: 'ICE WORLD KETHRA-3: subsurface ocean, +120 ORE',
  },
  orun: {
    headline: 'SHORTCUT LANE OPEN',
    detail: '+30 DATA  BEACON RANGE -40%',
    ore: 0,
    data: 30,
    log: 'ORUN MONOLITH: lane aligned, +30 DATA, beacon range -40%',
  },
  ashen: {
    headline: 'FUEL CACHE FOUND',
    detail: '+45 FUEL  +10 ORE',
    ore: 10,
    data: 0,
    fuel: 45,
    log: 'ASHEN DEPOT: cache tapped, +45 FUEL, +10 ORE',
  },
  beacon: {
    headline: 'BEACON OF KETHRA',
    detail: '+20 ORE  +60 DATA  SURVEY COMPLETE',
    ore: 20,
    data: 60,
    log: 'KETHRA BEACON: signal locked, survey complete, +60 DATA',
  },
};

/** What each dilemma answer does, keyed by dilemma and option id. */
export const DILEMMA_OUTCOMES = {
  derelict: {
    board: {
      headline: 'DERELICT BOARDED',
      detail: '+80 ORE  +10 DATA  HULL -14',
      ore: 80,
      data: 10,
      hull: -14,
      log: 'VELLUM WRECK: boarded through the cargo bay, +80 ORE, hull -14',
    },
    scan: {
      headline: 'WRECK SCANNED',
      detail: '+40 DATA  +10 ORE',
      ore: 10,
      data: 40,
      log: 'VELLUM WRECK: scanned from 0.4 AU, +40 DATA, +10 ORE',
    },
  },
  storm: {
    ride: {
      headline: 'RODE THE STORM',
      detail: '+90 ORE  +25 DATA  HULL -18',
      ore: 90,
      data: 25,
      hull: -18,
      log: 'THAL FRONT: rode the storm wall, +90 ORE, +25 DATA, hull -18',
    },
    detour: {
      headline: 'DETOUR LOGGED',
      detail: '+20 DATA  FUEL -14',
      ore: 0,
      data: 20,
      fuel: -14,
      log: 'THAL FRONT: detoured round the wall, +20 DATA, fuel -14',
    },
  },
};

export const PALETTE = {
  // The void itself, lifted a step so the belt reads as a lit place at contact-sheet size.
  space: '#070d1a',
  spaceFar: '#0d1a2e',
  panel: '#0c1626',
  panelEdge: '#1f3f5c',
  accent: '#33e3c8',
  amber: '#ffb454',
  green: '#7ce38b',
  blue: '#5cb8ff',
  red: '#ff6b6b',
  text: '#e9f2fa',
  muted: '#8fa6bd',
  dim: '#788da4',
  star: '#cfe3f5',
  site: '#9fd4ff',
};

export const FONT = '"DejaVu Sans Mono", ui-monospace, monospace';
export const FONT_TITLE = '"DejaVu Sans", system-ui, sans-serif';
