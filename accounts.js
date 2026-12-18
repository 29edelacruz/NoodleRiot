/*
 * accounts.js: Formbar logins, coins and the shop, on the server.
 *
 * Playing on a server costs entryFee digipogs (formbar.json; 0 makes it free), paid
 * once, or again every entryHours. The Formbar users in freePlayers play free once
 * logged in, and so does the server's own PC (server.js
 * decides who is let in, with mayPlay). Logged-in players keep coins, earned
 * in online matches (see NR.coinsFor in public/shared/shop.js) or bought with
 * digipogs, and whatever they buy in the shop.
 *
 *   GET  /login           off to Formbar to log in; Formbar sends the browser back here
 *   GET  /logout
 *   GET  /api/me          who this browser is logged in as, their coins, what is on offer
 *   POST /api/pay-entry   { pin }: pay the entry fee (formbar.json's entryFee) to play
 *   POST /api/buy-coins   { digipogs, pin }: pay digipogs to the owner, get coins
 *   POST /api/shop/buy    { item }: spend coins
 *
 * A login is a random id in a cookie (HttpOnly, so the page's scripts never see it);
 * the server keeps only a hash of it. Formbar's own login token is kept in memory only,
 * for paying: after the server restarts, buying asks people to log in again.
 * Coins and logins are kept in accounts.json next to server.js, which is not in git.
 */
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const NR = require('./load-shared.js');
const formbar = require('./formbar.js');

const COOKIE = 'nr_login';
const LOGIN_DAYS = 30;
const PIN_TRIES = 5, PIN_LOCK_MIN = 15; // wrong PINs allowed, then a wait
const BODY_MAX = 2048;

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const isLocal = (addr) => /^(::1|127\.|::ffff:127\.)/.test(addr || '');

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

class Accounts {
  /** @param {object} o  { file: where to keep accounts (none: memory only), config: formbar.json's settings } */
  constructor(o = {}) {
    this.file = o.file || null;
    this.cfg = formbar.cleanConfig(o.config);
    this.users = {};          // Formbar id -> { id, name, coins, earned, items, bought: [{ at, digipogs, coins, exchange }], entries: [{ at, digipogs, exchange }] }
    this.logins = {};         // hash of the cookie -> { id, until }
    this.tokens = new Map();  // hash of the cookie -> { token, until }: Formbar's login token, for paying
    this.busy = new Set();    // ids with a payment on its way
    this.fails = {};          // id -> times of wrong PINs
    this.listeners = [];
    if (!this.file) return;
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (d.users && typeof d.users === 'object') this.users = d.users;
      if (d.logins && typeof d.logins === 'object') this.logins = d.logins;
    } catch (e) { if (e.code !== 'ENOENT') console.error(`  Could not read ${this.file}:`, e.message); }
  }

  // ---- keeping it

  save() {
    if (!this.file || this.saving) return;
    this.saving = setTimeout(() => this.flush(), 300);
    this.saving.unref();
  }

  flush() {
    clearTimeout(this.saving); this.saving = null;
    if (!this.file) return;
    const now = Date.now();
    for (const k in this.logins) if (this.logins[k].until < now) delete this.logins[k];
    try {
      fs.writeFileSync(this.file + '.tmp', JSON.stringify({ users: this.users, logins: this.logins }, null, 1));
      fs.renameSync(this.file + '.tmp', this.file); // never a half-written file
    } catch (e) { console.error(`  Could not save ${this.file}:`, e.message); }
  }

  // ---- players

  user(id) {
    if (!this.users[id]) this.users[id] = { id, name: '', coins: 0, earned: 0, items: [], bought: [] };
    if (!Array.isArray(this.users[id].entries)) this.users[id].entries = [];
    return this.users[id];
  }

  /** Someone to be told when a player's coins change: fn(id, coins, gained, why). */
  onChange(fn) { this.listeners.push(fn); }

  addCoins(id, n, why) {
    const u = this.user(id);
    n = Math.floor(n);
    u.coins = Math.max(0, u.coins + n);
    if (why === 'match') u.earned += n;
    this.save();
    for (const fn of this.listeners) fn(id, u.coins, n, why);
    return u.coins;
  }

  /** What the player's own page is told about them. */
  view(id) {
    const u = this.users[id];
    return u ? { id: u.id, name: u.name, coins: u.coins, earned: u.earned, items: u.items.slice() } : null;
  }

  // ---- the entry fee

  /** Until when (ms) player `id` may play: Infinity for good, 0 if they have not paid. */
  paidUntil(id) {
    if (!this.cfg.entryFee || this.cfg.freePlayers.includes(Number(id))) return Infinity; // free for everyone, or for them
    const u = this.users[id], list = u && Array.isArray(u.entries) ? u.entries : [];
    if (!list.length) return 0;
    if (!this.cfg.entryHours) return Infinity;
    return Math.max(...list.map((e) => e.at)) + this.cfg.entryHours * 36e5;
  }

  /** Whether this request may play: from a paid-up login (or the fee is 0). */
  mayPlay(req) {
    if (!this.cfg.entryFee) return true;
    const l = this.loginOf(req);
    return !!l && this.paidUntil(l.id) > Date.now();
  }

  /** What the entry fee is here, and where this player stands. */
  entry(id) {
    const c = this.cfg, until = id == null ? 0 : this.paidUntil(id);
    return {
      fee: c.entryFee, hours: c.entryHours, ready: !c.entryFee || !!c.ownerId,
      paid: until > Date.now(), until: Number.isFinite(until) && until > Date.now() ? until : null,
      why: !c.entryFee || c.ownerId ? null : 'Paying to play is not set up on this server yet: its owner puts their Formbar user id in formbar.json.'
    };
  }

  /** What can be bought with digipogs here. */
  offer() {
    const c = this.cfg;
    return {
      ready: !!c.ownerId, rate: c.coinsPerDigipog,
      packs: c.packs.map((d) => ({ digipogs: d, coins: Math.floor(d * c.coinsPerDigipog) })),
      why: c.ownerId ? null : 'Buying coins is not set up on this server yet: its owner puts their Formbar user id in formbar.json.'
    };
  }

  // ---- logins

  /** The login a request carries: { key, id } or null. */
  loginOf(req) {
    const sid = cookies(req)[COOKIE];
    if (!sid || !/^[0-9a-f]{64}$/.test(sid)) return null;
    const key = hash(sid), l = this.logins[key];
    if (!l || l.until < Date.now() || !this.users[l.id]) return null;
    return { key, id: l.id };
  }

  /** For the game connection: the Formbar account of whoever opened it, or null. */
  accountOf(req) {
    const l = this.loginOf(req);
    return l ? { id: l.id, name: this.users[l.id].name } : null;
  }

  // ---- the web side

  /** Handle /login, /logout and /api/me etc. Returns false for anything else. */
  route(req, res) {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (p === '/login' && req.method === 'GET') { this.login(req, res, url.searchParams.get('token')); return true; }
    if (p === '/logout' && req.method === 'GET') { this.logout(req, res); return true; }
    if (p === '/api/me' && req.method === 'GET') {
      const l = this.loginOf(req);
      json(res, 200, { account: l && this.view(l.id), offer: this.offer(), entry: this.entry(l ? l.id : null), shop: NR.SHOP });
      return true;
    }
    const posts = { '/api/buy-coins': 'buyCoins', '/api/shop/buy': 'buyItem', '/api/pay-entry': 'payEntry' };
    if (posts[p] && req.method === 'POST') {
      // Only this game's own page may ask: a browser always says where a POST comes from.
      const from = req.headers.origin;
      let same = false;
      try { same = !from || new URL(from).host === req.headers.host; } catch (e) { /* bad Origin */ }
      if (!same || !/^application\/json\b/.test(req.headers['content-type'] || '')) { json(res, 403, { ok: false, msg: 'Not allowed.' }); return true; }
      readBody(req).then((body) => this[posts[p]](req, body))
        .then((out) => json(res, 200, out), () => json(res, 400, { ok: false, msg: 'That request did not make sense.' }));
      return true;
    }
    return false;
  }

  /** This server's own address, as the browser sees it, for Formbar to send people back to. */
  self(req) {
    const host = String(req.headers.host || '');
    const tunnel = isLocal(req.socket.remoteAddress) && req.headers['x-forwarded-proto'] === 'https';
    return { secure: tunnel, base: /^[\w.\-:[\]]+$/.test(host) ? `${tunnel ? 'https' : 'http'}://${host}` : null };
  }

  async login(req, res, token) {
    const { secure, base } = this.self(req);
    if (!base) { page(res, 400, 'Your browser did not say which address it used. Open the game again from its address.'); return; }
    if (!token) { // off to Formbar, which sends the browser back here with a token
      res.writeHead(302, { Location: `${this.cfg.clientUrl}/oauth?redirectURL=${encodeURIComponent(base + '/login')}`, 'Cache-Control': 'no-store' }).end();
      return;
    }
    let who;
    try { who = await formbar.whoIs(this.cfg, token); } catch (e) {
      // Not back to Formbar: that could go round and round.
      page(res, 401, `Could not log you in with Formbar. ${e.message} Try again from the game.`);
      return;
    }
    const sid = crypto.randomBytes(32).toString('hex'), key = hash(sid);
    const until = Date.now() + LOGIN_DAYS * 864e5;
    const u = this.user(who.id);
    u.name = who.name;
    this.logins[key] = { id: who.id, until };
    this.tokens.set(key, { token, until: formbar.tokenExpiry(token) || Date.now() + 36e5 });
    this.flush();
    console.log(`  ${who.name} logged in with Formbar`);
    res.writeHead(302, {
      Location: this.mayPlay({ headers: { cookie: `${COOKIE}=${sid}` } }) ? '/#shop' : '/', 'Cache-Control': 'no-store',
      'Set-Cookie': `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${LOGIN_DAYS * 86400}${secure ? '; Secure' : ''}`
    }).end();
  }

  logout(req, res) {
    const l = this.loginOf(req);
    if (l) { delete this.logins[l.key]; this.tokens.delete(l.key); this.flush(); }
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` }).end();
  }

  /**
   * Take `digipogs` from the logged-in player with their PIN, then run `done(exchangeId)`.
   * Checks the login, the PIN's shape and lockout, and that one payment runs at a time.
   */
  async charge(req, digipogs, pinIn, reason, done) {
    const l = this.loginOf(req);
    if (!l) return { ok: false, login: true, msg: 'Log in with Formbar first.' };
    const id = l.id, pin = String(pinIn || '');
    if (!/^\d{4,6}$/.test(pin)) return { ok: false, msg: 'Your digipog PIN is 4 to 6 digits.' };
    const t = this.tokens.get(l.key);
    if (!t || t.until < Date.now() + 15000) return { ok: false, login: true, msg: 'To pay, log in with Formbar again (it only lets the game pay for a while after you log in).' };
    const recent = (this.fails[id] || []).filter((at) => Date.now() - at < PIN_LOCK_MIN * 6e4);
    this.fails[id] = recent;
    if (recent.length >= PIN_TRIES) return { ok: false, msg: `Too many wrong PINs. Try again in ${PIN_LOCK_MIN} minutes.` };
    if (this.busy.has(id)) return { ok: false, msg: 'Your last payment is still going through.' };

    this.busy.add(id);
    try {
      const { exchangeId } = await formbar.pay(this.cfg, t.token, id, digipogs, pin, reason);
      return done(this.user(id), exchangeId);
    } catch (e) {
      if (!(e instanceof formbar.FormbarError)) { console.error('  A payment failed:', e); return { ok: false, msg: 'Something went wrong. Nothing was added; check your digipogs on Formbar.' }; }
      if (e.status === 401 && !e.relogin) this.fails[id].push(Date.now());
      if (e.relogin) this.tokens.delete(l.key);
      return { ok: false, login: e.relogin || undefined, msg: e.message };
    } finally { this.busy.delete(id); }
  }

  /** Pay the entry fee to the owner, to play. */
  async payEntry(req, body) {
    const l = this.loginOf(req), fee = this.cfg.entryFee;
    if (!fee) return { ok: true, msg: 'Playing here is free.', entry: this.entry(l ? l.id : null) };
    if (!this.cfg.ownerId) return { ok: false, msg: this.entry(null).why };
    if (l && this.paidUntil(l.id) > Date.now()) return { ok: true, msg: 'You have already paid.', entry: this.entry(l.id) };
    return this.charge(req, fee, body.pin, `Noodle Riot: entry`, (u, exchangeId) => {
      if (!u.entries.some((e) => e.exchange === exchangeId)) u.entries.push({ at: Date.now(), digipogs: fee, exchange: exchangeId });
      this.flush();
      console.log(`  ${u.name} paid ${fee} digipogs to play (exchange ${exchangeId})`);
      return { ok: true, msg: `You paid ${fee} digipogs. Have fun!`, entry: this.entry(u.id), account: this.view(u.id) };
    });
  }

  /** Pay digipogs to the owner and get coins. */
  async buyCoins(req, body) {
    const offer = this.offer(), digipogs = Number(body.digipogs);
    if (!this.loginOf(req)) return { ok: false, login: true, msg: 'Log in with Formbar first.' };
    if (!offer.ready) return { ok: false, msg: offer.why };
    if (!this.cfg.packs.includes(digipogs)) return { ok: false, msg: 'That is not one of the amounts on offer.' };
    const coins = Math.floor(digipogs * this.cfg.coinsPerDigipog);
    return this.charge(req, digipogs, body.pin, `Noodle Riot: ${coins} coins`, (u, exchangeId) => {
      if (u.bought.some((b) => b.exchange === exchangeId)) return { ok: true, msg: 'Already added.', account: this.view(u.id) };
      u.bought.push({ at: Date.now(), digipogs, coins, exchange: exchangeId });
      this.addCoins(u.id, coins, 'bought');
      this.flush();
      console.log(`  ${u.name} bought ${coins} coins for ${digipogs} digipogs (exchange ${exchangeId})`);
      return { ok: true, msg: `You paid ${digipogs} digipogs and got ${coins} coins.`, account: this.view(u.id) };
    });
  }

  /** Spend coins on something from NR.SHOP. */
  buyItem(req, body) {
    const l = this.loginOf(req);
    if (!l) return { ok: false, login: true, msg: 'Log in with Formbar first.' };
    const item = NR.SHOP.find((i) => i.id === body.item), u = this.user(l.id);
    if (!item) return { ok: false, msg: 'That is not for sale.' };
    if (u.items.includes(item.id)) return { ok: false, msg: 'You already have that.' };
    if (u.coins < item.price) return { ok: false, msg: 'You do not have enough coins for that.' };
    u.items.push(item.id);
    this.addCoins(l.id, -item.price, 'spent');
    this.flush();
    return { ok: true, msg: `You bought ${item.name}.`, account: this.view(l.id) };
  }
}

function json(res, status, o) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(o));
}

/** A small page, for when logging in goes wrong. */
function page(res, status, msg) {
  const safe = msg.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!DOCTYPE html><meta charset="utf-8"><title>Noodle Riot</title><body style="font-family:sans-serif;background:#141320;color:#f6efe2;padding:40px"><h1>Noodle Riot</h1><p>${safe}</p><p><a style="color:#ffc31f" href="/">Back to the game</a></p>`);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', (b) => { size += b.length; if (size > BODY_MAX) { reject(new Error('too big')); req.destroy(); } else parts.push(b); });
    req.on('end', () => { try { const o = JSON.parse(Buffer.concat(parts).toString('utf8')); if (o && typeof o === 'object') resolve(o); else reject(new Error('not an object')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

module.exports = { Accounts, COOKIE, json };
