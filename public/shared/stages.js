/*
 * stages.js: stage layouts as data.
 *
 * solids    [x, y, w, h]  blocks you cannot pass through (top-left corner, size)
 * planks    { x, y, w }   thin platforms you can jump up through and drop down from
 *             ax, ay, period, phase   makes it glide back and forth
 *             spin, period, phase     makes it circle around (x, y) at that radius
 *             bounce: speed           throws whoever lands on it back up
 *             crumble: true           falls away shortly after being stood on
 *             flip: { period, at }    wobbles, then rolls over for a moment, again and again
 *             deck: true              tilts with the tug of war; cannot be dropped through
 *             lever: true             rises and sinks with the deck
 *             look: name              drawn as something special (see art.js)
 * belts     conveyor speed per solid, by index
 * hazards   see hazardAt() below
 * props     crates and explosive barrels: [kind, x, y]
 * spawns    eight starting points, one per slot
 * owner     only the game's owner can pick it (never in the shuffle)
 * custom    a community level (levels.js)
 *
 * Anything that moves is a pure function of the tick number. That means the
 * server never has to send platform or hazard positions: every client already
 * knows where they are. The few things that differ from round to round, or depend on
 * the fight, are the stage's values `sv`, three numbers sent with every snapshot:
 *   [the round's seed, where the chopsticks will strike, how far the deck tilts (-1..1)]
 */
(function (NR) {
  'use strict';

  NR.PLANK_H = 14;

  NR.STAGES = {
    yard: {
      name: 'Topple Yard', blurb: 'Mind the wrecking ball.',
      gravity: 1, ice: false,
      solids: [[90, 700, 610, 460], [900, 700, 610, 460]],
      planks: [
        { x: 300, y: 565, w: 200 }, { x: 1100, y: 565, w: 200 },
        { x: 650, y: 560, w: 300 },
        { x: 480, y: 425, w: 180 }, { x: 940, y: 425, w: 180 },
        { x: 230, y: 330, w: 150 }, { x: 1220, y: 330, w: 150 }
      ],
      hazards: [{ type: 'ball', x: 800, y: -80, len: 545, amp: 1.0, period: 330, r: 46 }],
      props: [['crate', 240, 670], ['crate', 285, 670], ['crate', 262, 625], ['barrel', 1330, 665], ['crate', 1150, 530]],
      spawns: [[380, 650], [1220, 650], [340, 515], [1245, 515], [600, 650], [1000, 650], [290, 285], [1310, 285]]
    },

    slag: {
      name: 'Slag Works', blurb: 'The floor rises. Then it eats you.',
      gravity: 1, ice: false,
      solids: [[70, 620, 290, 44], [1240, 620, 290, 44], [620, 690, 360, 44]],
      planks: [
        { x: 415, y: 590, w: 140, ay: 95, period: 360 },
        { x: 1045, y: 590, w: 140, ay: 95, period: 360, phase: Math.PI },
        { x: 640, y: 545, w: 320 },
        { x: 230, y: 470, w: 170 }, { x: 1200, y: 470, w: 170 },
        { x: 560, y: 400, w: 180 }, { x: 860, y: 400, w: 180 }
      ],
      hazards: [{ type: 'lava', lo: 850, hi: 672, period: 1080 }],
      props: [['barrel', 800, 650], ['crate', 130, 590], ['crate', 1470, 590]],
      spawns: [[200, 570], [1400, 570], [650, 350], [950, 350], [315, 425], [1285, 425], [720, 500], [880, 500]]
    },

    ripcut: {
      name: 'Rip Cut', blurb: 'Belts run toward the blades.',
      gravity: 1, ice: false,
      solids: [[90, 710, 500, 450], [1010, 710, 500, 450], [735, 710, 130, 450]],
      belts: { 0: 1.7, 1: -1.7 },
      planks: [
        { x: 230, y: 575, w: 220 }, { x: 1150, y: 575, w: 220 },
        { x: 650, y: 570, w: 300 },
        { x: 390, y: 440, w: 170 }, { x: 1040, y: 440, w: 170 },
        { x: 690, y: 310, w: 220 }
      ],
      hazards: [
        { type: 'saw', x: 662, y: 775, r: 56, ay: 34, period: 260 },
        { type: 'saw', x: 938, y: 775, r: 56, ay: 34, period: 260, phase: Math.PI },
        { type: 'saw', x: 800, y: 432, r: 32, ax: 170, period: 400, track: true }
      ],
      props: [['crate', 170, 680], ['barrel', 1260, 545], ['crate', 1420, 680], ['crate', 340, 545]],
      spawns: [[260, 660], [1340, 660], [470, 390], [1130, 390], [410, 525], [1190, 525], [740, 265], [860, 265]]
    },

    thinice: {
      name: 'Thin Ice', blurb: 'Slippery, brittle, and it falls from the ceiling.',
      gravity: 1, ice: true,
      solids: [[430, 700, 740, 70]],
      planks: [
        { x: 230, y: 635, w: 200, crumble: true }, { x: 1170, y: 635, w: 200, crumble: true },
        { x: 420, y: 530, w: 180, crumble: true }, { x: 1000, y: 530, w: 180, crumble: true },
        { x: 670, y: 560, w: 260 },
        { x: 230, y: 415, w: 200 }, { x: 1170, y: 415, w: 200 },
        { x: 690, y: 395, w: 220, crumble: true }
      ],
      hazards: [{ type: 'icicles', every: 95, xs: [300, 430, 560, 690, 800, 910, 1040, 1170, 1300] }],
      props: [['crate', 800, 670], ['barrel', 1060, 665]],
      spawns: [[560, 650], [1000, 650], [330, 365], [1270, 365], [690, 650], [890, 650], [730, 510], [870, 510]]
    },

    orbit: {
      name: 'Dead Orbit', blurb: 'Low gravity. Faulty security grid.',
      gravity: 0.5, ice: false,
      solids: [[240, 700, 400, 44], [960, 700, 400, 44]],
      planks: [
        { x: 640, y: 770, w: 130, ax: 0, ay: 0 }, { x: 830, y: 770, w: 130 },
        { x: 730, y: 555, w: 140, ax: 260, period: 620 },
        { x: 190, y: 500, w: 220 }, { x: 1190, y: 500, w: 220 },
        { x: 500, y: 350, w: 200 }, { x: 900, y: 350, w: 200 }
      ],
      hazards: [
        { type: 'laser', x: 0, y: 452, w: 1600, h: 18, period: 720, at: 0 },
        { type: 'laser', x: 431, y: -300, w: 18, h: 1500, period: 720, at: 240 },
        { type: 'laser', x: 1151, y: -300, w: 18, h: 1500, period: 720, at: 240 },
        { type: 'laser', x: 0, y: 662, w: 1600, h: 18, period: 720, at: 480 }
      ],
      props: [['crate', 300, 670], ['crate', 1300, 670], ['barrel', 600, 320], ['barrel', 1000, 320]],
      spawns: [[340, 650], [1260, 650], [550, 300], [1050, 300], [540, 650], [1060, 650], [705, 720], [895, 720]]
    },

    market: {
      name: 'Night Market', blurb: 'The awnings bounce. The fireworks are real.',
      gravity: 1, ice: false,
      solids: [[60, 705, 470, 455], [1070, 705, 470, 455], [640, 760, 320, 400]],
      planks: [
        { x: 170, y: 575, w: 170, bounce: 15.5 }, { x: 1260, y: 575, w: 170, bounce: 15.5 },
        { x: 700, y: 630, w: 200, bounce: 17.5 },
        { x: 400, y: 470, w: 190 }, { x: 1010, y: 470, w: 190 },
        { x: 690, y: 375, w: 220 },
        { x: 130, y: 350, w: 170 }, { x: 1300, y: 350, w: 170 }
      ],
      hazards: [],
      props: [['barrel', 460, 670], ['barrel', 1140, 670], ['barrel', 800, 340], ['crate', 100, 675], ['crate', 1500, 675]],
      spawns: [[290, 655], [1310, 655], [495, 420], [1105, 420], [160, 655], [1440, 655], [740, 715], [860, 715]]
    },

    metro: {
      name: 'Last Train', blurb: 'When the lights flash, get off the tracks.',
      gravity: 1, ice: false,
      solids: [[130, 740, 1340, 420]],
      planks: [
        { x: 170, y: 600, w: 250 }, { x: 1180, y: 600, w: 250 }, { x: 570, y: 600, w: 460 },
        { x: 380, y: 470, w: 190 }, { x: 1030, y: 470, w: 190 },
        { x: 690, y: 465, w: 220 },
        { x: 190, y: 345, w: 190 }, { x: 1220, y: 345, w: 190 }, { x: 560, y: 335, w: 480 }
      ],
      hazards: [{ type: 'train', y: 616, h: 124, len: 1000, period: 720, at: 260 }],
      props: [['crate', 640, 570], ['crate', 1250, 570], ['barrel', 320, 705], ['barrel', 1280, 705]],
      spawns: [[300, 690], [1300, 690], [475, 420], [1125, 420], [650, 690], [950, 690], [240, 550], [1360, 550]]
    },

    springs: {
      name: 'Steam Springs', blurb: 'The ground bubbles before it blows.',
      gravity: 1, ice: false,
      solids: [[110, 690, 420, 470], [1070, 690, 420, 470], [660, 650, 280, 510]],
      planks: [
        { x: 180, y: 555, w: 170 }, { x: 1250, y: 555, w: 170 }, { x: 690, y: 515, w: 220 },
        { x: 440, y: 440, w: 170 }, { x: 990, y: 440, w: 170 },
        { x: 200, y: 330, w: 170 }, { x: 1230, y: 330, w: 170 }, { x: 710, y: 315, w: 180 }
      ],
      hazards: [
        { type: 'geyser', x: 558, w: 74, y: 1100, h: 560, period: 520, at: 0 },
        { type: 'geyser', x: 968, w: 74, y: 1100, h: 560, period: 520, at: 260 },
        { type: 'geyser', x: 420, w: 70, y: 690, h: 290, period: 620, at: 200 },
        { type: 'geyser', x: 1110, w: 70, y: 690, h: 290, period: 620, at: 510 },
        { type: 'geyser', x: 765, w: 70, y: 650, h: 250, period: 700, at: 420 }
      ],
      props: [['crate', 180, 660], ['crate', 1420, 660], ['barrel', 800, 285]],
      spawns: [[250, 640], [1350, 640], [525, 390], [1075, 390], [350, 640], [1250, 640], [700, 600], [900, 600]]
    },

    gale: {
      name: 'Gale Deck', blurb: 'Watch the flags. Then hold on.',
      gravity: 1, ice: false,
      solids: [[290, 700, 1020, 62]],
      planks: [
        { x: 90, y: 620, w: 170 }, { x: 1340, y: 620, w: 170 },
        { x: 420, y: 570, w: 190 }, { x: 990, y: 570, w: 190 }, { x: 690, y: 540, w: 220 },
        { x: 250, y: 450, w: 180 }, { x: 1170, y: 450, w: 180 },
        { x: 540, y: 415, w: 170 }, { x: 890, y: 415, w: 170 }, { x: 720, y: 290, w: 160 }
      ],
      hazards: [{ type: 'wind', period: 560, force: 1 }],
      props: [['crate', 800, 670], ['crate', 845, 670], ['barrel', 450, 665], ['barrel', 1150, 665]],
      spawns: [[390, 650], [1210, 650], [340, 400], [1260, 400], [560, 650], [1040, 650], [625, 365], [975, 365]]
    },

    clock: {
      name: 'Tick Tock Tower', blurb: 'Ride the wheel. Duck the pendulum.',
      gravity: 1, ice: false,
      solids: [[100, 700, 350, 460], [1150, 700, 350, 460], [690, 735, 220, 425]],
      planks: [
        ...[0, 1, 2, 3, 4].map((i) => ({ x: 735, y: 455, w: 130, spin: 215, period: 960, phase: (i * Math.PI * 2) / 5 })),
        { x: 210, y: 565, w: 180 }, { x: 1210, y: 565, w: 180 },
        { x: 330, y: 440, w: 160 }, { x: 1110, y: 440, w: 160 },
        { x: 150, y: 320, w: 170 }, { x: 1280, y: 320, w: 170 }
      ],
      hazards: [{ type: 'ball', x: 800, y: -120, len: 575, amp: 0.62, period: 300, r: 38 }],
      props: [['crate', 150, 670], ['crate', 195, 670], ['barrel', 1440, 665], ['crate', 800, 700]],
      spawns: [[300, 650], [1300, 650], [410, 390], [1190, 390], [400, 650], [1200, 650], [235, 270], [1365, 270]]
    },

    period: {
      name: 'Last Period', blurb: 'When the bell rings, get out of that row.',
      gravity: 1, ice: false,
      solids: [[180, 730, 1240, 430]],
      planks: [
        { x: 240, y: 610, w: 170, look: 'desk' }, { x: 1190, y: 610, w: 170, look: 'desk' },
        { x: 715, y: 605, w: 170, ax: 210, period: 560, look: 'cart' },
        { x: 400, y: 475, w: 190 }, { x: 1010, y: 475, w: 190 },
        { x: 190, y: 345, w: 170 }, { x: 1240, y: 345, w: 170 }, { x: 680, y: 345, w: 240 }
      ],
      hazards: [{ type: 'ruler', xs: [180, 428, 676, 924, 1172], w: 248, y: -300, h: 1030, period: 500, at: 330 }],
      props: [['crate', 560, 700], ['crate', 600, 700], ['crate', 580, 655], ['barrel', 1100, 695]],
      spawns: [[330, 680], [1270, 680], [490, 425], [1110, 425], [450, 680], [1180, 680], [270, 295], [1330, 295]]
    },

    bowl: {
      name: 'Noodle Bowl', blurb: 'Stand still and the chopsticks will find you.',
      gravity: 1, ice: false,
      solids: [[70, 610, 130, 550], [1400, 610, 130, 550]],
      planks: [
        { x: 680, y: 690, w: 240, ay: 9, period: 300, look: 'naruto' },
        { x: 300, y: 685, w: 200, flip: { period: 960, at: 420 }, look: 'egg' },
        { x: 1100, y: 685, w: 200, flip: { period: 960, at: 900 }, look: 'egg' },
        { x: 240, y: 545, w: 160, crumble: true, look: 'nori' }, { x: 1200, y: 545, w: 160, crumble: true, look: 'nori' },
        { x: 500, y: 560, w: 180, look: 'pork' }, { x: 920, y: 560, w: 180, look: 'pork' },
        { x: 680, y: 430, w: 240, look: 'noodles' },
        { x: 400, y: 400, w: 170, look: 'noodles' }, { x: 1030, y: 400, w: 170, look: 'noodles' }
      ],
      hazards: [{ type: 'broth', x: 200, y: 775, w: 1200, h: 500 }, { type: 'sticks', w: 84, y: -300, h: 1120, period: 520, at: 260 }],
      props: [['barrel', 800, 395], ['crate', 590, 525], ['crate', 1010, 525]],
      spawns: [[135, 560], [1465, 560], [485, 350], [1115, 350], [740, 640], [860, 640], [550, 510], [1050, 510]]
    },

    lift: {
      name: 'Elevator Panic', blurb: 'Every floor has its own rules.',
      gravity: 1, ice: false,
      solids: [[330, 700, 940, 46]],
      planks: [
        { x: 130, y: 560, w: 150, ay: 130, period: 520, look: 'weight' }, { x: 1320, y: 560, w: 150, ay: 130, period: 520, phase: Math.PI, look: 'weight' },
        { x: 400, y: 570, w: 190 }, { x: 1010, y: 570, w: 190 }, { x: 700, y: 560, w: 200 },
        { x: 530, y: 430, w: 180 }, { x: 890, y: 430, w: 180 }, { x: 690, y: 300, w: 220 }
      ],
      hazards: [{ type: 'floors' }],
      props: [['crate', 800, 670], ['crate', 845, 670], ['barrel', 800, 265]],
      spawns: [[420, 650], [1180, 650], [495, 520], [1105, 520], [540, 650], [1060, 650], [620, 380], [980, 380]]
    },

    tug: {
      name: 'Tug of War', blurb: 'Every hit tips the deck toward whoever took it.',
      gravity: 1, ice: false, tug: true,
      solids: [],
      planks: [
        { x: 190, y: 660, w: 1220, deck: true, look: 'deck' },
        { x: 290, y: 520, w: 180, lever: true }, { x: 1130, y: 520, w: 180, lever: true },
        { x: 690, y: 510, w: 220, lever: true },
        { x: 480, y: 390, w: 180, lever: true }, { x: 940, y: 390, w: 180, lever: true },
        { x: 715, y: 270, w: 170, lever: true }
      ],
      hazards: [{ type: 'tug' }],
      props: [['crate', 800, 630], ['crate', 800, 585], ['barrel', 800, 475]],
      // in turn left and right: even slots are the left side, odd ones the right
      spawns: [[330, 610], [1270, 610], [560, 610], [1040, 610], [440, 610], [1160, 610], [680, 610], [920, 610]]
    }
  };
  // The owner's empty test map: a floor and nothing else.
  NR.STAGES.testlab = {
    name: 'Test Lab', blurb: 'Owner only. Nothing here but the floor.', owner: true,
    gravity: 1, ice: false,
    solids: [[60, 700, 1480, 300]], planks: [], hazards: [], props: [],
    spawns: [[300, 650], [1300, 650], [500, 650], [1100, 650], [700, 650], [900, 650], [400, 650], [1200, 650]]
  };

  NR.STAGE_IDS = Object.keys(NR.STAGES); // the built-in stages
  NR.OWNER_STAGES = NR.STAGE_IDS.filter((id) => NR.STAGES[id].owner);
  NR.PUBLIC_STAGES = NR.STAGE_IDS.filter((id) => !NR.STAGES[id].owner);

  const TAU = Math.PI * 2;

  /** A stage's values before any fight has changed them. */
  NR.NO_SV = [0, 800, 0];

  /** The same random number, 0..1, for everyone: the n-th of a round with this seed. */
  const chance = (seed, n) => NR.rng(seed * 131 + n * 7919)();

  // Tug of war: how steep the deck gets, and how hard it slides people down.
  NR.TUG = { SLOPE: 0.15, SLIDE: 1.6 };

  /** Height of a plank's surface at x: only the deck slopes. */
  NR.surfaceY = (p, x) => (p.sl ? p.y + p.sl * (NR.clamp(x, p.x, p.x + p.w) - p.x - p.w / 2) : p.y);

  /** Whether a flip plank is wobbling (how long), or rolled over (-1), at a tick. */
  const FLIP_WARN = 75, FLIP_GONE = 100;
  NR.flipAt = (p, tick) => {
    const t = tick < p.flip.at ? 1e9 : (tick - p.flip.at) % p.flip.period;
    return t < FLIP_WARN ? t + 1 : t < FLIP_WARN + FLIP_GONE ? -1 : 0;
  };

  /** Position of a plank at a tick (top-left corner); `sl` is its slope, if any. */
  NR.plankAt = (p, tick, sv = NR.NO_SV) => {
    if (p.deck) return { x: p.x, y: p.y, sl: sv[2] * NR.TUG.SLOPE };
    if (p.lever) return { x: p.x, y: p.y + sv[2] * NR.TUG.SLOPE * (p.x + p.w / 2 - NR.C.W / 2) };
    if (!p.period) return { x: p.x, y: p.y };
    if (p.spin) { const a = (tick / p.period) * TAU + (p.phase || 0); return { x: p.x + Math.cos(a) * p.spin, y: p.y + Math.sin(a) * p.spin }; }
    const k = Math.sin((tick / p.period) * TAU + (p.phase || 0));
    return { x: p.x + (p.ax || 0) * k, y: p.y + (p.ay || 0) * k };
  };

  const LASER_WARN = 90, LASER_ON = 45;
  const GEYSER_WARN = 75, GEYSER_ON = 50;
  const TRAIN_WARN = 120, TRAIN_SPEED = 38;

  const RULER_WARN = 130, RULER_ON = 14, RULER_REST = 34;
  const STICKS_WARN = 85, STICKS_ON = 14, STICKS_REST = 30;

  // The elevator: which floors there are, and how long it stays and travels.
  const FIRST = 560, STAY = 780, RIDE = 110, FLOORS = ['moon', 'flood', 'arms', 'freeze'];
  NR.FLOOR_NAMES = { lobby: 'Lobby', moon: 'Moon', flood: 'Flood', arms: 'Armory', freeze: 'Freezer' };
  const floorKind = (n, seed) => {
    if (n <= 0) return 'lobby';
    // Each group of four is a shuffle, so every floor comes up before any repeats.
    const group = (k) => { const a = FLOORS.slice(), r = NR.rng(seed * 131 + k * 7919); for (let i = 3; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const k = Math.floor((n - 1) / 4), now = group(k);
    if (k && group(k - 1)[3] === now[0]) [now[0], now[1]] = [now[1], now[0]]; // the last stays last
    return now[(n - 1) % 4];
  };

  /** The elevator's floor at a tick: { n, kind, next, t, left, ride } ; ride 0..1 while it travels on. */
  NR.floorAt = (tick, sv = NR.NO_SV) => {
    const n = tick < FIRST ? 0 : 1 + Math.floor((tick - FIRST) / STAY), len = n ? STAY : FIRST;
    const t = n ? (tick - FIRST) % STAY : tick, left = len - t;
    return { n, kind: floorKind(n, sv[0]), next: floorKind(n + 1, sv[0]), t, left, ride: left < RIDE ? 1 - left / RIDE : 0 };
  };
  /** Surface of the water on a flooded floor. */
  const DRY = 1000, FLOODED = 440;
  NR.waterAt = (floor) => (floor.kind !== 'flood' ? Infinity : NR.lerp(DRY, FLOODED, Math.min(1, floor.t / 170, floor.left / RIDE)));

  /** Gusts: calm, then a warning, then a hard push, left and right in turn. -1..1 */
  NR.windAt = (stage, tick) => {
    const h = stage.hazards.find((q) => q.type === 'wind');
    return h ? NR.hazardAt(h, tick).push : 0;
  };

  /**
   * Where a hazard is, and whether it hurts, at a tick.
   *   circle hazards (ball, saw):  { x, y, r }
   *   box hazards (lava, laser, geyser, train):  { x, y, w, h, on, warn }  warn runs 0..1
   *   wind:  { push, dir, warn }
   *   floors:  what floorAt() says; the simulation applies it
   */
  NR.hazardAt = (h, tick, sv = NR.NO_SV) => {
    if (h.type === 'ruler' || h.type === 'sticks') { // strike a column of the stage, from above
      const ruler = h.type === 'ruler', W = ruler ? RULER_WARN : STICKS_WARN, on = ruler ? RULER_ON : STICKS_ON, rest = ruler ? RULER_REST : STICKS_REST;
      const n = Math.floor((tick - h.at) / h.period), t = tick - h.at - n * h.period, since = t - W;
      const x = ruler ? h.xs[Math.floor(chance(sv[0], n) * h.xs.length)] : sv[1] - h.w / 2;
      return { x, y: h.y, w: h.w, h: h.h, n, t, on: n >= 0 && since >= 0 && since < on, warn: n >= 0 && since < 0 ? (t + 1) / W : 0,
        // how far down it is drawn, 0..1: raised slowly, down in a blink
        down: n < 0 || since < -4 ? 0 : since < 0 ? (since + 5) / 5 : since < on + rest ? 1 : Math.max(0, 1 - (since - on - rest) / 30) };
    }
    if (h.type === 'broth') return { x: h.x, y: h.y, w: h.w, h: h.h, on: true, warn: 0 };
    if (h.type === 'floors') return { on: false, warn: 0, ...NR.floorAt(tick, sv) };
    if (h.type === 'ball') {
      const a = h.amp * Math.sin((tick / h.period) * TAU);
      return { x: h.x + Math.sin(a) * h.len, y: h.y + Math.cos(a) * h.len, r: h.r, on: true };
    }
    if (h.type === 'saw') {
      const k = Math.sin((tick / h.period) * TAU + (h.phase || 0));
      return { x: h.x + (h.ax || 0) * k, y: h.y + (h.ay || 0) * k, r: h.r, on: true };
    }
    if (h.type === 'lava') {
      // Stays low for most of the cycle, then surges.
      const s = Math.max(0, Math.sin((tick / h.period) * TAU - 0.9));
      return { x: -600, y: NR.lerp(h.lo, h.hi, s * s * (3 - 2 * s)), w: 2800, h: 900, on: true, warn: s };
    }
    if (h.type === 'laser') {
      const t = (tick + h.period - h.at) % h.period;
      const on = t >= LASER_WARN && t < LASER_WARN + LASER_ON;
      return { x: h.x, y: h.y, w: h.w, h: h.h, on, warn: t < LASER_WARN ? t / LASER_WARN : 0 };
    }
    if (h.type === 'geyser') { // h.y is where it comes out, h.h how high it reaches
      const t = (tick + h.period - h.at) % h.period, since = t - GEYSER_WARN;
      const on = since >= 0 && since < GEYSER_ON, tall = on ? h.h * Math.min(1, (since + 1) / 6, (GEYSER_ON - since) / 10) : 0;
      return { x: h.x, y: h.y - tall, w: h.w, h: tall, on, warn: t < GEYSER_WARN ? t / GEYSER_WARN : 0 };
    }
    if (h.type === 'train') { // crosses the whole stage, from alternate sides
      const n = Math.floor((tick - h.at) / h.period), t = tick - h.at - n * h.period, dir = n % 2 ? -1 : 1;
      const gone = (t - TRAIN_WARN) * TRAIN_SPEED, on = n >= 0 && gone >= 0 && gone < NR.C.W + 800 + h.len;
      return { x: dir > 0 ? gone - h.len - 400 : NR.C.W + 400 - gone, y: h.y, w: h.len, h: h.h, dir, on, warn: n >= 0 && t < TRAIN_WARN ? (t + 1) / TRAIN_WARN : 0 };
    }
    if (h.type === 'wind') {
      const t = tick % h.period, dir = Math.floor(tick / h.period) % 2 ? -1 : 1, from = h.period * 0.5, calm = h.period * 0.34;
      const k = NR.clamp(Math.min((t - from) / 30, (h.period - t) / 30), 0, 1);
      return { on: false, dir, push: dir * k * h.force, warn: t > calm && t < from ? (t - calm) / (from - calm) : 0 };
    }
    return { on: false }; // icicles are spawned as projectiles by the simulation
  };
})(globalThis.NR);
