/*
 * owner.js: who owns this game, and the cheats only they get.
 *
 * The owner proves who they are with a secret key that only they have (made by
 * `node admin-setup.js`, kept out of git in owner-key.txt). This file holds only
 * a hash of that key, which is safe to publish: the key cannot be worked out from
 * it. Any server running this code recognises the owner, and nobody else, as admin.
 */
(function (NR) {
  'use strict';

  /** SHA-256 of 'noodle-riot-owner:' + the owner's key. Written by admin-setup.js. */
  NR.OWNER_HASH = '225774707abf45a6de2e5d8771f6328220aa7a58369dba8f5a08848e5cda8859';

  /** Cheats, as bits in one number so they fit in a network message. */
  NR.CHEAT = { GOD: 1, AMMO: 2, FAST: 4, JUMP: 8, POWER: 16, RAPID: 32, MEGA: 64 };
  NR.CHEATS = [
    { bit: 1, label: 'God mode', about: 'No damage, no knockback, and falling off puts you back on the stage.' },
    { bit: 2, label: 'Infinite ammo', about: 'Guns never run dry and melee weapons never break.' },
    { bit: 4, label: 'Super speed', about: 'Run much faster.' },
    { bit: 8, label: 'Moon jump', about: 'Jump far higher, and jump again in mid-air as often as you like.' },
    { bit: 16, label: 'One-hit KOs', about: 'Anything you hit is knocked out.' },
    { bit: 32, label: 'Rapid fire', about: 'Guns fire three times as fast.' },
    { bit: 64, label: 'Mega knockback', about: 'Your hits send people flying more than twice as far.' }
  ];
  NR.cleanCheats = (n) => (Number(n) & 127) >>> 0;

  // ---- SHA-256, written out so it also works on plain-http pages, where
  // browsers hide their own crypto, and gives the same answer in Node.

  const primes = [];
  for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
  const frac = (x) => Math.floor((x - Math.floor(x)) * 4294967296) | 0;
  const K = primes.map((p) => frac(Math.cbrt(p)));
  const H0 = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)));
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));

  NR.sha256 = (text) => {
    const bytes = new TextEncoder().encode(String(text));
    const len = bytes.length, size = ((len + 9 + 63) >> 6) << 6;
    const m = new Uint8Array(size); m.set(bytes); m[len] = 0x80;
    const dv = new DataView(m.buffer);
    dv.setUint32(size - 8, Math.floor(len / 0x20000000)); dv.setUint32(size - 4, (len * 8) >>> 0);
    const h = H0.slice(), w = new Int32Array(64);
    for (let o = 0; o < size; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], b = w[i - 2];
        w[i] = (w[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) | 0;
      }
      let [a, b, c, d, e, f, g, k] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (k + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, k].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
    }
    return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
  };

  NR.ownerHash = (key) => NR.sha256('noodle-riot-owner:' + String(key).trim());

  /** Is this the owner's key? `hash` defaults to this copy's owner. */
  NR.isOwnerKey = (key, hash = NR.OWNER_HASH) =>
    !!hash && typeof key === 'string' && key.trim().length >= 16 && key.length <= 200 && NR.ownerHash(key) === hash;
})(globalThis.NR);
