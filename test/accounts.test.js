/*
 * Formbar logins, coins, buying coins with digipogs, and coming back to a lobby.
 * Formbar itself is played by a small fake server here, answering the way
 * Formbar 3's API does (see formbar.js).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const NR = require('../load-shared.js');
const { startServer } = require('../server.js');
const formbar = require('../formbar.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const OWNER = 7;

// ------------------------------------------------------------- fake Formbar

/** A login token like Formbar's: who it is, and when it runs out, inside. */
const token = (who, hours = 1) => `h.${Buffer.from(JSON.stringify({ who, exp: Math.floor(Date.now() / 1000) + hours * 3600 })).toString('base64url')}.sig`;

async function fakeFormbar() {
  const users = { ann: { id: 11, displayName: 'Ann', pin: '1234', digipogs: 500 }, bob: { id: 12, displayName: 'Bob', pin: '5678', digipogs: 3 } };
  const exchanges = [];
  const userOf = (req) => {
    const m = /^Bearer h\.([\w-]+)\.sig$/.exec(req.headers.authorization || '');
    if (!m) return null;
    try { const p = JSON.parse(Buffer.from(m[1], 'base64url').toString()); return p.exp * 1000 > Date.now() ? users[p.who] : null; } catch (e) { return null; }
  };
  const fb = { users, exchanges, calls: [] };
  const server = http.createServer((req, res) => {
    const out = (status, o) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const url = new URL(req.url, 'http://x');
    fb.calls.push(`${req.method} ${url.pathname}`);
    const u = userOf(req);
    if (url.pathname === '/api/v1/user/me') {
      if (!u) return out(401, { success: false, error: { message: 'Invalid token' } });
      // Ann's answer is wrapped the Formbar 3 way, Bob's is not: both happen.
      const me = { id: String(u.id), email: `${u.displayName}@example.com`, displayName: u.displayName, digipogs: u.digipogs, verified: 1 };
      return out(200, u === users.ann ? { success: true, data: me } : me);
    }
    if (url.pathname === '/api/v1/exchanges' && req.method === 'POST') {
      let body = '';
      req.on('data', (b) => { body += b; });
      req.on('end', () => {
        if (!u) return out(401, { success: false, error: { message: 'Invalid token' } });
        const d = JSON.parse(body), n = Number(d.from.offer['0']);
        if (d.from.id !== u.id || d.from.type !== 'user') return out(403, { success: false, error: { message: 'Not your account' } });
        if (!/^\d{4,6}$/.test(d.from.pin)) return out(400, { success: false, error: { message: 'PIN required' } });
        if (d.from.pin !== u.pin) return out(401, { success: false, error: { message: 'Invalid PIN' } });
        if (d.to.id !== OWNER) return out(404, { success: false, error: { message: 'User not found' } });
        if (u.digipogs < n) return out(403, { success: false, error: { message: 'Insufficient digipogs' } });
        u.digipogs -= n;
        const x = { id: exchanges.length + 1, status: 'completed', from: { id: u.id, type: 'user', offer: { 0: n } }, to: { id: OWNER, type: 'user', request: {} }, reason: d.reason };
        exchanges.push(x);
        out(200, { success: true, data: { exchangeId: x.id } });
      });
      return;
    }
    const m = /^\/api\/v1\/exchanges\/(\d+)$/.exec(url.pathname);
    if (m && req.method === 'GET') {
      const x = exchanges[Number(m[1]) - 1];
      if (!u || !x) return out(404, { success: false });
      return out(200, { success: true, data: x });
    }
    out(404, { success: false });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  fb.url = `http://127.0.0.1:${server.address().port}`;
  fb.close = () => server.close();
  return fb;
}

async function setup(o = {}) {
  const fb = await fakeFormbar();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nr-accounts-'));
  const srv = await startServer(0, {
    accounts: path.join(dir, 'accounts.json'), holdMs: o.holdMs,
    formbar: { clientUrl: fb.url, apiUrl: fb.url, ownerId: o.ownerId === undefined ? OWNER : o.ownerId, coinsPerDigipog: 10, packs: [5, 10, 50], entryFee: o.entryFee || 0, entryHours: o.entryHours || 0, freePlayers: o.freePlayers || [] }
  });
  const base = `http://127.0.0.1:${srv.port}`;
  return { fb, srv, base, dir, url: `ws://127.0.0.1:${srv.port}/play`, close: () => { srv.close(); fb.close(); } };
}

/** Log in through /login the way a browser does; the cookie that comes back. */
async function logIn(base, who) {
  const r = await fetch(`${base}/login?token=${token(who)}`, { redirect: 'manual' });
  assert.equal(r.status, 302);
  return r.headers.get('set-cookie').split(';')[0];
}

const me = (base, cookie) => fetch(`${base}/api/me`, { headers: cookie ? { cookie } : {} }).then((r) => r.json());
const buy = (base, cookie, body) => fetch(`${base}/api/buy-coins`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

function client(url, hello, cookie) {
  const ws = new WebSocket(url, cookie ? { headers: { cookie } } : {}), msgs = [];
  const c = {
    ws, msgs, closed: false,
    send: (o) => ws.readyState === 1 && ws.send(JSON.stringify(o)),
    last: (t) => [...msgs].reverse().find((m) => m.t === t),
    all: (t) => msgs.filter((m) => m.t === t),
    async until(t, ms = 3000, after = 0) { for (let w = 0; w < ms; w += 20) { const m = msgs.slice(after).reverse().find((x) => x.t === t); if (m) return m; await wait(20); } throw new Error(`no ${t} message`); }
  };
  ws.on('open', () => c.send(Object.assign({ t: 'hello', v: NR.PROTOCOL }, hello)));
  ws.on('message', (raw) => { const d = JSON.parse(raw); if (d.t !== 's') msgs.push(d); });
  ws.on('close', () => { c.closed = true; });
  return c;
}

// ------------------------------------------------------------------- config

test('formbar.json is checked, and anything wrong falls back to the defaults', () => {
  const c = formbar.cleanConfig({ apiUrl: 'https://formbar.example/', ownerId: '42', coinsPerDigipog: -3, packs: [50, 'x', 10, 10, 0] });
  assert.equal(c.apiUrl, 'https://formbar.example');
  assert.equal(c.clientUrl, formbar.DEFAULTS.clientUrl);
  assert.equal(c.ownerId, 42);
  assert.equal(c.coinsPerDigipog, formbar.DEFAULTS.coinsPerDigipog);
  assert.deepEqual(c.packs, [10, 50]);
  assert.equal(formbar.cleanConfig({ ownerId: null }).ownerId, null);
  assert.equal(formbar.cleanConfig({ apiUrl: 'javascript:alert(1)' }).apiUrl, formbar.DEFAULTS.apiUrl);
  assert.equal(c.entryFee, 10, 'playing costs 10 digipogs unless set');
  assert.equal(c.entryHours, 0, 'paid once, for good, unless set');
  assert.equal(formbar.cleanConfig({ entryFee: 0 }).entryFee, 0, '0 makes it free');
  assert.equal(formbar.cleanConfig({ entryFee: -5, entryHours: 'x' }).entryFee, 10);
  assert.deepEqual(formbar.cleanConfig({ freePlayers: [142, '100', 'x', -1, 142] }).freePlayers, [142, 100], 'free players: ids only, once each');
  assert.deepEqual(formbar.cleanConfig({}).freePlayers, []);
});

test('.env: read line by line; the real environment wins; it picks the Formbar server', () => {
  const { parseEnv, loadEnv } = require('../env.js');
  assert.deepEqual(parseEnv('# hi\nPORT=4000\n\nexport A = "x # y"\nB=\'z\'  \nC=1 # note\nnot a line\r\nD=\n'),
    { PORT: '4000', A: 'x # y', B: 'z', C: '1', D: '' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nr-env-')), file = path.join(dir, '.env');
  fs.writeFileSync(file, 'PORT=4000\nOWNER_ID=142\n');
  const env = { PORT: '5000' };
  assert.deepEqual(loadEnv(file, env), ['OWNER_ID']);
  assert.deepEqual(env, { PORT: '5000', OWNER_ID: '142' }, 'PORT was already set: kept');
  assert.deepEqual(loadEnv(path.join(dir, 'none'), {}), [], 'no .env: nothing, no error');

  const json = path.join(dir, 'formbar.json');
  fs.writeFileSync(json, JSON.stringify({ server: 'formbeta', ownerId: 7, entryFee: 5, freePlayers: [1] }));
  const beta = formbar.loadConfig(json, {});
  assert.deepEqual([beta.server, beta.clientUrl, beta.apiUrl, beta.ownerId], ['formbeta', 'https://formbeta.yorktechapps.com', 'https://formbarapi.yorktechapps.com', 7]);
  const prod = formbar.loadConfig(json, { FORMBAR_SERVER: 'Formbar', OWNER_ID: '142', ENTRY_FEE: '10', FREE_PLAYERS: '142, 100,130', COIN_PACKS: '5 20' });
  assert.deepEqual([prod.server, prod.clientUrl, prod.apiUrl], ['formbar', 'https://formbar.yorktechapps.com', 'https://formbar.yorktechapps.com']);
  assert.deepEqual([prod.ownerId, prod.entryFee, prod.freePlayers, prod.packs], [142, 10, [142, 100, 130], [5, 20]], '.env wins over formbar.json');
  assert.equal(formbar.loadConfig(json, { FORMBAR_SERVER: 'formbar', FORMBAR_API_URL: 'https://api.example/' }).apiUrl, 'https://api.example');
  fs.writeFileSync(json, JSON.stringify({ clientUrl: 'https://old.example', apiUrl: 'https://oldapi.example' }));
  assert.equal(formbar.loadConfig(json, { FORMBAR_SERVER: 'formbeta' }).clientUrl, 'https://formbeta.yorktechapps.com', 'picking a server in .env replaces addresses from formbar.json');
  assert.equal(formbar.loadConfig(json, { ENTRY_FEE: '' }).entryFee, 10, 'an empty setting is left out');
});

// ------------------------------------------------------------- pay to play

test('pay to play: the game, its scripts and online play only after paying 10 digipogs', { timeout: 20000 }, async () => {
  const t = await setup({ entryFee: 10, freePlayers: [12] });
  // Through a tunnel, so the server sees someone else, not its own PC.
  const away = (cookie) => ({ 'x-forwarded-for': '10.0.0.5', ...(cookie ? { cookie } : {}) });
  const get = (p, cookie) => fetch(t.base + p, { headers: away(cookie), redirect: 'manual' });
  const pay = (cookie, pin) => fetch(`${t.base}/api/pay-entry`, { method: 'POST', headers: { ...away(cookie), 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) }).then((r) => r.json());
  const page = async (p, cookie) => (await get(p, cookie)).text();
  try {
    // Not logged in: the pay page in place of the game, and no game scripts.
    assert.match(await page('/'), /pay to play/);
    assert.match(await page('/index.html'), /pay to play/);
    assert.equal((await get('/shared/sim.js')).status, 402);
    assert.equal((await get('/client/main.js')).status, 402);
    assert.equal((await get('/style.css')).status, 200, 'the pay page still has its looks');
    assert.equal((await get('/pay.js')).status, 200);
    const d0 = await fetch(`${t.base}/api/me`, { headers: away() }).then((r) => r.json());
    assert.deepEqual([d0.entry.fee, d0.entry.paid, d0.entry.ready], [10, false, true]);

    // The server's own PC plays free.
    assert.doesNotMatch(await fetch(`${t.base}/`).then((r) => r.text()), /pay to play/);
    assert.equal((await fetch(`${t.base}/shared/sim.js`)).status, 200);

    // Logged in but not paid: back to the pay page, still no game, and no online play.
    const r = await fetch(`${t.base}/login?token=${token('ann')}`, { redirect: 'manual', headers: away() });
    assert.equal(r.headers.get('location'), '/', 'not paid yet: to the pay page, not the shop');
    const ann = r.headers.get('set-cookie').split(';')[0];
    assert.match(await page('/', ann), /pay to play/);
    assert.equal((await get('/shared/sim.js', ann)).status, 402);
    const ws = new WebSocket(t.url, { headers: away(ann) }), said = [];
    ws.on('message', (raw) => said.push(JSON.parse(raw)));
    await new Promise((res) => ws.on('close', res));
    assert.equal(said[0].t, 'error');
    assert.match(said[0].msg, /costs 10 digipogs/);

    // A wrong PIN takes nothing; the right one takes 10 and lets them in.
    assert.equal((await pay(ann, '9999')).ok, false);
    assert.equal(t.fb.users.ann.digipogs, 500);
    const ok = await pay(ann, '1234');
    assert.equal(ok.ok, true, ok.msg);
    assert.equal(ok.entry.paid, true);
    assert.equal(t.fb.users.ann.digipogs, 490);
    assert.equal(t.fb.exchanges.at(-1).reason, 'Noodle Riot: entry');
    assert.doesNotMatch(await page('/', ann), /pay to play/);
    assert.equal((await get('/shared/sim.js', ann)).status, 200);
    const c = client(t.url, { name: 'Ann' }, ann);
    await c.until('welcome');
    c.ws.close();

    // Paying again is not charged twice.
    assert.match((await pay(ann, '1234')).msg, /already paid/);
    assert.equal(t.fb.users.ann.digipogs, 490);

    // Bob (Formbar user 12) is on the free list: in without paying a thing.
    const bob = await logIn(t.base, 'bob');
    assert.doesNotMatch(await page('/', bob), /pay to play/);
    assert.equal((await get('/shared/sim.js', bob)).status, 200);
    const free = client(t.url, { name: 'Bob' }, bob);
    await free.until('welcome');
    free.ws.close();
    assert.equal((await pay(bob, '5678')).ok, true);
    assert.equal(t.fb.users.bob.digipogs, 3, 'never charged');

    // It is remembered after a restart.
    t.srv.accounts.flush();
    const again = new (require('../accounts.js').Accounts)({ file: path.join(t.dir, 'accounts.json'), config: { ownerId: OWNER, entryFee: 10 } });
    assert.equal(again.paidUntil(11), Infinity);
    assert.equal(again.paidUntil(12), 0, 'Bob was free only while on the list, and never paid');
  } finally { t.close(); }
});

test('pay to play: a time-limited entry runs out, and no owner set means nobody else can pay', async () => {
  const { Accounts } = require('../accounts.js');
  const a = new Accounts({ config: { ownerId: OWNER, entryFee: 10, entryHours: 2 } });
  a.user(5).entries.push({ at: Date.now() - 3 * 36e5, digipogs: 10, exchange: '1' });
  assert.ok(a.paidUntil(5) < Date.now(), 'paid 3 hours ago, for 2 hours: run out');
  a.user(5).entries.push({ at: Date.now(), digipogs: 10, exchange: '2' });
  assert.ok(a.paidUntil(5) > Date.now());
  const none = new Accounts({ config: { ownerId: null, entryFee: 10 } });
  assert.equal(none.entry(null).ready, false);
  assert.match(none.entry(null).why, /ownerId|Formbar user id/);
  assert.equal(new Accounts({ config: { entryFee: 0 } }).mayPlay({ headers: {} }), true, 'free: everyone plays');
});

test('coins for a match: only against other people, and capped', () => {
  const result = { winner: 1, rules: { mode: 'rounds' }, stats: { 1: { wins: 3, kos: 4 }, 2: { wins: 0, kos: 1 } } };
  const E = NR.EARN;
  assert.equal(NR.coinsFor(result, 1, 2), E.match + 4 * E.ko + 3 * E.round + E.win);
  assert.equal(NR.coinsFor(result, 2, 2), E.match + E.ko);
  assert.equal(NR.coinsFor(result, 1, 1), 0, 'alone with bots: nothing');
  result.stats[1].kos = 100;
  assert.equal(NR.coinsFor(result, 1, 2), E.most);
});

// -------------------------------------------------------------------- login

test('logging in with Formbar: off to Formbar, back with a token, then a cookie', { timeout: 15000 }, async () => {
  const t = await setup();
  try {
    const r = await fetch(`${t.base}/login`, { redirect: 'manual' });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), `${t.fb.url}/oauth?redirectURL=${encodeURIComponent(t.base + '/login')}`);

    const bad = await fetch(`${t.base}/login?token=nonsense`, { redirect: 'manual' });
    assert.equal(bad.status, 401, 'a bad token: an error page, not back to Formbar again');
    assert.equal(bad.headers.get('location'), null);
    assert.equal(bad.headers.get('set-cookie'), null);

    const good = await fetch(`${t.base}/login?token=${token('ann')}`, { redirect: 'manual' });
    assert.equal(good.headers.get('location'), '/#shop');
    const set = good.headers.get('set-cookie');
    assert.match(set, /^nr_login=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax/);
    const cookie = set.split(';')[0];

    const d = await me(t.base, cookie);
    assert.deepEqual(d.account, { id: 11, name: 'Ann', coins: 0, earned: 0, items: [] });
    assert.equal(d.offer.ready, true);
    assert.deepEqual(d.offer.packs, [{ digipogs: 5, coins: 50 }, { digipogs: 10, coins: 100 }, { digipogs: 50, coins: 500 }]);
    assert.deepEqual(d.shop, [], 'the shop is empty for now');
    assert.equal((await me(t.base)).account, null, 'no cookie: not logged in');
    assert.equal((await me(t.base, 'nr_login=' + 'a'.repeat(64))).account, null, 'a made-up cookie: not logged in');
    assert.equal((await me(t.base, await logIn(t.base, 'bob'))).account.name, 'Bob', 'Formbar’s unwrapped answer works too');

    // The cookie itself is not kept on the server, only a hash of it.
    t.srv.accounts.flush();
    const saved = fs.readFileSync(path.join(t.dir, 'accounts.json'), 'utf8');
    assert.ok(!saved.includes(cookie.split('=')[1]));
    assert.ok(!saved.includes('h.'), 'Formbar’s token is not saved');

    const out = await fetch(`${t.base}/logout`, { redirect: 'manual', headers: { cookie } });
    assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
    assert.equal((await me(t.base, cookie)).account, null, 'logged out');
  } finally { t.close(); }
});

// ------------------------------------------------------------- buying coins

test('buying coins with digipogs', { timeout: 15000 }, async () => {
  const t = await setup();
  try {
    assert.equal((await buy(t.base, '', { digipogs: 10, pin: '1234' })).login, true, 'logged out: asked to log in');
    const ann = await logIn(t.base, 'ann');
    assert.match((await buy(t.base, ann, { digipogs: 7, pin: '1234' })).msg, /not one of the amounts/);
    assert.match((await buy(t.base, ann, { digipogs: 10, pin: '12' })).msg, /4 to 6 digits/);
    assert.match((await buy(t.base, ann, { digipogs: 10, pin: '9999' })).msg, /PIN is not right/);
    assert.equal(t.fb.users.ann.digipogs, 500, 'nothing taken');

    const ok = await buy(t.base, ann, { digipogs: 10, pin: '1234' });
    assert.equal(ok.ok, true, ok.msg);
    assert.equal(ok.account.coins, 100);
    assert.equal(t.fb.users.ann.digipogs, 490);
    assert.deepEqual(t.fb.exchanges[0].from.offer, { 0: 10 });
    assert.equal(t.fb.exchanges[0].to.id, OWNER, 'paid to the owner');
    assert.ok(t.fb.calls.includes('GET /api/v1/exchanges/1'), 'and checked with Formbar afterwards');
    assert.equal((await me(t.base, ann)).account.coins, 100);

    const bob = await logIn(t.base, 'bob');
    assert.match((await buy(t.base, bob, { digipogs: 5, pin: '5678' })).msg, /enough digipogs/);
    assert.equal((await me(t.base, bob)).account.coins, 0);

    // Five wrong PINs, then no more tries for a while, even with the right one.
    for (let i = 0; i < 4; i++) await buy(t.base, ann, { digipogs: 5, pin: '0000' });
    assert.match((await buy(t.base, ann, { digipogs: 5, pin: '1234' })).msg, /Too many wrong PINs/);
    assert.equal(t.fb.users.ann.digipogs, 490);

    // Only this game's own page may ask.
    const r = await fetch(`${t.base}/api/buy-coins`, { method: 'POST', headers: { cookie: bob, Origin: 'http://evil.example', 'Content-Type': 'application/json' }, body: '{"digipogs":5,"pin":"5678"}' });
    assert.equal(r.status, 403);

    // Coins are kept when the server restarts.
    t.srv.accounts.flush();
    const saved = JSON.parse(fs.readFileSync(path.join(t.dir, 'accounts.json'), 'utf8'));
    assert.equal(saved.users[11].coins, 100);
    assert.equal(saved.users[11].bought[0].exchange, '1');
    assert.ok(!JSON.stringify(saved).includes('1234'), 'PINs are never saved');
  } finally { t.close(); }
});

test('no buying until the owner sets ownerId; a run-out login asks to log in again', { timeout: 15000 }, async () => {
  const t = await setup({ ownerId: null });
  try {
    const ann = await logIn(t.base, 'ann');
    const d = await me(t.base, ann);
    assert.equal(d.offer.ready, false);
    assert.match(d.offer.why, /not set up/);
    assert.match((await buy(t.base, ann, { digipogs: 10, pin: '1234' })).msg, /not set up/);
    assert.equal(t.fb.exchanges.length, 0);

    t.srv.accounts.cfg.ownerId = OWNER;
    t.srv.accounts.tokens.clear(); // as after a restart
    const again = await buy(t.base, ann, { digipogs: 10, pin: '1234' });
    assert.equal(again.login, true);
    assert.match(again.msg, /log in with Formbar again/);
  } finally { t.close(); }
});

// ------------------------------------------------------------------ earning

test('logged-in players earn coins for online matches against people', { timeout: 20000 }, async () => {
  const t = await setup();
  try {
    const ann = client(t.url, { name: 'Ann', cid: 'ann-browser' }, await logIn(t.base, 'ann'));
    assert.equal((await ann.until('welcome')).account.name, 'Ann');
    const bob = client(t.url, { name: 'Bob', cid: 'bob-browser' }, await logIn(t.base, 'bob'));
    const guest = client(t.url, { name: 'Guest', cid: 'guest-browser' });
    await bob.until('welcome'); await guest.until('welcome');
    assert.equal(guest.last('welcome').account, null);

    ann.send({ t: 'create', size: 4 });
    const id = (await ann.until('entered')).id;
    bob.send({ t: 'enter', id }); guest.send({ t: 'enter', id });
    await bob.until('entered'); await guest.until('entered');
    ann.send({ t: 'setup', rules: { mode: 'rounds', target: 1 } }); await wait(100);
    ann.send({ t: 'start' });
    await ann.until('round');
    const lobby = t.srv.hall.lobbies.get(id), annId = ann.last('welcome').id;
    for (let i = 0; i < 30 && lobby.match.sim.tick < NR.C.COUNTDOWN + 5; i++) await wait(100);
    lobby.match.sim.winRound(lobby.match.sim.fighter(annId));
    await ann.until('end', 6000);

    const E = NR.EARN, annCoins = await ann.until('coins');
    assert.equal(annCoins.gained, E.match + E.round + E.win);
    assert.equal(annCoins.why, 'match');
    assert.equal((await bob.until('coins')).gained, E.match);
    assert.equal(guest.last('coins'), undefined, 'not logged in: no coins');
    assert.equal(t.srv.accounts.users[11].coins, E.match + E.round + E.win);
    assert.equal(t.srv.accounts.users[12].earned, E.match);

    // Ann alone against a bot: nothing.
    bob.send({ t: 'exit' }); guest.send({ t: 'exit' }); await wait(100);
    lobby.release(bob.last('welcome').id); lobby.release(guest.last('welcome').id);
    ann.send({ t: 'setup', slot: 1, bot: 'easy' }); await wait(100);
    const before = ann.all('coins').length, ends = ann.all('end').length;
    ann.send({ t: 'start' });
    for (let i = 0; i < 30 && !(lobby.match && lobby.match.sim.tick > NR.C.COUNTDOWN + 5); i++) await wait(100);
    lobby.match.sim.winRound(lobby.match.sim.fighter(annId));
    for (let i = 0; i < 60 && ann.all('end').length === ends; i++) await wait(100);
    await wait(100);
    assert.equal(ann.all('coins').length, before, 'no coins against bots only');
  } finally { t.close(); }
});

// ----------------------------------------------------------------- rejoining

test('someone who drops out of a match gets their fighter back if they return in time', { timeout: 20000 }, async () => {
  const t = await setup({ holdMs: 1200 });
  try {
    const a = client(t.url, { name: 'Ann', cid: 'ann-browser' });
    const b = client(t.url, { name: 'Bob', cid: 'bob-browser' });
    await a.until('welcome'); await b.until('welcome');
    a.send({ t: 'create', size: 2 });
    const id = (await a.until('entered')).id;
    b.send({ t: 'enter', id }); await b.until('entered');
    b.send({ t: 'start' }); a.send({ t: 'start' });
    await a.until('round');
    const lobby = t.srv.hall.lobbies.get(id), bid = b.last('welcome').id;

    // Bob's connection drops. His place and fighter wait for him.
    b.ws.terminate(); await wait(200);
    assert.ok(lobby.away.has(bid));
    assert.ok(lobby.slots.some((s) => s && s.id === bid), 'still in his slot');
    assert.ok(!lobby.match.roster.find((r) => r.id === bid).bot, 'no bot yet');
    assert.ok(a.last('lobby').slots.find((s) => s && s.id === bid).away, 'shown as away');

    // Back in time: the same id, so the same fighter.
    const b2 = client(t.url, { name: 'Bob', cid: 'bob-browser', rejoin: true });
    assert.equal((await b2.until('welcome')).id, bid);
    assert.equal((await b2.until('entered')).back, true);
    assert.ok(await b2.until('round'), 'straight into the match');
    assert.ok(!lobby.away.has(bid));
    await wait(1400);
    assert.ok(!lobby.match.roster.find((r) => r.id === bid).bot, 'the old timer does nothing');

    // Gone for good: after the wait, a bot finishes his fight.
    b2.ws.terminate(); await wait(300);
    assert.ok(!lobby.match.roster.find((r) => r.id === bid).bot);
    await wait(1200);
    assert.equal(lobby.match.roster.find((r) => r.id === bid).bot, 'normal', 'a bot took over');
    assert.ok(!lobby.slots.some((s) => s && s.id === bid), 'and the slot is free');
    const b3 = client(t.url, { name: 'Bob', cid: 'bob-browser', rejoin: true });
    assert.notEqual((await b3.until('welcome')).id, bid, 'too late: a new player');
    assert.ok(await b3.until('rooms'));
  } finally { t.close(); }
});

test('leaving a lobby keeps the place a while; coming back by the list, or after a reload', { timeout: 15000 }, async () => {
  const t = await setup({ holdMs: 1500 });
  try {
    const a = client(t.url, { name: 'Ann', cid: 'ann-browser' });
    const b = client(t.url, { name: 'Bob', cid: 'bob-browser' });
    await a.until('welcome'); await b.until('welcome');
    a.send({ t: 'create', size: 3 });
    const id = (await a.until('entered')).id;
    b.send({ t: 'enter', id }); await b.until('entered');
    const lobby = t.srv.hall.lobbies.get(id), bid = b.last('welcome').id;
    const slot = lobby.slots.findIndex((s) => s && s.id === bid);

    b.send({ t: 'exit' }); await b.until('left');
    assert.ok(lobby.away.has(bid));
    b.send({ t: 'enter', id });
    assert.equal((await b.until('entered', 3000, b.msgs.length - 1)).back, true);
    assert.equal(lobby.slots.findIndex((s) => s && s.id === bid), slot, 'the same slot');

    // Closed the page and opened it again: the server says which lobby kept a place.
    b.ws.close(); await wait(150);
    const b2 = client(t.url, { name: 'Bob', cid: 'bob-browser' });
    const w = await b2.until('welcome');
    assert.equal(w.id, bid); assert.equal(w.held, id);
    await b2.until('rooms');
    b2.send({ t: 'enter', id });
    assert.equal((await b2.until('entered')).back, true);

    // Going to another lobby gives the place up.
    b2.send({ t: 'exit' }); await b2.until('left');
    b2.send({ t: 'create', size: 2 }); await wait(200);
    assert.ok(!lobby.away.has(bid));
    assert.ok(!lobby.slots.some((s) => s && s.id === bid));

    // Removed by the host: no place kept.
    const c = client(t.url, { name: 'Cat', cid: 'cat-browser' });
    await c.until('welcome');
    c.send({ t: 'enter', id }); await c.until('entered');
    a.send({ t: 'kick', id: c.last('welcome').id }); await c.until('left');
    assert.ok(!lobby.away.has(c.last('welcome').id));

    // Everyone gone: the lobby waits for whoever may come back, then closes.
    a.ws.terminate(); await wait(150);
    assert.ok(t.srv.hall.lobbies.has(id), 'kept while its host may come back');
    await wait(1600);
    assert.ok(!t.srv.hall.lobbies.has(id), 'then closed');
  } finally { t.close(); }
});
