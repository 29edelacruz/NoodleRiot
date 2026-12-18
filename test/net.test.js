/*
 * Online play, end to end: start the real server, connect two real clients over
 * WebSockets (with artificial lag), play, and check that client-side prediction
 * agrees with what the server decided.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const NR = require('../load-shared.js');
const { startServer } = require('../server.js');

globalThis.WebSocket = require('ws');
require('../public/client/net.js');
const { C, BTN } = NR;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The one lobby on a test server. */
const only = (srv) => { assert.equal(srv.hall.lobbies.size, 1); return srv.hall.lobbies.values().next().value; };

/** Handlers that open a lobby, or else enter the first one listed. */
const getIn = (p, opens) => ({
  welcome: () => { if (opens) p.conn.send({ t: 'create', size: 4 }); },
  rooms: (d) => { if (!opens && !p.entered && d.list.length) { p.entered = true; p.conn.send({ t: 'enter', id: d.list[0].id }); } }
});

/** A headless player: a Connection plus an OnlineGame, pressing scripted buttons. */
function player(url, name, lagMs) {
  const p = { lobby: null, ended: null, rounds: 0, errors: [] };
  p.conn = new NR.Connection(url, name, {
    ...getIn(p, name === 'Alpha'), lobby: (d) => { p.lobby = d; }, end: (d) => { p.ended = d; },
    round: (d) => { p.rounds++; p.game.startRound(d); },
    snap: (d) => (lagMs ? setTimeout(() => p.game.onSnap(d), lagMs) : p.game.onSnap(d)),
    closed: (msg) => p.errors.push(msg)
  });
  if (lagMs) { const send = p.conn.send.bind(p.conn); p.conn.send = (o) => setTimeout(() => send(o), lagMs); }
  p.game = new NR.OnlineGame({ conn: p.conn, aimFrom: () => null, onRound: () => {} });
  return p;
}

test('two clients can join, play a match with prediction, and finish', { timeout: 60000 }, async () => {
  const srv = await startServer(0);
  const url = NR.serverUrl('127.0.0.1', srv.port);
  try {
    // Scripted buttons: run right and jump now and then.
    let script = 0;
    NR.input = { readAny: () => ({ m: (script % 90 < 60 ? BTN.R : BTN.L) | (script % 47 < 9 ? BTN.U : 0) | BTN.ASSIST, a: null }), endTick() {} };

    const a = player(url, 'Alpha', 0), b = player(url, 'Beta', 40);
    await wait(400);
    assert.equal(a.lobby.slots.filter(Boolean).length, 2, 'both seated');
    assert.equal(a.lobby.hostId, a.conn.id, 'whoever opened the lobby hosts it');
    assert.equal(b.lobby.slots.find((s) => s && s.id === b.conn.id).name, 'Beta');

    // Non-hosts cannot change anything.
    b.conn.send({ t: 'setup', stage: 'orbit' }); b.conn.send({ t: 'start' });
    await wait(150);
    assert.equal(only(srv).match, null); assert.equal(only(srv).stage, 'random');

    a.conn.send({ t: 'setup', stage: 'yard', rules: { mode: 'rounds', target: 9 } });
    a.conn.send({ t: 'setup', slot: 2, bot: 'hard' });
    await wait(150);
    a.conn.send({ t: 'start' });
    await wait(300);
    assert.ok(only(srv).match, 'match running');
    assert.equal(b.rounds, 1);

    // Record where the server put each player after applying input #s, and where
    // the client predicted it would be after the same input.
    const truth = new Map(), guess = new Map();
    const tick = only(srv).tick.bind(only(srv));
    only(srv).tick = () => {
      tick();
      const m = only(srv).match;
      if (m) for (const c of only(srv).clients.values()) { const f = m.sim.fighter(c.id); if (f && f.st === 0) truth.set(c.id + ':' + c.ack, [f.body.position.x, f.body.position.y]); }
    };
    for (const p of [a, b]) {
      const step = p.game.pred.step.bind(p.game.pred);
      p.game.pred.step = (inp) => { step(inp); const f = p.game.pred.fighters[0], s = inp[p.conn.id].s; if (!guess.has(p.conn.id + ':' + s)) guess.set(p.conn.id + ':' + s, [f.body.position.x, f.body.position.y]); };
    }
    let worst = 0, samples = 0, total = 0, last = performance.now();
    for (let frame = 0; frame < 60 * 6; frame++) {
      await wait(C.DT);
      const now = performance.now(), dt = now - last; last = now;
      script++;
      for (const p of [a, b]) p.game.update(dt);
    }
    for (const [k, g] of guess) {
      const t = truth.get(k);
      if (!t) continue;
      const d = Math.hypot(g[0] - t[0], g[1] - t[1]);
      worst = Math.max(worst, d); total += d; samples++;
    }
    console.log(`prediction error: mean ${(total / samples).toFixed(1)}px, worst ${worst.toFixed(1)}px over ${samples} samples`);
    console.log(`client a: ${a.game.snaps.length} snapshots buffered, delay ${a.game.delay.toFixed(1)} ticks; b ping ${b.conn.ping.toFixed(0)}ms`);
    assert.ok(samples > 20);
    assert.ok(total / samples < 20, 'prediction tracks the server');
    for (let i = 0; i < 100 && !a.game.view(); i++) { await wait(C.DT); a.game.update(C.DT); } // a round may have begun this instant
    assert.ok(a.game.view().f.length === 3, 'view contains all three fighters');

    // A player who leaves is replaced by a bot and the match carries on.
    b.conn.close();
    await wait(300);
    assert.ok(only(srv).match.roster.find((r) => r.id === b.conn.id).bot, 'bot took over');

    // Finish quickly: at the very start of a round, knock out everyone but Alpha, who stands still.
    const until = async (ok, ms) => { for (let t = 0; t < ms && !ok(); t += 10) await wait(10); };
    const match = only(srv).match;
    only(srv).clients.get(a.conn.id).last = { m: 0, a: null };
    if (!match.sim.over) for (const f of match.sim.fighters) if (f.st < NR.ST.DEAD) match.sim.kill(f, 'test');
    const round = match.round;
    await until(() => match.round > round, 8000);
    match.rules.target = 1;
    for (const f of match.sim.fighters) if (f.id !== a.conn.id) match.sim.kill(f, 'test');
    await until(() => a.ended, 8000);
    assert.ok(a.ended && a.ended.result.winner === a.conn.id, 'match result sent');
    assert.equal(only(srv).match, null);
    assert.deepEqual(a.errors, []);
    a.conn.close();
  } finally { srv.close(); }
});

test('server addresses: https stays https, a bare address gets the port', () => {
  const to = (s) => NR.serverUrl(s, 3000), pub = 'wss://noodleriot.yorktechapps.com/play';
  for (const s of [NR.PUBLIC_SERVER, NR.PUBLIC_SERVER + '/', 'noodleriot.yorktechapps.com', 'NoodleRiot.yorktechapps.com/']) assert.equal(to(s), pub, s);
  assert.equal(to('192.168.1.20'), 'ws://192.168.1.20:3000/play');
  assert.equal(to('http://192.168.1.20:4000/'), 'ws://192.168.1.20:4000/play');
  assert.equal(to(' '), null);
});

test('server refuses bad input and wrong versions', { timeout: 10000 }, async () => {
  const srv = await startServer(0);
  try {
    const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/play`);
    const got = [];
    ws.on('message', (m) => got.push(JSON.parse(m)));
    await new Promise((r) => ws.on('open', r));
    ws.send('not json'); ws.send('{"t":"i","s":"x"}'); ws.send(JSON.stringify({ t: 'hello', v: 999, name: 'x' }));
    await wait(200);
    assert.equal(got[0].t, 'error');
    const res = await fetch(`http://127.0.0.1:${srv.port}/../../server.js`);
    assert.equal(res.status, 404);
    const page = await fetch(`http://127.0.0.1:${srv.port}/`);
    assert.equal(page.status, 200);
    const info = await (await fetch(`http://127.0.0.1:${srv.port}/api/info`)).json();
    assert.equal(info.host, true);
    ws.close();
  } finally { srv.close(); }
});

test('skins go through the server: everyone sees the same, checked ones', { timeout: 20000 }, async () => {
  const srv = await startServer(0), url = NR.serverUrl('127.0.0.1', srv.port);
  const join = (name, skin) => { const p = { lobby: null, info: null }; p.conn = new NR.Connection(url, name, { ...getIn(p, name === 'Alpha'), lobby: (d) => { p.lobby = d; }, round: (d) => { p.info = d.info; }, snap() {} }, skin); return p; };
  const mine = { body: '#ff9fb2', accent: '#27c9c2', hat: 'crown', eyes: 'shades', pattern: 'stripes' };
  try {
    const a = join('Alpha', mine); await wait(150);
    const b = join('Beta', null); await wait(150);
    assert.deepEqual(b.lobby.slots[0].skin, mine, 'Beta sees what Alpha chose');
    assert.deepEqual(a.lobby.slots[1].skin, NR.LOOKS[1].skin, 'no choice means the slot default');

    // Changing it in the lobby reaches the other player; nonsense does not.
    b.conn.send({ t: 'skin', skin: { body: 'url(http://x)', accent: '#ABCDEF', hat: '__proto__', eyes: 'angry', pattern: 7, extra: 'x'.repeat(500) } });
    await wait(300);
    const s = a.lobby.slots[1].skin;
    assert.deepEqual(Object.keys(s).sort(), ['accent', 'body', 'eyes', 'hat', 'pattern']);
    assert.ok(NR.isHex(s.body)); assert.equal(s.accent, '#abcdef'); assert.equal(s.eyes, 'angry'); assert.ok(Object.hasOwn(NR.SKINS.hats, s.hat));

    // Trying on many quickly is passed on in batches, and the last one wins.
    let n = 0; const was = a.conn.on.lobby; a.conn.on.lobby = (d) => { n++; was(d); };
    for (let i = 0; i < 60; i++) b.conn.send({ t: 'skin', skin: { ...mine, hat: i === 59 ? 'cat' : 'horns' } });
    await wait(350);
    assert.equal(a.lobby.slots[1].skin.hat, 'cat'); assert.ok(n <= 4, `${n} lobby messages`);

    a.conn.send({ t: 'setup', slot: 2, bot: 'easy' }); await wait(100);
    a.conn.send({ t: 'start' }); await wait(250);
    for (const p of [a, b]) assert.deepEqual(p.info.roster.map((r) => r.skin.hat), ['crown', 'cat', 'mohawk'], 'same skins in the match, for both');
    a.conn.close(); b.conn.close();
  } finally { srv.close(); }
});

test('steel balls work online: thrown by input, seen by the other player, caught again', { timeout: 20000 }, async () => {
  const srv = await startServer(0), url = NR.serverUrl('127.0.0.1', srv.port);
  let hold = 0;
  NR.input = { readAny: () => ({ m: hold, a: 0 }), endTick() {} };
  try {
    const a = player(url, 'Alpha', 0); await wait(150);
    const b = player(url, 'Beta', 30); await wait(200);
    a.conn.send({ t: 'setup', stage: 'yard' }); await wait(50); a.conn.send({ t: 'start' }); await wait(300);
    const sim = only(srv).match.sim, f = sim.fighter(a.conn.id);
    sim.tick = C.COUNTDOWN; sim.nextDrop = 1e9; f.weapon = 'steel'; f.ammo = 2;
    const modes = new Set(), caught = []; let away = false, last = performance.now();
    for (let i = 0; i < 260; i++) {
      await wait(C.DT);
      hold = i > 20 && i < 26 ? BTN.ATK : 0;
      const now = performance.now(); a.game.update(now - last); last = now;
      const s = b.game.snaps[b.game.snaps.length - 1];
      if (s) { for (const q of s.b) if (q.k === 'ball') modes.add(q.m); if (s.f.find((q) => q.id === a.conn.id).am === 1) away = true; }
      caught.push(...a.game.takeEvents().filter((e) => e.t === 'catch'));
    }
    assert.ok(away, 'Beta saw one ball leave the hand');
    assert.ok(modes.has(NR.BALL.FLY) && modes.has(NR.BALL.RETURN), `Beta saw modes ${[...modes]}`);
    assert.equal(f.ammo, 2); assert.equal(caught.length, 1, 'Alpha hears the catch');
    a.conn.close(); b.conn.close();
  } finally { srv.close(); }
});

/** Someone who does only what the test says, and remembers what they were told. */
function guest(url, name) {
  const g = { rooms: [], lobby: null, left: [], rounds: 0, snaps: 0, ended: 0, closed: null };
  g.conn = new NR.Connection(url, name, {
    welcome: (d) => { g.owner = d.owner; }, rooms: (d) => { g.rooms = d.list; }, entered: (d) => { g.at = d.id; }, left: (d) => { g.at = null; g.left.push(d.msg); },
    lobby: (d) => { g.lobby = d; }, round: (d) => { g.rounds++; g.info = d.info; }, snap: (d) => { g.snaps++; g.fighters = NR.unpackSnap(d.d).f.length; }, end: () => { g.ended++; }, closed: (m) => { g.closed = m; }
  });
  g.do = async (o) => { g.conn.send(o); await wait(280); };
  return g;
}

test('anyone can open and run a lobby, and lobbies do not affect each other', { timeout: 30000 }, async () => {
  const srv = await startServer(0), url = NR.serverUrl('127.0.0.1', srv.port);
  try {
    const [a, b, c, d] = ['Ann', 'Bo', 'Cy', 'Di'].map((n) => guest(url, n));
    await wait(250);
    await a.do({ t: 'create', name: '  Ann\u202e\n room ', size: 3 });
    await b.do({ t: 'create', name: '', size: 99 });
    assert.deepEqual(c.rooms.map((r) => [r.name, r.host, r.people, r.size, r.playing]), [['Ann room', 'Ann', 1, 3, false], ['Bo’s lobby', 'Bo', 1, 8, false]]);
    assert.equal(b.lobby.hostId, b.conn.id, 'the second one runs their own lobby');

    await c.do({ t: 'enter', id: a.at }); await d.do({ t: 'enter', id: b.at });
    await d.do({ t: 'setup', stage: 'orbit' }); // not the host there
    assert.equal(b.lobby.stage, 'random');
    await b.do({ t: 'setup', stage: 'orbit' });
    assert.equal(d.lobby.stage, 'orbit'); assert.equal(a.lobby.stage, 'random');

    // Two matches at once, each seen only by its own lobby.
    await a.do({ t: 'start' }); assert.equal(c.rounds, 1); assert.equal(b.rounds + d.rounds, 0);
    await b.do({ t: 'start' }); assert.equal(d.info.stage, 'orbit'); assert.equal(c.rounds, 1);
    assert.deepEqual(d.info.roster.map((r) => r.name), ['Bo', 'Di']);
    assert.ok(c.snaps > 5 && d.snaps > 5);
    await a.do({ t: 'stop' }); assert.deepEqual([a.ended, c.ended, b.ended, d.ended], [1, 1, 0, 0]);

    // An error in one match ends that match only.
    const lb = srv.hall.lobbies.get(b.at), log = console.error; console.error = () => {};
    await a.do({ t: 'start' });
    lb.match.step = () => { throw new Error('test'); };
    await wait(200); console.error = log;
    assert.equal(lb.match, null); assert.equal(d.ended, 1); assert.ok(srv.hall.lobbies.get(a.at).match, 'the other carries on');

    // The host leaves mid-match: the next person runs the lobby. Empty lobbies go away.
    const id = a.at;
    await a.do({ t: 'exit' });
    assert.equal(a.at, null); assert.equal(c.lobby.hostId, c.conn.id); assert.equal(a.rooms.length, 2);
    const n = a.snaps; await wait(150); assert.equal(a.snaps, n, 'no more of that match');
    c.conn.close(); await wait(350);
    assert.deepEqual(a.rooms.map((r) => r.name), ['Bo’s lobby']); assert.ok(!srv.hall.lobbies.has(id));

    // Removed people are sent to the list, stay connected, and cannot come straight back.
    await b.do({ t: 'kick', id: d.conn.id });
    assert.match(d.left.pop(), /removed you/); assert.equal(d.closed, null);
    await d.do({ t: 'enter', id: b.at }); assert.equal(d.at, null);
    await d.do({ t: 'enter', id: 12345 }); assert.match(d.left.pop(), /closed/);
    for (const id of ['__proto__', null, {}, -1]) await d.do({ t: 'enter', id });

    // Only someone on the server's own PC may close other people's lobbies.
    assert.equal(a.owner, true);
    srv.hall.clients.get(d.conn.id).owner = false;
    await d.do({ t: 'close', id: b.at }); assert.equal(srv.hall.lobbies.size, 1);
    await a.do({ t: 'close', id: b.at }); assert.equal(srv.hall.lobbies.size, 0);
    assert.match(b.left.pop(), /owner/); assert.equal(b.closed, null);
    for (const g of [a, b, d]) g.conn.close();
  } finally { srv.close(); }
});

test('eight people can play one match, and the host sets 2 to 8 slots', { timeout: 30000 }, async () => {
  const srv = await startServer(0), url = NR.serverUrl('127.0.0.1', srv.port);
  try {
    const all = Array.from({ length: 9 }, (_, i) => guest(url, 'P' + i)), [host, ...rest] = all;
    await wait(300);
    await host.do({ t: 'create', size: 2 });
    for (const g of rest) g.conn.send({ t: 'enter', id: host.at });
    await wait(300);
    assert.equal(host.lobby.slots.length, 2); assert.equal(host.lobby.watching.length, 7);
    await rest[0].do({ t: 'setup', size: 8 }); assert.equal(host.lobby.slots.length, 2, 'only the host may');
    await host.do({ t: 'setup', size: 8 });
    assert.equal(host.lobby.slots.filter(Boolean).length, 8, 'spectators move up'); assert.deepEqual(host.lobby.watching, ['P8']);
    await host.do({ t: 'setup', size: 3 }); assert.equal(host.lobby.slots.length, 8, 'nobody is pushed out');
    assert.equal(new Set(host.lobby.slots.map((s) => s.skin.body)).size, 8);

    await host.do({ t: 'start' }); await wait(200);
    for (const g of all) { assert.equal(g.info.roster.length, 8); assert.equal(g.fighters, 8); assert.ok(g.snaps > 3); }
    await host.do({ t: 'stop' });

    for (const g of rest.slice(3)) g.conn.close();
    await wait(300);
    await host.do({ t: 'setup', slot: 7, bot: 'hard' });
    await host.do({ t: 'setup', size: 5 }); assert.equal(host.lobby.slots.length, 5);
    await host.do({ t: 'setup', size: 'x' }); assert.equal(host.lobby.slots.length, 5);
    await host.do({ t: 'setup', slot: 6, bot: 'hard' }); assert.equal(host.lobby.slots.length, 5, 'no slot beyond the size');
    for (const g of all) g.conn.close();
  } finally { srv.close(); }
});

test('the host can hand the lobby to someone else', { timeout: 20000 }, async () => {
  const srv = await startServer(0), url = NR.serverUrl('127.0.0.1', srv.port);
  try {
    const [a, b, c] = ['Ann', 'Bo', 'Cy'].map((n) => guest(url, n));
    await wait(250); await a.do({ t: 'create', size: 4 });
    for (const g of [b, c]) await g.do({ t: 'enter', id: a.at });
    await b.do({ t: 'promote', id: b.conn.id }); assert.equal(a.lobby.hostId, a.conn.id, 'only the host may');
    for (const id of [999, null, '__proto__']) await a.do({ t: 'promote', id });
    assert.equal(a.lobby.hostId, a.conn.id);
    await a.do({ t: 'promote', id: c.conn.id });
    for (const g of [a, b, c]) assert.equal(g.lobby.hostId, c.conn.id);
    await a.do({ t: 'setup', stage: 'gale' }); assert.equal(a.lobby.stage, 'random', 'the old host no longer can');
    await c.do({ t: 'setup', stage: 'gale' }); assert.equal(a.lobby.stage, 'gale');
    await c.do({ t: 'start' }); assert.equal(a.info.stage, 'gale');
    c.conn.close(); await wait(250); assert.equal(a.lobby.hostId, a.conn.id, 'the promoted host left');
    for (const g of [a, b]) g.conn.close();
  } finally { srv.close(); }
});
