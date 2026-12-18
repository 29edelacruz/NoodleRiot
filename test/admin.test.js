/*
 * The owner's powers: the key check, cheats in the simulation, and on a real
 * server: kicking, banning, unbanning, renaming, and inappropriate names.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const WebSocket = require('ws');
const NR = require('../load-shared.js');
const { startServer } = require('../server.js');
const { isBadName } = require('../moderation.js');

const { C, ST, BTN, CHEAT } = NR;
const KEY = 'nr-test-owner-key-0123456789abcdef', HASH = NR.ownerHash(KEY);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ the key

test('sha256 matches Node, and only the right key is the owner', () => {
  for (const s of ['', 'abc', 'x'.repeat(55), 'y'.repeat(64), 'héllo ✓', 'z'.repeat(300)]) {
    assert.equal(NR.sha256(s), crypto.createHash('sha256').update(s).digest('hex'));
  }
  assert.ok(NR.isOwnerKey(KEY, HASH));
  assert.ok(NR.isOwnerKey('  ' + KEY + '\n', HASH), 'stray spaces from pasting are fine');
  assert.ok(!NR.isOwnerKey(KEY + 'x', HASH));
  assert.ok(!NR.isOwnerKey(KEY, ''), 'no owner set: nobody is');
  assert.ok(!NR.isOwnerKey(undefined, HASH));
});

test('inappropriate names are spotted, ordinary ones are not', () => {
  for (const n of ['fuck', 'FuUuUck', 'f.u.c.k', 'sh1t', 'BigDick', 'n1gger', 'a$$hole', 'S E X', 'xXHitlerXx']) assert.ok(isBadName(n), n);
  for (const n of ['Chili', 'Cassie', 'Dickens', 'Sussex', 'Therapist', 'Assassin', 'Raccoon', 'Torpedo', 'Scrappy', 'Player 7', 'Nigeria']) assert.ok(!isBadName(n), n);
});

// ------------------------------------------------------------------- cheats

const NR_lab = { name: 'Lab', gravity: 1, solids: [[-200, 700, 2000, 400]], planks: [], hazards: [], props: [], spawns: [[300, 650], [600, 650]] };
const duel = () => {
  NR.STAGES.adminlab = NR_lab;
  return new NR.Sim({ stage: 'adminlab', seed: 3, rules: { mode: 'rounds', target: 3 }, roster: [{ id: 0, slot: 0 }, { id: 1, slot: 1 }] });
};
const run = (sim, n, inputs = {}) => { for (let i = 0; i < n; i++) sim.step(inputs); };

test('cheats: god mode, one-hit KOs, infinite ammo, speed and moon jump', () => {
  let sim = duel(); run(sim, C.COUNTDOWN);
  const [me, foe] = sim.fighters;
  me.ch = CHEAT.GOD;
  sim.damage(me, 40, 20, -10, foe.id, 'bat');
  assert.equal(me.hp, 100, 'god mode takes no damage');
  assert.equal(me.st, ST.ACTIVE, 'and is not knocked over');
  Matter.Body.setPosition(me.body, { x: 300, y: C.KILL_Y + 50 });
  sim.step({});
  assert.equal(me.st, ST.ACTIVE, 'falling off puts you back');
  assert.ok(me.body.position.y < C.H, 'on the stage');

  me.ch = CHEAT.POWER;
  sim.damage(foe, 1, 1, 0, me.id, 'fists');
  assert.ok(foe.st >= ST.DEAD, 'one hit knocks out');

  sim = duel(); run(sim, C.COUNTDOWN);
  const f = sim.fighters[0];
  f.ch = CHEAT.AMMO; sim.give(f, 'rattler');
  const full = f.ammo;
  for (let i = 0; i < 40; i++) sim.step({ 0: { m: BTN.ATK, a: 0 } });
  assert.equal(f.ammo, full, 'never runs dry');

  // Speed and jump height, with and without the cheats.
  const sprint = (bits) => { const s = duel(); run(s, C.COUNTDOWN); s.fighters[0].ch = bits; run(s, 25, { 0: { m: BTN.R, a: 0 } }); return s.fighters[0].body.velocity.x; };
  assert.ok(sprint(CHEAT.FAST) > sprint(0) * 1.5, 'super speed');
  const hop = (bits) => {
    const s = duel(); run(s, C.COUNTDOWN + 5); const g = s.fighters[0]; g.ch = bits;
    const y0 = g.body.position.y; let top = y0;
    for (let i = 0; i < 60; i++) { s.step({ 0: { m: BTN.U, a: 0 } }); top = Math.min(top, g.body.position.y); }
    return y0 - top;
  };
  assert.ok(hop(CHEAT.JUMP) > hop(0) * 1.6, 'moon jump');
});

test('owner actions: give, heal, knock out, skip the round; cheats last between rounds', () => {
  const m = new NR.Match({ roster: [{ id: 0, slot: 0, name: 'A' }, { id: 1, slot: 1, name: 'B', bot: 'easy' }], rules: { mode: 'rounds', target: 3 }, stage: 'yard', seed: 2 });
  for (let i = 0; i < C.COUNTDOWN; i++) m.step({});
  m.setCheats(0, CHEAT.GOD | CHEAT.FAST);
  m.ownerAction('give', 0, 'mallet');
  assert.equal(m.sim.fighter(0).weapon, 'mallet');
  m.ownerAction('give', 0, '__proto__'); m.ownerAction('give', 0, 'fists');
  assert.equal(m.sim.fighter(0).weapon, 'mallet', 'only real, droppable weapons');
  m.sim.fighter(0).hp = 30; m.ownerAction('heal', 0);
  assert.equal(m.sim.fighter(0).hp, 100);
  m.ownerAction('smite', 1);
  assert.ok(m.sim.fighter(1).st >= ST.DEAD);
  m.setCheats(1, 0);
  let what = null;
  for (let i = 0; i < 400 && what !== 'round'; i++) what = m.step({});
  assert.equal(what, 'round', 'next round');
  assert.equal(m.sim.fighter(0).ch, CHEAT.GOD | CHEAT.FAST, 'cheats carried over');
  m.ownerAction('skip');
  assert.ok(m.sim.over && m.sim.winner === null, 'skipped, nobody wins');
});

test('tricks for one or for everyone else: disarm, arm, shield, bring, launch, freeze', () => {
  NR.STAGES.adminlab = NR_lab;
  const m = new NR.Match({ roster: [{ id: 0, slot: 0, name: 'A' }, { id: 1, slot: 1, name: 'B' }, { id: 2, slot: 2, name: 'C' }], rules: { mode: 'rounds', target: 3 }, stage: 'adminlab', seed: 5 });
  for (let i = 0; i < C.COUNTDOWN + 10; i++) m.step({});
  const [me, b, c] = m.sim.fighters, act = (op, target) => m.ownerAction(op, target, '', 0);

  act('armall');
  assert.ok(me.weapon && b.weapon && c.weapon, 'everyone has a weapon');
  const mine = me.weapon;
  act('disarm', 1);
  assert.ok(!b.weapon && c.weapon, 'only the one');
  act('arm', 1); assert.ok(b.weapon);
  act('disarmall');
  assert.ok(!b.weapon && !c.weapon && me.weapon === mine, 'everyone but the owner');
  for (let i = 0; i < 30; i++) m.step({ 1: { m: i % 2 ? 0 : BTN.GRAB, a: 0 } });
  assert.ok(!b.weapon, 'and cannot grab it straight back');

  act('protect', 1);
  m.sim.damage(b, 50, 5, 0, 0, 'bat');
  assert.equal(b.hp, 100, 'shielded');

  act('bring', 1);
  assert.ok(Math.hypot(b.body.position.x - me.body.position.x, b.body.position.y - me.body.position.y) < 10, 'brought here');

  act('freezeall');
  assert.ok(b.stun > 0 && c.stun > 0 && !(me.stun > 0), 'all but the owner');
  act('launchall');
  assert.ok(b.body.velocity.y < -20 && c.body.velocity.y < -20, 'up they go');
  assert.equal(me.st, ST.ACTIVE);
  for (const op of ['disarm', 'arm', 'protect', 'bring']) { act(op, 'nobody'); act(op); } // unknown: nothing happens
  for (let i = 0; i < 120; i++) m.step({});
  for (const f of m.sim.fighters) assert.ok(Number.isFinite(f.body.position.x + f.body.position.y));
});

test('the owner messages and moves one person, and fills, starts and closes lobbies', { timeout: 20000 }, async () => {
  const srv = await startServer(0, { ownerHash: HASH }), url = `ws://127.0.0.1:${srv.port}/play`;
  try {
    const owner = client(url, { name: 'Boss', key: KEY, cid: 'boss-browser' }), host = client(url, { name: 'Host', cid: 'host-browser' }), guest = client(url, { name: 'Guest', cid: 'guest-browser' });
    for (const c of [owner, host, guest]) await c.until('welcome');
    const gid = guest.last('welcome').id;
    const adm = async (o) => { owner.send({ t: 'adm', ...o }); await wait(150); return owner.last('adm'); };
    host.send({ t: 'create', size: 4 });
    const id = (await host.until('entered')).id, lobby = srv.hall.lobbies.get(id);

    await adm({ op: 'tell', id: gid, msg: 'Hello there' });
    assert.deepEqual([guest.last('notice').msg, guest.last('notice').from], ['Hello there', 'owner']);
    assert.equal(host.last('notice'), undefined, 'nobody else sees it');

    await adm({ op: 'start', lobby: id });
    assert.ok(!lobby.match, 'one person is not a match');
    await adm({ op: 'move', id: gid, lobby: id });
    assert.equal((await guest.until('entered')).id, id);
    assert.equal(srv.hall.clients.get(gid).lobby, lobby);
    await adm({ op: 'move', id: gid, lobby: id }); // there already
    await adm({ op: 'move', id: gid, lobby: 999 });
    assert.equal(lobby.slots.filter((s) => s && s.id === gid).length, 1);

    await adm({ op: 'fill', lobby: id, bot: 'constructor' });
    assert.equal(lobby.slots.filter(Boolean).length, 2, 'only real bot skills');
    await adm({ op: 'fill', lobby: id, bot: 'easy' });
    assert.deepEqual(lobby.slots.slice(2).map((s) => s.bot), ['easy', 'easy']);
    let view = await adm({ op: 'start', lobby: id });
    assert.ok(lobby.match, 'started from outside the lobby');
    assert.equal(view.lobbies[0].playing, true);

    guest.send({ t: 'adm', op: 'closeall' }); await wait(100);
    assert.equal(srv.hall.lobbies.size, 1, 'not from others');
    view = await adm({ op: 'closeall' });
    assert.equal(view.lobbies.length, 0);
    assert.match((await guest.until('left')).msg, /closed every lobby/);
    assert.ok(view.log.length && view.log[0].at >= view.log[view.log.length - 1].at, 'a log, newest first');
  } finally { srv.close(); }
});

test('prediction learns the owner’s cheats from the server', () => {
  const sim = duel(); run(sim, C.COUNTDOWN);
  sim.fighters[0].ch = CHEAT.JUMP | CHEAT.FAST;
  const own = new NR.Sim({ stage: 'adminlab', roster: [{ id: 0, slot: 0 }], authoritative: false });
  own.importOwn(0, sim.exportOwn(0));
  assert.equal(own.fighter(0).ch, CHEAT.JUMP | CHEAT.FAST);
});

// ------------------------------------------------------------------- server

/** A bare WebSocket client that records what it is sent. */
function client(url, hello) {
  const ws = new WebSocket(url), msgs = [];
  const c = {
    ws, msgs, closed: false,
    send: (o) => ws.readyState === 1 && ws.send(JSON.stringify(o)),
    last: (t) => [...msgs].reverse().find((m) => m.t === t),
    async until(t, ms = 3000) { for (let w = 0; w < ms; w += 20) { const m = c.last(t); if (m) return m; await wait(20); } throw new Error(`no ${t} message`); }
  };
  ws.on('open', () => c.send(Object.assign({ t: 'hello', v: NR.PROTOCOL }, hello)));
  ws.on('message', (raw) => { const d = JSON.parse(raw); if (d.t !== 's') msgs.push(d); });
  ws.on('close', () => { c.closed = true; });
  return c;
}

test('the owner signs in, and only with the right key', { timeout: 15000 }, async () => {
  const srv = await startServer(0, { ownerHash: HASH });
  const url = `ws://127.0.0.1:${srv.port}/play`;
  try {
    const owner = client(url, { name: 'Boss', key: KEY, cid: 'boss-browser' });
    assert.equal((await owner.until('welcome')).admin, true);
    const later = client(url, { name: 'Later', cid: 'later-browser' });
    assert.equal((await later.until('welcome')).admin, false);
    later.send({ t: 'adm', op: 'list' }); await wait(150);
    assert.equal(later.last('adm'), undefined, 'admin commands are ignored from others');
    later.send({ t: 'owner', key: 'nr-not-the-key-000000000000' });
    assert.equal((await later.until('owner')).ok, false);
    later.send({ t: 'owner', key: KEY });
    await wait(150);
    assert.equal(later.msgs.filter((m) => m.t === 'owner').pop().ok, true, 'signing in later works too');
    owner.send({ t: 'adm', op: 'list' });
    const view = await owner.until('adm');
    assert.equal(view.players.length, 2);
  } finally { srv.close(); }
});

test('the owner can kick, ban and unban anyone, and hosts cannot kick the owner', { timeout: 20000 }, async () => {
  const srv = await startServer(0, { ownerHash: HASH });
  const url = `ws://127.0.0.1:${srv.port}/play`;
  try {
    const host = client(url, { name: 'Host', cid: 'host-browser' });
    await host.until('welcome');
    host.send({ t: 'create', size: 4 });
    const lobbyId = (await host.until('entered')).id;
    const owner = client(url, { name: 'Boss', key: KEY, cid: 'boss-browser' });
    const guest = client(url, { name: 'Guest', cid: 'guest-browser' });
    await owner.until('welcome'); await guest.until('welcome');
    owner.send({ t: 'enter', id: lobbyId }); guest.send({ t: 'enter', id: lobbyId });
    await wait(200);
    const ownerId = owner.last('welcome').id, guestId = guest.last('welcome').id, hostId = host.last('welcome').id;

    host.send({ t: 'kick', id: ownerId }); await wait(150);
    assert.ok(srv.hall.clients.get(ownerId).lobby, 'the host cannot remove the owner');

    // Kick: from the lobby, and the host cannot stop it.
    owner.send({ t: 'adm', op: 'kick', id: hostId }); await wait(150);
    assert.equal(srv.hall.clients.get(hostId).lobby, null, 'the owner removed the host');
    assert.match(host.last('left').msg, /owner/);

    // Ban: disconnected, and kept out when coming back from the same browser.
    owner.send({ t: 'adm', op: 'ban', id: guestId, hours: 24 });
    assert.match((await guest.until('error')).msg, /banned/);
    await wait(100);
    assert.ok(guest.closed);
    const again = client(url, { name: 'Guest', cid: 'guest-browser' });
    assert.match((await again.until('error')).msg, /banned/);
    const view = (owner.msgs.filter((m) => m.t === 'adm').pop());
    assert.equal(view.bans.length, 1);

    // Unban: can come back.
    owner.send({ t: 'adm', op: 'unban', ban: view.bans[0].id }); await wait(150);
    const back = client(url, { name: 'Guest', cid: 'guest-browser' });
    assert.ok(await back.until('welcome'));

    // Nobody can ban the owner.
    owner.send({ t: 'adm', op: 'ban', id: ownerId, hours: 0 }); await wait(150);
    assert.ok(!owner.closed);
  } finally { srv.close(); }
});

test('an inappropriate name becomes a fighter’s name; a second one is a 24-hour ban', { timeout: 15000 }, async () => {
  const srv = await startServer(0, { ownerHash: HASH });
  const url = `ws://127.0.0.1:${srv.port}/play`;
  const names = NR.LOOKS.map((l) => l.name);
  try {
    const rude = client(url, { name: 'FuCk3r', cid: 'rude-browser' });
    const r = await rude.until('renamed');
    assert.ok(names.includes(r.name), `renamed to ${r.name}`);
    assert.ok(names.includes(srv.hall.clients.get(rude.last('welcome').id).name));
    rude.ws.close(); await wait(100);

    const twice = client(url, { name: 'sh1thead', cid: 'rude-browser' });
    const e = await twice.until('error');
    assert.match(e.msg, /banned .* (24|23) more hours/);
    const ban = srv.hall.bans.active()[0];
    assert.ok(ban.until - Date.now() > 23.9 * 36e5 && ban.until - Date.now() <= 24 * 36e5);

    // The owner renames someone the filter missed, to a name of their choosing.
    // Renaming twice never bans; the warning only counts against a name they pick.
    const owner = client(url, { name: 'Boss', key: KEY, cid: 'boss-browser' });
    const sly = client(url, { name: 'Sly', cid: 'sly-browser' });
    await owner.until('welcome'); await sly.until('welcome');
    const slyId = sly.last('welcome').id;
    owner.send({ t: 'adm', op: 'rename', id: slyId, name: 'Noodle Kid' });
    assert.equal((await sly.until('renamed')).name, 'Noodle Kid');
    owner.send({ t: 'adm', op: 'rename', id: slyId });
    await wait(200);
    assert.ok(!sly.closed, 'renamed twice, not banned');
    assert.ok(names.includes(sly.last('renamed').name), 'no name given: a fighter’s');
    assert.ok(names.includes(srv.hall.clients.get(slyId).name));
    sly.send({ t: 'create', name: 'p0rn palace' });
    assert.match((await sly.until('error')).msg, /banned/, 'their own bad name after a warning is a ban');

    // Without a warning, a bad name of their own afterwards is only their first.
    const nice = client(url, { name: 'Nice', cid: 'nice-browser' });
    await nice.until('welcome');
    owner.send({ t: 'adm', op: 'rename', id: nice.last('welcome').id, name: 'Nicer', warn: false });
    assert.match((await nice.until('renamed')).msg, /^The owner changed your name to Nicer\.$/);
    nice.send({ t: 'create', name: 'p0rn palace' });
    assert.match((await nice.until('notice')).msg, /not allowed/);
    assert.ok(!nice.closed);
  } finally { srv.close(); }
});

test('the owner’s cheats work in an online match', { timeout: 20000 }, async () => {
  const srv = await startServer(0, { ownerHash: HASH });
  const url = `ws://127.0.0.1:${srv.port}/play`;
  try {
    const owner = client(url, { name: 'Boss', key: KEY, cid: 'boss-browser' });
    await owner.until('welcome');
    owner.send({ t: 'adm', op: 'cheats', bits: CHEAT.GOD | CHEAT.POWER });
    owner.send({ t: 'create', size: 2 });
    await owner.until('entered');
    owner.send({ t: 'setup', slot: 1, bot: 'easy', stage: 'yard' });
    owner.send({ t: 'start' });
    await owner.until('round');
    const lobby = srv.hall.lobbies.values().next().value, me = owner.last('welcome').id;
    assert.equal(lobby.match.sim.fighter(me).ch, CHEAT.GOD | CHEAT.POWER, 'cheats chosen before the match apply');
    owner.send({ t: 'adm', op: 'act', what: 'give', target: me, weapon: 'scatter' });
    owner.send({ t: 'adm', op: 'act', what: 'smite', target: 'bot1' });
    await wait(200);
    assert.equal(lobby.match.sim.fighter(me).weapon, 'scatter');
    assert.ok(lobby.match.sim.fighter('bot1').st >= ST.DEAD);
  } finally { srv.close(); }
});

// ------------------------------------------------------------- more powers

test('more cheats: rapid fire and mega knockback', () => {
  const sim = duel(); run(sim, C.COUNTDOWN);
  const [me, foe] = sim.fighters, gun = NR.WEAPONS.rattler;
  sim.give(me, 'rattler'); me.cd = 0;
  sim.fire(me, gun);
  assert.equal(me.cd, gun.cd, 'normal cooldown');
  me.ch = CHEAT.RAPID; me.cd = 0;
  sim.fire(me, gun);
  assert.equal(me.cd, Math.ceil(gun.cd / 3), 'a third of it');

  const fling = (bits) => {
    const s = duel(); run(s, C.COUNTDOWN);
    s.fighters[0].ch = bits;
    s.damage(s.fighters[1], 5, 6, -2, 0, 'fists');
    const v = s.fighters[1].body.velocity;
    return Math.hypot(v.x, v.y);
  };
  assert.ok(fling(CHEAT.MEGA) > fling(0) * 2, 'mega knockback sends them further');
});

test('more tricks: launch, freeze, heal everyone, weapon rain, win the round', () => {
  NR.STAGES.adminlab = NR_lab; // wide and flat: nobody falls off
  const m = new NR.Match({ roster: [{ id: 0, slot: 0, name: 'A' }, { id: 1, slot: 1, name: 'B' }], rules: { mode: 'rounds', target: 3 }, stage: 'adminlab', seed: 4 });
  for (let i = 0; i < C.COUNTDOWN + 10; i++) m.step({});
  const foe = () => m.sim.fighter(1);

  m.ownerAction('launch', 1);
  assert.equal(foe().st, ST.RAGDOLL, 'launched: tumbling');
  assert.ok(foe().body.velocity.y < -20, 'and going up');
  for (let i = 0; i < 300 && foe().st !== ST.ACTIVE; i++) m.step({});

  m.ownerAction('freeze', 1);
  const x0 = foe().body.position.x;
  for (let i = 0; i < 2 * C.TICK; i++) m.step({ 1: { m: BTN.R, a: 0 } });
  assert.ok(Math.abs(foe().body.position.x - x0) < 10, 'frozen: cannot run');
  for (let i = 0; i < C.TICK + 5; i++) m.step({});
  for (let i = 0; i < 20; i++) m.step({ 1: { m: BTN.R, a: 0 } });
  assert.ok(foe().body.position.x - x0 > 30, 'and free again after 3 seconds');
  assert.equal(foe().st, ST.ACTIVE);

  m.sim.fighter(0).hp = 20; foe().hp = 35;
  m.ownerAction('healall');
  assert.equal(m.sim.fighter(0).hp + foe().hp, 200, 'everyone healed');

  const items = m.sim.items.length;
  m.ownerAction('rain');
  assert.equal(m.sim.items.length, items + 8, 'eight weapons fall');

  m.ownerAction('win', 0);
  assert.ok(m.sim.over && m.sim.winner === 0, 'the round is ours');
  let what = null;
  for (let i = 0; i < 400 && what !== 'round'; i++) what = m.step({});
  assert.equal(m.stats[0].wins, 1, 'and counts');
});

test('the owner runs anyone’s lobby, joins any lobby, and manages the server', { timeout: 20000 }, async () => {
  const srv = await startServer(0, { ownerHash: HASH });
  const url = `ws://127.0.0.1:${srv.port}/play`;
  try {
    const host = client(url, { name: 'Host', cid: 'host-browser' });
    assert.equal((await host.until('welcome')).ownerHash, HASH, 'the server says whose key it takes');
    host.send({ t: 'create', size: 2 });
    const lobbyId = (await host.until('entered')).id;
    const guest = client(url, { name: 'Guest', cid: 'guest-browser' });
    await guest.until('welcome');
    guest.send({ t: 'enter', id: lobbyId });
    await guest.until('entered');
    host.send({ t: 'kick', id: guest.last('welcome').id }); await wait(150);
    const lobby = srv.hall.lobbies.get(lobbyId);

    // The owner gets into the lobby although it is full, and runs it.
    const owner = client(url, { name: 'Boss', key: KEY, cid: 'boss-browser' });
    await owner.until('welcome');
    const me = owner.last('welcome').id;
    const third = client(url, { name: 'Third', cid: 'third-browser' });
    await third.until('welcome');
    third.send({ t: 'enter', id: lobbyId }); await third.until('entered');
    lobby.removed.add(me); // as if removed from it before
    owner.send({ t: 'adm', op: 'join', lobby: lobbyId });
    await owner.until('entered');
    assert.equal(srv.hall.clients.get(me).lobby, lobby, 'in, although removed from it');
    assert.ok(!lobby.slots.some((s) => s && s.id === me), 'watching: both slots are taken');
    host.send({ t: 'setup', stage: 'testlab' }); await wait(150);
    assert.equal(lobby.stage, 'random', 'an ordinary host cannot pick the owner-only Test Lab');
    owner.send({ t: 'setup', stage: 'testlab' }); await wait(150);
    assert.equal(lobby.stage, 'testlab', 'the owner can');
    owner.send({ t: 'setup', stage: 'yard', rules: { mode: 'lives', target: 5 } }); await wait(150);
    assert.equal(lobby.stage, 'yard', 'the owner changes the stage without being host');
    assert.equal(lobby.rules.target, 5);
    owner.send({ t: 'promote', id: me }); await wait(150);
    assert.equal(lobby.hostId, me, 'and can make themselves host');

    // Only the owner gets past being removed.
    guest.send({ t: 'enter', id: lobbyId });
    assert.match((await guest.until('left')).msg, /removed/);

    // Rename the lobby, message everyone, disconnect someone.
    owner.send({ t: 'adm', op: 'lname', lobby: lobbyId, name: 'Owner Arena' }); await wait(150);
    assert.equal(lobby.name, 'Owner Arena');
    owner.send({ t: 'adm', op: 'say', msg: 'Server restarts in 5 minutes' }); await wait(150);
    assert.equal(guest.last('notice').msg, 'Server restarts in 5 minutes');
    assert.equal(guest.last('notice').from, 'owner');
    owner.send({ t: 'adm', op: 'drop', id: third.last('welcome').id });
    assert.match((await third.until('error')).msg, /disconnected/);
    await wait(100);
    assert.ok(third.closed);
    const thirdAgain = client(url, { name: 'Third', cid: 'third-browser' });
    assert.ok(await thirdAgain.until('welcome'), 'disconnected is not banned');
    assert.equal((await thirdAgain.until('welcome')).held, null, 'disconnected by the owner: no place kept');
    assert.ok(lobby.slots.some((s) => s && s.id === me), 'so the owner moves up into it');

    // Lock: nobody new, except the owner.
    owner.send({ t: 'adm', op: 'lock', on: true }); await wait(150);
    assert.equal(owner.last('adm').locked, true);
    const late = client(url, { name: 'Late', cid: 'late-browser' });
    assert.match((await late.until('error')).msg, /not letting anyone new/);
    const owner2 = client(url, { name: 'Boss2', key: KEY, cid: 'boss-browser-2' });
    assert.ok(await owner2.until('welcome'), 'the owner always gets in');
    owner.send({ t: 'adm', op: 'lock', on: false }); await wait(150);
    const late2 = client(url, { name: 'Late', cid: 'late-browser' });
    assert.ok(await late2.until('welcome'));

    // Warnings: shown, and can be taken back.
    const gid = guest.last('welcome').id;
    owner.send({ t: 'adm', op: 'rename', id: gid, name: 'Kind Guest', warn: true }); await wait(150);
    assert.equal(owner.last('adm').players.find((p) => p.id === gid).warned, true);
    owner.send({ t: 'adm', op: 'forgive', id: gid }); await wait(150);
    assert.equal(owner.last('adm').players.find((p) => p.id === gid).warned, false);

    // Unban everyone.
    owner.send({ t: 'adm', op: 'ban', id: gid, hours: 1 });
    owner.send({ t: 'adm', op: 'ban', id: late2.last('welcome').id, hours: 0 }); await wait(150);
    assert.equal(owner.last('adm').bans.length, 2);
    owner.send({ t: 'adm', op: 'unbanall' }); await wait(150);
    assert.equal(owner.last('adm').bans.length, 0);

    // Tricks in an online match, from the owner who is not the host.
    owner.send({ t: 'promote', id: host.last('welcome').id }); await wait(100);
    owner.send({ t: 'start' });
    await owner.until('round');
    const foe = host.last('welcome').id;
    for (let i = 0; i < 20 && lobby.match.sim.tick < C.COUNTDOWN + 5; i++) await wait(100);
    owner.send({ t: 'adm', op: 'act', what: 'freeze', target: foe }); await wait(100);
    assert.ok(lobby.match.sim.fighter(foe).stun > C.TICK, 'frozen online');
    owner.send({ t: 'adm', op: 'act', what: 'win', target: me }); await wait(100);
    assert.equal(lobby.match.sim.winner, me);
  } finally { srv.close(); }
});

// -------------------------------------------------- Tung Tung Tung Sahur

test('three bat pieces make Tung Tung Tung Sahur, for 12 seconds', () => {
  const sim = duel(); run(sim, C.COUNTDOWN);
  const [me, foe] = sim.fighters;
  sim.give(me, 'pistol');
  const piece = () => {
    const it = sim.addItem('piece', me.body.position.x + 10, me.body.position.y);
    sim.step({});
    return it;
  };
  const first = piece();
  assert.ok(!sim.items.includes(first), 'touching a piece collects it');
  assert.equal(me.bp, 1);
  assert.equal(me.weapon, 'pistol', 'without dropping your weapon');
  piece(); piece();
  assert.equal(me.bp, 0);
  assert.ok(me.sahur > 0, 'the third makes you Sahur');
  assert.equal(me.weapon, 'sahurbat', 'with his bat');
  assert.ok(sim.items.some((i) => i.k === 'pistol'), 'the old weapon is dropped');
  assert.ok(sim.snapshot().f[0].sh, 'and everyone is told');

  const hp = me.hp;
  sim.damage(me, 20, 4, -2, foe.id, 'bat');
  assert.equal(me.hp, hp - 20 * NR.SAHUR.TOUGH, 'less damage');
  sim.damage(me, 5, 20, -6, foe.id, 'bat');
  assert.equal(me.weapon, 'sahurbat', 'a big hit does not knock the bat away');

  run(sim, 40, { 0: { m: BTN.GRAB, a: 0 } });
  assert.equal(me.weapon, 'sahurbat', 'grab cannot throw it either');
  run(sim, NR.SAHUR.TIME);
  assert.equal(me.sahur, 0, 'over after 15 seconds');
  assert.equal(me.weapon, null, 'and the bat goes with it');
  assert.ok(!sim.items.some((i) => i.k === 'sahurbat'), 'it is never left lying around');
});

test('bat pieces fall in during a round, and a knockout scatters them', () => {
  const sim = duel();
  for (let i = 0; i < C.COUNTDOWN + 20 * C.TICK && !sim.items.some((it) => it.k === 'piece'); i++) sim.step({});
  assert.ok(sim.items.some((it) => it.k === 'piece'), 'a piece parachutes in');

  const [me] = sim.fighters;
  me.bp = 2;
  sim.smite(me);
  assert.equal(me.bp, 0);
  assert.equal(sim.items.filter((it) => it.k === 'piece').length >= 2, true, 'they fly off for others to take');
  const it = sim.items.find((i) => i.k === 'piece');
  assert.equal(sim.nearestItem({ body: it.body }, 80), null, 'a piece is never picked up as a weapon');
});

test('the owner turns into Tung Tung Tung Sahur from the admin panel, and back', () => {
  const m = new NR.Match({ roster: [{ id: 0, slot: 0, name: 'A' }, { id: 1, slot: 1, name: 'B' }], rules: { mode: 'rounds', target: 3 }, stage: 'yard', seed: 5 });
  for (let i = 0; i < C.COUNTDOWN; i++) m.step({});
  m.ownerAction('sahur', 0);
  const me = m.sim.fighter(0);
  assert.equal(me.weapon, 'sahurbat');
  for (let i = 0; i < NR.SAHUR.TIME + 10; i++) m.step({});
  assert.ok(me.sahur > 0, 'from the panel it lasts the whole round');
  m.ownerAction('unsahur', 0);
  assert.equal(me.sahur, 0); assert.equal(me.weapon, null);
  m.ownerAction('piece', 0); m.ownerAction('piece', 0);
  assert.equal(me.bp, 2);
  m.ownerAction('piece', 0);
  assert.ok(me.sahur > 0 && me.sahur <= NR.SAHUR.TIME, 'three pieces: the usual 12 seconds');
});

// ------------------------------------------------------------- input bug

test('an input left over from the last round cannot freeze you in the next', { timeout: 15000 }, async () => {
  const srv = await startServer(0, { ownerHash: HASH });
  const url = `ws://127.0.0.1:${srv.port}/play`;
  try {
    const p = client(url, { name: 'P', cid: 'stuck-browser' });
    await p.until('welcome');
    const id = p.last('welcome').id;
    p.send({ t: 'create', size: 2 }); await p.until('entered');
    p.send({ t: 'setup', slot: 1, bot: 'easy', stage: 'yard' }); p.send({ t: 'start' });
    await p.until('round');
    const lobby = [...srv.hall.lobbies.values()][0];
    lobby.beginRound(); // round 2 starts...
    p.send({ t: 'i', r: lobby.roundId - 1, s: 900, m: 0, a: null }); // ...while round 1's last input is on its way
    await wait(100);
    while (lobby.match.sim.tick < C.COUNTDOWN + 2) lobby.tick();
    const f = lobby.match.sim.fighter(id), x0 = f.body.position.x;
    for (let s = 1; s <= 40; s++) { p.send({ t: 'i', r: lobby.roundId, s, m: BTN.R, a: null }); await wait(17); }
    await wait(200);
    assert.ok(f.body.position.x - x0 > 100, `holding right moves you (moved ${Math.round(f.body.position.x - x0)} px)`);
  } finally { srv.close(); }
});
