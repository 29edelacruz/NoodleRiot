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
 * The game's owner (whoever holds the key whose hash is in public/shared/owner.js)
 * is admin on every server running that copy: they can run any lobby they are in
 * as if they were its host and join any lobby, even a full one; remove, disconnect,
 * rename, ban and unban people; rename, end or close any lobby; send everyone a
 * message; lock the server to newcomers; and use cheats and tricks in their matches.
 * So are the Formbar users in adminPlayers (formbar.json, or ADMIN_PLAYERS in .env),
 * whatever browser they log in with. Admins can also message or move one person, start
 * or close lobbies, give coins and free play, set the entry fee and how long it lasts,
 * and see a log of what happened.
 *
 * Inappropriate names are replaced with one of the fighters' names; trying another
 * within a week earns a 24-hour ban. The owner can rename anyone, to a name of their
 * choosing, with or without that warning; a rename alone never bans. Bans and those warnings are kept in bans.json.
 *
 * Playing costs digipogs (entryFee in formbar.json, 10 to start with): until someone
 * has logged in with Formbar and paid, this server gives them only the pay page
 * (public/pay.html) in place of the game, and will not let them connect to play.
 * The server's own PC always plays free. Logged-in players also keep coins, earned
 * in online matches against other people or bought with digipogs (accounts.js).
 *
 * Someone who leaves a lobby, or loses their connection, keeps their place for
 * HOLD_SECONDS: their fighter waits for them, and connecting again (or joining the
 * same lobby again) puts them straight back. After that a bot takes over.
 *
 * Messages are JSON; `t` is the type.
 *   client -> server   hello (rejoin: true to go straight back to a place kept for this player),
 *                      ping, rtt, skin, owner (the owner's key, if not sent in hello)
 *                      outside a lobby: create, enter, and on the server's own PC: close
 *                      inside one: exit, i (input), and from its host: setup, start, stop, kick, promote
 *                      from the owner: adm (list, kick, drop, ban, unban, unbanall, rename, forgive, join,
 *                      lname, stop, close, say, lock, cheats, act, tell, move, fill, start, closeall, coins, free, entry)
 *   server -> client   welcome, rooms, pong, error, owner, renamed, notice, adm, coins, pass (what playing costs them)
 *                      entered, left, lobby, round, s (snapshot), end
 */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { WebSocketServer } = require('ws');
const NR = require('./load-shared.js');
const { isBadName } = require('./moderation.js');
const { Accounts } = require('./accounts.js');
const formbar = require('./formbar.js');
const { loadEnv } = require('./env.js');

const { C } = NR;
const ROOT = path.join(__dirname, 'public');
const MAX_CLIENTS = 64;     // on the whole server
const MAX_LOBBIES = 16;
const MAX_IN_LOBBY = 16;    // players plus spectators
const SNAP_EVERY = 2;       // ticks between snapshots: 30 per second
const STRIKE_DAYS = 7;      // how long an inappropriate name is remembered
const NAME_BAN_HOURS = 24;  // the ban for a second one
const BAN_HOURS = [1, 24, 168, 0]; // what the owner can choose; 0 is for ever
const HOLD_SECONDS = 30;    // how long a place is kept for someone who left
const OWNER_ACTS = ['give', 'heal', 'healall', 'smite', 'launch', 'freeze', 'rain', 'win', 'skip', 'sahur', 'unsahur', 'piece',
  'disarm', 'arm', 'protect', 'bring', 'launchall', 'freezeall', 'disarmall', 'armall'];
const EARLY_SECONDS = 30;   // a match stopped before this gives back what it cost
const LOG_KEPT = 80;        // lines of what happened, for the admin panel
const GIFT_MAX = 100000;    // coins an admin can give or take at once
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

const isLocal = (addr) => /^(::1|127\.|::ffff:127\.)/.test(addr || '');

/**
 * Where a request really comes from. A tunnel (ngrok, cloudflared) or a web server in
 * front of this one (nginx, Caddy, Apache on a Linux server) runs on this machine and
 * passes everyone on from 127.0.0.1, saying who they are in a header; only trust that
 * header from this machine itself. Without one of these headers, a request from
 * 127.0.0.1 counts as the server's own PC: it plays free and can close lobbies.
 */
function origin(req) {
  const remote = req.socket.remoteAddress || '', h = req.headers;
  const std = /(?:^|[;,\s])for="?\[?([^\]",;]+)/i.exec(h.forwarded || ''); // RFC 7239: Forwarded: for=1.2.3.4
  const fwd = isLocal(remote) && (h['cf-connecting-ip'] || h['x-real-ip'] || h['x-forwarded-for'] || (std && std[1]) || (h.forwarded && 'unknown'));
  const ip = (fwd ? String(fwd).split(',')[0].trim() : remote).replace(/^::ffff:/, '');
  return { ip, here: isLocal(remote) && !fwd }; // here: on the server's own PC
}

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

// What someone who has not paid to play may still load: the pay page and its looks.
const UNPAID_OK = /^\/(pay\.html|pay\.js|style\.css|fonts\/[\w.-]+)$/;

/** Whether this request may have the game: from the server's own PC, or a paid-up login. */
const mayPlay = (req, accounts) => origin(req).here || !accounts || accounts.mayPlay(req);

/**
 * Whether a connection comes from this server's own page. Browsers send the login cookie
 * from some other pages too (another port or subdomain), and those must not act as an admin.
 */
function ownPage(req) {
  if (!req.headers.origin) return true; // not a browser
  try { return [req.headers.host, req.headers['x-forwarded-host']].includes(new URL(req.headers.origin).host); } catch (e) { return false; }
}

function serveFile(req, res, port, accounts) {
  if (accounts && accounts.route(req, res)) return; // /login, /logout, /api/me, paying
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400).end(); return; }
  if (url !== '/api/info' && !UNPAID_OK.test(url) && !mayPlay(req, accounts)) {
    if (url === '/' || url === '/index.html') url = '/pay.html'; // the pay page in place of the game
    else { res.writeHead(402, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end('Pay to play: open this server\'s address in your browser.'); return; }
  }
  if (url === '/api/info') {
    // Only the host's own browser is told the LAN addresses to share.
    const host = origin(req).here;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ game: 'noodle-riot', host, port, ips: host ? lanAddresses() : [] }));
    return;
  }
  const file = path.join(ROOT, path.normalize(url === '/' ? '/index.html' : url));
  if (!file.startsWith(ROOT + path.sep) || !TYPES[path.extname(file)]) { res.writeHead(404).end('Not found'); return; }
  const ext = path.extname(file);
  readStatic(file, (err, f) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    // The page at / depends on whether this browser has paid, so never keep it. Files named
    // with a version (build.js) never change; others are checked each time, which is quick.
    const keep = ext === '.html' ? 'no-store' : /[?&]v=[0-9a-f]+/.test(req.url) ? 'private, max-age=31536000, immutable' : 'no-cache';
    const head = { 'Content-Type': TYPES[ext], 'Cache-Control': keep, 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie, Accept-Encoding' };
    if (ext !== '.html') {
      head.ETag = f.etag;
      if (String(req.headers['if-none-match'] || '').split(/,\s*/).includes(f.etag)) { res.writeHead(304, head).end(); return; }
    }
    const zip = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (zip) head['Content-Encoding'] = 'gzip';
    res.writeHead(200, head).end(zip ? f.gz : f.data);
  });
}

const statics = new Map(); // file -> { etag, data, gz }, read again when the file changes

/** A file of the page, with a compressed copy if it is text. */
function readStatic(file, done) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { done(err || new Error('not a file')); return; }
    const etag = `W/"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`, had = statics.get(file);
    if (had && had.etag === etag) { done(null, had); return; }
    fs.readFile(file, (err2, data) => {
      if (err2) { done(err2); return; }
      const keep = (gz) => { const f = { etag, data, gz }; statics.set(file, f); done(null, f); };
      if (path.extname(file) === '.woff2') keep(null); // already compressed
      else zlib.gzip(data, (e, gz) => keep(e ? null : gz));
    });
  });
}

// ---------------------------------------------------------------------- lobby

// ----------------------------------------------------------------------- bans

/** Bans and name warnings, kept in a file (when given one) so they survive restarts. */
class Bans {
  constructor(file) {
    this.file = file; this.list = []; this.strikes = {}; this.nextId = 1;
    if (!file) return;
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.list = Array.isArray(d.bans) ? d.bans : [];
      this.strikes = d.strikes && typeof d.strikes === 'object' ? d.strikes : {};
      this.nextId = Math.max(1, ...this.list.map((b) => b.id + 1));
    } catch (e) { if (e.code !== 'ENOENT') console.error(`  Could not read ${file}:`, e.message); }
  }

  save() {
    if (!this.file) return;
    try { fs.writeFileSync(this.file, JSON.stringify({ bans: this.list, strikes: this.strikes }, null, 1)); } catch (e) { console.error(`  Could not save ${this.file}:`, e.message); }
  }

  /** Forget bans that have run out and warnings older than a week. */
  prune() {
    const now = Date.now(), before = this.list.length + Object.keys(this.strikes).length;
    this.list = this.list.filter((b) => !b.until || b.until > now);
    for (const k in this.strikes) if (now - this.strikes[k] > STRIKE_DAYS * 864e5) delete this.strikes[k];
    if (this.list.length + Object.keys(this.strikes).length !== before) this.save();
  }

  active() { this.prune(); return this.list; }

  /** The ban, if any, on this address or this browser. */
  find(ip, cid) { return this.active().find((b) => (b.ip && b.ip === ip) || (b.cid && b.cid === cid)) || null; }

  add(c, hours, reason) {
    // This PC's own address would ban everyone coming through a tunnel; use the browser alone.
    const ban = { id: this.nextId++, name: c.name, ip: isLocal(c.ip) ? null : c.ip, cid: c.cid, at: Date.now(), until: hours ? Date.now() + hours * 36e5 : 0, reason };
    this.list.push(ban); this.save();
    return ban;
  }

  remove(id) { const n = this.list.length; this.list = this.list.filter((b) => b.id !== id); if (this.list.length !== n) this.save(); }

  clear() { if (this.list.length) { this.list = []; this.save(); } }

  keys(c) { return [c.cid && 'browser:' + c.cid, !isLocal(c.ip) && 'ip:' + c.ip].filter(Boolean); }

  /** Has this person had a name warning this week? */
  warned(c) { this.prune(); return this.keys(c).some((k) => this.strikes[k]); }

  /** Take back someone's name warning. */
  forgive(c) { let n = 0; for (const k of this.keys(c)) if (this.strikes[k]) { delete this.strikes[k]; n++; } if (n) this.save(); }

  /** Note an inappropriate name. Returns true if there was already one this week. */
  strike(c) {
    this.prune();
    const keys = this.keys(c);
    const again = keys.some((k) => this.strikes[k]);
    for (const k of keys) this.strikes[k] = Date.now();
    this.save();
    return again;
  }
}

/** What a banned person is told. */
function banText(ban) {
  if (!ban.until) return 'You are banned from this server.';
  const h = (ban.until - Date.now()) / 36e5;
  return `You are banned from this server for ${h >= 1.5 ? `${Math.round(h)} more hours` : h >= 1 ? 'another hour' : `${Math.max(1, Math.ceil(h * 60))} more minutes`}.`;
}

/** A name to give someone whose own was not allowed. */
const presetName = () => NR.LOOKS[Math.floor(Math.random() * NR.LOOKS.length)].name;

/** A skin sent by a player, made safe; null means "the default for my slot". */
const readSkin = (s) => (s && typeof s === 'object' ? NR.cleanSkin(s) : null);

/** What playing costs, in words: { fee, hours, per }. */
const entryText = ({ fee, hours, per }) => (!fee ? 'free' : `${fee} digipog${fee === 1 ? '' : 's'}${per === 'match' ? ' a match' : ', '}${per === 'match' ? '' : hours ? `for ${hours} hour${hours === 1 ? '' : 's'}` : 'once, for good'}`);

class Hall {
  /** @param {object} o  { bans: file to keep bans in (none: memory only), ownerHash: who the owner is, accounts, holdMs } */
  constructor(o = {}) {
    this.accounts = o.accounts || null;
    this.holdMs = o.holdMs === undefined ? HOLD_SECONDS * 1000 : o.holdMs;
    // Coins change in matches and in the shop page: tell whoever is playing on that account.
    if (this.accounts) this.accounts.onChange((id, coins, gained, why) => {
      for (const c of this.clients.values()) if (c.account && c.account.id === id) send(c, { t: 'coins', coins, gained, why });
    });
    if (this.accounts) {
      this.accounts.onPass((id) => this.passes(id));
      this.accounts.inMatch = (id) => [...this.lobbies.values()].some((l) => l.match && l.people.some((q) => { const p = l.person(q); return p && p.account && p.account.id === id; }));
    }
    this.clients = new Map(); // id -> client
    this.lobbies = new Map(); // id -> Lobby
    this.nextId = 1;
    this.bans = new Bans(o.bans);
    this.ownerHash = o.ownerHash === undefined ? NR.OWNER_HASH : o.ownerHash;
    this.locked = false; // by the owner: nobody new gets in
    this.started = Date.now();
    this.log = []; // what happened lately, for the admin panel: { at, msg }
  }

  /** Print something that happened, and keep it for the admin panel. */
  note(msg) {
    console.log('  ' + msg);
    this.log.push({ at: Date.now(), msg });
    if (this.log.length > LOG_KEPT) this.log.shift();
  }

  /**
   * How someone gets into the next match: 'free', 'match' (it uses up one they paid for),
   * or null if they have to pay first. `left`: the matches they have, if some are spoken for.
   */
  ticket(p, left) {
    const a = this.accounts, id = p.account ? p.account.id : null;
    if (!a || !a.cfg.entryFee || p.owner || p.admin) return 'free';
    if (id !== null && a.paidUntil(id) > Date.now()) return 'free';
    if (id !== null && (left === undefined ? a.matchesLeft(id) : left) > 0) return 'match';
    return a.cfg.entryPer === 'match' ? null : 'free'; // by the hour: time that runs out while they are here does not put them out
  }

  /** Tell someone where they stand: the price, how many matches they have left, whether they must pay. */
  sendPass(c) {
    if (!this.accounts) return;
    const t = this.ticket(c);
    send(c, { t: 'pass', ...this.accounts.price(), left: c.account ? this.accounts.matchesLeft(c.account.id) : 0, free: t === 'free', must: t === null });
  }

  /** The price changed, or what one player (Formbar id) has: tell them and their lobbies. */
  passes(id) {
    for (const c of this.clients.values()) if (id === undefined || (c.account && c.account.id === id)) { this.sendPass(c); if (c.lobby) c.lobby.sendSoon(); }
  }

  /** Admin: whoever has the owner's key, or is logged in as one of adminPlayers. */
  isAdmin(c, key) { return NR.isOwnerKey(key, this.ownerHash) || !!(c.ownPage && c.account && this.accounts && this.accounts.isAdmin(c.account.id)); }

  /**
   * @param {object} from  origin(): { ip, here }, and ownPage()
   * @param {?object} account  the Formbar account this browser is logged in with: { id, name }
   */
  connect(ws, from, account = null) {
    const c = { id: this.nextId++, ws, owner: from.here, ip: from.ip, ownPage: !!from.ownPage, cid: null, key: null, account, admin: false, cheats: 0, keyTries: 0, lobby: null, name: '', skin: null, rtt: 0, queue: [], last: { m: 0, a: null }, ack: 0, seen: null, ready: false, budget: 200 };
    ws.on('message', (raw) => {
      if (c.budget-- <= 0) { ws.terminate(); return; } // refilled every second; stops floods
      let d;
      try { d = JSON.parse(raw); } catch (e) { return; }
      if (d && typeof d === 'object') this.receive(c, d);
    });
    ws.on('close', () => this.gone(c));
    ws.on('error', () => {});
    setTimeout(() => { if (!c.ready) ws.close(); }, 5000).unref();
  }

  /** Someone's connection closed. If they were in a lobby, their place there is kept for a while. */
  gone(c) {
    if (!this.clients.delete(c.id)) return;
    this.note(`- ${c.name} left (${this.clients.size} connected)`);
    if (c.lobby) c.lobby.leave(c, !c.noHold); // banned or disconnected by the owner: no place kept
  }

  /** The place someone (by `key`) left in a lobby and can still come back to: { lobby, id }. */
  findHeld(key) {
    for (const lobby of this.lobbies.values()) for (const a of lobby.away.values()) if (a.key === key) return { lobby, id: a.id };
    return null;
  }

  /** Someone kept a place in a lobby but is going somewhere else: give it up. */
  letGo(c) {
    for (const lobby of [...this.lobbies.values()]) if (lobby.away.has(c.id)) lobby.release(c.id);
  }

  hello(c, d) {
    if (c.ready) return;
    const refuse = (msg) => { send(c, { t: 'error', msg }); c.ws.close(); };
    if (d.v !== NR.PROTOCOL) return refuse('You and the server have different versions of the game. Refresh the page and try again.');
    if (this.clients.size >= MAX_CLIENTS) return refuse('This server is full.');
    c.cid = typeof d.cid === 'string' && /^[\w-]{8,64}$/.test(d.cid) ? d.cid : null;
    c.admin = this.isAdmin(c, d.key);
    const ban = !c.admin && this.bans.find(c.ip, c.cid);
    if (ban) { this.note(`Refused ${cleanName(d.name) || 'someone'}: banned`); return refuse(banText(ban)); }
    if (this.locked && !c.admin) return refuse('This server is not letting anyone new in right now. Try again later.');
    c.name = cleanName(d.name) || `Player ${c.id}`;
    // Who this is, to give back a place they left: their Formbar account, or else their browser.
    c.key = c.account ? 'fb:' + c.account.id : c.cid ? 'b:' + c.cid : null;
    let renamed = false;
    if (!c.admin && isBadName(c.name)) {
      if (this.offend(c, 'name')) return;
      c.name = presetName(); renamed = true;
    }
    c.ready = true;
    c.skin = readSkin(d.skin);
    // Coming back after the connection dropped: the server may not have noticed yet that the old one is dead.
    if (d.rejoin === true && c.key) for (const o of [...this.clients.values()]) if (o.key === c.key && o.lobby) { this.gone(o); o.ws.terminate(); }
    let held = c.key && this.findHeld(c.key);
    if (held && this.clients.has(held.id)) held = null; // they are still here, in another tab
    if (held) c.id = held.id; // the same id, so the fighter in the match is theirs again
    this.clients.set(c.id, c);
    this.note(`+ ${c.name} joined${c.admin ? ' (the owner)' : ''}${c.account ? ` (Formbar: ${c.account.name})` : ''} (${this.clients.size} connected)`);
    // ownerHash: whose key this server takes, so the owner can tell a different copy of the game.
    send(c, { t: 'welcome', id: c.id, owner: c.owner, admin: c.admin, ownerHash: this.ownerHash || '', held: held ? held.lobby.id : null, account: c.account && this.accounts ? this.accounts.view(c.account.id) : null });
    this.sendPass(c);
    if (renamed) this.renamed(c, `That name is not allowed here, so you are ${c.name}. Another name like that gets you banned for ${NAME_BAN_HOURS} hours.`);
    // Straight back in after losing the connection; otherwise their lobby is marked in the list.
    if (held && d.rejoin === true) held.lobby.rejoin(c);
    else send(c, this.list());
  }

  // ---- moderation

  /** Someone chose an inappropriate name. The second time in a week: banned for a day. */
  offend(c, what) {
    if (!this.bans.strike(c)) { this.note(`Inappropriate ${what} from ${c.ip}: replaced`); return false; }
    this.ban(c, NAME_BAN_HOURS, `Inappropriate ${what}, twice`);
    return true;
  }

  /** Tell someone their name was changed, so their game stops using the old one. */
  renamed(c, msg) {
    send(c, { t: 'renamed', name: c.name, msg });
    if (c.lobby) {
      const r = c.lobby.match && c.lobby.match.roster.find((q) => q.id === c.id);
      if (r) r.name = c.name; // shown from the next round on
      c.lobby.send();
    }
    this.changed();
  }

  /** Ban someone, and send away everyone on the same address or browser. */
  ban(c, hours, reason) {
    const ban = this.bans.add(c, hours, reason);
    this.note(`${c.name} was banned ${hours ? `for ${hours} hours` : 'for good'}: ${reason}`);
    const out = (o) => { o.noHold = true; send(o, { t: 'error', msg: banText(ban) }); o.ws.close(); };
    for (const o of [...this.clients.values()]) if (o !== c && !o.admin && ((ban.ip && o.ip === ban.ip) || (ban.cid && o.cid === ban.cid))) out(o);
    out(c);
  }

  /** The owner's commands. Everything else checks for the owner before getting here. */
  admin(c, d) {
    const who = this.clients.get(d.id), lobby = this.lobbies.get(d.lobby), match = c.lobby && c.lobby.match;
    const other = who && who !== c && !who.admin;
    switch (d.op) {
      case 'kick':
        if (other && who.lobby) { this.note(`The owner removed ${who.name} from "${who.lobby.name}"`); who.lobby.removed.add(who.id); who.lobby.expel(who, 'The owner of the game removed you from the lobby.'); }
        break;
      case 'drop': // off the server, free to come back
        if (other) { this.note(`The owner disconnected ${who.name}`); who.noHold = true; send(who, { t: 'error', msg: 'The owner of the game disconnected you.' }); who.ws.close(); }
        break;
      case 'ban':
        if (other) this.ban(who, BAN_HOURS.includes(d.hours) ? d.hours : 24, 'Banned by the owner');
        break;
      case 'unban':
        this.bans.remove(d.ban);
        break;
      case 'unbanall':
        this.bans.clear();
        this.note('The owner lifted every ban');
        break;
      case 'forgive':
        if (who) this.bans.forgive(who);
        break;
      case 'join': // any lobby, even a full one or one they were removed from
        if (!lobby) send(c, { t: 'left', msg: 'That lobby has closed.' });
        else if (c.lobby === lobby) { send(c, { t: 'entered', id: lobby.id }); lobby.send(true); if (lobby.match) lobby.sendRound(c); }
        else if (lobby.away.has(c.id)) { if (c.lobby) c.lobby.leave(c, true); lobby.rejoin(c); }
        else { if (c.lobby) c.lobby.leave(c, true); this.letGo(c); lobby.join(c); }
        break;
      case 'lname':
        if (lobby) { lobby.name = cleanName(d.name, 24) || `${lobby.hostName()}’s lobby`; lobby.send(); }
        break;
      case 'say': {
        const msg = cleanName(d.msg, 160);
        if (msg) { this.note(`The owner says: ${msg}`); for (const o of this.clients.values()) send(o, { t: 'notice', msg, from: 'owner' }); }
        break;
      }
      case 'lock':
        this.locked = !!d.on;
        this.note(`The owner ${this.locked ? 'locked' : 'unlocked'} the server`);
        break;
      case 'rename':
        // To the name the owner chose, or a fighter's. Never a ban by itself: with a warning,
        // the next inappropriate name they choose themselves is.
        if (other) {
          const warn = d.warn !== false;
          who.name = cleanName(d.name) || presetName();
          if (warn) this.bans.strike(who);
          this.note(`The owner renamed someone to ${who.name}${warn ? ', with a warning' : ''}`);
          this.renamed(who, `The owner changed your name to ${who.name}.` + (warn ? ` Another inappropriate name gets you banned for ${NAME_BAN_HOURS} hours.` : ''));
        }
        break;
      case 'stop':
        if (lobby && lobby.match) lobby.stop();
        break;
      case 'close':
        if (lobby) lobby.close('The owner of the game closed this lobby.');
        break;
      case 'cheats':
        c.cheats = NR.cleanCheats(d.bits);
        if (match) match.setCheats(c.id, c.cheats);
        if (match && c.cheats) c.lobby.cheated.add(c.id); // no coins for that match
        break;
      case 'act':
        if (match && OWNER_ACTS.includes(d.what)) { match.ownerAction(d.what, d.target, String(d.weapon || ''), c.id); c.lobby.cheated.add(c.id); }
        break;
      case 'tell': { // a message for one person
        const msg = cleanName(d.msg, 160);
        if (who && msg) { this.note(`The owner to ${who.name}: ${msg}`); send(who, { t: 'notice', msg, from: 'owner', to: 'you' }); }
        break;
      }
      case 'move': // into a lobby of the owner's choosing
        if (!other || !lobby || who.lobby === lobby) break;
        if (lobby.clients.size >= MAX_IN_LOBBY) { send(c, { t: 'notice', msg: 'That lobby is full.' }); break; }
        this.note(`The owner moved ${who.name} to "${lobby.name}"`);
        if (who.lobby) who.lobby.expel(who, null);
        lobby.removed.delete(who.id);
        if (lobby.away.has(who.id)) lobby.rejoin(who); else { this.letGo(who); lobby.join(who); }
        send(who, { t: 'notice', msg: `The owner of the game moved you to “${lobby.name}”.` });
        break;
      case 'fill': // bots in every empty slot
        if (lobby && !lobby.match && Object.hasOwn(NR.SKILLS, d.bot)) {
          lobby.slots = lobby.slots.map((s, i) => s || { id: 'bot' + i, bot: d.bot });
          lobby.send();
        }
        break;
      case 'start':
        if (!lobby || lobby.match) break;
        lobby.start();
        if (lobby.match) this.note(`The owner started the match in "${lobby.name}"`);
        else send(c, { t: 'notice', msg: 'That lobby needs at least two fighters who can play. Fill it with bots first.' });
        break;
      case 'closeall':
        this.note('The owner closed every lobby');
        for (const l of [...this.lobbies.values()]) l.close('The owner of the game closed every lobby.');
        break;
      case 'coins': { // give coins, or take them (n below 0), from an account that has logged in here
        const n = Math.trunc(Number(d.n)), u = this.accounts && Number.isInteger(d.fb) ? this.accounts.view(d.fb) : null;
        if (!u || !n || Math.abs(n) > GIFT_MAX) break;
        const left = this.accounts.addCoins(u.id, n, 'owner');
        this.note(`The owner ${n > 0 ? 'gave' : 'took'} ${Math.abs(n)} coins ${n > 0 ? 'to' : 'from'} ${u.name || `Formbar user ${u.id}`}: now ${left}`);
        break;
      }
      case 'free': // play without paying: by Formbar user id, whether or not they have been here
        if (this.accounts && this.accounts.setFree(d.fb, d.on === true)) { this.note(`The owner ${d.on === true ? 'lets' : 'no longer lets'} Formbar user ${d.fb} play free`); this.passes(d.fb); }
        break;
      case 'entry': { // the entry fee and its hours; without them, back to the server's settings
        const a = this.accounts, to = d.reset === true ? a && a.base : d;
        if (a && a.setEntry(to)) { this.note(`The owner set playing to ${entryText(to)}`); this.passes(); }
        break;
      }
    }
    send(c, this.adminView(c));
  }

  /** Everything the owner's panel shows. */
  adminView(c) {
    return {
      t: 'adm', cheats: c.cheats, locked: this.locked, up: Date.now() - this.started, lobby: c.lobby ? c.lobby.id : null,
      players: [...this.clients.values()].map((o) => ({
        id: o.id, name: o.name, ip: o.ip, admin: o.admin, me: o === c, warned: !o.admin && this.bans.warned(o), formbar: o.account ? o.account.name : null, fb: o.account ? o.account.id : null, rtt: o.rtt,
        lobby: o.lobby ? o.lobby.name : null, lobbyId: o.lobby ? o.lobby.id : null, playing: !!(o.lobby && o.lobby.match)
      })),
      lobbies: [...this.lobbies.values()].map((l) => ({ id: l.id, name: l.name, host: l.hostName(), people: l.clients.size, size: l.slots.length, playing: !!l.match })),
      bans: this.bans.active().map((b) => ({ id: b.id, name: b.name, ip: b.ip, at: b.at, until: b.until, reason: b.reason })),
      accounts: this.accounts ? this.accounts.list() : [], entry: this.accounts ? { ...this.accounts.price(), base: this.accounts.base, changed: !!this.accounts.changed, ready: !!this.accounts.cfg.payTo } : null,
      log: this.log.slice(-LOG_KEPT).reverse()
    };
  }

  receive(c, d) {
    if (d.t === 'hello') return this.hello(c, d);
    if (!c.ready) return;
    if (d.t === 'ping') return send(c, { t: 'pong', c: Number(d.c) || 0 });
    if (d.t === 'rtt') { c.rtt = Math.max(0, Math.min(9999, Math.round(Number(d.ms)) || 0)); return; }
    if (d.t === 'skin') { c.skin = readSkin(d.skin); if (c.lobby) c.lobby.sendSoon(); return; } // worn from the next match on
    if (d.t === 'owner') {
      if (c.admin || c.keyTries++ >= 5) return;
      c.admin = this.isAdmin(c, d.key);
      if (c.admin) this.note(`${c.name} signed in as the owner`);
      if (c.admin) this.sendPass(c);
      if (c.admin && c.lobby) c.lobby.send(true); // they can run it now
      return send(c, { t: 'owner', ok: c.admin });
    }
    if (d.t === 'adm') { if (c.admin) this.admin(c, d); return; }
    if (d.t === 'close') { if (c.owner && this.lobbies.has(d.id)) this.lobbies.get(d.id).close('The owner of the server closed this lobby.'); return; }
    if (c.lobby) return c.lobby.receive(c, d);
    if (d.t === 'create') this.create(c, d);
    else if (d.t === 'enter') this.enter(c, this.lobbies.get(d.id));
  }

  create(c, d) {
    this.letGo(c);
    if (this.lobbies.size >= MAX_LOBBIES) return send(c, { t: 'left', msg: 'There are too many lobbies on this server. Join one instead.' });
    let name = cleanName(d.name, 24);
    if (name && !c.admin && isBadName(name)) {
      if (this.offend(c, 'lobby name')) return;
      name = '';
      send(c, { t: 'notice', msg: `That lobby name is not allowed here. Another like it gets you banned for ${NAME_BAN_HOURS} hours.` });
    }
    const lobby = new Lobby(this, this.nextId++, name || `${c.name}’s lobby`, NR.cleanSize(d.size));
    this.lobbies.set(lobby.id, lobby);
    this.note(`${c.name} opened "${lobby.name}"`);
    lobby.join(c);
  }

  enter(c, lobby) {
    if (lobby && lobby.away.has(c.id)) { lobby.rejoin(c); return; } // back to the place they left
    this.letGo(c);
    const no = !lobby ? 'That lobby has closed.' : c.admin ? null : lobby.removed.has(c.id) ? 'The host removed you from that lobby.' : lobby.clients.size >= MAX_IN_LOBBY ? 'That lobby is full.' : null;
    if (no) { send(c, { t: 'left', msg: no }); send(c, this.list()); } else lobby.join(c);
  }

  list() {
    return { t: 'rooms', list: [...this.lobbies.values()].map((l) => ({
      id: l.id, name: l.name, host: l.hostName(), people: l.slots.filter((s) => s && !s.bot).length, size: l.slots.length,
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
        l.giveBack(true);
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
    this.away = new Map();                   // id -> someone who left and can come back: { id, key, name, skin, account, until, timer }
    this.people = [];                        // the people (not bots) in the match being played, by id
    this.tickets = new Map();                // Formbar id -> matches this one used up
    this.cheated = new Set();                // ids of whoever used the owner's cheats or tricks in it
  }

  /** Whoever opened the lobby or was promoted; if they leave, whoever has been in it longest. */
  get hostId() {
    if (this.clients.has(this.host)) return this.host;
    const first = this.clients.keys().next().value;
    return first === undefined ? null : first;
  }

  hostName() { const h = this.person(this.hostId) || this.away.values().next().value; return h ? h.name : '?'; }

  /** Someone with a place here, there now or away. */
  person(id) { return this.clients.get(id) || this.away.get(id); }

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

  /** `hold`: keep their place (and their fighter) for a while, if they had one. */
  leave(c, hold = false) {
    if (!this.clients.delete(c.id)) return;
    c.lobby = null;
    const seated = this.slots.some((s) => s && s.id === c.id);
    if (hold && seated && c.key && this.hall.holdMs > 0) {
      const timer = setTimeout(() => this.release(c.id), this.hall.holdMs);
      timer.unref();
      this.away.set(c.id, { id: c.id, key: c.key, name: c.name, skin: c.skin, account: c.account, owner: c.owner, admin: c.admin, until: Date.now() + this.hall.holdMs, timer });
      this.hall.note(`"${this.name}": ${c.name}'s place is kept for ${Math.round(this.hall.holdMs / 1000)} seconds`);
      this.send();
      return;
    }
    this.free(c.id);
  }

  /** Someone's place goes: an empty slot, and a bot finishes their fight. */
  free(id) {
    this.slots = this.slots.map((s) => (s && s.id === id ? null : s));
    if (this.match) this.match.makeBot(id, 'normal'); // a bot takes over so the fight goes on
    if (!this.clients.size && !this.away.size) { this.shut(); return; }
    for (const o of this.clients.values()) this.seat(o); // spectators move up
    this.send();
  }

  /** Someone who left did not come back in time. */
  release(id) {
    const a = this.away.get(id);
    if (!a) return;
    clearTimeout(a.timer);
    this.away.delete(id);
    if (this.hall.lobbies.get(this.id) !== this) return; // closed meanwhile
    this.hall.note(`"${this.name}": ${a.name} did not come back${this.match ? '; a bot takes over' : ''}`);
    this.free(id);
  }

  /** Someone came back within the time: the same place, and their fighter if a match is on. */
  rejoin(c) {
    const a = this.away.get(c.id);
    clearTimeout(a.timer);
    this.away.delete(c.id);
    Object.assign(c, { lobby: this, queue: [], ack: 0, seen: null, last: { m: 0, a: null } });
    this.clients.set(c.id, c);
    this.hall.note(`"${this.name}": ${c.name} came back`);
    send(c, { t: 'entered', id: this.id, back: true });
    this.send();
    if (this.match) this.sendRound(c);
  }

  shut() {
    for (const a of this.away.values()) clearTimeout(a.timer);
    this.away.clear();
    this.match = null; this.hall.lobbies.delete(this.id); this.hall.changed(); this.hall.note(`"${this.name}" closed`);
  }

  /** Send someone back to the list of lobbies. `hold`: they chose to go, and can come back. */
  expel(c, msg, hold = false) { this.leave(c, hold); send(c, { t: 'left', msg }); send(c, this.hall.list()); }

  close(msg) {
    this.giveBack();
    for (const c of [...this.clients.values()]) this.expel(c, msg);
    if (this.hall.lobbies.get(this.id) === this) this.shut(); // nobody left to wait for
  }

  // ---- messages from people in this lobby

  receive(c, d) {
    if (d.t === 'i') return this.input(c, d);
    if (d.t === 'exit') return this.expel(c, null, true);
    if (c.id !== this.hostId && !c.admin) return; // the owner can run any lobby

    if (d.t === 'stop' && this.match) return this.stop();
    if (d.t === 'promote') {
      if (this.clients.has(d.id)) { this.host = d.id; this.send(); }
      return;
    }
    if (d.t === 'kick') {
      if (this.away.has(d.id)) { this.removed.add(d.id); this.release(d.id); return; } // no place kept for them, then
      const o = this.clients.get(d.id);
      if (o && o !== c && !o.admin) { this.removed.add(o.id); this.expel(o, 'The host removed you from the lobby.'); }
      return;
    }
    if (this.match) return;
    if (d.t === 'setup') {
      if (d.rules) this.rules = NR.cleanRules(d.rules);
      if (d.stage === 'random' || (NR.STAGE_IDS.includes(d.stage) && (!NR.STAGES[d.stage].owner || c.admin))) this.stage = d.stage; // owner-only stages: the owner's pick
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

  /** Stopped in its first seconds (or by an error): whoever paid for this match gets it back. */
  giveBack(always) {
    if (!this.match || !(always || (this.match.round === 1 && this.match.sim.tick < EARLY_SECONDS * C.TICK))) return;
    const t = this.tickets;
    this.tickets = new Map();
    for (const [id, n] of t) this.hall.accounts.addMatches(id, n);
  }

  stop() { this.giveBack(); this.match = null; this.broadcast({ t: 'end', result: null }); this.send(); }

  input(c, d) {
    // Inputs are numbered from 1 again each round; one still on its way from the last
    // round would otherwise set `ack` so high that every new one looked old.
    if (!this.match || d.r !== this.roundId || !Number.isInteger(d.s) || d.s <= c.ack) return;
    const a = typeof d.a === 'number' && Number.isFinite(d.a) ? NR.wrapAngle(d.a % (Math.PI * 2)) : null;
    c.queue.push({ s: d.s, m: d.m & 255, a });
    if (c.queue.length > 30) c.queue.splice(0, c.queue.length - 30);
    if (Number.isInteger(d.v)) c.seen = d.v;
  }

  // ---- the match

  start() {
    const roster = [], skins = this.skins(), tickets = new Map(), broke = [];
    this.slots.forEach((s, slot) => {
      if (!s) return;
      const c = this.person(s.id);
      if (!s.bot) {
        const id = c.account && c.account.id, used = tickets.get(id) || 0;
        const how = this.hall.ticket(c, id && this.hall.accounts ? this.hall.accounts.matchesLeft(id) - used : 0);
        if (!how) { broke.push(c); return; } // they keep their slot, and watch
        if (how === 'match') tickets.set(id, used + 1);
      }
      roster.push({ id: s.id, slot, name: s.bot ? NR.LOOKS[slot].name : c.name, bot: s.bot || null, skin: skins[slot] });
    });
    if (roster.length < 2) return;
    this.tickets = tickets;
    for (const [id, n] of tickets) this.hall.accounts.addMatches(id, -n);
    for (const c of broke) if (c.ws) send(c, { t: 'notice', msg: 'You have no matches left, so you are watching this one. Pay for more in the lobby.' });
    this.match = new NR.Match({ roster, rules: this.rules, stage: this.stage });
    this.people = roster.filter((r) => !r.bot).map((r) => r.id);
    this.cheated = new Set();
    for (const c of this.clients.values()) if (c.admin && c.cheats) { this.match.setCheats(c.id, c.cheats); this.cheated.add(c.id); }
    this.hall.note(`"${this.name}": ${roster.map((r) => r.name + (r.bot ? ' (bot)' : '')).join(' vs ')}`);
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
      this.hall.note(`"${this.name}": ${w.name} won the match.`);
      const info = match.info();
      this.match = null;
      this.reward(match);
      this.broadcast({ t: 'end', result: match.done, info });
      this.send();
    }
  }

  /** Coins for the logged-in people who played the match to the end (or were coming back to it). */
  reward(match) {
    const accounts = this.hall.accounts;
    if (!accounts) return;
    // Different people, not connections: two tabs on one account do not count twice.
    const who = (id) => { const p = this.person(id); return p && (p.key || 'id' + id); };
    const people = new Set(this.people.map(who).filter(Boolean)).size;
    const paid = new Set();
    for (const id of this.people) {
      const p = this.person(id), r = match.roster.find((q) => q.id === id);
      if (!p || !p.account || !r || r.bot || this.cheated.has(id) || paid.has(p.account.id)) continue; // a bot finished it for them
      const n = NR.coinsFor(match.done, id, people);
      if (n > 0) { paid.add(p.account.id); accounts.addCoins(p.account.id, n, 'match'); }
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
  skins() { return NR.assignSkins(this.slots.map((s) => s && (s.bot ? s : { skin: this.person(s.id).skin }))); }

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
        const c = this.person(s.id);
        return { id: s.id, slot: i, name: c.name, rtt: c.rtt || 0, skin: skins[i], away: this.away.has(s.id) || undefined, pay: this.hall.ticket(c) === null || undefined };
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

/**
 * Start the server. Resolves once it is listening; also used by the tests.
 * @param {object} [o]  { bans: file for the ban list, ownerHash: overrides owner.js,
 *                      accounts: file for coins and logins, formbar: formbar.json's settings, holdMs }
 */
function startServer(port, o = {}) {
  const accounts = new Accounts({ file: o.accounts, config: o.formbar });
  const hall = new Hall({ ...o, accounts });
  const server = http.createServer((req, res) => serveFile(req, res, server.address().port, accounts));
  // Browsers and proxies reuse connections; closing them after Node's usual 5 seconds can
  // cut off a file just as it is asked for, when someone refreshes.
  server.keepAliveTimeout = 65000; server.headersTimeout = 66000;
  const wss = new WebSocketServer({ server, path: '/play', maxPayload: 2048, perMessageDeflate: false });
  wss.on('connection', (ws, req) => {
    req.socket.setNoDelay(true);
    if (!mayPlay(req, accounts)) { // not paid: say why, and nothing else
      ws.send(JSON.stringify({ t: 'error', msg: `Playing on this server costs ${accounts.cfg.entryFee} digipogs${accounts.cfg.entryPer === 'match' ? ' a match' : ''}. Open the server's address in your browser, log in with Formbar and pay to play.` }));
      ws.close();
      return;
    }
    hall.connect(ws, { ...origin(req), ownPage: ownPage(req) }, accounts.accountOf(req));
  });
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
      hall, accounts, port: server.address().port,
      close: () => { clearInterval(loop); clearInterval(second); accounts.flush(); for (const ws of wss.clients) ws.terminate(); wss.close(); server.close(); if (server.closeAllConnections) server.closeAllConnections(); }
    }));
  });
}

if (require.main === module) {
  // Settings and saved files sit next to server.js; the obfuscated copy in dist/ (build.js)
  // uses the project's own, one folder up, so coins and bans carry over.
  const home = fs.existsSync(path.join(__dirname, '.obfuscated')) ? path.dirname(__dirname) : __dirname;
  const fromEnv = loadEnv(path.join(home, '.env')); // settings (see .env.example); the real environment wins
  const port = Number(process.argv[2] || process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('Usage: node server.js [port]   (or PORT in .env)'); process.exit(1); }
  const fb = formbar.loadConfig(path.join(home, 'formbar.json'));
  startServer(port, { bans: path.join(home, 'bans.json'), accounts: path.join(home, 'accounts.json'), formbar: fb }).then(({ accounts }) => {
    const ips = lanAddresses();
    console.log(`
  NOODLE RIOT server is running. Anyone who connects can open a lobby.

  You:                  http://localhost:${port}
  Same Wi-Fi / network: ${ips.length ? ips.map((ip) => `http://${ip}:${port}`).join('\n                        ') : '(no network found)'}
  Over the internet:    forward TCP port ${port} on your router to this PC,
                        then share your public IP. See README.md.

  Leave this window open while you play. Ctrl+C stops the server.
  ${NR.OWNER_HASH ? 'The owner of the game (whoever has its owner key) is admin here.' : 'No owner key yet: run  node admin-setup.js  to make yours.'}
  Settings: ${fromEnv.length ? `.env (${fromEnv.length} set)` : 'no .env file (copy .env.example to .env)'}, then formbar.json.
  Formbar: ${fb.server}. Players log in at ${fb.clientUrl}, API ${fb.apiUrl}.
           ${fb.payTo ? `Digipogs go to Formbar ${fb.payTo.type} ${fb.payTo.id}.` : 'Paying is off until POOL_ID (or OWNER_ID) is set in .env.'}${fb.freePlayers.length ? ` Free to play: ${fb.freePlayers.join(', ')}.` : ''}
  Entry: ${entryText(accounts.price())}${accounts.changed ? ` (set in the admin panel; .env and formbar.json say ${entryText(accounts.base)})` : ''}.${accounts.cfg.entryFee && !fb.payTo ? ' Until POOL_ID is set, only this PC can play.' : ''} This PC always plays free.
`);
  }).catch((e) => {
    console.error(e.code === 'EADDRINUSE' ? `\n  Port ${port} is already in use. Is the host already running?\n  Otherwise pick another port: node server.js ${port + 1}\n` : e);
    process.exit(1);
  });
}

module.exports = { startServer };
