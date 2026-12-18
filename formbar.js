/*
 * formbar.js: talking to Formbar, to log people in and to take payment in digipogs.
 * See https://github.com/csmith1188/Formbar.js/wiki/Upgrading-Your-App-to-Formbar-3
 *
 *   Logging in   the player's browser goes to Formbar's /oauth page, which sends it
 *                back to this server's /login?token=... The token is checked by
 *                asking Formbar whose it is (GET /api/v1/user/me).
 *   Paying       an exchange in the player's name (their login token) and with their
 *                digipog PIN: digipogs (item 0) from them to the game's pool (or its owner), asking
 *                nothing back (POST /api/v1/exchanges). Formbar answers 200 once it
 *                is done; the exchange is then read back to make sure.
 *
 * The settings are in .env next to server.js (see .env.example), which wins, and in
 * formbar.json. FORMBAR_SERVER picks which Formbar logs people in and takes payment:
 *   formbeta   log in at formbeta.yorktechapps.com, API at formbarapi.yorktechapps.com
 *   formbar    log in and API at formbar.yorktechapps.com (not checked: it was down
 *              when this was written; FORMBAR_API_URL sets the API if it differs)
 * A player's Formbar user id belongs to one server, so pick one and keep it.
 */
'use strict';
const fs = require('fs');

const SERVERS = {
  formbeta: { clientUrl: 'https://formbeta.yorktechapps.com', apiUrl: 'https://formbarapi.yorktechapps.com' },
  formbar: { clientUrl: 'https://formbar.yorktechapps.com', apiUrl: 'https://formbar.yorktechapps.com' }
};

const DEFAULTS = {
  server: 'formbeta',                               // which of SERVERS
  clientUrl: SERVERS.formbeta.clientUrl,            // where people log in
  apiUrl: SERVERS.formbeta.apiUrl,                  // Formbar's API
  poolId: null,                                     // the Formbar digipog pool that is paid
  ownerId: null,                                    // without a pool: the Formbar user who is paid; no buying until one is set
  coinsPerDigipog: 10,
  packs: [10, 25, 50, 100],                         // digipogs per purchase on offer
  entryFee: 10,                                     // digipogs to get in and play; 0 = free
  entryHours: 0,                                    // how long one entry lasts; 0 = for good
  entryPer: 'time',                                 // what entryFee buys: 'time' (entryHours) or one online 'match'
  freePlayers: [],                                  // Formbar user ids who play without paying
  adminPlayers: []                                  // Formbar user ids who are admin here (and play free)
};

/** formbar.json, with the .env settings (already in `env`) over it, checked, with defaults for anything missing or wrong. */
function loadConfig(file, env = process.env) {
  let c = {};
  try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') console.error(`  Could not read ${file}:`, e.message); }
  const e = fromEnv(env);
  if (e.server) { if (!e.clientUrl) delete c.clientUrl; if (!e.apiUrl) delete c.apiUrl; } // the server's own addresses
  return cleanConfig({ ...c, ...e });
}

/** The Formbar settings in environment variables (.env), named as in formbar.json. */
function fromEnv(env = process.env) {
  const out = {}, has = (k) => typeof env[k] === 'string' && env[k].trim() !== '';
  const list = (k) => env[k].split(/[\s,]+/).filter(Boolean);
  if (has('FORMBAR_SERVER')) out.server = env.FORMBAR_SERVER.trim().toLowerCase();
  if (has('FORMBAR_CLIENT_URL')) out.clientUrl = env.FORMBAR_CLIENT_URL;
  if (has('FORMBAR_API_URL')) out.apiUrl = env.FORMBAR_API_URL;
  if (has('POOL_ID')) out.poolId = env.POOL_ID;
  if (has('OWNER_ID')) out.ownerId = env.OWNER_ID;
  if (has('ENTRY_FEE')) out.entryFee = env.ENTRY_FEE;
  if (has('ENTRY_HOURS')) out.entryHours = env.ENTRY_HOURS;
  if (has('ENTRY_PER')) out.entryPer = env.ENTRY_PER;
  if (has('FREE_PLAYERS')) out.freePlayers = list('FREE_PLAYERS');
  if (has('ADMIN_PLAYERS')) out.adminPlayers = list('ADMIN_PLAYERS');
  if (has('COINS_PER_DIGIPOG')) out.coinsPerDigipog = env.COINS_PER_DIGIPOG;
  if (has('COIN_PACKS')) out.packs = list('COIN_PACKS');
  return out;
}

function cleanConfig(c = {}) {
  const url = (u, d) => (typeof u === 'string' && /^https?:\/\/\S+$/.test(u.trim()) ? u.trim().replace(/\/+$/, '') : d);
  const ids = (list) => [...new Set((Array.isArray(list) ? list : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const given = (v) => v !== undefined && v !== null && v !== '';
  const idOf = (v) => { const n = Number(v); return given(v) && Number.isInteger(n) && n > 0 ? n : null; };
  const poolId = idOf(c.poolId), ownerId = idOf(c.ownerId), rate = Number(c.coinsPerDigipog);
  const fee = c.entryFee === undefined ? DEFAULTS.entryFee : Number(c.entryFee);
  const hours = c.entryHours === undefined ? DEFAULTS.entryHours : Number(c.entryHours);
  const packs = (Array.isArray(c.packs) ? c.packs : DEFAULTS.packs).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 100000);
  const server = typeof c.server === 'string' && SERVERS[c.server.trim().toLowerCase()] ? c.server.trim().toLowerCase() : DEFAULTS.server;
  if (c.server !== undefined && server !== String(c.server).trim().toLowerCase()) console.error(`  Unknown Formbar server "${c.server}": using ${server}. Pick one of: ${Object.keys(SERVERS).join(', ')}.`);
  // Who is paid. A pool wins over a user; a mistyped pool means nobody, not somebody else.
  if (given(c.poolId) && !poolId) console.error(`  "${c.poolId}" is not a Formbar pool id: paying is off until it is put right.`);
  const payTo = given(c.poolId) ? poolId && { id: poolId, type: 'pool' } : ownerId && { id: ownerId, type: 'user' };
  return {
    server, clientUrl: url(c.clientUrl, SERVERS[server].clientUrl), apiUrl: url(c.apiUrl, SERVERS[server].apiUrl),
    poolId, ownerId, payTo,
    coinsPerDigipog: Number.isFinite(rate) && rate > 0 && rate <= 10000 ? rate : DEFAULTS.coinsPerDigipog,
    packs: [...new Set(packs)].sort((a, b) => a - b).slice(0, 8),
    entryFee: Number.isInteger(fee) && fee >= 0 && fee <= 100000 ? fee : DEFAULTS.entryFee,
    entryHours: Number.isFinite(hours) && hours >= 0 && hours <= 24 * 365 ? hours : DEFAULTS.entryHours,
    entryPer: String(c.entryPer).trim().toLowerCase() === 'match' ? 'match' : 'time',
    freePlayers: ids(c.freePlayers), adminPlayers: ids(c.adminPlayers)
  };
}

/** Something Formbar refused, or could not be asked. `msg` is fit to show the player. */
class FormbarError extends Error {
  constructor(msg, status, relogin = false) { super(msg); this.status = status; this.relogin = relogin; }
}

async function call(cfg, method, route, token, body) {
  let r;
  try {
    r = await fetch(cfg.apiUrl + route, {
      method, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }
    });
  } catch (e) { throw new FormbarError('Could not reach Formbar. Try again in a minute.', 0); }
  let data = null;
  try { data = await r.json(); } catch (e) { /* not JSON */ }
  return { status: r.status, data };
}

// Formbar 3 wraps answers as { success, data }; some answers are not wrapped.
const unwrap = (d) => (d && typeof d === 'object' && 'success' in d && d.data && typeof d.data === 'object' ? d.data : d);
const said = (d) => {
  const e = d && (d.error || d.message || (d.data && (d.data.error || d.data.message)));
  return typeof e === 'string' ? e : e && typeof e.message === 'string' ? e.message : '';
};

/** When a login token runs out (ms since 1970), read from inside it; null if it does not say. */
function tokenExpiry(token) {
  try {
    const p = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
    return Number.isFinite(p.exp) ? p.exp * 1000 : null;
  } catch (e) { return null; }
}

/** Whose login token this is: { id, name }. Throws a FormbarError if Formbar does not know it. */
async function whoIs(cfg, token) {
  const { status, data } = await call(cfg, 'GET', '/api/v1/user/me', token);
  const d = unwrap(data), id = Number(d && d.id);
  if (status !== 200 || !Number.isInteger(id) || id <= 0) throw new FormbarError('Formbar did not accept that login.', status);
  return { id, name: String(d.displayName || d.username || d.name || `Formbar user ${id}`).slice(0, 40) };
}

/**
 * Pay the game's pool or owner (cfg.payTo) `digipogs` from the player `fromId`. Resolves to { exchangeId } once
 * Formbar has done it; throws a FormbarError with a message for the player if not.
 */
async function pay(cfg, token, fromId, digipogs, pin, reason) {
  const { status, data } = await call(cfg, 'POST', '/api/v1/exchanges', token, {
    from: { id: fromId, type: 'user', offer: { 0: digipogs }, pin: String(pin) },
    to: { id: cfg.payTo.id, type: cfg.payTo.type, request: {} },
    reason
  });
  const text = said(data);
  if (status === 401) {
    // Both a wrong PIN and a login that has run out are 401; Formbar's message tells them apart.
    if (/pin/i.test(text) || !text) throw new FormbarError('That PIN is not right.', 401);
    throw new FormbarError('Your Formbar login has run out. Log in again, then buy.', 401, true);
  }
  if (status === 403) throw new FormbarError('You do not have enough digipogs for that.', 403);
  if (status === 404) throw new FormbarError('Formbar does not know the account the digipogs go to. The game’s owner needs to check POOL_ID (or OWNER_ID) in its settings.', 404);
  if (status === 400) throw new FormbarError(`Formbar did not accept the payment${text ? `: ${text}` : '.'}`, 400);
  const exchangeId = unwrap(data) && unwrap(data).exchangeId;
  if (status === 201) { // left waiting for the owner to accept: not what was asked for, so call it off
    if (exchangeId !== undefined) await call(cfg, 'POST', `/api/v1/exchanges/${encodeURIComponent(exchangeId)}/cancel`, token, { pin: String(pin) }).catch(() => {});
    throw new FormbarError('Formbar did not complete the payment, so it was called off. Nothing was taken.', 201);
  }
  if (status !== 200 || exchangeId === undefined || exchangeId === null) throw new FormbarError(`Formbar could not complete the payment (error ${status}). Try again later.`, status);

  // Read it back. If Formbar cannot be asked, its 200 already said the payment went through.
  const check = await call(cfg, 'GET', `/api/v1/exchanges/${encodeURIComponent(exchangeId)}`, token).catch(() => null);
  const x = check && check.status === 200 ? unwrap(check.data) : null;
  if (x && (x.status !== 'completed' || Number(x.from && x.from.id) !== fromId || Number(x.to && x.to.id) !== cfg.payTo.id || (x.to.type || 'user') !== cfg.payTo.type || Number(x.from.offer && x.from.offer['0']) !== digipogs)) {
    throw new FormbarError(`Formbar says that payment ${x.status === 'completed' ? 'does not match what was asked for' : `is ${x.status}`}. No coins were added.`, 200);
  }
  return { exchangeId: String(exchangeId) };
}

module.exports = { DEFAULTS, SERVERS, loadConfig, fromEnv, cleanConfig, FormbarError, whoIs, pay, tokenExpiry };
