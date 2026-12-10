/*
 * input.js: turns keyboards, mouse and gamepads into input frames.
 *
 * A "device" is one player's worth of controls. Up to four keyboard layouts and
 * four gamepads can be active at once, all on the same machine.
 */
(function (NR) {
  'use strict';

  const { BTN } = NR;
  const ACTIONS = ['left', 'right', 'up', 'down', 'attack', 'grab'];
  const DEFAULTS = {
    wasd:   { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', attack: 'KeyF', grab: 'KeyG' },
    arrows: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', attack: 'Period', grab: 'Slash' },
    ijkl:   { left: 'KeyJ', right: 'KeyL', up: 'KeyI', down: 'KeyK', attack: 'KeyO', grab: 'KeyP' },
    numpad: { left: 'Numpad4', right: 'Numpad6', up: 'Numpad8', down: 'Numpad5', attack: 'Numpad7', grab: 'Numpad9' }
  };
  const LABELS = { wasd: 'WASD', arrows: 'Arrow keys', ijkl: 'IJKL', numpad: 'Numpad', pad0: 'Gamepad 1', pad1: 'Gamepad 2', pad2: 'Gamepad 3', pad3: 'Gamepad 4' };

  const down = new Set();   // keys held right now
  const tapped = new Set(); // keys pressed since the last tick, so quick taps are never lost
  const mouse = { x: 0, y: 0, left: false, right: false, tapL: false, tapR: false, moved: false };
  let binds = load();

  function load() {
    const b = JSON.parse(JSON.stringify(DEFAULTS));
    try {
      const saved = JSON.parse(localStorage.getItem('nr-binds') || '{}');
      for (const d in b) for (const a of ACTIONS) if (saved[d] && typeof saved[d][a] === 'string') b[d][a] = saved[d][a];
    } catch (e) { /* storage unavailable: use defaults */ }
    return b;
  }
  function save() { try { localStorage.setItem('nr-binds', JSON.stringify(binds)); } catch (e) { /* ignore */ } }

  addEventListener('keydown', (e) => {
    if (e.target.matches && e.target.matches('input, select, textarea')) return;
    if (!e.repeat) { down.add(e.code); tapped.add(e.code); }
    if (NR.input.playing && !['F5', 'F11', 'F12', 'Escape'].includes(e.code) && !e.ctrlKey && !e.metaKey) e.preventDefault();
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => { down.clear(); tapped.clear(); mouse.left = mouse.right = false; });
  addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true; });
  addEventListener('mousedown', (e) => {
    if (e.target.id !== 'game') return;
    if (e.button === 0) mouse.left = mouse.tapL = true;
    if (e.button === 2) mouse.right = mouse.tapR = true;
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) mouse.left = false; if (e.button === 2) mouse.right = false; });
  addEventListener('contextmenu', (e) => { if (e.target.id === 'game') e.preventDefault(); });

  const pads = () => (navigator.getGamepads ? [...navigator.getGamepads()] : []);
  const padOf = (device) => pads()[Number(device.slice(3))] || null;

  function readPad(p) {
    const on = (i) => p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4);
    const x = p.axes[0] || 0, y = p.axes[1] || 0, rx = p.axes[2] || 0, ry = p.axes[3] || 0;
    let m = 0;
    if (x < -0.35 || on(14)) m |= BTN.L;
    if (x > 0.35 || on(15)) m |= BTN.R;
    if (on(0) || on(4) || on(12)) m |= BTN.U;               // A, left bumper, d-pad up
    if (y > 0.6 || on(13)) m |= BTN.D;
    if (on(2) || on(7)) m |= BTN.ATK;                       // X, right trigger
    if (on(1) || on(3) || on(5) || on(6)) m |= BTN.GRAB;    // B, Y, right bumper, left trigger
    if (Math.hypot(rx, ry) > 0.35) return { m, a: Math.atan2(ry, rx) }; // right stick aims
    if (Math.hypot(x, y) > 0.35) return { m: m | BTN.ASSIST, a: Math.atan2(y, x) };
    return { m: m | BTN.ASSIST, a: null };
  }

  /**
   * One input frame for a device.
   * @param {object} [aimFrom]  screen position of the player's shoulder; when
   *                            given, the mouse aims and its buttons attack/grab
   */
  function read(device, aimFrom) {
    if (device.startsWith('pad')) { const p = padOf(device); return p ? readPad(p) : { m: BTN.ASSIST, a: null }; }
    const b = binds[device], on = (a) => down.has(b[a]) || tapped.has(b[a]);
    let m = (on('left') ? BTN.L : 0) | (on('right') ? BTN.R : 0) | (on('up') ? BTN.U : 0) | (on('down') ? BTN.D : 0)
      | (on('attack') ? BTN.ATK : 0) | (on('grab') ? BTN.GRAB : 0);
    if (!aimFrom) return { m: m | BTN.ASSIST, a: null };
    if (down.has('Space') || tapped.has('Space')) m |= BTN.U;
    if (mouse.left || mouse.tapL) m |= BTN.ATK;
    if (mouse.right || mouse.tapR) m |= BTN.GRAB;
    // Until the mouse is first moved, aim with the keys like everyone else.
    if (!mouse.moved) return { m: m | BTN.ASSIST, a: null };
    return { m, a: Math.atan2(mouse.y - aimFrom.y, mouse.x - aimFrom.x) };
  }

  /** Online there is one player per computer, so any device may drive them. */
  function readAny(aimFrom) {
    const arrows = read('arrows');
    if (arrows.m & ~BTN.ASSIST) return arrows;
    for (let i = 0; i < 4; i++) if (pads()[i]) { const r = readPad(pads()[i]); if (r.m & ~BTN.ASSIST || r.a !== null) return r; }
    return read('wasd', aimFrom);
  }

  /** Call once per simulation tick, after all devices were read. */
  function endTick() { tapped.clear(); mouse.tapL = mouse.tapR = false; }

  /** Devices whose attack button went down since last asked; used to join the lobby. */
  const padWas = {};
  function joinPresses() {
    const out = [];
    for (const d in binds) if (tapped.has(binds[d].attack)) out.push(d);
    pads().forEach((p, i) => {
      if (!p) return;
      const now = (p.buttons[0] && p.buttons[0].pressed) || (p.buttons[2] && p.buttons[2].pressed);
      if (now && !padWas[i]) out.push('pad' + i);
      padWas[i] = now;
    });
    return out;
  }

  /** "KeyA" -> "A", "Numpad7" -> "Num 7", and so on. */
  function keyName(code) {
    const special = { Period: '.', Slash: '/', Comma: ',', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
    return special[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/(Left|Right)$/, ' $1').trim();
  }

  NR.input = {
    ACTIONS, LABELS, KEYBOARDS: Object.keys(DEFAULTS), playing: false, pads, read, readAny, endTick, joinPresses, keyName,
    tapped: (code) => tapped.has(code),
    get binds() { return binds; },
    bind(d, a, code) { binds[d][a] = code; save(); },
    resetBinds() { binds = JSON.parse(JSON.stringify(DEFAULTS)); save(); },
    deviceLabel: (d) => LABELS[d] || d
  };
})(globalThis.NR);
