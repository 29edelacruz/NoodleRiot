/*
 * pads.js: game controllers, through the browser's Gamepad API.
 *
 *   - Xbox, PlayStation, Switch and generic pads, with the right button names
 *   - remappable buttons and adjustable stick dead zone
 *   - rumble, and joining, pausing and menus without touching the keyboard
 *
 * The API has no events for buttons; pads are polled. `device` is 'pad0'..'pad3'.
 */
(function (NR) {
  'use strict';

  const { BTN } = NR;
  const DEFAULTS = { jump: [0, 4], attack: [2, 7], grab: [1, 3, 5, 6], limp: [11, 8], pause: [9] };
  const ACTIONS = { jump: 'Jump', attack: 'Attack', grab: 'Grab / throw', limp: 'Go limp', pause: 'Pause' };
  const DPAD = { up: 12, down: 13, left: 14, right: 15 };

  // Button names by index in the "standard" layout, per controller family.
  const NAMES = {
    xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick', 'Right stick'],
    playstation: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3'],
    nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'Minus', 'Plus', 'Left stick', 'Right stick']
  };

  let binds = load();
  const muted = {};     // buttons held when play began; ignored until let go
  const edges = {};     // per pad: what was held at the last menu poll
  let lastUsed = null;  // device most recently touched, for button names on screen

  function load() {
    const b = JSON.parse(JSON.stringify(DEFAULTS));
    try {
      const s = JSON.parse(localStorage.getItem('nr-pad') || '{}');
      for (const a in b) if (Array.isArray(s[a]) && s[a].length && s[a].every((i) => Number.isInteger(i) && i >= 0 && i < 32)) b[a] = s[a];
      // An action added since these were saved gives way to buttons already in use.
      const own = Object.keys(b).filter((a) => s[a]).flatMap((a) => b[a]);
      for (const a in b) if (!s[a]) b[a] = b[a].filter((i) => !own.includes(i));
    } catch (e) { /* storage unavailable: use defaults */ }
    const used = Object.values(b).flat();
    if (new Set(used).size < used.length) return JSON.parse(JSON.stringify(DEFAULTS)); // one button, one action
    return b;
  }
  function save() { try { localStorage.setItem('nr-pad', JSON.stringify(binds)); } catch (e) { /* ignore */ } }

  const supported = () => typeof navigator.getGamepads === 'function';
  /** Why controllers cannot work here, or null. Some browsers hide them from plain http pages. */
  const reason = () => (supported() ? null : window.isSecureContext ? 'This browser does not support controllers.'
    : 'This browser blocks controllers on pages loaded from another computer. Try Chrome or Edge, or open your own copy of the game and use Join online.');
  function all() {
    if (!supported()) return [];
    try { return [...navigator.getGamepads()].slice(0, 4).map((p) => (p && p.connected ? p : null)); } catch (e) { return []; }
  }
  const get = (device) => all()[Number(device.slice(3))] || null;
  const list = () => all().map((pad, i) => (pad ? { device: 'pad' + i, pad } : null)).filter(Boolean);

  const held = (p, i) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4);

  /** A stick with its dead zone removed, rescaled so movement still starts at zero. */
  function stick(p, i) {
    const x = p.axes[i] || 0, y = p.axes[i + 1] || 0, d = Math.hypot(x, y), dead = NR.settings.deadzone;
    if (d <= dead) return { x: 0, y: 0, d: 0 };
    const k = Math.min(1, (d - dead) / (1 - dead)) / d;
    return { x: x * k, y: y * k, d: Math.min(1, d) };
  }

  /** One input frame for the simulation. */
  function read(device) {
    const p = get(device);
    if (!p) return { m: BTN.ASSIST, a: null };
    const mute = muted[device];
    const on = (i) => {
      if (!held(p, i)) { if (mute) mute.delete(i); return false; }
      return !(mute && mute.has(i));
    };
    // Every button is checked, so that each muted one is released individually.
    const any = (a) => binds[a].map(on).some(Boolean);
    const L = stick(p, 0), R = stick(p, 2);
    const dx = (on(DPAD.right) ? 1 : 0) - (on(DPAD.left) ? 1 : 0), up = on(DPAD.up), dn = on(DPAD.down);
    let m = 0;
    if (L.x < -0.25 || dx < 0) m |= BTN.L;
    if (L.x > 0.25 || dx > 0) m |= BTN.R;
    if (L.y > 0.55 || dn) m |= BTN.D;
    if (any('jump') || up) m |= BTN.U;
    if (any('attack')) m |= BTN.ATK;
    if (any('grab')) m |= BTN.GRAB;
    if (any('limp')) m |= BTN.LIMP;
    if (R.d) return { m, a: Math.atan2(R.y, R.x) };                        // right stick: free aim
    if (L.d) return { m: m | BTN.ASSIST, a: Math.atan2(L.y, L.x) };        // left stick: assisted aim
    return { m: m | BTN.ASSIST, a: null };
  }

  /** Is anyone touching this pad? Used online to follow whichever device is in use. */
  const active = (p) => p.buttons.some((b) => b.pressed) || stick(p, 0).d > 0 || stick(p, 2).d > 0;

  /** Ignore whatever is held right now, so the press that closed a menu is not also a jump. */
  function mute() { for (const { device, pad } of list()) muted[device] = new Set(pad.buttons.map((b, i) => i).filter((i) => held(pad, i))); }

  /**
   * Menu input, once per frame. Returns one entry per connected pad with the
   * buttons that went down since last time and a direction that repeats when held.
   */
  function poll(now) {
    return list().map(({ device, pad }) => {
      const was = edges[device] || { b: [], dir: '', next: 0 };
      const b = pad.buttons.map((q, i) => held(pad, i)), hit = (i) => !!b[i] && !was.b[i];
      const L = stick(pad, 0);
      let dx = (b[DPAD.right] || L.x > 0.5 ? 1 : 0) - (b[DPAD.left] || L.x < -0.5 ? 1 : 0);
      let dy = (b[DPAD.down] || L.y > 0.5 ? 1 : 0) - (b[DPAD.up] || L.y < -0.5 ? 1 : 0);
      if (dx && dy) { if (Math.abs(L.x) > Math.abs(L.y)) dy = 0; else dx = 0; }
      const dir = dx || dy ? `${dx},${dy}` : '';
      let next = was.next;
      if (dir && dir === was.dir && now < next) dx = dy = 0;
      else if (dir) next = now + (dir === was.dir ? 130 : 380);
      edges[device] = { b, dir, next };
      const pressed = b.map((on, i) => (hit(i) ? i : -1)).filter((i) => i >= 0);
      if (pressed.length || dir) lastUsed = device;
      return { device, pad, pressed, ok: hit(0), back: hit(1), join: hit(0) || binds.attack.some(hit), pause: binds.pause.some(hit), dx, dy };
    });
  }

  function family(pad) {
    const id = (pad && pad.id || '').toLowerCase();
    if (/054c|playstation|dualsense|dualshock|wireless controller/.test(id) && !/xbox/.test(id)) return 'playstation';
    if (/057e|nintendo|switch|joy-con|pro controller/.test(id)) return 'nintendo';
    return 'xbox';
  }

  /** What a button is called on the controller in use. */
  function buttonName(i, device = lastUsed) {
    if (i >= 12 && i <= 15) return 'D-pad ' + ['up', 'down', 'left', 'right'][i - 12];
    return NAMES[family(device ? get(device) : (list()[0] || {}).pad)][i] || `Button ${i + 1}`;
  }
  const bindName = (a) => binds[a].map((i) => buttonName(i)).join(' / ') || 'Not set';

  /** A controller's own name, without vendor codes. */
  const padName = (pad) => (pad.id || 'Controller').replace(/\s*\(.*$/, '').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '').trim() || 'Controller';

  /** Shake a pad. `strong` and `weak` are 0..1. */
  function rumble(device, strong, weak, ms) {
    if (device === 'touch') return NR.touch.vibrate(strong, ms); // phones buzz instead
    if (!NR.settings.rumble || !device || !device.startsWith('pad')) return false;
    const p = get(device), v = p && p.vibrationActuator;
    if (!v || !v.playEffect) return false;
    try {
      const r = v.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) });
      if (r && r.catch) r.catch(() => {});
    } catch (e) { return false; }
    return true;
  }

  /** Turn game events into rumble. deviceOf(fighterId) gives that fighter's pad, if any. */
  function feel(events, deviceOf) {
    if (!NR.settings.rumble) return;
    for (const e of events) {
      if (e.t === 'hit') { rumble(deviceOf(e.id), 0.25 + e.kb * 0.05, 0.4, 90 + e.kb * 9); if (e.by !== e.id) rumble(deviceOf(e.by), 0.1, 0.35, 60); }
      else if (e.t === 'ko') rumble(deviceOf(e.id), 1, 1, 420);
      else if (e.t === 'shot') rumble(deviceOf(e.id), e.k === 'scatter' || e.k === 'rocket' ? 0.8 : 0.15, 0.5, e.k === 'scatter' || e.k === 'rocket' ? 150 : 50);
      else if (e.t === 'save') rumble(deviceOf(e.id), 0.2, 0.9, 120);
      else if (e.t === 'pickup' || e.t === 'catch') rumble(deviceOf(e.id), 0, 0.3, 40);
    }
  }

  NR.pads = {
    ACTIONS, reason, all, get, list, read, active, mute, poll, stick, held, family, buttonName, bindName, padName, rumble, feel,
    get binds() { return binds; },
    get lastUsed() { return lastUsed; },
    /** Give an action one button. If that was another action's only button, the two swap. */
    bind(action, i) {
      const old = binds[action];
      for (const a in binds) if (a !== action && binds[a].includes(i)) {
        const rest = binds[a].filter((b) => b !== i);
        binds[a] = rest.length ? rest : old;
      }
      binds[action] = [i];
      save();
    },
    reset() { binds = JSON.parse(JSON.stringify(DEFAULTS)); save(); }
  };
})(globalThis.NR);
