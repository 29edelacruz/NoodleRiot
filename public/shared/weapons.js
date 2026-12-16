/*
 * weapons.js: every weapon is a row of numbers. To add one, add a row here and
 * a drawing for it in client/art.js; the simulation and bots pick it up.
 *
 * kind 'melee':  swings an arc (or thrusts, if stab) once per press.
 *   wind / act / rec   ticks of wind-up, damaging swing, and recovery
 *   arc                radians swept; reach is measured from the shoulder
 *   uses               hits before it breaks
 *   pull               yanks people toward you instead of away
 *   guard              held up, it bounces shots from the front back at whoever fired
 * kind 'gun':    fires projectiles of type `shot`.
 *   cd                 ticks between shots; auto = hold to keep firing
 *   range              how far away bots bother to use it
 *   returns            the shot comes back to the hand (see Sim.stepBall)
 *   max                how many you can carry, collecting more (ammo is how many come in one drop)
 * kind 'bomb':   attack lights the fuse and throws it.
 *
 * thr = damage when the weapon itself is thrown at someone.
 * w/h = size of the physics body while it lies on the floor.
 */
(function (NR) {
  'use strict';

  NR.WEAPONS = {
    // --- bare hands (never spawned) ---
    fists:   { name: 'Fists', kind: 'melee', stab: true, dmg: 7, kb: 4.2, reach: 44, rad: 12, wind: 3, act: 5, rec: 8, uses: Infinity },
    kick:    { name: 'Kick', kind: 'melee', stab: true, dmg: 5, kb: 12, reach: 50, rad: 13, wind: 6, act: 6, rec: 16, uses: Infinity },

    // --- melee ---
    bat:     { name: 'Bat', kind: 'melee', dmg: 16, kb: 13, reach: 66, rad: 9, arc: 2.5, wind: 6, act: 7, rec: 13, uses: 10, thr: 14, w: 54, h: 9, odds: 10 },
    blade:   { name: 'Cleaver', kind: 'melee', dmg: 20, kb: 6.5, reach: 60, rad: 9, arc: 2.2, wind: 4, act: 5, rec: 11, uses: 9, thr: 28, w: 46, h: 12, odds: 10 },
    spear:   { name: 'Skewer', kind: 'melee', stab: true, dmg: 18, kb: 8, reach: 100, rad: 9, wind: 6, act: 6, rec: 13, uses: 10, thr: 34, w: 88, h: 7, odds: 8 },
    mallet:  { name: 'Mallet', kind: 'melee', dmg: 32, kb: 19, reach: 70, rad: 15, arc: 3.0, wind: 14, act: 7, rec: 20, uses: 6, thr: 20, slow: 0.82, w: 58, h: 22, odds: 7 },
    whip:    { name: 'Noodle Whip', kind: 'melee', pull: true, dmg: 11, kb: 9, reach: 128, rad: 9, arc: 1.5, wind: 9, act: 6, rec: 15, uses: 13, thr: 10, w: 32, h: 14, odds: 8 },
    pan:     { name: 'Frying Pan', kind: 'melee', guard: true, dmg: 19, kb: 12, reach: 58, rad: 13, arc: 2.3, wind: 7, act: 6, rec: 13, uses: 10, thr: 20, w: 52, h: 14, odds: 8 },
    fan:     { name: 'Storm Fan', kind: 'melee', dmg: 5, kb: 15, reach: 82, rad: 28, arc: 1.8, wind: 10, act: 6, rec: 22, uses: 8, thr: 10, w: 44, h: 16, odds: 7 },

    // --- guns ---
    pistol:  { name: 'Pepperbox', kind: 'gun', shot: 'bullet', dmg: 16, kb: 4, speed: 26, spread: 0.03, n: 1, cd: 14, ammo: 10, recoil: 1.2, len: 30, thr: 12, w: 28, h: 14, odds: 11 },
    scatter: { name: 'Scattergun', kind: 'gun', shot: 'pellet', dmg: 7, kb: 3.1, speed: 23, spread: 0.2, n: 7, range: 330, cd: 38, ammo: 5, recoil: 8, len: 44, thr: 14, w: 48, h: 12, odds: 8 },
    rattler: { name: 'Rattler', kind: 'gun', shot: 'bullet', auto: true, dmg: 5, kb: 2.3, speed: 24, spread: 0.1, n: 1, cd: 5, ammo: 34, recoil: 0.8, len: 36, thr: 12, w: 38, h: 15, odds: 8 },
    disc:    { name: 'Lid Flinger', kind: 'gun', shot: 'disc', dmg: 20, kb: 8, speed: 14, spread: 0.02, n: 1, cd: 26, ammo: 6, recoil: 2, len: 38, thr: 12, w: 42, h: 15, odds: 8 },
    rocket:  { name: 'Kettle Cannon', kind: 'gun', shot: 'rocket', dmg: 40, kb: 17, speed: 9, spread: 0.01, n: 1, cd: 55, ammo: 3, recoil: 7, len: 46, thr: 16, slow: 0.88, w: 58, h: 18, odds: 5 },
    torch:   { name: 'Sugar Torch', kind: 'gun', shot: 'flame', auto: true, dmg: 3, kb: 0, speed: 11, spread: 0.16, n: 1, range: 175, cd: 3, ammo: 70, recoil: 0, len: 36, thr: 12, w: 38, h: 16, odds: 7 },
    mortar:  { name: 'Mochi Mortar', kind: 'gun', shot: 'mochi', dmg: 30, kb: 14, speed: 15, spread: 0.03, n: 1, range: 520, cd: 34, ammo: 3, recoil: 3, len: 38, thr: 14, w: 44, h: 18, odds: 7 },
    bow:     { name: 'Chopstick Bow', kind: 'gun', shot: 'stick', dmg: 27, kb: 8, speed: 29, spread: 0.01, n: 1, cd: 46, ammo: 6, recoil: 1, len: 26, thr: 10, w: 24, h: 46, odds: 8 },

    // --- throwable ---
    // Rare, but each drop carries 3 and you can collect up to 8.
    steel:   { name: 'Steel Balls', kind: 'gun', shot: 'ball', returns: true, dmg: 4, kb: 1.4, speed: 16, spread: 0.01, n: 1, cd: 26, ammo: 3, max: 8, recoil: 0.6, len: 26, thr: 14, w: 30, h: 15, odds: 1.5 },
    // --- Tung Tung Tung Sahur (see Sim.stepPieces): never spawned as weapons ---
    sahurbat: { name: 'Sahur’s Bat', kind: 'melee', dmg: 30, kb: 19, reach: 96, rad: 17, arc: 2.9, wind: 9, act: 8, rec: 15, uses: Infinity, thr: 0, w: 90, h: 18 },
    piece:   { name: 'Bat piece', kind: 'piece', ammo: 1, thr: 0, w: 30, h: 14 },
    // A power-up lying on the stage (see Sim.stepPowers); its ammo is 1 + its index in NR.POWERUPS.
    power:   { name: 'Power-up', kind: 'power', ammo: 1, thr: 0, w: 30, h: 30, round: true },

    bomb:    { name: 'Dumpling Bomb', kind: 'bomb', dmg: 45, kb: 18, fuse: 95, ammo: 1, thr: 8, w: 22, h: 22, round: true, odds: 8 }
  };

  NR.WEAPON_IDS = Object.keys(NR.WEAPONS);
  /** How many of a weapon one fighter can hold at once. */
  NR.carryMax = (w) => w.max || w.ammo;
  NR.SPAWNABLE = NR.WEAPON_IDS.filter((k) => NR.WEAPONS[k].odds);

  /** Power-ups (rules.powerups): touch one to use it. `bit` marks it in snapshots while it lasts. */
  NR.POWERUPS = [
    { k: 'heal', name: 'Noodle soup', about: '+40 health', color: '#ffb25e' },
    { k: 'speed', name: 'Chili rush', about: 'run faster', color: '#ff4b3e', bit: 1 },
    { k: 'jump', name: 'Spring socks', about: 'jump higher', color: '#2fc26e', bit: 2 },
    { k: 'power', name: 'Wasabi punch', about: 'hit harder', color: '#b7e34a', bit: 4 },
    { k: 'shield', name: 'Tofu shield', about: 'take half damage', color: '#dfe8f0', bit: 8 }
  ];
  NR.POWER_TIME = 10 * 60; // ticks a timed power-up lasts

  /** How projectiles behave once fired. */
  NR.SHOTS = {
    bullet: { r: 3, life: 70, grav: 0.02 },
    pellet: { r: 3, life: 20, grav: 0.04 },
    disc:   { r: 9, life: 170, grav: 0, bounces: 5 },
    // Steel ball: flies and ricochets, drills into whoever it meets (a bite every
    // `every` ticks, then a twist that spins them off their feet), then comes back.
    ball:   { r: 8, life: 70, grav: 0.04, bounces: 4, drill: 20, every: 5, twist: { dmg: 10, kb: 11, spin: 0.55 }, back: { dmg: 3, kb: 3 } },
    flame:  { r: 11, life: 16, grav: -0.05 },
    stick:  { r: 4, life: 75, grav: 0.09, pierce: true },                    // goes on through people
    mochi:  { r: 8, life: 240, grav: 0.3, stick: 70, blast: 110 },          // clings to what it hits, then pops
    rocket: { r: 8, life: 150, grav: 0, accel: 1.035, blast: 135 },
    icicle: { r: 9, life: 200, grav: 0.4, dmg: 26, kb: 7 }
  };

  /** The total length of a melee attack, in ticks. */
  NR.swingLength = (w) => w.wind + w.act + w.rec;

  /**
   * Where a melee weapon points `t` ticks into a swing. The simulation uses it
   * for hit detection and the renderer for drawing, so what you see is what hits.
   * `fc` is the facing direction, 1 or -1.
   */
  NR.swingAngle = (w, t, aim, fc) => {
    if (w.stab) return aim;
    const from = -w.arc * 0.6, to = w.arc * 0.4, rest = -0.7;
    let off;
    if (t < w.wind) off = NR.lerp(rest, from, t / w.wind);
    else if (t < w.wind + w.act) off = NR.lerp(from, to, (t - w.wind) / w.act);
    else off = NR.lerp(to, rest, Math.pow((t - w.wind - w.act) / w.rec, 2));
    return aim + off * fc;
  };

  /** How a melee weapon is held between attacks. */
  NR.restAngle = (w, aim, fc) => (w.stab || w.guard ? aim : NR.swingAngle(w, 0, aim, fc));

  /** How far a thrust is extended, 0..1. */
  NR.stabExtend = (w, t) => {
    if (t < w.wind) return -0.25 * (t / w.wind);
    if (t < w.wind + w.act) return Math.min(1, ((t - w.wind + 1) / w.act) * 1.6);
    return Math.max(0, 1 - (t - w.wind - w.act) / w.rec);
  };
})(globalThis.NR);
