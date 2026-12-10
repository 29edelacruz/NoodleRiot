/* Headless checks of the rules and physics. Run with: npm test */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const NR = require('../load-shared.js');
const { C, ST, BTN } = NR;

const duel = (stage = 'yard', extra = {}) => new NR.Sim({ stage, seed: 7, rules: { mode: 'rounds', target: 3 }, roster: [{ id: 0, slot: 0 }, { id: 1, slot: 1 }], ...extra });
const run = (sim, n, inputs = {}) => { for (let i = 0; i < n; i++) sim.step(typeof inputs === 'function' ? inputs(i) : inputs); };
const place = (f, x, y) => { Matter.Body.setPosition(f.body, { x, y }); Matter.Body.setVelocity(f.body, { x: 0, y: 0 }); };

// A long flat floor, so heavy knockback cannot end the round early.
NR.STAGES.lab = { name: 'Lab', gravity: 1, solids: [[-200, 700, 2000, 400]], planks: [], hazards: [], props: [], spawns: [[300, 650], [600, 650]] };

test('fighters settle upright on the ground on every stage', () => {
  for (const stage of NR.STAGE_IDS) {
    const sim = duel(stage);
    run(sim, C.COUNTDOWN - 5);
    for (const f of sim.fighters) {
      assert.equal(f.st, ST.ACTIVE, stage);
      assert.ok(f.ground, `${stage}: fighter ${f.id} is standing`);
      assert.ok(Math.abs(f.body.angle) < 0.01);
    }
  }
});

test('running and jumping reach the expected speed and height', () => {
  const sim = duel(); run(sim, C.COUNTDOWN);
  const f = sim.fighters[0];
  run(sim, 25, { 0: { m: BTN.R, a: 0 } });
  assert.ok(Math.abs(f.body.velocity.x - C.RUN) < 0.5, `speed ${f.body.velocity.x}`);
  place(f, 600, 663); run(sim, 5);
  const y0 = f.body.position.y; let top = y0;
  for (let i = 0; i < 45; i++) { sim.step({ 0: { m: BTN.U, a: 0 } }); top = Math.min(top, f.body.position.y); }
  assert.ok(y0 - top > 140 && y0 - top < 180, `jump height ${y0 - top}`);
});

test('planks: jump up through, stand, drop down', () => {
  const sim = duel(); run(sim, C.COUNTDOWN);
  const f = sim.fighters[0];
  place(f, 400, 663); run(sim, 5);
  run(sim, 70, (i) => ({ 0: { m: i < 30 ? BTN.U : 0, a: 0 } }));
  assert.ok(Math.abs(f.body.position.y - (565 - C.HULL_H / 2)) < 2, `on plank, y=${f.body.position.y}`);
  run(sim, 60, (i) => ({ 0: { m: i < 4 ? BTN.D : 0, a: 0 } }));
  assert.ok(f.body.position.y > 650, 'dropped through');
});

test('punch hurts, kick knocks down, and the victim gets back up', () => {
  const sim = duel(); run(sim, C.COUNTDOWN);
  const [a, b] = sim.fighters;
  place(a, 400, 663); place(b, 440, 663); run(sim, 3);
  run(sim, 12, (i) => ({ 0: { m: i === 0 ? BTN.ATK : 0, a: 0 } }));
  assert.ok(b.hp < 100, 'punch landed');
  run(sim, 40); place(a, 400, 663); place(b, 440, 663); sim.items = []; run(sim, 3);
  run(sim, 14, (i) => ({ 0: { m: i === 0 ? BTN.GRAB : 0, a: 0 } }));
  assert.equal(b.st, ST.RAGDOLL, 'kick ragdolls');
  run(sim, 180);
  assert.equal(b.st, ST.ACTIVE, 'recovered');
  assert.ok(Math.abs(b.body.angle) < 0.01 && b.ground, 'standing again');
});

test('every weapon can be picked up, used on someone, and thrown', () => {
  for (const k of NR.SPAWNABLE) {
    const w = NR.WEAPONS[k], sim = duel('lab'); run(sim, C.COUNTDOWN);
    sim.nextDrop = 1e9;
    const [a, b] = sim.fighters;
    const gap = w.kind === 'melee' ? w.reach - 10 : 190;
    place(a, 350, 663); place(b, 350 + gap, 663); run(sim, 3);
    sim.addItem(k, 350, 670); run(sim, 2);
    run(sim, 10, (i) => ({ 0: { m: i === 0 ? BTN.GRAB : 0, a: 0 } }));
    assert.equal(a.weapon, k, `picked up ${k}`);
    run(sim, 130, (i) => ({ 0: { m: i === 0 ? BTN.ATK : 0, a: 0 } }));
    assert.ok(b.hp < 100, `${k} did damage`);
    if (a.weapon) {
      run(sim, 40); place(a, 350, 663); place(b, 560, 663); if (b.st === ST.RAGDOLL) sim.standUp(b);
      b.hp = 100; run(sim, 20); place(b, 560, 663);
      run(sim, 30, (i) => ({ 0: { m: i === 0 ? BTN.GRAB : 0, a: 0 } }));
      assert.equal(a.weapon, null, `threw ${k}`);
      assert.ok(b.hp < 100, `thrown ${k} hit`);
    }
  }
});

test('falling off counts as a death and ends the round', () => {
  const sim = duel(); run(sim, C.COUNTDOWN);
  place(sim.fighters[1], 800, 800); run(sim, 60);
  assert.equal(sim.fighters[1].st, ST.GONE);
  assert.ok(sim.over); assert.equal(sim.winner, 0);
});

test('lives mode respawns until lives run out', () => {
  const sim = duel('yard', { rules: { mode: 'lives', target: 2 } }); run(sim, C.COUNTDOWN);
  const f = sim.fighters[1];
  place(f, 800, 800); run(sim, 60); assert.equal(f.lives, 1); assert.ok(!sim.over);
  run(sim, C.RESPAWN + 5); assert.equal(f.st, ST.ACTIVE); assert.equal(f.hp, 100);
  f.inv = 0; place(f, 800, 800); run(sim, 60); assert.ok(sim.over);
});

test('snapshots survive packing', () => {
  const sim = duel(); run(sim, 400);
  const s = sim.snapshot(), r = NR.unpackSnap(JSON.parse(JSON.stringify(NR.packSnap(s))));
  assert.equal(r.tick, s.tick); assert.equal(r.f.length, 2); assert.equal(r.i.length, s.i.length);
  assert.ok(Math.abs(r.f[0].x - s.f[0].x) < 0.1);
});

test('four-bot matches finish on every stage without physics blowing up', () => {
  for (const stage of NR.STAGE_IDS) for (const mode of ['rounds', 'lives']) {
    const roster = [0, 1, 2, 3].map((i) => ({ id: i, slot: i, name: 'b' + i, bot: i % 2 ? 'hard' : 'normal' }));
    const match = new NR.Match({ roster, rules: { mode, target: 2 }, stage, seed: 42 });
    const causes = {}; let ticks = 0, worst = 0; const t0 = performance.now();
    while (!match.done && ticks < 60 * 60 * 12) {
      match.step({}); ticks++;
      for (const e of match.sim.drainEvents()) if (e.t === 'ko') causes[e.k] = (causes[e.k] || 0) + 1;
      for (const f of match.sim.fighters) {
        assert.ok(Number.isFinite(f.body.position.x + f.body.position.y + f.body.angle), `${stage}: finite`);
        worst = Math.max(worst, f.body.speed);
      }
    }
    assert.ok(match.done, `${stage}/${mode} finished`);
    console.log(`${stage}/${mode}: ${match.round} rounds, ${(ticks / 60).toFixed(0)}s game time, ${((performance.now() - t0) / ticks).toFixed(3)}ms/tick, KOs ${JSON.stringify(causes)}`);
  }
});

/** Two fighters in the lab, the first holding steel balls. */
function steelDuel(gap = 260) {
  const sim = duel('lab'); run(sim, C.COUNTDOWN); sim.nextDrop = 1e9;
  const [a, b] = sim.fighters;
  place(a, 400, 663); place(b, 400 + gap, 663); run(sim, 3);
  a.weapon = 'steel'; a.ammo = 2;
  return { sim, a, b };
}
const press = (m) => (i) => ({ 0: { m: i === 0 ? m : 0, a: 0 } });

test('steel ball: drills, spins the victim off their feet, and returns to the hand', () => {
  const { sim, a, b } = steelDuel();
  const seen = new Set(); let spin = 0, bites = 0;
  run(sim, 110, (i) => {
    for (const s of sim.shots) seen.add(s.mode);
    for (const e of sim.drainEvents()) if (e.t === 'hit' && e.k === 'ball') bites++;
    if (b.st === ST.RAGDOLL) spin = Math.max(spin, Math.abs(b.body.angularVelocity));
    return press(BTN.ATK)(i);
  });
  assert.deepEqual([...seen].sort(), [0, 1, 2], 'flew, drilled, returned');
  assert.ok(bites >= 3, `${bites} bites`);
  assert.ok(spin > 0.3, `spin ${spin}`);
  assert.ok(b.hp < 85 && b.hp > 60, `hp ${b.hp}`);
  assert.equal(a.ammo, 2, 'caught'); assert.equal(sim.shots.length, 0);
});

test('steel balls: both away means fists, grab recalls, and none are ever duplicated', () => {
  const { sim, a, b } = steelDuel(900);
  run(sim, NR.WEAPONS.steel.cd + 2, press(BTN.ATK)); run(sim, 4, press(BTN.ATK));
  assert.equal(a.ammo, 0); assert.equal(sim.shots.length, 2); assert.equal(a.weapon, 'steel');
  run(sim, 2, press(BTN.GRAB));
  assert.ok(sim.shots.every((s) => s.mode === NR.BALL.RETURN), 'recalled');
  run(sim, 80); assert.equal(a.ammo, 2);

  // The thrower lets go while one is in the air: it lands as something anyone can pick up.
  run(sim, 4, press(BTN.ATK));
  sim.throwWeapon(a, 'drop'); run(sim, 150);
  assert.equal(a.weapon, null); assert.equal(sim.shots.length, 0);
  assert.equal(sim.items.filter((i) => i.k === 'steel').reduce((n, i) => n + i.ammo, 0), 2, 'two balls in the world');

  // Knocked out with both in the air: same.
  sim.items.slice().forEach((i) => sim.removeItem(i));
  a.weapon = 'steel'; a.ammo = 0; sim.addShot('ball', 600, 500, 5, 0, a.id, 4, 1); sim.kill(a, 'test'); run(sim, 130);
  assert.equal(sim.items.filter((i) => i.k === 'steel').length, 1); assert.ok(b.hp > 0);
});

test('skins: anything becomes a valid skin, and bots avoid colours people wear', () => {
  for (const junk of [null, 5, 'x', [], { body: '#000000' }, { hat: 'constructor' }]) {
    const k = NR.cleanSkin(junk, 2);
    assert.ok(NR.isHex(k.body) && NR.isHex(k.accent) && Object.hasOwn(NR.SKINS.hats, k.hat) && Object.hasOwn(NR.SKINS.eyes, k.eyes) && Object.hasOwn(NR.SKINS.patterns, k.pattern));
    assert.ok(NR.luminance(k.body) >= 0.13, 'never too dark to see');
  }
  const blue = NR.LOOKS[1].skin.body, [me, bot] = NR.assignSkins([{ skin: { ...NR.LOOKS[0].skin, body: blue } }, { bot: 'easy' }, null, null]);
  assert.equal(me.body, blue); assert.notEqual(bot.body, blue);
  const two = NR.assignSkins([{ skin: null }, { skin: { ...NR.LOOKS[1].skin, body: NR.LOOKS[0].skin.body } }]);
  assert.equal(two[1].body, NR.LOOKS[0].skin.body); assert.notEqual(two[0].body, two[1].body, 'a default look gives way to a chosen one');
});

test('slots: 2 to 8, and resizing never loses a person', () => {
  assert.deepEqual([1, 2, 5.4, 8, 99, 'x', null, undefined, NaN, Infinity].map((n) => NR.cleanSize(n)), [2, 2, 5, 8, 8, 4, 4, 4, 4, 4]);
  const P = (id) => ({ id }), bot = { bot: 'easy' };
  assert.deepEqual(NR.resizeSlots([P(1), bot, null, P(2)], 2), [P(1), P(2)], 'a person takes the bot\'s place');
  assert.deepEqual(NR.resizeSlots([bot, null, P(1), P(2), P(3)], 2).filter((s) => s && s.id).length, 3);
  assert.deepEqual(NR.resizeSlots([P(1), bot], 4), [P(1), bot, null, null]);
  assert.equal(NR.LOOKS.length, NR.MAX_SLOTS);
  assert.equal(new Set(NR.assignSkins(NR.LOOKS.map(() => ({ bot: 'easy' }))).map((s) => s.body)).size, 8, 'eight bots, eight colours');
});

test('eight fighters start unhurt and apart on every stage, and matches finish', () => {
  for (const stage of NR.STAGE_IDS) {
    const roster = NR.LOOKS.map((l, i) => ({ id: i, slot: i, name: l.name }));
    const sim = new NR.Sim({ stage, roster, rules: { mode: 'rounds', target: 1 }, seed: 3 });
    while (sim.tick < C.COUNTDOWN) sim.step({});
    for (const f of sim.fighters) {
      assert.ok(f.hp === 100 && f.st === 0 && f.ground, `${stage}: slot ${f.slot} hp ${f.hp} state ${f.st}`);
      for (const o of sim.fighters) if (o !== f) assert.ok(Math.hypot(o.body.position.x - f.body.position.x, o.body.position.y - f.body.position.y) > 80, `${stage}: ${f.slot} and ${o.slot} too close`);
    }
    const m = new NR.Match({ roster: roster.map((r) => ({ ...r, bot: 'normal' })), rules: { mode: 'rounds', target: 1 }, stage, seed: 5 });
    for (let t = 0; !m.done && t < 60 * 400; t++) { m.step({}); m.sim.drainEvents(); for (const f of m.sim.fighters) assert.ok(Number.isFinite(f.body.position.x)); }
    assert.ok(m.done, stage + ' finished');
  }
});

/** Two fighters on a flat floor, past the countdown, with no weapons dropping in. */
function lab(gap = 300) {
  const sim = duel('lab'); run(sim, C.COUNTDOWN); sim.nextDrop = 1e9;
  const [a, b] = sim.fighters; place(a, 400, 663); place(b, 400 + gap, 663); run(sim, 4); sim.drainEvents();
  return { sim, a, b };
}

test('second jump: once per landing, lower than the first', () => {
  const { sim, a } = lab(), y0 = a.body.position.y;
  const apex = (script) => { let top = 1e9; run(sim, 140, (i) => { top = Math.min(top, a.body.position.y); return { 0: { m: script(i) ? BTN.U : 0, a: 0 } }; }); return top; };
  const one = y0 - apex((i) => i < 30);
  // Second press right at the top of the first jump, third press later: no effect.
  const two = y0 - apex((i) => i < 20 || (i >= 24 && i < 50)), three = y0 - apex((i) => i < 20 || (i >= 24 && i < 50) || (i >= 54 && i < 70));
  const extra = two - one;
  assert.ok(extra > 60 && extra < one * 0.75, `first ${one}, second adds ${extra}`);
  assert.ok(Math.abs(three - two) < 1, 'no third jump');
  run(sim, 60); assert.equal(a.air, 1, 'back after landing');
});

test('a perfectly timed second jump turns a knockdown into a nudge, but still hurts', () => {
  const hit = (wait) => {
    const { sim, a, b } = lab();
    run(sim, 14, { 0: { m: BTN.U, a: 0 } }); run(sim, 2);
    run(sim, 1 + wait, (i) => ({ 0: { m: i === 0 ? BTN.U : 0, a: 0 } }));
    const vx = a.body.velocity.x; sim.drainEvents();
    sim.damage(a, 20, 15, -5, b.id, 'mallet');
    return { hp: a.hp, st: a.st, dv: Math.abs(a.body.velocity.x - vx), saved: sim.drainEvents().some((e) => e.t === 'save'), sim, a };
  };
  const good = hit(3), late = hit(C.SAVE + 4);
  assert.deepEqual([good.hp, good.st, good.saved], [80, ST.ACTIVE, true]); assert.ok(good.dv > 0.5 && good.dv < 3, `nudge ${good.dv}`);
  assert.deepEqual([late.hp, late.st, late.saved], [80, ST.RAGDOLL, false]);
  // Only people: the scenery is not impressed. And it does not save a life.
  const { sim, a, b } = lab(); a.brace = 5; sim.damage(a, 10, 15, 0, null, 'saw'); assert.equal(a.st, ST.RAGDOLL);
  b.brace = 5; sim.damage(b, 200, 15, 0, a.id, 'mallet'); assert.equal(b.st, ST.DEAD);
});

test('going limp: press to flop, hold to stay down, keeps the weapon, and fuses keep burning', () => {
  const { sim, a } = lab();
  a.weapon = 'steel'; a.ammo = 2;
  run(sim, 1, { 0: { m: BTN.LIMP, a: 0 } }); assert.equal(a.st, ST.RAGDOLL); assert.equal(a.hp, 100);
  run(sim, 200, { 0: { m: BTN.LIMP, a: 0 } }); assert.equal(a.st, ST.RAGDOLL, 'held');
  run(sim, 20); assert.equal(a.st, ST.ACTIVE, 'let go');
  assert.equal(a.ammo, 2, 'no steel ball lost: nobody hit them'); assert.ok(!sim.items.some((i) => i.k === 'steel'));
  run(sim, 20); a.weapon = 'bomb'; a.ammo = 1; a.fuse = 30;
  run(sim, 40, { 0: { m: BTN.LIMP, a: 0 } }); assert.ok(a.hp < 100, 'lying on a lit bomb does not put it out');

  const early = duel('lab'); run(early, 20, { 0: { m: BTN.LIMP, a: 0 } }); assert.equal(early.fighters[0].st, ST.ACTIVE, 'not during the countdown');
});

test('steel balls: a knockdown drops exactly one, which can be picked up again', () => {
  const balls = (sim) => sim.items.filter((i) => i.k === 'steel').reduce((n, i) => n + i.ammo, 0);
  const { sim, a, b } = lab(500);
  a.weapon = 'steel'; a.ammo = 2;
  sim.damage(a, 5, 3, 0, b.id, 'fists'); assert.equal(a.ammo, 2, 'a light hit does not');
  sim.damage(a, 5, 18, -5, b.id, 'bat'); sim.damage(a, 5, 18, -5, b.id, 'bat');
  assert.deepEqual([a.st, a.weapon, a.ammo, balls(sim)], [ST.RAGDOLL, 'steel', 1, 1], 'one per knockdown, however hard');
  run(sim, 160); assert.equal(a.st, ST.ACTIVE);
  const it = sim.items.find((i) => i.k === 'steel'); place(a, it.body.position.x, 663); run(sim, 2);
  run(sim, 3, (i) => ({ 0: { m: i === 0 ? BTN.GRAB : 0, a: 0 } }));
  assert.deepEqual([a.ammo, balls(sim)], [2, 0], 'picked up');

  // With both in the air, one of those is lost instead.
  a.ammo = 0; a.hp = 100; place(b, 1500, 663);
  for (const vx of [4, 6]) sim.addShot('ball', a.body.position.x + 60, 560, vx, -2, a.id, 3, 1);
  sim.damage(a, 1, 12, -4, b.id, 'bat'); run(sim, 200);
  assert.deepEqual([a.weapon, a.ammo, balls(sim), sim.shots.length], ['steel', 1, 1, 0]);

  const all = NR.SPAWNABLE.reduce((n, k) => n + NR.WEAPONS[k].odds, 0);
  assert.ok(NR.WEAPONS.steel.odds / all < 0.03, 'rare'); assert.ok(NR.SPAWNABLE.every((k) => NR.WEAPONS[k].odds >= NR.WEAPONS.steel.odds), 'the rarest');
});

test('new weapons: whip pulls, pan bounces shots back, chopsticks pierce, mochi sticks', () => {
  const arm = (f, k) => { const w = NR.WEAPONS[k]; f.weapon = k; f.ammo = w.kind === 'melee' ? w.uses : w.ammo; };
  const atk = (i) => ({ 0: { m: i === 0 ? BTN.ATK : 0, a: 0 }, 1: { m: 0, a: Math.PI } });

  let { sim, a, b } = lab(115); arm(a, 'whip'); let x = b.body.position.x;
  run(sim, 24, atk); assert.ok(b.hp < 100 && b.body.position.x < x - 10, 'pulled closer');

  ({ sim, a, b } = lab(300)); arm(a, 'pistol'); arm(b, 'pan');
  run(sim, 40, atk); assert.equal(b.hp, 100); assert.ok(a.hp < 100, 'the shooter is hit'); assert.equal(b.ammo, NR.WEAPONS.pan.uses - 1);
  ({ sim, a, b } = lab(300)); arm(a, 'pistol'); arm(b, 'pan');
  run(sim, 40, (i) => ({ ...atk(i), 1: { m: 0, a: 0 } })); assert.ok(b.hp < 100, 'not from behind');

  sim = new NR.Sim({ stage: 'lab', seed: 1, rules: { mode: 'rounds', target: 1 }, roster: [0, 1, 2].map((i) => ({ id: i, slot: i })) });
  run(sim, C.COUNTDOWN); sim.nextDrop = 1e9; sim.fighters.forEach((f, i) => place(f, 300 + i * 160, 663)); run(sim, 3); arm(sim.fighters[0], 'bow');
  run(sim, 30, atk); assert.ok(sim.fighters[1].hp < 100 && sim.fighters[2].hp < 100, 'through one into the next');

  ({ sim, a, b } = lab(200)); arm(a, 'mortar');
  run(sim, 30, atk); const s = sim.shots[0]; assert.equal(s.stuck.ref, b); assert.equal(b.hp, 100, 'not yet');
  place(b, 900, 663); run(sim, 3); assert.ok(Math.abs(s.x - b.body.position.x) < 40, 'comes along');
  run(sim, 80); assert.ok(b.hp < 90, 'pop'); assert.equal(a.hp, 100);
});

test('new stages: trains, geysers, gusts and awnings do what they say', () => {
  let sim = duel('metro'), f = sim.fighters[0], o = sim.fighters[1]; run(sim, C.COUNTDOWN);
  const h = NR.STAGES.metro.hazards[0]; place(f, 800, 700); place(o, 800, 560);
  let warned = 0; while (!NR.hazardAt(h, sim.tick).on) { if (NR.hazardAt(h, sim.tick).warn) warned++; sim.step({}); }
  assert.ok(warned > 90, 'a fair warning'); assert.equal(f.hp, 100);
  sim.drainEvents(); run(sim, 70);
  const struck = sim.drainEvents().filter((e) => e.t === 'hit' && e.k === 'train').map((e) => e.id); // it may also send a barrel flying into someone
  assert.ok(struck.includes(f.id), 'on the track'); assert.ok(!struck.includes(o.id), 'on the platform');

  sim = duel('springs'); f = sim.fighters[0]; run(sim, C.COUNTDOWN); const g = NR.STAGES.springs.hazards[2]; place(f, g.x + g.w / 2, 650);
  let top = 1e9; run(sim, g.period, () => { top = Math.min(top, f.body.position.y); return {}; }); assert.ok(top < 480 && f.hp < 100, `thrown up to ${top}`);

  sim = duel('gale'); f = sim.fighters[0]; run(sim, C.COUNTDOWN); const seen = new Set();
  for (let i = 0; i < 1300; i++) { const w = NR.windAt(sim.stage, i); assert.ok(Math.abs(w) <= 1); if (Math.abs(w) === 1) seen.add(w); } assert.equal(seen.size, 2, 'both ways');
  while (NR.windAt(sim.stage, sim.tick) < 1) { place(f, 800, 100); sim.step({}); } run(sim, 18); assert.ok(f.body.velocity.x > 2, 'blown along');

  sim = duel('market'); f = sim.fighters[0]; run(sim, C.COUNTDOWN); const p = NR.STAGES.market.planks[0];
  const drop = (m) => { place(f, p.x + p.w / 2, p.y - 150); let up = 0; run(sim, 60, () => { up = Math.min(up, f.body.velocity.y); return { 0: { m, a: 0 } }; }); return up; };
  assert.ok(drop(0) < -14, 'bounces'); run(sim, 10); assert.ok(drop(BTN.D) > -3, 'hold down to land softly');
});
