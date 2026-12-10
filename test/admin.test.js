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

    // The owner renames someone the filter missed: that counts as their warning.
    const owner = client(url, { name: 'Boss', key: KEY, cid: 'boss-browser' });
    const sly = client(url, { name: 'Sly', cid: 'sly-browser' });
    await owner.until('welcome'); await sly.until('welcome');
    owner.send({ t: 'adm', op: 'rename', id: sly.last('welcome').id });
    assert.ok(names.includes((await sly.until('renamed')).name));
    sly.send({ t: 'create', name: 'p0rn palace' });
    assert.match((await sly.until('error')).msg, /banned/);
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
