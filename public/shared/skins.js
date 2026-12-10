/*
 * skins.js: what a fighter looks like, as a small plain object:
 *
 *     { body: '#ff4b3e', accent: '#fff6e4', hat: 'headband', eyes: 'dots', pattern: 'plain' }
 *
 * Skins are cosmetic and travel with the player: the server keeps everyone's and
 * includes them in the lobby and in each round, so all players see the same ones.
 * Anything from a file or the network goes through cleanSkin() first.
 *
 * To add a hat, eyes or pattern: add a line here and a drawing in client/art.js.
 */
(function (NR) {
  'use strict';

  NR.SKINS = {
    hats: {
      none: 'Nothing', headband: 'Headband', scarf: 'Scarf', mohawk: 'Mohawk', propeller: 'Propeller cap', ninja: 'Ninja wrap', bowl: 'Noodle bowl',
      chef: 'Chef hat', crown: 'Crown', tophat: 'Top hat', horns: 'Horns', cat: 'Cat ears', halo: 'Halo'
    },
    eyes: { dots: 'Dots', angry: 'Angry', sleepy: 'Sleepy', happy: 'Happy', wide: 'Wide', cyclops: 'Cyclops', shades: 'Shades' },
    patterns: { plain: 'Plain', stripes: 'Stripes', socks: 'Gloves and socks', trousers: 'Trousers', vest: 'Vest' },
    colors: ['#ff4b3e', '#ff8a2b', '#ffc21a', '#b7e34a', '#2fc26e', '#27c9c2', '#3f7cff', '#8a5bd6', '#e36bd0', '#ff9fb2', '#fff6e4', '#a9b1bb']
  };

  const HEX = /^#[0-9a-f]{6}$/i;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((v) => Math.round(NR.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');

  /** Blend two hex colours; t = 0 gives a, t = 1 gives b. */
  NR.mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => NR.lerp(v, B[i], t))); };

  /** Perceived brightness, 0 (black) to 1 (white). */
  NR.luminance = (c) => {
    const [r, g, b] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  /** Contrast ratio between two colours, 1 to 21. */
  NR.contrast = (a, b) => { const x = NR.luminance(a), y = NR.luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

  NR.isHex = (c) => typeof c === 'string' && HEX.test(c);

  // Near-black fighters would vanish into the outlines and dark stages, which is
  // an advantage rather than a style, so very dark body colours are lightened.
  const MIN_BODY = 0.13;
  const visible = NR.visible = (c) => {
    for (let i = 0; i < 20 && NR.luminance(c) < MIN_BODY; i++) c = NR.mix(c, '#ffffff', 0.08);
    return c;
  };

  /**
   * Turn any value into a valid skin. Missing or invalid parts come from the
   * default look of the given slot. Always returns a new object.
   */
  NR.cleanSkin = (s, slot = 0) => {
    const def = NR.LOOKS[slot % NR.LOOKS.length].skin;
    if (!s || typeof s !== 'object') return Object.assign({}, def);
    const pick = (list, v, d) => (typeof v === 'string' && Object.hasOwn(list, v) ? v : d);
    return {
      body: visible(NR.isHex(s.body) ? s.body.toLowerCase() : def.body),
      accent: NR.isHex(s.accent) ? s.accent.toLowerCase() : def.accent,
      hat: pick(NR.SKINS.hats, s.hat, def.hat),
      eyes: pick(NR.SKINS.eyes, s.eyes, def.eyes),
      pattern: pick(NR.SKINS.patterns, s.pattern, def.pattern)
    };
  };

  const cache = new WeakMap();
  /** The skin of a roster or lobby entry ({ slot, skin }). Checked once, then remembered. */
  NR.skinOf = (r) => {
    let k = cache.get(r);
    if (!k) cache.set(r, k = NR.cleanSkin(r.skin, r.slot));
    return k;
  };

  const apart = (a, b) => { const A = rgb(a), B = rgb(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };

  /**
   * Final skins for a list of slots, each null | { bot, skin }. People get what they chose;
   * then people who chose nothing, and then bots, get their slot's look, in another
   * colour if someone already wears that one.
   */
  NR.assignSkins = (slots) => {
    const out = slots.map((s, i) => (s && !s.bot && s.skin ? NR.cleanSkin(s.skin, i) : null));
    const taken = out.filter(Boolean).map((k) => k.body), clash = (c) => taken.some((t) => apart(t, c) < 75);
    const dress = (s, i) => {
      const k = out[i] = NR.cleanSkin(null, i);
      if (clash(k.body)) { // prefer a colour no other slot starts with; failing that, the least similar one
        const gap = (c) => Math.min(...taken.map((t) => apart(t, c))), own = NR.LOOKS.map((l) => l.skin.body);
        const free = NR.SKINS.colors.filter((c) => !clash(c) && c !== k.accent);
        k.body = free.find((c) => !own.includes(c)) || free[0] || [...NR.SKINS.colors].sort((a, b) => gap(b) - gap(a))[0];
      }
      taken.push(k.body);
    };
    slots.forEach((s, i) => { if (s && !s.bot && !out[i]) dress(s, i); });
    slots.forEach((s, i) => { if (s && s.bot) dress(s, i); });
    return out;
  };

  NR.randomSkin = () => {
    const any = (a) => a[Math.floor(Math.random() * a.length)];
    const body = any(NR.SKINS.colors);
    return {
      body, accent: any(NR.SKINS.colors.filter((c) => c !== body)),
      hat: any(Object.keys(NR.SKINS.hats)), eyes: any(Object.keys(NR.SKINS.eyes)), pattern: any(Object.keys(NR.SKINS.patterns))
    };
  };
})(globalThis.NR);
