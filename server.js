/*
 * server.js: run this on one PC and everyone plays online through it.
 *
 *     node server.js            (port 3000)
 *     node server.js 4000       (any other port)
 *
 * It does two jobs on one port: serves the game's web page, and runs the matches.
 * The server is authoritative: clients send button presses, never positions, so
 * everyone sees the same fight and nobody can simply claim to have won.
 *
 * Anyone connected can open a lobby and run it ("host" it): pick the stage, rules,
 * number of slots and bots, start matches, remove people. All lobbies and their
 * matches run side by side here, whoever opened them.
 *
 *   Hall    everyone connected, and the list of lobbies
 *   Lobby   the people in one lobby, its settings, and its match
 *
 * Messages are JSON; `t` is the type.
 *   client -> server   hello, ping, rtt, skin
 *                      outside a lobby: create, enter, and on the server's own PC: close
 *                      inside one: exit, i (input), and from its host: setup, start, stop, kick, promote
 *   server -> client   welcome, rooms, pong, error
 *                      entered, left, lobby, round, s (snapshot), end
 */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');
const NR = require('./load-shared.js');

const { C } = NR;
const ROOT = path.join(__dirname, 'public');
const MAX_CLIENTS = 64;     // on the whole server
const MAX_LOBBIES = 16;
const MAX_IN_LOBBY = 16;    // players plus spectators
const SNAP_EVERY = 2;       // ticks between snapshots: 30 per second
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

const isLocal = (addr) => /^(::1|127\.|::ffff:127\.)/.test(addr || '');

/** This machine's IPv4 addresses on the local network, likeliest first. */
function lanAddresses() {
  const all = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list) {
    if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
    all.push({ ip: a.address, virtual: /virtual|vethernet|vmware|docker|wsl|hyper-v|loopback/i.test(name) });
  }
  return all.sort((a, b) => a.virtual - b.virtual).map((a) => a.ip);
}

// ------------------------------------------------------------------- web page

function serveFile(req, res, port) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400).end(); return; }
  if (url === '/api/info') {
    // Only the host's own browser is told the LAN addresses to share.
    const host = isLocal(req.socket.remoteAddress);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ game: 'noodle-riot', host, port, ips: host ? lanAddresses() : [] }));
    return;
  }
  const file = path.join(ROOT, path.normalize(url === '/' ? '/index.html' : url));
  if (!file.startsWith(ROOT + path.sep) || !TYPES[path.extname(file)]) { res.writeHead(404).end('Not found'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  });
}

// ---------------------------------------------------------------------- lobby

/** A skin sent by a player, made safe; null means "the default for my slot". */
const readSkin = (s) => (s && typeof s === 'object' ? NR.cleanSkin(s) : null);

class Hall {
  constructor() {
    this.clients = new Map(); // id -> client
    this.lobbies = new Map(); // id -> Lobby
    this.nextId = 1;
  }

  connect(ws, addr) {
    const c = { id: this.nextId++, ws, owner: isLocal(addr), lobby: null, name: '', skin: null, rtt: 0, queue: [], last: { m: 0, a: null }, ack: 0, seen: null, ready: false, budget: 200 };
    ws.on('message', (raw) => {
      if (c.budget-- <= 0) { ws.terminate(); return; } // refilled every second; stops floods
      let d;
      try { d = JSON.parse(raw); } catch (e) { return; }
      if (d && typeof d === 'object') this.receive(c, d);
    });
    ws.on('close', () => {
      if (!this.clients.delete(c.id)) return;
      console.log(`  - ${c.name} left (${this.clients.size} connected)`);
      if (c.lobby) c.lobby.leave(c);
    });
    ws.on('error', () => {});
    setTimeout(() => { if (!c.ready) ws.close(); }, 5000).unref();
  }

  hello(c, d) {
    if (c.ready) return;
    const refuse = (msg) => { send(c, { t: 'error', msg }); c.ws.close(); };
    if (d.v !== NR.PROTOCOL) return refuse('You and the server have different versions of the game. Refresh the page and try again.');
    if (this.clients.size >= MAX_CLIENTS) return refuse('This server is full.');
    c.ready = true;
    c.name = cleanName(d.name) || `Player ${c.id}`;
    c.skin = readSkin(d.skin);
    this.clients.set(c.id, c);
    console.log(`  + ${c.name} joined (${this.clients.size} connected)`);
    send(c, { t: 'welcome', id: c.id, owner: c.owner });
    send(c, this.list());
  }

  receive(c, d) {
    if (d.t === 'hello') return this.hello(c, d);
    if (!c.ready) return;
    if (d.t === 'ping') return send(c, { t: 'pong', c: Number(d.c) || 0 });
    if (d.t === 'rtt') { c.rtt = Math.max(0, Math.min(9999, Math.round(Number(d.ms)) || 0)); return; }
    if (d.t === 'skin') { c.skin = readSkin(d.skin); if (c.lobby) c.lobby.sendSoon(); return; } // worn from the next match on
    if (d.t === 'close') { if (c.owner && this.lobbies.has(d.id)) this.lobbies.get(d.id).close('The owner of the server closed this lobby.'); return; }
    if (c.lobby) return c.lobby.receive(c, d);
    if (d.t === 'create') this.create(c, d);
    else if (d.t === 'enter') this.enter(c, this.lobbies.get(d.id));
  }

  create(c, d) {
    if (this.lobbies.size >= MAX_LOBBIES) return send(c, { t: 'left', msg: 'There are too many lobbies on this server. Join one instead.' });
    const lobby = new Lobby(this, this.nextId++, cleanName(d.name, 24) || `${c.name}’s lobby`, NR.cleanSize(d.size));
    this.lobbies.set(lobby.id, lobby);
    console.log(`  ${c.name} opened "${lobby.name}"`);
    lobby.join(c);
  }

  enter(c, lobby) {
    const no = !lobby ? 'That lobby has closed.' : lobby.removed.has(c.id) ? 'The host removed you from that lobby.' : lobby.clients.size >= MAX_IN_LOBBY ? 'That lobby is full.' : null;
    if (no) { send(c, { t: 'left', msg: no }); send(c, this.list()); } else lobby.join(c);
  }

  list() {
    return { t: 'rooms', list: [...this.lobbies.values()].map((l) => ({
      id: l.id, name: l.name, host: l.clients.get(l.hostId).name, people: l.slots.filter((s) => s && !s.bot).length, size: l.slots.length,
      playing: !!l.match, stage: l.stage, rules: l.rules
    })) };
  }

  /** Tell everyone who is choosing a lobby that the list changed, at most five times a second. */
  changed() {
    if (this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = null;
      const s = JSON.stringify(this.list());
      for (const c of this.clients.values()) if (!c.lobby && c.ws.readyState === 1) c.ws.send(s);
    }, 200);
    this.soon.unref();
  }

  tick() {
    for (const l of [...this.lobbies.values()]) {
      try { l.tick(); } catch (e) { // a bug in one match must not take the others down
        console.error(`  Match in "${l.name}" stopped by an error:`, e);
        l.stop();
      }
    }
  }
}

class Lobby {
  constructor(hall, id, name, size) {
    this.hall = hall; this.id = id; this.name = name;
    this.clients = new Map();                // id -> client, in order of arrival
    this.slots = new Array(size).fill(null); // { id } for people, { id, bot } for bots
    this.host = null;                        // id of whoever was made host, if anyone
    this.removed = new Set();                // ids of people the host removed
    this.rules = NR.cleanRules({});
    this.stage = 'random';
    this.match = null; this.roundId = 0; this.events = [];
  }

  /** Whoever opened the lobby or was promoted; if they leave, whoever has been in it longest. */
  get hostId() { return this.clients.has(this.host) ? this.host : this.clients.keys().next().value; }

  // ---- people coming and going

  join(c) {
    Object.assign(c, { lobby: this, queue: [], ack: 0, seen: null, last: { m: 0, a: null } });
    this.clients.set(c.id, c);
    this.seat(c);
    send(c, { t: 'entered', id: this.id }); // everything after this is about this lobby
    this.send();
    if (this.match) this.sendRound(c); // watch until the next match
  }

  /** Give someone a slot, bumping a bot if there are no empty ones. */
  seat(c) {
    if (this.slots.some((s) => s && s.id === c.id)) return;
    let i = this.slots.findIndex((s) => !s);
    if (i < 0) i = this.slots.findIndex((s) => s.bot);
    if (i >= 0) this.slots[i] = { id: c.id };
  }

  leave(c) {
    if (!this.clients.delete(c.id)) return;
    c.lobby = null;
    this.slots = this.slots.map((s) => (s && s.id === c.id ? null : s));
    if (this.match) this.match.makeBot(c.id, 'normal'); // a bot takes over so the fight goes on
    if (!this.clients.size) { this.match = null; this.hall.lobbies.delete(this.id); this.hall.changed(); console.log(`  "${this.name}" closed`); return; }
    for (const o of this.clients.values()) this.seat(o); // spectators move up
    this.send();
  }

  /** Send someone back to the list of lobbies. */
  expel(c, msg) { this.leave(c); send(c, { t: 'left', msg }); send(c, this.hall.list()); }

  close(msg) { for (const c of [...this.clients.values()]) this.expel(c, msg); }

  // ---- messages from people in this lobby

  receive(c, d) {
    if (d.t === 'i') return this.input(c, d);
    if (d.t === 'exit') return this.expel(c, null);
    if (c.id !== this.hostId) return;

    if (d.t === 'stop' && this.match) return this.stop();
    if (d.t === 'promote') {
      if (this.clients.has(d.id)) { this.host = d.id; this.send(); }
      return;
    }
    if (d.t === 'kick') {
      const o = this.clients.get(d.id);
      if (o && o !== c) { this.removed.add(o.id); this.expel(o, 'The host removed you from the lobby.'); }
      return;
    }
    if (this.match) return;
    if (d.t === 'setup') {
      if (d.rules) this.rules = NR.cleanRules(d.rules);
      if (d.stage === 'random' || NR.STAGE_IDS.includes(d.stage)) this.stage = d.stage;
      if (d.size !== undefined) {
        this.slots = NR.resizeSlots(this.slots, d.size);
        for (const o of this.clients.values()) if (this.slots.includes(null)) this.seat(o); // room for spectators
      }
      const i = d.slot;
      if (Number.isInteger(i) && i >= 0 && i < this.slots.length && (!this.slots[i] || this.slots[i].bot)) {
        this.slots[i] = Object.hasOwn(NR.SKILLS, d.bot) ? { id: 'bot' + i, bot: d.bot } : null;
      }
      this.send();
    } else if (d.t === 'start') this.start();
  }

  stop() { this.match = null; this.broadcast({ t: 'end', result: null }); this.send(); }

  input(c, d) {
    if (!this.match || !Number.isInteger(d.s) || d.s <= c.ack) return;
    const a = typeof d.a === 'number' && Number.isFinite(d.a) ? NR.wrapAngle(d.a % (Math.PI * 2)) : null;
    c.queue.push({ s: d.s, m: d.m & 255, a });
    if (c.queue.length > 30) c.queue.splice(0, c.queue.length - 30);
    if (Number.isInteger(d.v)) c.seen = d.v;
  }

  // ---- the match

  start() {
    const roster = [], skins = this.skins();
    this.slots.forEach((s, slot) => {
      if (!s) return;
      const c = this.clients.get(s.id);
      roster.push({ id: s.id, slot, name: s.bot ? NR.LOOKS[slot].name : c.name, bot: s.bot || null, skin: skins[slot] });
    });
    if (roster.length < 2) return;
    this.match = new NR.Match({ roster, rules: this.rules, stage: this.stage });
    console.log(`  "${this.name}": ${roster.map((r) => r.name + (r.bot ? ' (bot)' : '')).join(' vs ')}`);
    this.send();
    this.beginRound();
  }

  beginRound() {
    this.roundId++; this.events = [];
    for (const c of this.clients.values()) { c.queue = []; c.ack = 0; c.seen = null; c.last = { m: 0, a: null }; this.sendRound(c); }
  }

  sendRound(c) { send(c, { t: 'round', round: this.roundId, info: this.match.info() }); }

  /** Run one simulation tick. */
  tick() {
    const { match } = this;
    if (!match) return;
    const inputs = {};
    for (const c of this.clients.values()) {
      // One input per tick. If more than a few are waiting (after a lag spike)
      // skip ahead, keeping any button presses from the skipped ones.
      let next = c.queue.shift(), extra = 0;
      while (next && c.queue.length > 5) { extra |= next.m & ~c.last.m; next = c.queue.shift(); }
      if (next) { c.ack = next.s; c.last = { m: next.m, a: next.a }; }
      inputs[c.id] = { m: c.last.m | extra, a: c.last.a };
      const f = match.sim.fighter(c.id);
      if (f) f.rewind = c.seen === null ? 0 : NR.clamp(match.sim.tick - c.seen, 0, 15);
    }

    const what = match.step(inputs);
    if (what === 'round') { this.beginRound(); return; }
    this.events.push(...match.sim.drainEvents());
    if (match.sim.tick % SNAP_EVERY === 0 || what === 'end') this.sendSnapshot();
    if (what === 'end') {
      const w = match.roster.find((r) => r.id === match.done.winner);
      console.log(`  "${this.name}": ${w.name} won the match.`);
      const info = match.info();
      this.match = null;
      this.broadcast({ t: 'end', result: match.done, info });
      this.send();
    }
  }

  sendSnapshot() {
    const sim = this.match.sim;
    // The shared part is serialised once; only `a` and `me` differ per player.
    const shared = `"r":${this.roundId},"d":${JSON.stringify(NR.packSnap(sim.snapshot()))},"e":${JSON.stringify(this.events, round2)}}`;
    this.events = [];
    for (const c of this.clients.values()) {
      if (c.ws.readyState !== 1 || c.ws.bufferedAmount > 60000) continue; // hopelessly behind: skip
      c.ws.send(`{"t":"s","a":${c.ack},"me":${JSON.stringify(sim.exportOwn(c.id))},${shared}`);
    }
  }

  /** What each slot wears. This is the copy everyone sees, in the lobby and in matches. */
  skins() { return NR.assignSkins(this.slots.map((s) => s && (s.bot ? s : { skin: this.clients.get(s.id).skin }))); }

  /** Trying on skins sends many changes; pass them on at most ten times a second. */
  sendSoon() {
    if (this.soon) return;
    this.soon = setTimeout(() => { this.soon = null; if (this.clients.size) this.send(); }, 100);
    this.soon.unref();
  }

  /** Send the state of the lobby to everyone in it. */
  send(quiet) {
    if (!quiet) this.hall.changed();
    const hostId = this.hostId, skins = this.skins();
    this.broadcast({
      t: 'lobby', id: this.id, name: this.name, hostId, playing: !!this.match, rules: this.rules, stage: this.stage,
      slots: this.slots.map((s, i) => {
        if (!s) return null;
        if (s.bot) return { id: s.id, slot: i, bot: s.bot, name: NR.LOOKS[i].name, skin: skins[i] };
        const c = this.clients.get(s.id);
        return { id: s.id, slot: i, name: c.name, rtt: c.rtt, skin: skins[i] };
      }),
      watching: [...this.clients.values()].filter((c) => !this.slots.some((s) => s && s.id === c.id)).map((c) => c.name)
    });
  }

  broadcast(o) { const s = JSON.stringify(o); for (const c of this.clients.values()) if (c.ws.readyState === 1) c.ws.send(s); }
}

function send(c, o) { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(o)); }
function cleanName(n, max = 14) { return String(n || '').replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e]/g, '').trim().slice(0, max); }
function round2(key, v) { return typeof v === 'number' ? Math.round(v * 100) / 100 : v; }

// -------------------------------------------------------------------- startup

/** Start the server. Resolves once it is listening; also used by the tests. */
function startServer(port) {
  const hall = new Hall();
  const server = http.createServer((req, res) => serveFile(req, res, server.address().port));
  const wss = new WebSocketServer({ server, path: '/play', maxPayload: 2048, perMessageDeflate: false });
  wss.on('connection', (ws, req) => { req.socket.setNoDelay(true); hall.connect(ws, req.socket.remoteAddress); });
  wss.on('error', () => {}); // reported by the http server below

  // Timers are imprecise, so count elapsed time and run however many ticks are due.
  let last = performance.now(), owed = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    owed = Math.min(owed + now - last, 200); last = now;
    while (owed >= C.DT) { owed -= C.DT; hall.tick(); }
  }, 4);
  const second = setInterval(() => {
    for (const c of hall.clients.values()) c.budget = 200;
    for (const l of hall.lobbies.values()) if (!l.match) l.send(true); // refresh pings
  }, 1000);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => resolve({
      hall, port: server.address().port,
      close: () => { clearInterval(loop); clearInterval(second); for (const ws of wss.clients) ws.terminate(); wss.close(); server.close(); }
    }));
  });
}

if (require.main === module) {
  const port = Number(process.argv[2] || process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('Usage: node server.js [port]'); process.exit(1); }
  startServer(port).then(() => {
    const ips = lanAddresses();
    console.log(`
  NOODLE RIOT server is running. Anyone who connects can open a lobby.

  You:                  http://localhost:${port}
  Same Wi-Fi / network: ${ips.length ? ips.map((ip) => `http://${ip}:${port}`).join('\n                        ') : '(no network found)'}
  Over the internet:    forward TCP port ${port} on your router to this PC,
                        then share your public IP. See README.md.

  Leave this window open while you play. Ctrl+C stops the server.
`);
  }).catch((e) => {
    console.error(e.code === 'EADDRINUSE' ? `\n  Port ${port} is already in use. Is the host already running?\n  Otherwise pick another port: node server.js ${port + 1}\n` : e);
    process.exit(1);
  });
}

module.exports = { startServer };
