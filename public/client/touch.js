/*
 * touch.js: on-screen controls for phones and tablets.
 *
 *   left half    a floating stick: put a thumb down anywhere and drag. It moves,
 *                aims (with the same aim assist as a controller's left stick),
 *                and pulling it down drops through platforms / falls faster
 *   right side   Attack, Jump, Grab and Go limp buttons; a thumb can slide
 *                from one to another without lifting
 *   top left     a pause button, since there is no Esc key
 *
 * It is one more input device, 'touch', giving the same input frames as a
 * controller (see pads.js), so the simulation and the server need nothing new.
 */
(function (NR) {
  'use strict';

  const { BTN } = NR;
  const BUTTONS = [
    { id: 'attack', label: 'Attack', bit: BTN.ATK },
    { id: 'jump', label: 'Jump', bit: BTN.U },
    { id: 'grab', label: 'Grab', bit: BTN.GRAB },
    { id: 'limp', label: 'Limp', bit: BTN.LIMP }
  ];
  const DEAD = 0.2;      // of the stick's reach
  const MODES = { auto: 'Automatic', on: 'Always', off: 'Never' };

  const coarse = matchMedia('(pointer: coarse)');
  const touchy = () => coarse.matches || navigator.maxTouchPoints > 0;

  /** Should the on-screen controls be used? 'auto' means: when the main pointer is a finger. */
  function wanted() {
    const mode = (NR.settings && NR.settings.touch) || 'auto';
    return mode === 'on' || (mode === 'auto' && coarse.matches);
  }
  /** Could this device be played by touch at all (a touch screen, or switched on by hand)? */
  const available = () => wanted() || touchy();

  // ---- state

  const held = {}, tap = {};     // buttons held now / pressed since the last tick
  const fingers = new Map();     // pointerId -> { kind: 'stick' } or { kind: 'btn', id }
  const stick = { id: null, bx: 0, by: 0, x: 0, y: 0, d: 0 };
  let inUse = false;             // touched since a key, mouse button or controller was used

  // ---- elements

  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const pad = h('div'); pad.id = 'touch';
  const base = h('div', 'tstick'), knob = h('div', 'tknob');
  base.append(knob);
  const els = {};
  for (const b of BUTTONS) { els[b.id] = h('div', 'tbtn t-' + b.id, b.label); pad.append(els[b.id]); }
  pad.prepend(base);
  const pause = h('button', '', ''); pause.id = 'touch-pause'; pause.type = 'button';
  pause.setAttribute('aria-label', 'Pause'); pause.append(h('i'), h('i'));
  const rotate = h('div', '', 'Turn your device sideways for a bigger view'); rotate.id = 'rotate';
  const ui = document.getElementById('ui');
  document.body.insertBefore(pad, ui);
  document.body.insertBefore(rotate, ui);
  document.body.insertBefore(pause, ui);

  pause.addEventListener('click', () => { if (NR.app && NR.app.game) NR.app.pause(); });

  // ---- the stick

  const reach = () => 58 * scale();
  /** The size setting, times a little less on a small phone and a little more on a tablet. */
  const scale = () => NR.clamp(Number(NR.settings && NR.settings.touchSize) || 1, 0.7, 1.5) * NR.clamp(Math.min(innerWidth, innerHeight) / 420, 0.8, 1.2);

  function placeBase(x, y) {
    const r = reach();
    stick.bx = NR.clamp(x, r + 6, innerWidth - r - 6); stick.by = NR.clamp(y, r + 6, innerHeight - r - 6);
    base.style.left = stick.bx + 'px'; base.style.top = stick.by + 'px';
  }

  function moveStick(x, y) {
    const r = reach();
    let dx = x - stick.bx, dy = y - stick.by, d = Math.hypot(dx, dy);
    // Dragged past the edge: the base follows the thumb, so it never has to come back.
    if (d > r) { stick.bx += dx * (1 - r / d); stick.by += dy * (1 - r / d); dx = x - stick.bx; dy = y - stick.by; d = r; base.style.left = stick.bx + 'px'; base.style.top = stick.by + 'px'; }
    stick.x = dx / r; stick.y = dy / r; stick.d = d / r;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function releaseStick() {
    stick.id = null; stick.x = stick.y = stick.d = 0;
    knob.style.transform = '';
    base.classList.remove('on');
    base.style.left = base.style.top = ''; // back to its resting place
  }

  // ---- the buttons

  /** The button under a point, with a little slack around each so near misses count. */
  function buttonAt(x, y) {
    let best = null, bd = Infinity;
    for (const b of BUTTONS) {
      const r = els[b.id].getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const d = Math.hypot(x - cx, y - cy);
      if (d < r.width / 2 + 14 * scale() && d < bd) { bd = d; best = b.id; }
    }
    return best;
  }

  function press(id) { if (!held[id]) { held[id] = tap[id] = true; els[id].classList.add('on'); } }
  function release(id) {
    held[id] = false; els[id].classList.remove('on');
    for (const f of fingers.values()) if (f.kind === 'btn' && f.id === id) { held[id] = true; els[id].classList.add('on'); } // another thumb is still on it
  }

  // ---- pointer events

  pad.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); // no mouse events, text selection or zoom from this touch
    NR.audio.start();
    inUse = true;
    try { pad.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
    const id = buttonAt(e.clientX, e.clientY);
    if (id) { fingers.set(e.pointerId, { kind: 'btn', id }); press(id); return; }
    if (stick.id === null && e.clientX < innerWidth * 0.55) {
      fingers.set(e.pointerId, { kind: 'stick' });
      stick.id = e.pointerId; base.classList.add('on');
      placeBase(e.clientX, e.clientY); moveStick(e.clientX, e.clientY);
    }
  });

  pad.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    e.preventDefault();
    if (f.kind === 'stick') { moveStick(e.clientX, e.clientY); return; }
    const id = buttonAt(e.clientX, e.clientY);
    if (id === f.id) return;
    const was = f.id; f.id = id;
    if (was) release(was);
    if (id) press(id); // slid onto another button
  });

  const lift = (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    fingers.delete(e.pointerId);
    if (f.kind === 'stick') releaseStick(); else if (f.id) release(f.id);
  };
  pad.addEventListener('pointerup', lift);
  pad.addEventListener('pointercancel', lift);
  pad.addEventListener('lostpointercapture', lift);
  pad.addEventListener('contextmenu', (e) => e.preventDefault());

  // Any key or mouse click hands control back (see input.readAny). Taps on a touch
  // screen also make mouse events, so only a real mouse counts.
  addEventListener('keydown', () => { inUse = false; });
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && !pad.contains(e.target)) inUse = false; });
  addEventListener('blur', reset);
  addEventListener('resize', () => applySettings());

  /** Let go of everything, e.g. when the controls are hidden. */
  function reset() {
    fingers.clear(); releaseStick();
    for (const b of BUTTONS) { held[b.id] = tap[b.id] = false; els[b.id].classList.remove('on'); }
  }

  // ---- reading

  /** One input frame, shaped like a controller's (pads.read). */
  function read() {
    let m = 0;
    for (const b of BUTTONS) if (held[b.id] || tap[b.id]) m |= b.bit;
    if (stick.d <= DEAD) return { m: m | BTN.ASSIST, a: null };
    if (stick.x < -0.3) m |= BTN.L;
    if (stick.x > 0.3) m |= BTN.R;
    if (stick.y > 0.55) m |= BTN.D;
    return { m: m | BTN.ASSIST, a: Math.atan2(stick.y, stick.x) }; // assisted aim, like a left stick
  }

  function endTick() { for (const b of BUTTONS) tap[b.id] = false; }

  /** A short buzz for game events, where the browser can (not on iPhones). */
  function vibrate(strong, ms) {
    if (!NR.settings.rumble || typeof navigator.vibrate !== 'function' || strong < 0.2) return false;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false; // not allowed before a tap
    try { return navigator.vibrate(Math.round(Math.min(ms, 300) * Math.min(1, strong + 0.2))); } catch (e) { return false; }
  }

  /** Size and look follow the settings. */
  function applySettings() { document.documentElement.style.setProperty('--ts', String(scale())); }

  /** Full screen, turned sideways where the browser allows it. */
  const canFullscreen = () => !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);
  function toggleFullscreen() {
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
    document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => {
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
    }).catch(() => {});
  }

  NR.touch = {
    MODES, wanted, available, read, endTick, reset, vibrate, applySettings, canFullscreen, toggleFullscreen,
    /** Is a finger on the controls right now? */
    active: () => fingers.size > 0,
    /** Being played by touch, rather than keys, mouse or a controller. */
    get inUse() { return inUse; },
    set inUse(on) { inUse = !!on; },
    /** Show or hide the controls and the pause button. Showing them hands them control. */
    show(controls, pauseBtn) {
      document.body.classList.toggle('touchplay', !!controls);
      document.body.classList.toggle('touchpause', !!pauseBtn);
      if (controls) inUse = true; else reset();
    }
  };
})(globalThis.NR);
