/*
 * input.js: turns keyboards, mouse and controllers (pads.js) into input frames.
 *
 * A "device" is one player's worth of controls. Up to four keyboard layouts and
 * four controllers can be active at once, all on the same machine, plus the
 * on-screen controls of a phone or tablet ('touch', see touch.js).
 */
(function (NR) {
  'use strict';

  const { BTN } = NR;
  const ACTIONS = ['left', 'right', 'up', 'down', 'attack', 'grab', 'limp'];
  const ACTION_LABELS = { left: 'Left', right: 'Right', up: 'Jump / up', down: 'Down', attack: 'Attack', grab: 'Grab', limp: 'Go limp' };
  const DEFAULTS = {
    wasd:   { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', attack: 'KeyF', grab: 'KeyG', limp: 'KeyR' },
    arrows: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', attack: 'Period', grab: 'Slash', limp: 'Comma' },
    ijkl:   { left: 'KeyJ', right: 'KeyL', up: 'KeyI', down: 'KeyK', attack: 'KeyO', grab: 'KeyP', limp: 'KeyU' },
    numpad: { left: 'Numpad4', right: 'Numpad6', up: 'Numpad8', down: 'Numpad5', attack: 'Numpad7', grab: 'Numpad9', limp: 'Numpad0' }
  };
  const LABELS = { wasd: 'WASD', arrows: 'Arrow keys', ijkl: 'IJKL', numpad: 'Numpad', pad0: 'Controller 1', pad1: 'Controller 2', pad2: 'Controller 3', pad3: 'Controller 4', touch: 'Touch screen' };

  const down = new Set();   // keys held right now
  const tapped = new Set(); // keys pressed since the last tick, so quick taps are never lost
  const mouse = { x: 0, y: 0, left: false, right: false, tapL: false, tapR: false, moved: false };
  let usingPad = null; // online: the controller being played with, if any
  // How each controller looked when a key or the mouse last took over. A controller only
  // takes over again by changing from that, so one whose stick drifts, or whose triggers
  // rest half-pressed, cannot lock the keyboard out.
  const rest = {};
  const look = (pad) => ({ b: pad.buttons.map((b) => b.pressed), a: [...pad.axes] });
  function keysTakeOver() {
    usingPad = null;
    if (NR.pads) for (const { device, pad } of NR.pads.list()) rest[device] = look(pad);
  }
  function touched(device, pad) {
    const r = rest[device] || (rest[device] = look(pad));
    return pad.buttons.some((b, i) => b.pressed && !r.b[i]) || pad.axes.some((v, i) => Math.abs(v - (r.a[i] || 0)) > 0.35);
  }
  let binds = load();

  function load() {
    const b = JSON.parse(JSON.stringify(DEFAULTS));
    try {
      const saved = JSON.parse(localStorage.getItem('nr-binds') || '{}');
      for (const d in b) for (const a of ACTIONS) if (saved[d] && typeof saved[d][a] === 'string') b[d][a] = saved[d][a];
      // An action added since these were saved must not share a key with another.
      for (const d in b) for (const a of ACTIONS) {
        if (saved[d] && typeof saved[d][a] === 'string') continue;
        if (Object.keys(b).some((e) => ACTIONS.some((o) => (e !== d || o !== a) && b[e][o] === b[d][a]))) b[d][a] = '';
      }
    } catch (e) { /* storage unavailable: use defaults */ }
    return b;
  }
  function save() { try { localStorage.setItem('nr-binds', JSON.stringify(binds)); } catch (e) { /* ignore */ } }

  addEventListener('keydown', (e) => {
    if (e.target.matches && e.target.matches('input, select, textarea')) return;
    keysTakeOver();
    if (!e.repeat) { down.add(e.code); tapped.add(e.code); }
    if (NR.input.playing && !['F5', 'F11', 'F12', 'Escape'].includes(e.code) && !e.ctrlKey && !e.metaKey) e.preventDefault();
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => { down.clear(); tapped.clear(); mouse.left = mouse.right = false; });
  addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true; });
  addEventListener('mousedown', (e) => {
    if (e.target.id !== 'game') return;
    keysTakeOver();
    if (e.button === 0) mouse.left = mouse.tapL = true;
    if (e.button === 2) mouse.right = mouse.tapR = true;
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) mouse.left = false; if (e.button === 2) mouse.right = false; });
  addEventListener('contextmenu', (e) => { if (e.target.id === 'game') e.preventDefault(); });

  /**
   * One input frame for a device.
   * @param {object} [aimFrom]  screen position of the player's shoulder; when
   *                            given, the mouse aims and its buttons attack/grab
   */
  function read(device, aimFrom) {
    if (device.startsWith('pad')) return NR.pads.read(device);
    if (device === 'touch') return NR.touch.read();
    const b = binds[device], on = (a) => down.has(b[a]) || tapped.has(b[a]);
    let m = (on('left') ? BTN.L : 0) | (on('right') ? BTN.R : 0) | (on('up') ? BTN.U : 0) | (on('down') ? BTN.D : 0)
      | (on('attack') ? BTN.ATK : 0) | (on('grab') ? BTN.GRAB : 0) | (on('limp') ? BTN.LIMP : 0);
    if (!aimFrom) return { m: m | BTN.ASSIST, a: null };
    if (down.has('Space') || tapped.has('Space')) m |= BTN.U;
    if (mouse.left || mouse.tapL) m |= BTN.ATK;
    if (mouse.right || mouse.tapR) m |= BTN.GRAB;
    // Until the mouse is first moved, aim with the keys like everyone else.
    if (!mouse.moved) return { m: m | BTN.ASSIST, a: null };
    return { m, a: Math.atan2(mouse.y - aimFrom.y, mouse.x - aimFrom.x) };
  }

  /**
   * Online there is one player per computer, so any device may drive them. A
   * controller stays in charge once touched, until a key or mouse button is
   * pressed, so that letting go of the sticks does not hand aiming to the mouse.
   * The on-screen touch controls work the same way.
   */
  function readAny(aimFrom) {
    const touch = NR.touch;
    if (touch && touch.active()) { usingPad = null; return touch.read(); }
    const busy = NR.pads.list().filter((p) => NR.pads.active(p.pad) && (p.device === usingPad || touched(p.device, p.pad))).map((p) => p.device);
    if (busy.length && !busy.includes(usingPad)) { usingPad = busy[0]; if (touch) touch.inUse = false; }
    if (usingPad && !NR.pads.get(usingPad)) usingPad = null;
    if (usingPad) return NR.pads.read(usingPad);
    if (touch && touch.inUse) return touch.read();
    const arrows = read('arrows');
    if (arrows.m & ~BTN.ASSIST) return arrows;
    return read('wasd', aimFrom);
  }

  /** Call once per simulation tick, after all devices were read. */
  function endTick() { tapped.clear(); mouse.tapL = mouse.tapR = false; if (NR.touch) NR.touch.endTick(); }

  /** Keyboard layouts whose attack key went down since last asked; used to join a local game. */
  function joinPresses() {
    const out = Object.keys(binds).filter((d) => tapped.has(binds[d].attack));
    tapped.clear();
    return out;
  }

  /** "KeyA" -> "A", "Numpad7" -> "Num 7", and so on. */
  function keyName(code) {
    const special = { Period: '.', Slash: '/', Comma: 'Comma', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };
    if (!code) return 'Not set';
    return special[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/(Left|Right)$/, ' $1').trim();
  }

  NR.input = {
    ACTIONS, ACTION_LABELS, LABELS, KEYBOARDS: Object.keys(DEFAULTS), playing: false, read, readAny, endTick, joinPresses, keyName,
    tapped: (code) => tapped.has(code),
    get binds() { return binds; },
    get usingPad() { return usingPad; },
    bind(d, a, code) { binds[d][a] = code; save(); },
    resetBinds() { binds = JSON.parse(JSON.stringify(DEFAULTS)); save(); },
    deviceLabel: (d) => LABELS[d] || d
  };
})(globalThis.NR);
