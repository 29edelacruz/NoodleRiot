/*
 * themes.js: colours of the menus and in-game display, and the mood of the arenas.
 *
 * A theme is four colours plus an arena look. Everything else (borders, dimmed
 * text, text on buttons) is worked out from those, so a custom theme always stays
 * readable. Themes are personal: they change only your own screen.
 */
(function (NR) {
  'use strict';

  NR.THEMES = {
    broth:    { name: 'Midnight Broth', panel: '#140f1c', text: '#fffaf0', accent: '#ffc21a', accent2: '#ff4b3e', arena: 'original' },
    rice:     { name: 'Rice Paper', panel: '#f4f1ea', text: '#1d1a24', accent: '#e0392d', accent2: '#2454c7', arena: 'original' },
    matcha:   { name: 'Matcha', panel: '#10241c', text: '#eefbe9', accent: '#a8e05f', accent2: '#ffd9a0', arena: 'original' },
    arcade:   { name: 'Arcade', panel: '#1a0b3b', text: '#f3ecff', accent: '#35e6e0', accent2: '#ff4fa3', arena: 'night' },
    blueprint:{ name: 'Blueprint', panel: '#0d2d5e', text: '#eaf4ff', accent: '#ffffff', accent2: '#7fc4ff', arena: 'faded' },
    newsprint:{ name: 'Newsprint', panel: '#17171a', text: '#f2f2f2', accent: '#f2f2f2', accent2: '#ff3b30', arena: 'mono' }
  };

  /** Canvas filters applied to the painted backdrop only; fighters keep their colours. */
  NR.ARENAS = {
    original: { name: 'Original', filter: 'none' },
    night:    { name: 'Night', filter: 'brightness(0.62) saturate(1.25)' },
    faded:    { name: 'Faded', filter: 'saturate(0.45) brightness(1.05)' },
    mono:     { name: 'Black and white', filter: 'grayscale(1)' }
  };

  const DARK = '#140f1c', LIGHT = '#fffaf0';
  const readableOn = (bg) => (NR.contrast(DARK, bg) >= NR.contrast(LIGHT, bg) ? DARK : LIGHT);

  const memo = new Map(); // the HUD asks every frame
  /** Nudge a colour toward the text colour until it can be read on the panel. */
  NR.legible = (color, min = 3) => {
    const t = NR.theme, key = color + min;
    let c = memo.get(key);
    if (c) return c;
    c = color;
    for (let i = 0; i < 12 && NR.contrast(c, t.panel) < min; i++) c = NR.mix(c, t.text, 0.15);
    if (memo.size > 300) memo.clear();
    memo.set(key, c);
    return c;
  };

  /** Fill gaps in a saved or half-edited theme. */
  NR.cleanTheme = (t) => {
    const d = NR.THEMES.broth, o = t && typeof t === 'object' ? t : {}, out = {};
    for (const k of ['panel', 'text', 'accent', 'accent2']) out[k] = NR.isHex(o[k]) ? o[k].toLowerCase() : d[k];
    out.arena = typeof o.arena === 'string' && Object.hasOwn(NR.ARENAS, o.arena) ? o.arena : d.arena;
    return out;
  };

  /** The theme chosen in settings: a preset name, or 'custom'. */
  NR.currentTheme = () => {
    const s = NR.settings;
    return NR.cleanTheme(s.theme === 'custom' ? s.customTheme : Object.hasOwn(NR.THEMES, s.theme) ? NR.THEMES[s.theme] : null);
  };

  NR.applyTheme = () => {
    const t = NR.currentTheme();
    if (NR.contrast(t.text, t.panel) < 4.5) t.text = readableOn(t.panel);
    NR.theme = t;
    memo.clear();
    // An accent that matches the panel would make buttons disappear.
    t.accent = NR.legible(t.accent, 2.2);
    t.accent2 = NR.legible(t.accent2, 2.2);
    t.loud = NR.visible(NR.currentTheme().accent);   // big words over the fight, which have a dark outline
    t.loud2 = NR.visible(NR.currentTheme().accent2);
    t.on = readableOn(t.accent);
    t.dim = NR.mix(t.text, t.panel, 0.32);
    t.card = NR.mix(t.panel, t.text, 0.07);
    t.raised = NR.mix(t.panel, t.text, 0.16);
    t.line = NR.mix(t.panel, t.text, 0.27);
    const vars = {
      '--ink': t.panel, '--ink-1': NR.mix(t.panel, t.text, 0.035), '--ink-2': t.card, '--ink-3': t.raised, '--line': t.line,
      '--paper': t.text, '--dim': t.dim, '--yellow': t.accent, '--link': NR.legible(t.accent, 4.5), '--on': t.on, '--red': t.accent2,
      '--edge': NR.mix(t.panel, '#000000', 0.45), '--go-edge': NR.mix(t.accent, '#000000', 0.32), '--go-hover': NR.mix(t.accent, t.on === DARK ? '#ffffff' : '#000000', 0.2)
    };
    for (const k in vars) document.documentElement.style.setProperty(k, vars[k]);
    document.documentElement.style.colorScheme = NR.luminance(t.panel) > 0.4 ? 'light' : 'dark';
  };
})(globalThis.NR);
