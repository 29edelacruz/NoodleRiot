/*
 * art.js: everything that is drawn, as canvas paths. No image files.
 * Style: flat shapes in a few inks per stage, like a screen-printed poster,
 * with a dark outline around anything that matters to the fight.
 */
(function (NR) {
  'use strict';

  const INK = '#140f1c';
  const TAU = Math.PI * 2;
  const SIGN = '"Bowlby One", Impact, sans-serif';

  /** Stage palettes: sky bands (far to near), block fill, block edge, plank colours. */
  const PAL = {
    yard:    { sky: ['#ffb25e', '#f98b55', '#e2625a'], far: '#b9455f', mid: '#7c2d58', block: '#2b1738', edge: '#ffd166', plank: '#ffd166', plank2: '#c97a2b' },
    slag:    { sky: ['#4a1426', '#621a2a', '#7c2430'], far: '#45101f', mid: '#2e0b18', block: '#1c0a15', edge: '#d9603b', plank: '#8f7f86', plank2: '#51424b' },
    ripcut:  { sky: ['#63a890', '#4b927f', '#3a7d70'], far: '#2c665f', mid: '#1f4e4c', block: '#3d2418', edge: '#e6a655', plank: '#e6a655', plank2: '#9a5c2c' },
    thinice: { sky: ['#d3f0f7', '#b4e1ef', '#95cfe5'], far: '#79b4d4', mid: '#5590bb', block: '#23447a', edge: '#f7feff', plank: '#e4fbff', plank2: '#7ec3e2' },
    orbit:   { sky: ['#171334', '#1c1740', '#221b4d'], far: '#33276b', mid: '#2a2158', block: '#453c78', edge: '#86e3d3', plank: '#86e3d3', plank2: '#3f8f92' },
    market:  { sky: ['#1d1b4b', '#2b2463', '#43307a'], far: '#352a6b', mid: '#241c4d', block: '#171233', edge: '#ff9d5c', plank: '#e0a26a', plank2: '#8a5233' },
    metro:   { sky: ['#e9dfc8', '#dccfb2', '#cdbd9b'], far: '#a9c2b4', mid: '#7fa093', block: '#39424e', edge: '#f2c230', plank: '#f2f0e8', plank2: '#8d98a3' },
    springs: { sky: ['#f7d6c4', '#f0b7ae', '#dd959f'], far: '#b0708c', mid: '#7d4d73', block: '#4a3350', edge: '#9fd8b4', plank: '#f3e3c3', plank2: '#b58f63' },
    gale:    { sky: ['#4f9fd8', '#7bbce6', '#a9d8ef'], far: '#d8eef7', mid: '#f4fbfd', block: '#8a4b2c', edge: '#f4cf7a', plank: '#f0b65e', plank2: '#a9642d' },
    clock:   { sky: ['#22403c', '#2d514a', '#3a6458'], far: '#4c7a67', mid: '#1b332f', block: '#33221c', edge: '#e2b04a', plank: '#e2b04a', plank2: '#8f6423' },
    period:  { sky: ['#f3e6c8', '#ead9b4', '#dcc798'], far: '#2f6b57', mid: '#b98a4e', block: '#7a4a2a', edge: '#f2c56b', plank: '#e6b36a', plank2: '#94592f' },
    bowl:    { sky: ['#5a1f2b', '#73283a', '#8d3443'], far: '#b5483f', mid: '#3d1420', block: '#c8372f', edge: '#fff1d6', plank: '#ffe3a0', plank2: '#d99a3e' },
    lift:    { sky: ['#20242e', '#272c38', '#2f3543'], far: '#3b4354', mid: '#161922', block: '#59637a', edge: '#ffcf4a', plank: '#d7dde8', plank2: '#7d879b' },
    tug:     { sky: ['#2b2a5e', '#6a3f7d', '#e0785f'], far: '#4a2f66', mid: '#251a3f', block: '#4a2a1a', edge: '#ffd166', plank: '#e9b872', plank2: '#935a2c' },
    testlab: { sky: ['#e8ecef', '#dde3e8', '#d1d9e0'], far: '#b9c4ce', mid: '#9aa8b5', block: '#3a4652', edge: '#5fd3c4', plank: '#cfd8df', plank2: '#7d8b97' }
  };

  const poly = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };
  const rect = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

  // =================================================================== stages

  /** Paint the parts of a stage that never move. Covers well beyond its edges. */
  function stageBackdrop(g, id) {
    const p = PAL[id], s = NR.STAGES[id], r = NR.rng(id.length * 977 + id.charCodeAt(0));
    const X0 = -700, W = 3000;
    rect(g, p.sky[0], X0, -700, W, 2300);
    rect(g, p.sky[1], X0, 260, W, 1400);
    rect(g, p.sky[2], X0, 520, W, 1100);
    BACK[id](g, p, r, X0, W);
    for (let i = 0; i < s.solids.length; i++) block(g, p, id, s.solids[i], s.belts && s.belts[i]);
  }

  const BACK = {
    yard(g, p, r, X0, W) {
      g.fillStyle = '#ffd98a'; disc(g, 1180, 330, 120); g.fill();
      g.fillStyle = p.far;
      for (let x = X0; x < X0 + W;) { const w = 70 + r() * 110, h = 150 + r() * 260; g.fillRect(x, 760 - h, w, 900); x += w + r() * 16; }
      g.fillStyle = p.sky[2];
      for (let i = 0; i < 90; i++) g.fillRect(X0 + r() * W, 470 + r() * 330, 10, 14);
      // tower cranes
      g.strokeStyle = p.mid; g.lineWidth = 9;
      for (const [x, y, d] of [[350, 190, 1], [1330, 120, -1]]) {
        g.beginPath(); g.moveTo(x, 900); g.lineTo(x, y); g.moveTo(x - 110 * d, y + 18); g.lineTo(x + 380 * d, y + 18);
        g.moveTo(x - 70 * d, y + 18); g.lineTo(x, y - 46); g.lineTo(x + 300 * d, y + 18); g.stroke();
        rect(g, p.mid, x - 100 * d - 24, y + 18, 48, 46);
      }
      rect(g, p.mid, X0, 800, W, 900);
    },
    slag(g, p, r, X0, W) {
      g.fillStyle = p.far;
      for (const x of [-300, 60, 420, 1000, 1360, 1720]) { poly(g, [[x, 900], [x + 30, 250], [x + 150, 250], [x + 190, 900]]); g.fill(); g.fillRect(x + 18, 235, 144, 26); }
      rect(g, p.mid, X0, 150, W, 26); rect(g, p.mid, X0, 196, W, 10);
      for (let x = X0; x < X0 + W; x += 210) rect(g, p.mid, x, 0, 16, 206);
      // pouring ladles
      for (const x of [290, 1310]) {
        rect(g, '#ff7a1a', x - 7, 320, 14, 700); rect(g, '#ffd23e', x - 2, 320, 4, 700);
        g.fillStyle = p.mid; poly(g, [[x - 62, 240], [x + 62, 240], [x + 42, 332], [x - 42, 332]]); g.fill();
        g.strokeStyle = p.mid; g.lineWidth = 7; g.beginPath(); g.moveTo(x - 56, 244); g.lineTo(x, 176); g.lineTo(x + 56, 244); g.stroke();
      }
    },
    ripcut(g, p, r, X0, W) {
      const pine = (x, y, h, c) => { g.fillStyle = c; for (let i = 0; i < 4; i++) { const w = h * (0.14 + i * 0.07), t = y - h + i * h * 0.2; poly(g, [[x, t], [x + w, t + h * 0.36], [x - w, t + h * 0.36]]); g.fill(); } g.fillRect(x - h * 0.03, y - h * 0.1, h * 0.06, h * 0.2); };
      for (let x = X0; x < X0 + W; x += 58 + r() * 50) pine(x, 730, 260 + r() * 190, p.far);
      rect(g, p.far, X0, 700, W, 900);
      // log piles
      for (const [bx, n] of [[60, 4], [1370, 5], [760, 3]]) for (let row = 0; row < n; row++) for (let i = 0; i < n - row; i++) {
        const x = bx + i * 52 + row * 26, y = 780 - row * 45;
        g.fillStyle = p.mid; disc(g, x, y, 27); g.fill(); g.strokeStyle = p.far; g.lineWidth = 4; disc(g, x, y, 15); g.stroke(); disc(g, x, y, 5); g.stroke();
      }
      for (let x = X0; x < X0 + W; x += 130 + r() * 110) pine(x, 930, 260 + r() * 90, p.mid);
      rect(g, p.mid, X0, 850, W, 900);
      g.strokeStyle = INK; g.globalAlpha = 0.45; g.lineWidth = 8; g.beginPath(); g.moveTo(630, 432); g.lineTo(970, 432); g.stroke(); g.globalAlpha = 1;
    },
    thinice(g, p, r, X0, W) {
      const ridge = (base, h, step, c, cap) => {
        for (let x = X0; x < X0 + W; x += step * (0.7 + r() * 0.5)) {
          const k = h * (0.6 + r() * 0.5), w = step * 0.95;
          g.fillStyle = c; poly(g, [[x - w, base], [x, base - k], [x + w, base]]); g.fill();
          if (cap) { g.fillStyle = cap; poly(g, [[x, base - k], [x + w * 0.3, base - k * 0.7], [x + w * 0.08, base - k * 0.76], [x - w * 0.1, base - k * 0.66], [x - w * 0.3, base - k * 0.7]]); g.fill(); }
        }
        rect(g, c, X0, base - 2, W, 900);
      };
      ridge(720, 420, 300, p.far, '#f7feff'); ridge(860, 300, 230, p.mid, '#d3f0f7');
      // cave roof where the icicles form
      g.fillStyle = p.mid; g.beginPath(); g.moveTo(X0, -700); g.lineTo(X0, 20);
      for (let x = X0; x < X0 + W; x += 36) { g.lineTo(x + 18, 24 + r() * 62); g.lineTo(x + 36, 10 + r() * 14); }
      g.lineTo(X0 + W, -700); g.fill();
    },
    orbit(g, p, r, X0, W) {
      g.fillStyle = '#e9e4ff';
      for (let i = 0; i < 260; i++) { g.globalAlpha = 0.25 + r() * 0.7; const z = 1 + r() * 2.6; g.fillRect(X0 + r() * W, -500 + r() * 1700, z, z); }
      g.globalAlpha = 1;
      g.fillStyle = '#e0527a'; disc(g, 1120, 300, 190); g.fill();
      g.save(); disc(g, 1120, 300, 190); g.clip(); g.fillStyle = '#b63a72';
      for (const [y, h] of [[180, 26], [262, 46], [360, 22], [420, 50]]) g.fillRect(900, y, 460, h);
      g.restore();
      g.strokeStyle = '#ffb3a1'; g.lineWidth = 13; g.beginPath(); g.ellipse(1120, 300, 300, 54, -0.28, -0.12, Math.PI + 0.12); g.stroke();
      // derelict station
      g.fillStyle = p.far;
      g.fillRect(90, 560, 420, 34); g.fillRect(180, 470, 80, 220); g.fillRect(350, 500, 46, 160);
      for (const x of [110, 420]) for (let i = 0; i < 3; i++) g.fillRect(x, 400 + i * 48, 66, 40);
      rect(g, p.far, 300, 240, 8, 330); g.beginPath(); g.arc(304, 240, 40, 0.3, 2.6); g.fill();
      rect(g, p.mid, X0, 1010, W, 700);
    },
    market(g, p, r, X0, W) {
      g.fillStyle = '#ffe9b8'; disc(g, 1230, 170, 62); g.fill(); g.fillStyle = p.sky[0]; disc(g, 1258, 152, 54); g.fill();
      // tiled roofs, far then near
      const roofs = (base, h, c) => {
        for (let x = X0; x < X0 + W;) {
          const w = 170 + r() * 130, k = h * (0.7 + r() * 0.5);
          g.fillStyle = c; g.fillRect(x + 14, base - k, w - 28, k + 900);
          poly(g, [[x - 16, base - k + 12], [x + 24, base - k - 42], [x + w - 24, base - k - 42], [x + w + 16, base - k + 12]]); g.fill();
          x += w + 6;
        }
      };
      roofs(640, 250, p.far);
      g.fillStyle = '#ffc46b'; for (let i = 0; i < 46; i++) g.fillRect(X0 + r() * W, 470 + r() * 170, 13, 17);
      roofs(800, 200, p.mid);
      // strings of lanterns
      for (const [x0, x1, y, sag] of [[-420, 330, 165, 85], [330, 1020, 165, 100], [1020, 1980, 165, 115]]) {
        rect(g, INK, x1 - 5, y - 12, 10, 800); // the pole between two strings
        g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo((x0 + x1) / 2, y + sag * 2, x1, y); g.stroke();
        const n = Math.round((x1 - x0) / 92);
        for (let i = 1; i < n; i++) {
          const t = i / n, x = NR.lerp(x0, x1, t), ly = y + sag * 4 * t * (1 - t) + 22;
          g.fillStyle = ['#ff6b4a', '#ffc14d', '#ff8fa8'][i % 3]; g.beginPath(); g.ellipse(x, ly, 17, 20, 0, 0, TAU); g.fill();
          rect(g, INK, x - 8, ly - 22, 16, 5); rect(g, INK, x - 8, ly + 17, 16, 5);
        }
      }
      rect(g, p.mid, X0, 860, W, 900);
    },
    metro(g, p, r, X0, W) {
      // tiled hall with arches
      g.strokeStyle = p.sky[0]; g.lineWidth = 3; g.globalAlpha = 0.6;
      for (let y = 280; y < 700; y += 34) { g.beginPath(); g.moveTo(X0, y); g.lineTo(X0 + W, y); g.stroke(); }
      for (let x = X0; x < X0 + W; x += 68) { g.beginPath(); g.moveTo(x, 280); g.lineTo(x, 700); g.stroke(); }
      g.globalAlpha = 1;
      for (let x = -560; x < 2300; x += 440) {
        g.fillStyle = p.far; g.beginPath(); g.moveTo(x, 720); g.lineTo(x, 360); g.arc(x + 160, 360, 160, Math.PI, 0); g.lineTo(x + 320, 720); g.fill();
        g.fillStyle = p.mid; g.beginPath(); g.moveTo(x + 26, 720); g.lineTo(x + 26, 364); g.arc(x + 160, 364, 134, Math.PI, 0); g.lineTo(x + 294, 720); g.fill();
      }
      rect(g, '#d9503f', X0, 238, W, 26); rect(g, p.block, X0, 264, W, 6);
      // departure board: a stopped clock and lines of "text"
      rect(g, INK, 655, 60, 290, 128); rect(g, '#232b35', 663, 68, 274, 112);
      g.fillStyle = '#f2c230'; for (let i = 0; i < 4; i++) g.fillRect(760, 82 + i * 24, 90 + r() * 70, 10);
      disc(g, 712, 124, 33); g.fillStyle = '#f2f0e8'; g.fill(); g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.moveTo(712, 100); g.lineTo(712, 124); g.lineTo(728, 134); g.stroke();
      rect(g, INK, 690, -700, 8, 760); rect(g, INK, 902, -700, 8, 760);
      rect(g, '#5c6570', X0, 700, W, 900);
    },
    springs(g, p, r, X0, W) {
      g.fillStyle = '#fff2dc'; disc(g, 420, 250, 96); g.fill();
      const hill = (base, h, step, c) => {
        g.fillStyle = c; g.beginPath(); g.moveTo(X0, 1700);
        for (let x = X0; x <= X0 + W; x += step) g.quadraticCurveTo(x + step * 0.5, base - h * (0.5 + r() * 0.8), x + step, base - h * 0.2 * r());
        g.lineTo(X0 + W, 1700); g.fill();
      };
      hill(560, 360, 520, p.far);
      // bath house on the slope
      rect(g, p.mid, 1120, 400, 250, 190); g.fillStyle = p.mid;
      poly(g, [[1080, 408], [1150, 330], [1340, 330], [1410, 408]]); g.fill(); poly(g, [[1130, 332], [1180, 278], [1310, 278], [1360, 332]]); g.fill();
      g.fillStyle = '#ffd98a'; for (const x of [1146, 1206, 1266, 1326]) g.fillRect(x, 440, 26, 44);
      hill(740, 260, 380, p.mid);
      // terraced pools
      for (const [x, y, w] of [[-260, 700, 420], [520, 742, 620], [1440, 690, 460]]) {
        g.fillStyle = '#fbeede'; g.beginPath(); g.ellipse(x + w / 2, y, w / 2 + 14, 25, 0, 0, TAU); g.fill();
        g.fillStyle = '#79cfc6'; g.beginPath(); g.ellipse(x + w / 2, y, w / 2, 17, 0, 0, TAU); g.fill();
      }
      g.globalAlpha = 0.3; g.fillStyle = '#fff'; for (let i = 0; i < 26; i++) { disc(g, X0 + r() * W, 420 + r() * 260, 24 + r() * 50); g.fill(); } g.globalAlpha = 1;
    },
    gale(g, p, r, X0, W) {
      const cloud = (x, y, s, c) => {
        g.fillStyle = c;
        for (const [a, b, q] of [[-1.3, 0.1, 0.6], [-0.6, -0.25, 0.85], [0.25, -0.4, 1], [1.1, -0.05, 0.7], [1.7, 0.2, 0.45]]) { disc(g, x + a * s, y + b * s, q * s); g.fill(); }
        g.fillRect(x - 1.7 * s, y + 0.1 * s, 3.7 * s, 0.55 * s);
      };
      for (let i = 0; i < 9; i++) cloud(X0 + (i + r()) * (W / 9), 160 + r() * 260, 44 + r() * 46, p.sky[2]);
      // the balloon that holds the deck up
      g.fillStyle = INK; g.beginPath(); g.ellipse(800, 40, 566, 176, 0, 0, TAU); g.fill();
      g.save(); g.beginPath(); g.ellipse(800, 40, 560, 170, 0, 0, TAU); g.clip();
      rect(g, '#e8604c', 200, -150, 1200, 400); g.fillStyle = '#f7e7c8'; for (const [x, w] of [[330, 90], [520, 130], [770, 60], [940, 130], [1180, 90]]) g.fillRect(x, -150, w, 400);
      g.globalAlpha = 0.16; rect(g, INK, 200, 70, 1200, 200); g.restore(); g.globalAlpha = 1;
      g.strokeStyle = INK; g.lineWidth = 5;
      for (const [a, b] of [[330, 330], [560, 470], [1040, 1130], [1270, 1270]]) { g.beginPath(); g.moveTo(a, a < 400 || a > 1200 ? 140 : 190); g.lineTo(b, 704); g.stroke(); }
      for (let i = 0; i < 12; i++) cloud(X0 + (i + r()) * (W / 12), 880 + r() * 90, 80 + r() * 70, i % 2 ? p.far : p.mid);
      rect(g, p.mid, X0, 985, W, 800);
    },
    clock(g, p, r, X0, W) {
      const gear = (x, y, R, n, c, hole) => {
        g.fillStyle = c; g.beginPath();
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU, s = TAU / n; for (const [k, q] of [[0, 0.86], [0.2, 1], [0.5, 1], [0.7, 0.86]]) g.lineTo(x + Math.cos(a + s * k) * R * q, y + Math.sin(a + s * k) * R * q); }
        g.closePath(); g.fill(); g.fillStyle = hole;
        for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + R; disc(g, x + Math.cos(a) * R * 0.5, y + Math.sin(a) * R * 0.5, R * 0.17); g.fill(); }
        disc(g, x, y, R * 0.14); g.fill();
      };
      gear(250, 250, 210, 18, p.far, p.sky[1]); gear(560, 90, 130, 12, p.sky[2], p.sky[0]); gear(1390, 330, 240, 20, p.far, p.sky[1]); gear(1130, 70, 120, 12, p.sky[2], p.sky[0]);
      gear(-210, 470, 240, 20, p.sky[2], p.sky[1]); gear(1840, 560, 260, 20, p.sky[2], p.sky[1]); gear(20, 690, 150, 14, p.far, p.sky[2]);
      // the great dial, seen from behind
      g.strokeStyle = p.mid; g.lineWidth = 20; disc(g, 800, 455, 268); g.stroke(); g.lineWidth = 7; disc(g, 800, 455, 238); g.stroke();
      for (let i = 0; i < 12; i++) { g.save(); g.translate(800, 455); g.rotate((i / 12) * TAU); rect(g, p.mid, -6, -262, 12, i % 3 ? 22 : 42); g.restore(); }
      for (const x of [-420, 40, 1540, 2000]) rect(g, p.mid, x, -700, 34, 2000);
      rect(g, p.mid, X0, 880, W, 900);
    },
    period(g, p, r, X0, W) { // a classroom after hours
      g.strokeStyle = p.sky[2]; g.lineWidth = 3; for (let x = X0; x < X0 + W; x += 90) { g.beginPath(); g.moveTo(x, -700); g.lineTo(x, 900); g.stroke(); }
      // windows, with the low sun outside
      for (const x of [-420, -120, 1440, 1740]) {
        rect(g, INK, x - 8, 120, 236, 336); rect(g, '#ffb867', x, 128, 220, 320); g.fillStyle = '#ffe1a0'; disc(g, x + 120, 340, 50); g.fill();
        rect(g, '#d97a4e', x, 390, 220, 58); rect(g, '#fff6e4', x + 105, 128, 10, 320); rect(g, '#fff6e4', x, 280, 220, 10);
      }
      // the board
      rect(g, INK, 372, 92, 856, 366); rect(g, p.mid, 380, 100, 840, 350); rect(g, p.far, 398, 118, 804, 314);
      g.globalAlpha = 0.14; g.fillStyle = '#fff'; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(430 + r() * 720, 160 + r() * 230, 60 + r() * 90, 14 + r() * 20, -0.3, 0, TAU); g.fill(); } g.globalAlpha = 1;
      g.textAlign = 'center'; g.fillStyle = '#f4f1e4'; g.font = `64px ${SIGN}`; g.fillText('LAST PERIOD', 800, 205);
      g.font = '700 30px "Barlow Semi Condensed", "Arial Narrow", sans-serif'; g.fillStyle = '#ffd98a'; g.fillText('Homework: survive', 800, 250); g.textAlign = 'left';
      g.strokeStyle = '#f4f1e4'; g.lineWidth = 4; // two doodles fighting
      for (const [x, d] of [[470, 1], [590, -1]]) { g.beginPath(); g.arc(x, 318, 15, 0, TAU); g.moveTo(x, 333); g.lineTo(x, 372); g.lineTo(x - 16, 404); g.moveTo(x, 372); g.lineTo(x + 16, 404); g.moveTo(x, 344); g.lineTo(x + 38 * d, 338); g.stroke(); }
      g.beginPath(); for (let i = 0; i < 40; i++) g.lineTo(990 + i * 4.4, 350 + Math.sin(i * 0.42) * 34); g.moveTo(985, 350); g.lineTo(1172, 350); g.stroke();
      rect(g, p.mid, 380, 450, 840, 16);
      disc(g, 800, 30, 46); inked(g, '#fff6e4', 9); g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(800, 30); g.lineTo(800, -2); g.moveTo(800, 30); g.lineTo(778, 42); g.stroke();
      // lockers along the wall
      for (let x = X0, i = 0; x < X0 + W; x += 74, i++) { rect(g, INK, x, 520, 74, 400); rect(g, i % 5 ? '#4f86a6' : '#e0785f', x + 3, 523, 68, 400); g.fillStyle = INK; g.globalAlpha = 0.45; for (let k = 0; k < 3; k++) g.fillRect(x + 18, 546 + k * 12, 38, 5); g.fillRect(x + 56, 630, 7, 26); g.globalAlpha = 1; }
      rect(g, '#8a5a34', X0, 800, W, 900);
    },
    bowl(g, p, r, X0, W) { // the inside of an enormous ramen bowl
      for (let x = X0 + 60; x < X0 + W; x += 300) { // paper lanterns in the shop behind
        rect(g, INK, x - 2, -700, 5, 760); g.beginPath(); g.ellipse(x, 110, 62, 74, 0, 0, TAU); inked(g, '#ff7a4d', 7);
        g.strokeStyle = '#c94a2f'; g.lineWidth = 3; for (const k of [-0.5, 0, 0.5]) { g.beginPath(); g.ellipse(x, 110 + k * 74, 62 * Math.sqrt(1 - k * k), 8, 0, 0, Math.PI); g.stroke(); }
        rect(g, INK, x - 26, 32, 52, 12); rect(g, INK, x - 26, 178, 52, 12);
      }
      rect(g, p.mid, X0, 900, W, 800);
      g.beginPath(); g.ellipse(800, 560, 742, 130, 0, 0, TAU); inked(g, '#fff1d6', 12);
      g.beginPath(); g.ellipse(800, 566, 690, 106, 0, 0, TAU); inked(g, '#8f2a27', 6);
      g.beginPath(); g.moveTo(58, 566); g.quadraticCurveTo(120, 1250, 800, 1260); g.quadraticCurveTo(1480, 1250, 1542, 566); g.lineTo(1490, 566); g.ellipse(800, 566, 690, 106, 0, 0, Math.PI); g.closePath(); g.fillStyle = '#7b211f'; g.fill();
      g.strokeStyle = '#ffd98a'; g.lineWidth = 7; g.globalAlpha = 0.5; // the square spiral every ramen bowl has
      for (let x = 250; x < 1400; x += 130) { const y = 610 + 60 * Math.sqrt(Math.max(0, 1 - ((x - 800) / 700) ** 2)); g.beginPath(); for (const [a, b] of [[0, 70], [0, 0], [74, 0], [74, 52], [24, 52], [24, 24], [50, 24]]) g.lineTo(x - 37 + a, y + b); g.stroke(); }
      g.globalAlpha = 0.1; g.fillStyle = '#fff'; for (let i = 0; i < 18; i++) { disc(g, 160 + r() * 1280, 120 + r() * 380, 40 + r() * 70); g.fill(); } g.globalAlpha = 1;
    },
    lift(g, p, r, X0, W) { // the shaft, and the back wall of the car
      for (let y = -700, j = 0; y < 1600; y += 130, j++) { rect(g, p.far, X0, y, W, 12); g.fillStyle = p.mid; for (let x = X0; x < X0 + W; x += 200) g.fillRect(x + (j % 2 ? 100 : 0), y + 12, 6, 118); }
      for (const x of [60, 296, 1292, 1528]) { rect(g, INK, x - 4, -700, 22, 2400); rect(g, '#6d778c', x, -700, 14, 2400); }
      rect(g, INK, 322, 118, 956, 592); rect(g, '#8a6a4a', 330, 126, 940, 576); rect(g, '#a27e58', 330, 126, 940, 300);
      g.strokeStyle = '#6f5338'; g.lineWidth = 4; for (let x = 330; x <= 1270; x += 94) { g.beginPath(); g.moveTo(x, 126); g.lineTo(x, 700); g.stroke(); }
      rect(g, '#e2b04a', 330, 520, 940, 12); rect(g, INK, 330, 532, 940, 4);
      rect(g, INK, 700, -700, 12, 820); rect(g, INK, 888, -700, 12, 820); rect(g, '#59637a', 330, 92, 940, 30); rect(g, INK, 322, 118, 956, 6);
    },
    tug(g, p, r, X0, W) { // a festival at dusk
      g.fillStyle = '#ffd98a'; disc(g, 800, 560, 190); g.fill();
      const hill = (base, h, step, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(X0, 1700); for (let x = X0; x <= X0 + W; x += step) g.quadraticCurveTo(x + step / 2, base - h * (0.6 + r() * 0.7), x + step, base); g.lineTo(X0 + W, 1700); g.fill(); };
      hill(700, 250, 460, p.far); hill(830, 120, 300, '#37234f');
      // the crowd, one colour for each end
      for (let row = 0; row < 3; row++) for (let x = X0; x < X0 + W; x += 46) {
        const y = 800 + row * 52 + r() * 16, c = x < 800 ? ['#ff5a4e', '#ff8a6b', '#d93d46'] : ['#3f7cff', '#6bb0ff', '#2c5bd0'];
        g.fillStyle = c[Math.floor(r() * 3)]; disc(g, x + r() * 20, y, 19); g.fill(); g.fillRect(x - 12 + r() * 10, y + 14, 34, 90);
        if (r() < 0.16) { rect(g, INK, x, y - 74, 4, 66); rect(g, x < 800 ? '#ff5a4e' : '#3f7cff', x + 4, y - 74, 34, 22); }
      }
      rect(g, p.mid, X0, 950, W, 800);
      // the post the deck balances on
      poly(g, [[800, 668], [716, 1250], [884, 1250]]); inked(g, '#7a4a2a', 12); poly(g, [[800, 668], [772, 1250], [828, 1250]]); g.fillStyle = '#a56a3c'; g.fill();
    },
    testlab(g, p, r, X0, W) { // the owner's test map: a plain measuring grid
      g.strokeStyle = p.far; g.lineWidth = 2;
      g.beginPath();
      for (let x = Math.floor(X0 / 100) * 100; x < X0 + W; x += 100) { g.moveTo(x, -700); g.lineTo(x, 1600); }
      for (let y = -700; y < 1600; y += 100) { g.moveTo(X0, y); g.lineTo(X0 + W, y); }
      g.stroke();
      rect(g, p.mid, X0, 860, W, 900);
    }
  };

  function block(g, p, id, [x, y, w, h], belt) {
    rect(g, INK, x - 5, y - 5, w + 10, h + 10);
    rect(g, p.block, x, y, w, h);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.globalAlpha = 0.16; g.fillStyle = g.strokeStyle = p.edge; g.lineWidth = 5;
    if (id === 'yard') for (let i = x; i < x + w; i += 76) { g.strokeRect(i + 14, y + 44, 44, 58); g.strokeRect(i + 14, y + 134, 44, 58); }
    else if (id === 'ripcut') for (let i = y + 48; i < y + h; i += 34) { g.beginPath(); g.moveTo(x, i); g.lineTo(x + w, i); g.stroke(); }
    else if (id === 'market') for (let i = y + 40, k = 0; i < y + h; i += 30, k++) { g.beginPath(); g.moveTo(x, i); g.lineTo(x + w, i); for (let j = x + (k % 2 ? 34 : 0); j < x + w; j += 68) { g.moveTo(j, i); g.lineTo(j, i + 30); } g.lineWidth = 3; g.stroke(); }
    else if (id === 'gale') for (let i = x + 60; i < x + w; i += 116) { g.beginPath(); g.moveTo(i, y); g.lineTo(i, y + h); g.stroke(); }
    else if (id === 'springs') for (let i = y + 56; i < y + h; i += 46) { g.beginPath(); for (let j = x; j <= x + w; j += 40) g.lineTo(j, i + Math.sin(j * 0.03 + i) * 8); g.stroke(); }
    else if (id === 'metro') for (let i = x + 14; i < x + w; i += 62) g.fillRect(i, y + 16, 34, 12);
    else if (id === 'period') for (let i = x; i < x + w; i += 118) { g.beginPath(); g.moveTo(i, y); g.lineTo(i, y + h); for (let j = y + 40 + ((i - x) % 236 ? 46 : 0); j < y + h; j += 92) { g.moveTo(i, j); g.lineTo(i + 118, j); } g.stroke(); }
    else if (id === 'bowl') for (let j = y + 60; j < y + h; j += 110) { g.strokeRect(x + 26, j, w - 52, 70); g.strokeRect(x + 46, j + 20, w - 92, 30); }
    else if (id === 'thinice') for (let i = x - 40; i < x + w; i += 84) { g.beginPath(); g.moveTo(i, y + h); g.lineTo(i + 60, y); g.stroke(); }
    else for (let i = x + 20; i < x + w; i += 48) { disc(g, i, y + 29, 4.5); g.fill(); }
    g.restore();
    if (!belt) rect(g, p.edge, x, y, w, id === 'thinice' ? 16 : 11);
  }

  /** Conveyor belts are animated, so they sit on top of the backdrop. */
  function belts(g, stage, tick) {
    for (const i in stage.belts || {}) {
      const [x, y, w] = stage.solids[i], v = stage.belts[i], run = tick > NR.C.COUNTDOWN ? tick - NR.C.COUNTDOWN : 0;
      rect(g, '#5d5a66', x, y, w, 15); rect(g, INK, x, y + 15, w, 4);
      g.save(); g.beginPath(); g.rect(x, y, w, 15); g.clip();
      g.fillStyle = '#f2b632'; const d = Math.sign(v), off = (((run * v) % 48) + 48) % 48;
      for (let k = x - 48 + off; k < x + w + 48; k += 48) { poly(g, [[k, y + 2], [k + 9, y + 2], [k + 9 + 8 * d, y + 7.5], [k + 9, y + 13], [k, y + 13], [k + 8 * d, y + 7.5]]); g.fill(); }
      g.restore();
    }
  }

  /** Planks that are something in particular. (x, y) is the top-left corner; the top is what you stand on. */
  const LOOKS = {
    desk(g, x, y, p) {
      for (const k of [16, p.w - 26]) rect(g, INK, x + k, y + 10, 10, 112);
      g.beginPath(); g.roundRect(x + 12, y + 12, p.w - 24, 24, 4); inked(g, '#8d98a3', 5);
      g.beginPath(); g.roundRect(x, y, p.w, 15, 4); inked(g, '#e6b36a', 7); rect(g, '#f7d195', x + 4, y + 2, p.w - 8, 4);
      g.save(); g.translate(x + p.w * 0.62, y + 24); g.rotate(-0.06); rect(g, '#fff6e4', -15, -6, 30, 16); rect(g, '#ff4b3e', -11, -2, 18, 3); g.restore();
    },
    cart(g, x, y, p, tick) { // the television on wheels
      rect(g, INK, x + 14, y + 10, 8, 100); rect(g, INK, x + p.w - 22, y + 10, 8, 100);
      g.beginPath(); g.roundRect(x + 34, y + 22, p.w - 68, 58, 8); inked(g, '#39424e', 6); rect(g, Math.floor(tick / 7) % 9 ? '#7fd0e8' : '#dff8f4', x + 42, y + 30, p.w - 84, 42);
      g.fillStyle = '#fff'; g.globalAlpha = 0.5; g.fillRect(x + 42, y + 30 + (tick * 0.7) % 38, p.w - 84, 4); g.globalAlpha = 1;
      rect(g, INK, x + 6, y + 86, p.w - 12, 9); for (const k of [20, p.w - 20]) { disc(g, x + k, y + 112, 10); inked(g, '#8d98a3', 5); }
      g.beginPath(); g.roundRect(x, y, p.w, 14, 4); inked(g, '#c9d1da', 7);
    },
    naruto(g, x, y, p) { // a slice of fish cake, seen from the edge
      g.beginPath(); for (let i = 0; i <= 12; i++) g.lineTo(x + (i / 12) * p.w, y + (i % 2 ? 3 : 0)); for (let i = 12; i >= 0; i--) g.lineTo(x + (i / 12) * p.w, y + 34 - (i % 2 ? 4 : 0)); g.closePath(); inked(g, '#fffaf0', 8);
      g.strokeStyle = '#ff7fa0'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i <= 30; i++) { const a = i * 0.36, q = 4 + i * 1.6; g.lineTo(x + p.w / 2 + Math.cos(a) * q * 1.5, y + 18 + Math.sin(a) * q * 0.2); } g.stroke(); g.lineCap = 'butt';
    },
    egg(g, x, y, p, tick) {
      const m = x + p.w / 2;
      g.save(); g.translate(m, y); if (p.shake) g.rotate(Math.sin(tick * 0.35) * 0.0016 * p.shake);
      g.beginPath(); g.moveTo(-p.w / 2, 0); g.bezierCurveTo(-p.w / 2, 88, p.w / 2, 88, p.w / 2, 0); g.closePath(); inked(g, '#f0d2a4', 8);
      g.beginPath(); g.roundRect(-p.w / 2, 0, p.w, 13, 6); g.fillStyle = '#fffaf0'; g.fill(); g.beginPath(); g.roundRect(-p.w * 0.26, 0, p.w * 0.52, 14, 6); g.fillStyle = '#ff9d2e'; g.fill(); g.fillStyle = '#ffc861'; g.fillRect(-p.w * 0.18, 2, p.w * 0.2, 4);
      g.restore();
    },
    nori(g, x, y, p) { g.beginPath(); g.rect(x, y, p.w, 15); inked(g, '#1f4a35', 7); g.strokeStyle = '#3d7a56'; g.lineWidth = 3; g.beginPath(); for (let i = 14; i < p.w; i += 19) { g.moveTo(x + i, y + 3); g.lineTo(x + i - 7, y + 12); } g.stroke(); },
    pork(g, x, y, p) {
      g.beginPath(); g.roundRect(x, y, p.w, 24, 11); inked(g, '#d98a6a', 8);
      g.strokeStyle = '#ffe3cf'; g.lineWidth = 5; g.beginPath(); for (const k of [8, 16]) { g.moveTo(x + 14, y + k); for (let i = 1; i <= 6; i++) g.lineTo(x + 14 + (i / 6) * (p.w - 28), y + k + (i % 2 ? 3 : -1)); } g.stroke();
      rect(g, '#8f4630', x + 12, y, p.w - 24, 4);
    },
    noodles(g, x, y, p, tick) { // a lifted bundle, ends trailing into the soup
      for (const [w, c] of [[9, INK], [5, '#ffe08a']]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let i = 0; i < 7; i++) { const a = x + 12 + (i / 6) * (p.w - 24); g.moveTo(a, y + 6); g.quadraticCurveTo(a + Math.sin(tick * 0.04 + i) * 9, y + 46, a + Math.sin(tick * 0.04 + i + 1) * 7, y + 62 + (i * 37) % 34); } g.stroke(); }
      g.beginPath(); g.roundRect(x, y, p.w, 19, 9); inked(g, '#ffd76a', 8);
      g.strokeStyle = '#d99a3e'; g.lineWidth = 2.5; g.beginPath(); for (const k of [6, 11, 15]) { g.moveTo(x + 8, y + k); g.lineTo(x + p.w - 8, y + k); } g.stroke();
    },
    weight(g, x, y, p) {
      rect(g, INK, x + p.w / 2 - 3, -900, 6, y + 900);
      g.beginPath(); g.rect(x, y, p.w, 58); inked(g, '#59637a', 8); rect(g, '#ffcf4a', x, y, p.w, 11);
      g.save(); g.beginPath(); g.rect(x, y + 36, p.w, 14); g.clip(); g.fillStyle = '#ffcf4a'; for (let i = -10; i < p.w; i += 26) { poly(g, [[x + i, y + 50], [x + i + 13, y + 50], [x + i + 23, y + 36], [x + i + 10, y + 36]]); g.fill(); } g.restore();
    },
    deck(g, x, y, p) {
      const m = x + p.w / 2, L = p.w / 2;
      g.save(); g.translate(m, y); g.transform(1, p.sl || 0, 0, 1, 0, 0);
      g.beginPath(); g.rect(-L, 0, p.w, 40); inked(g, '#a5673a', 12); rect(g, '#e9b872', -L, 0, p.w, 13);
      g.fillStyle = '#ff5a4e'; g.fillRect(-L, 0, 120, 13); g.fillStyle = '#3f7cff'; g.fillRect(L - 120, 0, 120, 13);
      g.strokeStyle = '#6f4024'; g.lineWidth = 4; g.beginPath(); for (let i = -L + 76; i < L; i += 76) { g.moveTo(i, 14); g.lineTo(i, 40); } g.stroke();
      disc(g, 0, 22, 15); inked(g, '#ffd166', 6); g.restore();
    }
  };

  function plank(g, id, p, tick) {
    const c = PAL[id], h = NR.PLANK_H;
    let { x, y } = p;
    if (p.shake) { x += Math.sin(tick * 2.1) * 2.4; y += Math.cos(tick * 2.7) * 1.2; }
    if (p.def.look && LOOKS[p.def.look]) { LOOKS[p.def.look](g, x, y, p, tick); return; }
    if (p.def.bounce) { // a striped awning
      const n = Math.round(p.w / 22), s = p.w / n;
      rect(g, INK, x - 4, y - 3, p.w + 8, 16);
      for (let i = 0; i < n; i++) {
        g.beginPath(); g.moveTo(x + i * s, y); g.lineTo(x + (i + 1) * s, y); g.lineTo(x + (i + 1) * s, y + 15); g.arc(x + (i + 0.5) * s, y + 15, s / 2, 0, Math.PI); g.closePath();
        inked(g, i % 2 ? '#fff3dc' : '#f2493d', 4);
      }
      return;
    }
    rect(g, INK, x - 4, y - 4 + 4, p.w + 8, h + 4);
    rect(g, c.plank2, x, y, p.w, h); rect(g, c.plank, x, y, p.w, h * 0.55);
    if (p.def.crumble) {
      g.strokeStyle = '#4d8fb8'; g.lineWidth = 2.5; g.beginPath();
      for (let i = 24; i < p.w; i += 46) { g.moveTo(x + i, y); g.lineTo(x + i + 8, y + 6); g.lineTo(x + i + 2, y + h); }
      g.stroke();
    } else if (p.def.period) { g.fillStyle = INK; for (const k of [12, p.w - 12]) { disc(g, x + k, y + h * 0.55, 3.5); g.fill(); } }
  }

  // ================================================================== hazards

  /** The elevator's doors, what is behind them, and the sign above. */
  function liftBack(g, z, tick) {
    const X = 560, Y = 240, W = 480, H = 460, open = Math.min(1, z.n ? z.t / 26 : 1, Math.max(0, z.left - 84) / 26);
    if (z.ride > 0.25) { g.fillStyle = '#ffe9a8'; g.globalAlpha = 0.75; for (const x of [10, 1560]) for (let i = 0; i < 4; i++) g.fillRect(x, ((i * 300 + tick * 34) % 1200) - 200, 30, 110); g.globalAlpha = 1; } // lamps rushing by
    rect(g, INK, X - 12, Y - 12, W + 24, H + 12);
    g.save(); g.beginPath(); g.rect(X, Y, W, H); g.clip();
    if (z.kind === 'lobby') {
      rect(g, '#f0d9a8', X, Y, W, H); rect(g, '#b5483f', X, Y + 380, W, 90); rect(g, '#e2b04a', X, Y + 372, W, 8);
      for (const x of [80, 400]) { rect(g, '#d8bd84', X + x - 26, Y, 52, 372); rect(g, '#7a4a2a', X + x - 22, Y + 310, 44, 62); g.fillStyle = '#3d7a56'; for (let i = -3; i <= 3; i++) { g.beginPath(); g.ellipse(X + x + i * 14, Y + 276 + Math.abs(i) * 8, 9, 44, i * 0.35, 0, TAU); g.fill(); } }
      g.beginPath(); g.rect(X + 170, Y + 270, 140, 102); inked(g, '#7a4a2a', 6); disc(g, X + 240, Y + 258, 12); inked(g, '#ffd166', 5);
    } else if (z.kind === 'moon') {
      rect(g, '#15122e', X, Y, W, H); g.fillStyle = '#fff'; for (let i = 0; i < 46; i++) g.fillRect(X + (i * 97) % W, Y + (i * 61) % 330, 2 + i % 3, 2 + i % 3);
      disc(g, X + 340, Y + 110, 58); g.fillStyle = '#4f9fd8'; g.fill(); g.fillStyle = '#5fc27e'; disc(g, X + 322, Y + 96, 20); g.fill(); disc(g, X + 360, Y + 128, 17); g.fill();
      g.fillStyle = '#b9b6cc'; g.beginPath(); g.ellipse(X + 240, Y + 470, 360, 120, 0, 0, TAU); g.fill(); g.fillStyle = '#928ead'; for (const [a, b, q] of [[110, 412, 30], [270, 386, 22], [390, 420, 36]]) { g.beginPath(); g.ellipse(X + a, Y + b, q, q * 0.35, 0, 0, TAU); g.fill(); }
    } else if (z.kind === 'flood') {
      rect(g, '#2f86b8', X, Y, W, H); rect(g, '#1f5f92', X, Y + 230, W, 240);
      for (let i = 0; i < 6; i++) { const d = i % 2 ? 1 : -1, x = X + (((i * 120 + tick * (1 + i * 0.2) * d) % 620) + 620) % 620 - 70, y = Y + 60 + i * 62; g.fillStyle = ['#ff9d5c', '#ffd166', '#ff8fa8'][i % 3]; g.beginPath(); g.ellipse(x, y, 25, 13, 0, 0, TAU); g.fill(); poly(g, [[x - 20 * d, y], [x - 40 * d, y - 13], [x - 40 * d, y + 13]]); g.fill(); g.fillStyle = INK; disc(g, x + 13 * d, y - 3, 2.6); g.fill(); }
    } else if (z.kind === 'arms') {
      rect(g, '#4a5462', X, Y, W, H); for (let j = 0; j < 4; j++) rect(g, INK, X, Y + 96 + j * 100, W, 10);
      ['mallet', 'bat', 'scatter', 'spear', 'blade', 'rattler', 'bat', 'mallet'].forEach((k, i) => { if (!WEAPON_ART[k]) return; g.save(); g.translate(X + 50 + (i % 4) * 108, Y + 72 + Math.floor(i / 4) * 200); g.scale(1.25, 1.25); WEAPON_ART[k](g, {}); g.restore(); });
    } else {
      rect(g, '#bfe6f2', X, Y, W, H); for (let i = 0; i < 6; i++) { rect(g, INK, X + 46 + i * 80, Y, 4, 50); g.beginPath(); g.roundRect(X + 28 + i * 80, Y + 50, 40, 130 + (i % 3) * 18, 16); inked(g, i % 2 ? '#e8788a' : '#f2a3a0', 5); }
      rect(g, '#f7feff', X, Y + 400, W, 80);
    }
    g.restore();
    const half = (W / 2) * (1 - open);
    if (half > 0) for (const s of [0, 1]) { const x = s ? X + W - half : X; rect(g, '#aeb7c6', x, Y, half, H); rect(g, '#8b95a8', s ? x : x + half - 14, Y, 14, H); rect(g, INK, s ? x - 2 : x + half - 2, Y, 4, H); }
    // the sign: this floor, and shortly before leaving, the next
    const soon = z.left < 260, flash = soon && Math.floor(tick / 12) % 2;
    g.beginPath(); g.roundRect(X + 50, Y - 100, W - 100, 72, 10); inked(g, '#161922', 8);
    g.textAlign = 'center'; g.font = `34px ${SIGN}`; g.fillStyle = flash ? '#ff6b4a' : '#ffcf4a';
    g.fillText(soon ? `NEXT: ${NR.FLOOR_NAMES[z.next].toUpperCase()}` : NR.FLOOR_NAMES[z.kind].toUpperCase(), X + W / 2, Y - 51); g.textAlign = 'left';
  }

  /** What fills the car on its floor: water, cold. Drawn over the fighters. */
  function liftFront(g, z, tick) {
    const y = NR.waterAt(z);
    if (y < 990) {
      const top = () => { g.beginPath(); g.moveTo(-900, 1700); for (let x = -900; x <= 2500; x += 25) g.lineTo(x, y + Math.sin(x * 0.016 + tick * 0.05) * 5 + Math.sin(x * 0.037 - tick * 0.07) * 3); g.lineTo(2500, 1700); g.closePath(); };
      g.globalAlpha = 0.42; g.fillStyle = '#2f9fd8'; top(); g.fill(); g.globalAlpha = 0.85; g.strokeStyle = '#dff6ff'; g.lineWidth = 5; g.stroke();
      g.globalAlpha = 0.5; g.fillStyle = '#eafaff'; for (let i = 0; i < 18; i++) { const k = (tick * 0.006 + i * 0.173) % 1; disc(g, (i * 211) % 1600, 900 - k * (900 - y), 3 + i % 5); g.fill(); } g.globalAlpha = 1;
    }
    if (z.kind === 'freeze') {
      const k = Math.min(1, z.t / 60, z.left / 110);
      g.globalAlpha = 0.16 * k; rect(g, '#9fe0ff', -900, -700, 3400, 2400); g.globalAlpha = k;
      rect(g, '#f7feff', 330, 696, 940, 14); g.fillStyle = '#f7feff'; for (let i = 0; i < 26; i++) { const x = 336 + i * 36; poly(g, [[x, 708], [x + 22, 708], [x + 11, 722 + (i * 13) % 22]]); g.fill(); }
      for (let i = 0; i < 44; i++) { disc(g, ((i * 139 + Math.sin(tick * 0.02 + i) * 30) % 1600 + 1600) % 1600, (i * 83 + tick * (1.2 + (i % 3) * 0.5)) % 950 - 30, 2 + i % 3); g.fill(); } g.globalAlpha = 1;
    }
  }

  /** Two giants hauling on a rope. The ribbon shows who is in trouble. */
  function tugBack(g, stage, tick, sv) {
    const k = sv[2], y = 150, strain = Math.sin(tick * 0.16) * 3 * (0.4 + Math.abs(k));
    for (const s of [-1, 1]) { // a red and a blue daruma
      const x = 800 + s * 690 + k * 46 + strain * s, c = s < 0 ? '#e8463c' : '#3a6fe0', dark = s < 0 ? '#b02f31' : '#274fae';
      g.save(); g.translate(x, 250); g.rotate(s * 0.1 + k * 0.05);
      g.beginPath(); g.ellipse(0, 0, 150, 160, 0, 0, TAU); inked(g, c, 12); g.beginPath(); g.ellipse(0, 70, 112, 66, 0, 0, TAU); g.fillStyle = dark; g.fill();
      g.beginPath(); g.ellipse(-s * 14, -34, 100, 74, 0, 0, TAU); inked(g, '#ffe9c9', 7);
      for (const e of [-1, 1]) { disc(g, -s * 14 + e * 40, -40, 23); inked(g, '#fff', 6); g.fillStyle = INK; disc(g, -s * 14 + e * 40 - s * 8, -36, 10); g.fill(); g.lineWidth = 11; g.strokeStyle = INK; g.beginPath(); g.moveTo(-s * 14 + e * 66, -84); g.lineTo(-s * 14 + e * 20, -70); g.stroke(); }
      rect(g, INK, -s * 14 - 26, 2, 52, 10); g.restore();
    }
    for (const [w, c] of [[24, INK], [14, '#e7c98f']]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(110 + k * 46, y + 130); g.quadraticCurveTo(800, y - 90 + strain * 2, 1490 + k * 46, y + 130); g.stroke(); }
    g.strokeStyle = '#b58f5a'; g.lineWidth = 3; g.setLineDash([10, 14]); g.lineDashOffset = -k * 120; g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
    const rx = 800 + k * 300, ry = y + 20 + ((rx - 800) / 690) ** 2 * 110; // the ribbon
    poly(g, [[rx - 15, ry], [rx + 15, ry], [rx + 20, ry + 70 + strain], [rx, ry + 54], [rx - 20, ry + 70 + strain]]); inked(g, Math.abs(k) < 0.08 ? '#ffd166' : k < 0 ? '#ff5a4e' : '#3f7cff', 7);
    g.strokeStyle = INK; g.lineWidth = 7; g.globalAlpha = 0.55; // struts under the platforms, down to the deck
    const deck = { ...stage.planks[0], ...NR.plankAt(stage.planks[0], tick, sv) };
    for (const p of stage.planks) if (p.lever) { const a = NR.plankAt(p, tick, sv), m = p.x + p.w / 2; g.beginPath(); for (const e of [-1, 1]) { g.moveTo(m + e * (p.w / 2 - 14), a.y + 8); g.lineTo(m + e * 22, NR.surfaceY(deck, m)); } g.stroke(); }
    g.globalAlpha = 1;
  }

  function ruler(g, h, z, tick) {
    if (z.warn) { // lights out, except over the row that is about to get it
      g.globalAlpha = 0.5 * Math.min(1, z.warn * 6); rect(g, '#0d0a1c', -900, -700, 900 + z.x, 2400); rect(g, '#0d0a1c', z.x + z.w, -700, 1700, 2400);
      g.globalAlpha = 0.16 + 0.16 * Math.abs(Math.sin(tick * (0.08 + z.warn * 0.16))); rect(g, '#ff4b3e', z.x, -700, z.w, 1430); g.globalAlpha = 1;
      const c = Math.floor(tick / 8) % 2 ? '#ff4b3e' : '#ffd23e'; for (let i = 0; i < 5; i++) { const x = z.x + (i + 0.5) * (z.w / 5); poly(g, [[x - 13, 704], [x + 13, 704], [x, 724]]); inked(g, c, 5); }
    }
    const ring = z.warn && z.warn < 0.75 ? Math.sin(tick * 1.9) * 5 : 0; // the bell
    disc(g, 1334 + ring, 210, 34); inked(g, z.warn ? '#ff4b3e' : '#c94a3f', 8); disc(g, 1334 + ring, 210, 10); g.fillStyle = INK; g.fill();
    const peek = z.warn > 0.3 ? Math.min(1, (z.warn - 0.3) * 3) * 130 : 0;
    const bottom = z.down ? NR.lerp(-40 + peek, 726, z.down) : peek ? -40 + peek : -999;
    if (bottom < -60) return;
    const w = z.w - 28, x = z.x + 14 + (z.warn ? Math.sin(tick * 1.3) * 3 : 0);
    g.beginPath(); g.rect(x, bottom - 1500, w, 1500); inked(g, '#f2c14a', 12); rect(g, '#ffdc80', x + 8, bottom - 1500, 24, 1494); rect(g, '#b5813a', x, bottom - 12, w, 12);
    g.fillStyle = INK; g.font = `30px ${SIGN}`;
    for (let i = 0; i < 46; i++) { const ty = bottom - 34 - i * 32, l = i % 5 ? 30 : 58; g.fillRect(x + w - l, ty, l, 5); if (l > 30) g.fillText(String(i / 5 + 1), x + w - 100, ty + 12); }
  }

  function sticks(g, h, z, tick) {
    const mid = z.x + z.w / 2;
    if (z.warn) { // a shadow where they are going to strike
      g.globalAlpha = 0.14 + z.warn * 0.2; rect(g, '#140f1c', z.x, -700, z.w, 1480); g.globalAlpha = 1;
      const s = 1 + (1 - z.warn) * 1.3; g.strokeStyle = Math.floor(tick / 7) % 2 ? '#ff4b3e' : '#ffd23e'; g.lineWidth = 6; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(mid + d * 42 * s, 150); g.lineTo(mid + d * 42 * s, 100); g.lineTo(mid + d * 20 * s, 100); g.stroke(); }
    }
    const hang = z.warn ? Math.min(1, z.warn * 2.5) : 0;
    const tip = z.down ? NR.lerp(90, 790, z.down) : hang ? -60 + hang * 150 : -999; if (tip < -80) return;
    const gap = z.warn ? 34 : 13; // open while they wait, shut when they strike
    for (const d of [-1, 1]) {
      poly(g, [[mid + d * gap - 8, tip], [mid + d * gap + 8, tip], [mid + d * (gap + 46) + 17, tip - 1300], [mid + d * (gap + 46) - 17, tip - 1300]]); inked(g, '#c8372f', 9);
      poly(g, [[mid + d * gap - 8, tip], [mid + d * gap + 8, tip], [mid + d * (gap + 3) + 9, tip - 84], [mid + d * (gap + 3) - 9, tip - 84]]); g.fillStyle = '#ffd98a'; g.fill();
    }
  }

  function broth(g, h, tick) {
    const x0 = h.x - 4, x1 = h.x + h.w + 4, wave = (x, dy) => h.y + dy + Math.sin(x * 0.017 + tick * 0.035) * 4 + Math.sin(x * 0.041 - tick * 0.05) * 2;
    for (const [dy, c] of [[-7, '#ffe0a0'], [0, '#e8973a'], [40, '#cf7626'], [96, '#ab5a1c']]) { g.fillStyle = c; g.beginPath(); g.moveTo(x0, 1260); for (let x = x0; x <= x1; x += 21) g.lineTo(x, wave(x, dy)); g.lineTo(x1, wave(x1, dy)); g.lineTo(x1, 1260); g.fill(); }
    g.globalAlpha = 0.75;
    for (let i = 0; i < 22; i++) { // oil and spring onion
      const x = x0 + 30 + ((i * 173 + tick * 0.12) % (h.w - 50)), y = wave(x, 16 + (i * 29) % 74);
      g.strokeStyle = i % 3 ? '#ffd27a' : '#6fbf5a'; g.lineWidth = i % 3 ? 3 : 5; g.beginPath(); g.ellipse(x, y, i % 3 ? 13 + i % 9 : 10, i % 3 ? 5 : 6, 0, 0, TAU); g.stroke();
    }
    g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 12; // steam
    for (let i = 0; i < 7; i++) { const k = (tick * 0.004 + i * 0.143) % 1, x = 290 + i * 170, y = 760 - k * 330; g.globalAlpha = 0.17 * Math.sin(k * Math.PI); g.beginPath(); for (let j = 0; j < 9; j++) g.lineTo(x + Math.sin(j * 0.7 + tick * 0.03 + i) * 16, y - j * 13); g.stroke(); }
    g.globalAlpha = 1; g.lineCap = 'butt';
  }

  function hazardBack(g, h, tick, sv) {
    if (h.type === 'floors') { liftBack(g, NR.hazardAt(h, tick, sv), tick); return; }
    if (h.type === 'tug') { tugBack(g, NR.STAGES.tug, tick, sv || NR.NO_SV); return; }
    if (h.type !== 'ball') return;
    const z = NR.hazardAt(h, tick);
    g.strokeStyle = INK; g.lineWidth = 9; g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(z.x, z.y); g.stroke();
    g.strokeStyle = '#8d8798'; g.lineWidth = 4; g.setLineDash([11, 7]); g.stroke(); g.setLineDash([]);
    g.fillStyle = INK; disc(g, z.x, z.y, z.r + 5); g.fill();
    g.fillStyle = '#4c4560'; disc(g, z.x, z.y, z.r); g.fill();
    g.fillStyle = '#7a7191'; disc(g, z.x - 12, z.y - 14, z.r * 0.48); g.fill();
  }

  function geyser(g, h, z, tick) {
    const mid = h.x + h.w / 2, low = Math.min(h.y, 880); // those in the gaps come from below the screen
    if (h.y < 950) {
      g.fillStyle = INK; g.beginPath(); g.ellipse(mid, h.y + 4, h.w / 2 + 8, 11, 0, 0, TAU); g.fill();
      g.fillStyle = '#79cfc6'; g.beginPath(); g.ellipse(mid, h.y + 3, h.w / 2 + 2, 7, 0, 0, TAU); g.fill();
    }
    if (z.warn) for (let i = 0; i < 9; i++) { // bubbles, more and higher as it builds up
      const k = (tick * 0.04 + i * 0.37) % 1, x = mid + Math.sin(i * 2.4 + tick * 0.05) * h.w * 0.36, y = low - k * 90 * z.warn;
      g.globalAlpha = (1 - k) * (0.35 + z.warn * 0.65); g.fillStyle = INK; disc(g, x, y, 9 + z.warn * 4); g.fill(); g.fillStyle = '#dff8f4'; disc(g, x, y, 6 + z.warn * 4); g.fill();
    }
    g.globalAlpha = 1;
    if (!z.on) return;
    const wob = (y, s) => Math.sin(y * 0.045 + tick * 0.9 + s) * 5;
    for (const [pad, c] of [[6, INK], [0, '#79cfc6'], [-14, '#dff8f4']]) {
      g.fillStyle = c; g.beginPath();
      for (let y = h.y; y > z.y; y -= 24) g.lineTo(z.x - pad + wob(y, 0), y);
      for (let a = 0; a <= 8; a++) g.lineTo(mid + Math.cos(Math.PI + (a / 8) * Math.PI) * (h.w / 2 + 14 + pad), z.y + Math.sin(Math.PI + (a / 8) * Math.PI) * (26 + pad));
      for (let y = z.y; y < h.y; y += 24) g.lineTo(z.x + z.w + pad + wob(y, 2), y);
      g.fill();
    }
  }

  function train(g, h, z, tick) {
    const lit = z.warn > 0 && Math.floor(tick / 9) % 2 === 1;
    for (const x of [146, 1436]) { // signals at both ends
      rect(g, INK, x - 3, 668, 24, 74); rect(g, '#39424e', x + 5, 700, 8, 42);
      for (const [i, on] of [[0, lit], [1, z.warn > 0 && !lit]]) { g.fillStyle = on || z.on ? '#ff4b3e' : '#6b2a2a'; disc(g, x + 9, 680 + i * 18, 7); g.fill(); }
    }
    if (z.warn) { // arrows along the track show which way it will go
      g.fillStyle = '#ffd23e'; g.globalAlpha = lit ? 0.9 : 0.4;
      for (let i = 0; i < 6; i++) { const x = 300 + i * 200 + ((tick * 3) % 60) * z.dir; poly(g, [[x - 16 * z.dir, 694], [x + 12 * z.dir, 711], [x - 16 * z.dir, 728]]); inked(g, '#ffd23e', 5); }
      g.globalAlpha = 1;
    }
    if (!z.on) return;
    const { x, y, w } = z, H = z.h - 4, nose = z.dir > 0 ? x + w : x;
    g.beginPath(); g.roundRect(x, y, w, H, 16); inked(g, '#e9ecef', 12);
    g.save(); g.beginPath(); g.roundRect(x, y, w, H, 16); g.clip();
    rect(g, '#d9503f', x, y + H * 0.62, w, 15); rect(g, '#39424e', x, y + H - 12, w, 12);
    for (let i = x + 40; i < x + w - 60; i += 96) { rect(g, INK, i - 4, y + 18, 76, 44); rect(g, '#ffe9a8', i, y + 22, 68, 36); }
    g.fillStyle = INK; for (const k of [1 / 3, 2 / 3]) g.fillRect(x + w * k - 5, y, 10, H);
    g.restore();
    disc(g, nose - z.dir * 16, y + H * 0.76, 9); inked(g, '#fff6c8', 5);
    g.globalAlpha = 0.28; g.fillStyle = '#fff6c8'; poly(g, [[nose, y + H * 0.7], [nose + z.dir * 420, y - 10], [nose + z.dir * 420, y + H], [nose, y + H * 0.85]]); g.fill(); g.globalAlpha = 1;
  }

  function wind(g, h, z, tick) {
    const pull = z.push || z.dir * z.warn * 0.35, k = Math.abs(pull), way = pull < 0 ? -1 : 1;
    for (const x of [310, 1290]) { // flags show what is coming
      rect(g, INK, x - 4, 596, 8, 106);
      const at = (i, y) => g.lineTo(x + i * 10 * way * (0.25 + k * 0.75), y + i * 7 * (1 - k) + Math.sin(tick * (0.1 + k * 0.5) - i) * (i ? 2 + k * 4 : 0));
      g.beginPath(); for (let i = 0; i <= 6; i++) at(i, 600); for (let i = 6; i >= 0; i--) at(i, 628); g.closePath();
      inked(g, z.warn && Math.floor(tick / 8) % 2 ? '#ffd23e' : '#e8604c', 5);
    }
    if (!z.push) return;
    g.strokeStyle = '#ffffff'; g.lineCap = 'round'; g.lineWidth = 4; g.globalAlpha = k * 0.6; // streaks of air
    for (let i = 0; i < 26; i++) {
      const sp = 22 + (i * 7) % 13, x = ((i * 263 + tick * sp * way) % 2400 + 2400) % 2400 - 400, y = 60 + (i * 137) % 820;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - (60 + (i * 31) % 90) * pull, y + Math.sin(i) * 4); g.stroke();
    }
    g.globalAlpha = 1; g.lineCap = 'butt';
  }

  function hazardFront(g, h, tick, sv) {
    const z = NR.hazardAt(h, tick, sv);
    if (h.type === 'ruler') ruler(g, h, z, tick);
    if (h.type === 'sticks') sticks(g, h, z, tick);
    if (h.type === 'broth') broth(g, h, tick);
    if (h.type === 'floors') liftFront(g, z, tick);
    if (h.type === 'geyser') geyser(g, h, z, tick);
    if (h.type === 'train') train(g, h, z, tick);
    if (h.type === 'wind') wind(g, h, z, tick);
    if (h.type === 'saw') {
      g.save(); g.translate(z.x, z.y); g.rotate(tick * 0.32);
      const n = 14, path = (r) => { g.beginPath(); for (let i = 0; i < n; i++) { const a = (i / n) * TAU; g.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84); g.lineTo(Math.cos(a + 0.12) * r * 1.06, Math.sin(a + 0.12) * r * 1.06); } g.closePath(); };
      path(z.r + 5); g.fillStyle = INK; g.fill(); path(z.r); g.fillStyle = '#dfe3e8'; g.fill();
      g.fillStyle = '#a9b1bb'; disc(g, 0, 0, z.r * 0.56); g.fill(); g.fillStyle = '#ff4b3e'; disc(g, 0, 0, z.r * 0.26); g.fill();
      g.fillStyle = INK; g.fillRect(-4, -z.r * 0.14, 8, z.r * 0.28); g.restore();
    } else if (h.type === 'lava') {
      const wave = (dy, c, amp, sp) => {
        g.fillStyle = c; g.beginPath(); g.moveTo(-600, 1700);
        for (let x = -600; x <= 2200; x += 24) g.lineTo(x, z.y + dy + Math.sin(x * 0.014 + tick * sp) * amp + Math.sin(x * 0.031 - tick * sp * 1.4) * amp * 0.5);
        g.lineTo(2200, 1700); g.fill();
      };
      wave(-9, '#ffd23e', 5, 0.035); wave(0, '#ff8a1f', 5, 0.035); wave(34, '#e84a1c', 7, 0.022); wave(84, '#a92a1e', 8, 0.016);
    } else if (h.type === 'laser') {
      const tall = z.h > z.w;
      if (z.warn) {
        g.globalAlpha = 0.25 + 0.55 * (Math.sin(tick * (0.2 + z.warn * 0.5)) * 0.5 + 0.5);
        g.fillStyle = '#ff5c8a'; if (tall) g.fillRect(z.x + z.w / 2 - 1.5, z.y, 3, z.h); else g.fillRect(z.x - 600, z.y + z.h / 2 - 1.5, z.w + 1200, 3);
        g.globalAlpha = 1;
      }
      if (z.on) {
        const j = Math.sin(tick * 1.7) * 3;
        for (const [pad, c] of [[9 + j, 'rgba(255,60,120,.35)'], [0, '#ff3c78'], [-6, '#fff0f5']]) {
          g.fillStyle = c; if (tall) g.fillRect(z.x - pad, z.y, z.w + pad * 2, z.h); else g.fillRect(z.x - 600, z.y - pad, z.w + 1200, z.h + pad * 2);
        }
      }
    }
  }

  // ================================================================== weapons

  /** Fill a path with a dark outline around it. */
  const inked = (g, fill, lw = 5) => { g.lineJoin = 'round'; g.lineWidth = lw; g.strokeStyle = INK; g.stroke(); g.fillStyle = fill; g.fill(); };
  const bar = (g, c, x, y, w, h, r = 3) => { g.beginPath(); g.roundRect(x, y, w, h, r); inked(g, c); };

  /** Each drawing points along +x with the main hand at the origin. */
  const WEAPON_ART = {
    bat(g) { poly(g, [[-6, -2.5], [18, -4], [40, -7], [46, -4], [46, 4], [40, 7], [18, 4], [-6, 2.5]]); inked(g, '#d99550'); rect(g, '#ff4b3e', -5, -2.6, 13, 5.2); },
    blade(g) { poly(g, [[8, -8], [38, -9], [40, 5], [8, 6]]); inked(g, '#e8edf2'); rect(g, '#b3bec9', 9, 2, 30, 3); g.fillStyle = INK; disc(g, 34, -4, 2.4); g.fill(); bar(g, '#7a3f24', -8, -3.5, 17, 7); },
    spear(g) { bar(g, '#c98846', -28, -2.5, 82, 5, 2); poly(g, [[50, -8], [74, 0], [50, 8], [55, 0]]); inked(g, '#e8edf2'); g.fillStyle = '#ff4b3e'; disc(g, 40, 0, 7); inked(g, '#ff4b3e'); disc(g, 27, 0, 6); inked(g, '#ffc21a'); },
    mallet(g) { bar(g, '#c98846', -10, -3, 48, 6); bar(g, '#8a5bd6', 30, -19, 26, 38, 5); rect(g, '#b48bf0', 34, -15, 6, 30); },
    whip(g, o) {
      bar(g, '#7a3f24', -9, -3.5, 19, 7);
      g.beginPath(); g.moveTo(9, 0);
      if (o.on) for (let i = 1; i <= 12; i++) g.lineTo(9 + i * 8.6, Math.sin(i * 1.15) * (6 - i * 0.35));
      else { g.bezierCurveTo(30, -12, 32, 16, 17, 15); g.bezierCurveTo(2, 14, 4, -2, 18, 2); g.bezierCurveTo(30, 6, 26, 24, 14, 24); }
      g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 9; g.stroke(); g.strokeStyle = '#ffdf94'; g.lineWidth = 4.6; g.stroke(); g.lineCap = 'butt';
    },
    pan(g) {
      bar(g, '#7a3f24', -9, -3, 30, 6); g.beginPath(); g.ellipse(36, 0, 17, 15, 0, 0, TAU); inked(g, '#59606d');
      g.fillStyle = '#3a404b'; g.beginPath(); g.ellipse(36, 0, 11.5, 10, 0, 0, TAU); g.fill(); g.strokeStyle = '#a7b0bd'; g.lineWidth = 2.2; g.beginPath(); g.arc(36, 0, 13.5, 3.5, 4.6); g.stroke();
    },
    fan(g) {
      const R = 45, A = 0.95;
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, -A, A); g.closePath(); inked(g, '#f7efe0');
      g.beginPath(); g.arc(0, 0, R, -A, A); g.arc(0, 0, R * 0.62, A, -A, true); g.closePath(); g.fillStyle = '#2aa7a0'; g.fill();
      g.strokeStyle = INK; g.lineWidth = 2; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos((i / 3) * A) * R, Math.sin((i / 3) * A) * R); g.stroke(); }
    },
    torch(g) { bar(g, '#3f7cff', -4, 1, 13, 17, 4); bar(g, '#c9d2dc', -6, -7, 22, 9); bar(g, '#8d98a3', 15, -5, 16, 5, 1); g.fillStyle = '#ffd23e'; disc(g, 34, -2.5, 2.8); g.fill(); rect(g, '#fff6e4', -1, 7, 7, 4); },
    mortar(g) { bar(g, '#7a3f24', -2, 2, 8, 13); bar(g, '#ff9fb2', -16, -9, 44, 17, 8); bar(g, '#fff6e4', 24, -12, 11, 23, 3); g.fillStyle = '#fff6e4'; for (const x of [-7, 3, 13]) { disc(g, x, -1, 2.6); g.fill(); } },
    bow(g, o) {
      g.lineCap = 'round'; g.beginPath(); g.arc(-14, 0, 30, -0.95, 0.95); g.strokeStyle = INK; g.lineWidth = 9.5; g.stroke(); g.strokeStyle = '#c43d2f'; g.lineWidth = 5; g.stroke();
      g.strokeStyle = '#fff6e4'; g.lineWidth = 2; g.beginPath(); g.moveTo(3.5, -24.4); g.lineTo(o.n === 0 ? 3.5 : -8, 0); g.lineTo(3.5, 24.4); g.stroke();
      if (o.n !== 0) { g.strokeStyle = INK; g.lineWidth = 6.5; g.beginPath(); g.moveTo(-8, 0); g.lineTo(28, 0); g.stroke(); g.strokeStyle = '#e9c27e'; g.lineWidth = 3; g.stroke(); }
      g.lineCap = 'butt';
    },
    pistol(g) { bar(g, '#5d5a66', -3, 0, 9, 13); bar(g, '#f4f0e6', -4, -6, 30, 8); bar(g, '#ffc21a', 6, -8, 9, 11, 4); },
    scatter(g) { bar(g, '#8c4a28', -15, -2, 19, 9, 4); bar(g, '#5d5a66', 2, -6, 38, 5, 1); bar(g, '#5d5a66', 2, -1, 38, 5, 1); bar(g, '#d99550', 13, 1, 13, 7); },
    rattler(g) { bar(g, '#2f9e7b', 9, 2, 8, 17, 2); bar(g, '#5d5a66', -3, 0, 8, 12); bar(g, '#48c79e', -9, -7, 34, 10); bar(g, '#5d5a66', 24, -5, 10, 5, 1); },
    disc(g) { bar(g, '#5d5a66', -4, 0, 9, 12); bar(g, '#ef7fb0', -8, -6, 26, 9); g.beginPath(); g.ellipse(25, -5, 13, 5, 0, 0, TAU); inked(g, '#e8edf2'); },
    rocket(g) { bar(g, '#5d5a66', 2, 3, 8, 12); bar(g, '#e36b2c', -18, -10, 48, 17, 7); poly(g, [[28, -8], [42, -14], [42, 11], [28, 5]]); inked(g, '#f7b23b'); g.beginPath(); g.arc(2, -10, 8, Math.PI, 0); g.lineWidth = 4; g.strokeStyle = INK; g.stroke(); },
    steel(g, o) {
      if (o.n === 1) steelBall(g, 0, 0, 0.6);
      else if (o.n === 2 || !o.n) { steelBall(g, -7.5, 0, 0.6); steelBall(g, 7.5, 0, 2); }
      else { steelBall(g, -7.5, 3, 0.6); steelBall(g, 7.5, 3, 2); steelBall(g, 0, -9, 1.2); } // a pile
    },
    // Tung Tung Tung Sahur's bat: long, thick, plain wood.
    sahurbat(g) {
      poly(g, [[-10, -4], [22, -6], [62, -11], [84, -11], [90, -6], [90, 6], [84, 11], [62, 11], [22, 6], [-10, 4]]); inked(g, '#c98a4b');
      g.strokeStyle = '#8a5a2e'; g.lineWidth = 2; g.lineCap = 'round';
      for (const [x0, x1, y] of [[28, 58, -3], [44, 80, 4], [64, 86, -6]]) { g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo((x0 + x1) / 2, y + 2, x1, y); g.stroke(); }
      g.fillStyle = '#8a5a2e'; g.beginPath(); g.ellipse(72, 1, 4, 2.6, 0, 0, TAU); g.fill();
    },
    // A piece of a bat, broken at both ends, glowing so it stands out from weapons.
    piece(g, o) {
      const t = (o.tick || 0) * 0.1;
      g.fillStyle = 'rgba(255, 214, 74, 0.35)'; disc(g, 0, 0, 20 + Math.sin(t) * 3); g.fill();
      poly(g, [[-15, -6], [-10, -3], [-14, 0], [-9, 3], [-14, 6], [12, 7], [9, 3], [15, 1], [10, -2], [14, -7]]); inked(g, '#d99550', 4);
      g.strokeStyle = '#8a5a2e'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(-6, -2); g.quadraticCurveTo(1, 0, 8, -3); g.stroke();
      g.fillStyle = '#fff6c2'; for (let i = 0; i < 3; i++) { const a = t * 0.7 + (i * TAU) / 3; disc(g, Math.cos(a) * 19, Math.sin(a) * 12, 1.8); g.fill(); }
    },
    bomb(g, o) {
      g.beginPath(); g.arc(0, 1, 12, 0, TAU); inked(g, '#f6ead2');
      g.strokeStyle = '#c9a877'; g.lineWidth = 2.2; for (const a of [-0.7, 0, 0.7]) { g.beginPath(); g.moveTo(a * 3, -10); g.quadraticCurveTo(a * 11, -6, a * 12, -1); g.stroke(); }
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -11); g.quadraticCurveTo(3, -17, 8, -17); g.stroke();
      if (o.fuse) {
        if (Math.floor(o.fuse / (o.fuse < 40 ? 3 : 8)) % 2) { g.globalAlpha = 0.6; g.fillStyle = '#ff4b3e'; disc(g, 0, 1, 12); g.fill(); g.globalAlpha = 1; }
        g.fillStyle = '#ffd23e'; disc(g, 8, -17, 3 + Math.random() * 3); g.fill();
      }
    }
  };
  /** One steel ball: grooves that whirl around it show the spin. */
  function steelBall(g, x, y, spin, r = 7.5) {
    g.save(); g.translate(x, y);
    disc(g, 0, 0, r); inked(g, '#9fb0b8', 4.5);
    g.save(); disc(g, 0, 0, r); g.clip(); g.rotate(spin);
    g.strokeStyle = '#51626c'; g.lineWidth = 1.7; g.lineCap = 'round';
    for (let i = 0; i < 3; i++) { g.rotate(TAU / 3); g.beginPath(); g.arc(r * 0.55, 0, r * 0.6, Math.PI * 0.75, Math.PI * 1.75); g.stroke(); }
    g.restore();
    g.fillStyle = '#f3f8fa'; disc(g, -r * 0.35, -r * 0.4, r * 0.24); g.fill();
    g.restore();
  }

  const CENTER = { whip: 14, pan: 22, fan: 24, torch: 11, mortar: 9, bow: 8, steel: 0, bat: 20, blade: 16, spear: 22, mallet: 24, pistol: 11, scatter: 12, rattler: 12, disc: 12, rocket: 12, bomb: 0, sahurbat: 40, piece: 0 };

  /** Draw a weapon. With o.center it is drawn around its middle (on the floor, in the HUD). */
  function weapon(g, k, x, y, a, o = {}) {
    g.save(); g.translate(x, y); g.rotate(a);
    if (o.flip) g.scale(1, -1);
    if (o.scale) g.scale(o.scale, o.scale);
    if (o.center) g.translate(-CENTER[k], 0);
    g.lineCap = 'butt';
    WEAPON_ART[k](g, o);
    g.restore();
  }

  function item(g, i) {
    if (i.c) { // parachute
      g.strokeStyle = INK; g.lineWidth = 2; g.beginPath();
      for (const d of [-26, -9, 9, 26]) { g.moveTo(i.x, i.y - 4); g.lineTo(i.x + d, i.y - 46); } g.stroke();
      g.beginPath(); g.moveTo(i.x - 30, i.y - 44); g.quadraticCurveTo(i.x, i.y - 88, i.x + 30, i.y - 44); g.quadraticCurveTo(i.x + 15, i.y - 52, i.x, i.y - 44); g.quadraticCurveTo(i.x - 15, i.y - 52, i.x - 30, i.y - 44); inked(g, '#fff6e4');
      g.fillStyle = '#ff4b3e'; g.beginPath(); g.moveTo(i.x - 10, i.y - 48); g.quadraticCurveTo(i.x, i.y - 82, i.x + 10, i.y - 48); g.fill();
    }
    if (i.e) g.globalAlpha = 0.5;
    weapon(g, i.k, i.x, i.y, i.a, { center: true, fuse: i.fu, n: i.n, flip: Math.cos(i.a) < 0 && i.k !== 'bomb', tick: performance.now() / 16 });
    g.globalAlpha = 1;
  }

  function prop(g, p) {
    const s = NR.PROPS[p.k].size, h = s / 2;
    g.save(); g.translate(p.x, p.y); g.rotate(p.a);
    if (p.k === 'crate') {
      g.beginPath(); g.roundRect(-h, -h, s, s, 3); inked(g, '#d99550', 7);
      g.strokeStyle = '#8c5427'; g.lineWidth = 5; g.strokeRect(-h + 5, -h + 5, s - 10, s - 10); g.beginPath(); g.moveTo(-h + 7, h - 7); g.lineTo(h - 7, -h + 7); g.stroke();
    } else {
      g.beginPath(); g.roundRect(-h * 0.82, -h, s * 0.82, s, 7); inked(g, '#ff4b3e', 7);
      rect(g, '#a8231d', -h * 0.82, -h * 0.5, s * 0.82, 4); rect(g, '#a8231d', -h * 0.82, h * 0.42, s * 0.82, 4);
      g.fillStyle = '#ffd23e'; poly(g, [[0, -8], [9, 8], [-9, 8]]); g.fill();
    }
    g.restore();
  }

  function shot(g, b, tick) {
    const a = Math.atan2(b.vy, b.vx);
    g.save(); g.translate(b.x, b.y);
    if (b.k === 'icicle') {
      if (!b.vy) g.translate(Math.sin(tick * 1.9) * 2, 0);
      poly(g, [[-9, -22], [9, -22], [0, 20]]); inked(g, '#f1fcff'); g.restore(); return;
    }
    if (b.k === 'ball') {
      const drill = b.m === NR.BALL.DRILL, spin = tick * (drill ? 1.1 : 0.75);
      if (!drill) { // streak behind it
        const v = Math.hypot(b.vx, b.vy) || 1, l = Math.min(34, v * 1.7);
        g.globalAlpha = 0.55; g.strokeStyle = '#d6f5d0'; g.lineWidth = 9; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 0); g.lineTo((-b.vx / v) * l, (-b.vy / v) * l); g.stroke(); g.globalAlpha = 1;
      }
      // Rings of spin, tighter in flight and flung wide while drilling
      g.strokeStyle = '#d6f5d0'; g.lineWidth = drill ? 3.5 : 2.2; g.lineCap = 'round';
      for (let i = 0; i < 3; i++) { const R = (drill ? 15 : 12) + i * (drill ? 6 : 2.5), a = spin * 0.6 + i * 2.1; g.beginPath(); g.arc(0, 0, R, a, a + 1.5); g.stroke(); }
      steelBall(g, 0, 0, spin, 8.5); g.restore(); return;
    }
    if (b.k === 'flame') {
      const k = NR.clamp(b.m / NR.SHOTS.flame.life, 0, 1), R = 6 + k * 13;
      g.globalAlpha = 1 - k * 0.65;
      g.fillStyle = k > 0.6 ? '#e8482a' : '#ff8a1f'; disc(g, 0, 0, R); g.fill();
      g.fillStyle = k > 0.6 ? '#ff8a1f' : '#ffe27a'; disc(g, -b.vx * 0.2, -b.vy * 0.2, R * 0.55); g.fill();
      g.restore(); g.globalAlpha = 1; return;
    }
    if (b.k === 'mochi') {
      const stuck = b.vx === 0 && b.vy === 0, hot = stuck && Math.floor(b.m / (b.m < 30 ? 3 : 7)) % 2, sw = stuck ? 1 + (1 - b.m / NR.SHOTS.mochi.stick) * 0.35 : 1;
      g.beginPath(); g.ellipse(0, 0, 11 * sw, (stuck ? 9 : 10) * sw, stuck ? 0 : a, 0, TAU); inked(g, hot ? '#ff4b3e' : '#fff6e4');
      g.fillStyle = '#ff9fb2'; disc(g, -3, -3, 3); g.fill(); g.restore(); return;
    }
    if (b.k === 'stick') {
      g.rotate(a); g.lineCap = 'round'; g.beginPath(); g.moveTo(-34, 0); g.lineTo(6, 0); g.strokeStyle = INK; g.lineWidth = 8; g.stroke(); g.strokeStyle = '#e9c27e'; g.lineWidth = 4; g.stroke();
      g.strokeStyle = '#c43d2f'; g.beginPath(); g.moveTo(-34, 0); g.lineTo(-22, 0); g.stroke(); g.restore(); return;
    }
    if (b.k === 'disc') { g.rotate(tick * 0.5); disc(g, 0, 0, 10); inked(g, '#e8edf2'); g.fillStyle = '#ef7fb0'; g.fillRect(-7, -2, 14, 4); g.restore(); return; }
    g.rotate(a);
    if (b.k === 'rocket') {
      g.fillStyle = '#ffd23e'; poly(g, [[-12, -5], [-26 - Math.random() * 14, 0], [-12, 5]]); g.fill();
      g.beginPath(); g.roundRect(-13, -6, 24, 12, 6); inked(g, '#f4f0e6'); g.fillStyle = '#ff4b3e'; g.fillRect(2, -6, 5, 12);
    } else {
      const l = b.k === 'pellet' ? 15 : 27;
      g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 8; g.beginPath(); g.moveTo(-l, 0); g.lineTo(0, 0); g.stroke();
      g.strokeStyle = '#ffe27a'; g.lineWidth = 4; g.stroke();
    }
    g.restore();
  }

  // ================================================================== fighters

  function noodle(g, r, m, e) {
    // A quadratic through the middle joint turns two bones into one bendy limb.
    g.moveTo(r.x, r.y); g.quadraticCurveTo(m.x * 1.5 - (r.x + e.x) * 0.25, m.y * 1.5 - (r.y + e.y) * 0.25, e.x, e.y);
  }

  function ribbon(g, pts, w, c) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [lw, col] of [[w + 5, INK], [w, c]]) {
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.stroke();
    }
  }

  /** Headgear, drawn relative to the head centre (radius 11) with the head upright. */
  function hat(g, skin, fc, spin) {
    const c = skin.accent, flat = (pts) => { poly(g, pts.map(([x, y]) => [x * fc, y])); inked(g, c, 4); };
    switch (skin.hat) {
      case 'headband':
        g.fillStyle = c; g.beginPath(); g.arc(0, 0, 11, Math.PI * 1.08, Math.PI * 1.92); g.arc(0, 0, 11, Math.PI * 1.8, Math.PI * 1.2, true); g.fill(); g.fillRect(-10.6, -6.5, 21.2, 4.6);
        break;
      case 'ninja': // everything covered but a slit for the eyes
        g.fillStyle = c; disc(g, 0, 0, 11.4); g.fill();
        g.save(); disc(g, 0, 0, 11); g.clip(); g.fillStyle = skin.body; g.fillRect(-12, -4.5, 24, 9.5); g.restore();
        break;
      case 'mohawk': flat([[-9, -6], [-13, -15], [-6, -13], [-4, -22], [1, -15], [6, -20], [7, -8]]); break;
      case 'propeller': {
        g.beginPath(); g.arc(0, -4, 10.5, Math.PI, 0); g.closePath(); inked(g, c, 4);
        g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -14); g.lineTo(0, -19); g.stroke();
        const w = 13 * Math.abs(Math.cos(spin)) + 2; g.beginPath(); g.ellipse(0, -20, w, 3, 0, 0, TAU); inked(g, '#ffd23e', 4);
        break;
      }
      case 'bowl': { // upside down, dinner still in it
        g.lineCap = 'round';
        for (const [lw, col] of [[5.5, INK], [2.6, '#ffe08a']]) {
          g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
          for (const [x, l] of [[-12, 9], [-8, 4], [9, 5], [12.5, 11]]) { g.moveTo(x, -6); g.quadraticCurveTo(x + 3, -6 + l * 0.5, x - 0.5, -6 + l); }
          g.stroke();
        }
        g.beginPath(); g.arc(0, -6, 14, Math.PI, 0); g.closePath(); inked(g, c, 4);
        g.beginPath(); g.rect(-5, -23, 10, 4); inked(g, c, 4);
        break;
      }
      case 'chef':
        g.beginPath(); g.arc(-6.5, -19, 6, 0, TAU); g.moveTo(13, -19); g.arc(6.5, -19, 6, 0, TAU); g.moveTo(6.5, -22); g.arc(0, -22, 6.5, 0, TAU); inked(g, c, 4);
        g.fillStyle = c; g.fillRect(-7, -22, 14, 8);
        g.beginPath(); g.rect(-9, -14, 18, 8); inked(g, c, 4);
        break;
      case 'crown': flat([[-10, -6], [-12, -19], [-5.5, -13], [0, -21], [5.5, -13], [12, -19], [10, -6]]); break;
      case 'tophat':
        g.beginPath(); g.rect(-8.5, -25, 17, 18); inked(g, c, 4);
        g.fillStyle = skin.body; g.fillRect(-8.5, -13, 17, 4);
        g.beginPath(); g.rect(-14, -9, 28, 4); inked(g, c, 4);
        break;
      case 'horns':
        for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 4, -10); g.quadraticCurveTo(s * 15, -11, s * 13, -22); g.quadraticCurveTo(s * 20, -10, s * 10, -4); g.closePath(); inked(g, c, 4); }
        break;
      case 'cat':
        for (const s of [-1, 1]) { poly(g, [[s * 2.5, -10], [s * 10.5, -20], [s * 11.5, -4]]); inked(g, skin.body, 4); poly(g, [[s * 5.5, -10.5], [s * 9.3, -15.5], [s * 9.8, -8]]); g.fillStyle = c; g.fill(); }
        break;
      case 'halo':
        for (const [lw, col] of [[7, INK], [3.2, c]]) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.ellipse(0, -20 + Math.sin(spin * 0.4) * 0.8, 10.5, 3.4, 0, 0, TAU); g.stroke(); }
        break;
    }
  }

  /** Eyes around (x, y). `shut` is a blink, `out` means knocked down. */
  function eyes(g, kind, x, y, shut, out) {
    const both = (fn) => { for (const s of [-1, 1]) { g.beginPath(); fn(x + s * 3.5, s); } };
    g.strokeStyle = g.fillStyle = INK; g.lineWidth = 2.4; g.lineCap = 'round';
    if (out) { both((ex) => { g.moveTo(ex - 2, y - 2); g.lineTo(ex + 2, y + 2); g.moveTo(ex + 2, y - 2); g.lineTo(ex - 2, y + 2); g.stroke(); }); return; }
    const h = shut ? 0.5 : 3;
    if (kind === 'shades') {
      g.beginPath(); g.moveTo(x - 9, y - 2.5); g.lineTo(x + 9, y - 2.5); g.stroke();
      both((ex) => { g.ellipse(ex, y - 0.5, 3.6, 3.4, 0, 0, Math.PI); g.lineTo(ex - 3.6, y - 2.6); g.lineTo(ex + 3.6, y - 2.6); g.fill(); });
      g.strokeStyle = '#ffffff'; g.lineWidth = 1.1; both((ex) => { g.moveTo(ex - 1.8, y + 0.8); g.lineTo(ex + 0.6, y - 1.6); g.stroke(); });
    } else if (kind === 'sleepy') both((ex) => { g.ellipse(ex, y, 2.6, shut ? 0.4 : 2.6, 0, 0, Math.PI); g.fill(); g.beginPath(); g.moveTo(ex - 2.8, y); g.lineTo(ex + 2.8, y); g.stroke(); });
    else if (kind === 'happy') both((ex) => { g.arc(ex, y + 1.2, 2.5, Math.PI, 0); g.stroke(); });
    else if (kind === 'wide' || kind === 'cyclops') {
      const one = kind === 'cyclops', r = one ? 5.6 : 3.7, eye = (ex) => {
        if (shut) { g.strokeStyle = INK; g.moveTo(ex - r, y); g.lineTo(ex + r, y); g.stroke(); return; }
        g.arc(ex, y, r, 0, TAU); g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
        g.beginPath(); g.arc(ex + x * 0.25, y + (y - 1) * 0.25, r * 0.48, 0, TAU); g.fillStyle = INK; g.fill();
      };
      if (one) { g.beginPath(); eye(x); } else both(eye);
    } else {
      both((ex) => { g.ellipse(ex, y, 1.9, h, 0, 0, TAU); g.fill(); });
      if (kind === 'angry') both((ex, s) => { g.moveTo(ex - s * 2.6, y - 2.6); g.lineTo(ex + s * 2.8, y - 5.4); g.stroke(); });
    }
  }

  function scarfKnot(g, c, x, y) {
    g.strokeStyle = c; g.lineWidth = 7; g.beginPath(); g.moveTo(x - 6, y - 2); g.lineTo(x + 6, y - 1); g.stroke();
  }

  /** Second colour on the body. Dashes measured from one end paint part of a limb. */
  function pattern(g, skin, P) {
    if (skin.pattern === 'plain') return;
    const shoulder = { x: P.neck.x, y: P.neck.y + 3 };
    const limbs = NR.LIMBS.map(([r, m, e]) => ({ leg: r === 'hip', r: r === 'neck' ? shoulder : P[r], m: P[m], e: P[e] }));
    const spine = (a, b) => { const at = (t) => [NR.lerp(P.neck.x, P.hip.x, t), NR.lerp(P.neck.y, P.hip.y, t)]; g.moveTo(...at(a)); g.lineTo(...at(b)); };
    const paint = (dash, path) => { g.setLineDash(dash); g.beginPath(); path(); g.stroke(); };
    g.strokeStyle = skin.accent; g.lineWidth = 7; g.lineCap = 'butt';
    if (skin.pattern === 'stripes') paint([4.5, 5.5], () => { spine(0.1, 1); for (const l of limbs) noodle(g, l.r, l.m, l.e); });
    g.lineCap = 'round';
    if (skin.pattern === 'socks') paint([8, 999], () => { for (const l of limbs) noodle(g, l.e, l.m, l.r); });
    if (skin.pattern === 'trousers') paint([24, 999], () => { spine(0.85, 1); for (const l of limbs) if (l.leg) noodle(g, l.r, l.m, l.e); });
    if (skin.pattern === 'vest') paint([17, 999], () => { spine(0.15, 0.95); });
    if (skin.pattern === 'vest') paint([6, 999], () => { for (const l of limbs) if (!l.leg) noodle(g, l.r, l.m, l.e); });
    g.setLineDash([]);
  }

  const WOOD = '#d39a5c', GRAIN = '#8a5a2e';

  /** Tung Tung Tung Sahur: a standing log with skinny arms and legs and a huge bat. */
  function sahur(g, f, rig, tick) {
    const P = rig.p, active = f.st === NR.ST.ACTIVE, color = rig.flash > 0 ? '#ffffff' : WOOD;
    g.save();
    g.translate(P.hip.x, P.hip.y); g.scale(1.18, 1.18); g.translate(-P.hip.x, -P.hip.y); // a little bigger than everyone
    if (f.inv && Math.floor(tick / 4) % 2) g.globalAlpha = 0.45;
    g.lineCap = 'round'; g.lineJoin = 'round';
    // Legs, then the bat, then the log in front of it, then the arms on top.
    const limbs = (legs) => {
      g.beginPath();
      for (const [r, m, e] of NR.LIMBS) if ((r === 'hip') === legs) noodle(g, r === 'neck' ? { x: P.neck.x, y: P.neck.y + 6 } : P[r], P[m], P[e]);
      g.strokeStyle = INK; g.lineWidth = 10; g.stroke(); g.strokeStyle = color; g.lineWidth = 5; g.stroke();
    };
    limbs(true);
    holding(g, f, rig, tick, color, null);
    g.lineCap = 'round'; g.lineJoin = 'round';

    // The log, from below the hips to above where the head would be.
    const up = Math.atan2(P.head.y - P.hip.y, P.head.x - P.hip.x) + Math.PI / 2, len = Math.hypot(P.head.x - P.hip.x, P.head.y - P.hip.y);
    g.save(); g.translate(P.hip.x, P.hip.y); g.rotate(up);
    const top = -len - 20, w = 17;
    g.beginPath(); g.roundRect(-w, top, w * 2, len + 30, [14, 14, 6, 6]); inked(g, color);
    if (!rig.flash) {
      g.strokeStyle = GRAIN; g.lineWidth = 1.8;
      for (const x of [-9, 1, 9]) { g.beginPath(); g.moveTo(x, top + 26); g.bezierCurveTo(x + 3, top + 40, x - 3, 0, x + 1, 6); g.stroke(); }
      g.fillStyle = GRAIN; g.beginPath(); g.ellipse(-6, -10, 3.2, 5, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(0, top + 3, w - 5, 3, 0, 0, TAU); g.stroke(); // the cut top
    }
    // Face: wide staring eyes under one long brow, and a small flat mouth.
    const fx = active ? Math.cos(f.aim) * 4 : 0, fy = top + 16;
    g.save(); g.translate(0, fy); g.scale(1.35, 1.35); eyes(g, 'wide', fx / 1.35, 0, rig.blink % 190 < 6, !active); g.restore();
    g.strokeStyle = INK; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath(); g.moveTo(fx - 12, fy - 9); g.quadraticCurveTo(fx, fy - 13, fx + 12, fy - 9); g.stroke();
    g.beginPath(); g.moveTo(fx - 4, fy + 11); g.lineTo(fx + 4, fy + 11); g.stroke();
    g.restore();

    limbs(false);
    g.restore();
  }

  /** A whole fighter. `f.skin` is a checked skin (see shared/skins.js). */
  function fighter(g, f, rig, tick) {
    if (f.sh) { sahur(g, f, rig, tick); return; }
    const P = rig.p, skin = f.skin, color = rig.flash > 0 ? '#ffffff' : skin.body;
    if (f.inv && Math.floor(tick / 4) % 2) g.globalAlpha = 0.45;
    const active = f.st === NR.ST.ACTIVE;

    if (skin.hat === 'headband' || skin.hat === 'ninja') ribbon(g, rig.tail, 4, skin.accent);

    // Limbs and spine: one pass of outline, one of colour, so joints merge cleanly.
    g.lineCap = 'round'; g.lineJoin = 'round';
    const body = () => {
      g.beginPath(); g.moveTo(P.hip.x, P.hip.y); g.lineTo(P.neck.x, P.neck.y); g.lineTo(P.head.x, P.head.y);
      for (const [r, m, e] of NR.LIMBS) noodle(g, r === 'neck' ? { x: P.neck.x, y: P.neck.y + 3 } : P[r], P[m], P[e]);
    };
    body(); g.strokeStyle = INK; g.lineWidth = 12.5; g.stroke();
    g.fillStyle = INK; disc(g, P.head.x, P.head.y, 14); g.fill();
    body(); g.strokeStyle = color; g.lineWidth = 7; g.stroke();
    if (!rig.flash) pattern(g, skin, P);
    g.fillStyle = color; disc(g, P.head.x, P.head.y, 11); g.fill();

    if (skin.hat === 'scarf') { ribbon(g, rig.tail.slice(0, 5), 6, skin.accent); scarfKnot(g, skin.accent, P.neck.x, P.neck.y); }

    // Face and headgear
    g.save(); g.translate(P.head.x, P.head.y);
    g.rotate(Math.atan2(P.head.y - P.neck.y, P.head.x - P.neck.x) + Math.PI / 2);
    hat(g, skin, f.fc, tick * (0.15 + Math.abs(f.vx) * 0.06 + (f.g ? 0 : 0.35)));
    eyes(g, skin.eyes, active ? Math.cos(f.aim) * 4.4 : 0, active ? Math.sin(f.aim) * 3 + 1 : 1, rig.blink % 190 < 6, !active);
    g.restore();

    holding(g, f, rig, tick, color, skin);
    g.globalAlpha = 1;
  }

  /** What a fighter has in hand, and the hand itself. */
  function holding(g, f, rig, tick, color, skin) {
    const P = rig.p, wpn = NR.WEAPONS[f.w], active = f.st === NR.ST.ACTIVE;
    if (wpn && wpn.returns) {
      if (active) { if (f.am > 1) steelBall(g, P.handB.x, P.handB.y - 5, -tick * 0.5); if (f.am > 0) steelBall(g, P.handA.x, P.handA.y - 5, tick * 0.5); }
    } else if (wpn && active) {
      let a = f.aim;
      const hand = P.handA, flip = f.fc < 0;
      if (f.ak && f.ak === f.w) a = NR.swingAngle(wpn, f.at, f.aa, f.fc);
      else if (wpn.kind === 'melee') a = NR.restAngle(wpn, f.aim, f.fc);
      if (wpn.kind === 'gun') a -= f.kk * 0.025 * f.fc;
      weapon(g, f.w, hand.x, hand.y, a, { flip: flip && f.w !== 'bomb', fuse: f.fu, on: f.ak === f.w && f.at >= wpn.wind - 2 && f.at < wpn.wind + wpn.act + 6, n: f.am });
      // Motion smear on the damaging part of a swing
      if (f.ak === f.w && !wpn.stab && f.at >= wpn.wind && f.at < wpn.wind + wpn.act + 2) {
        const from = NR.swingAngle(wpn, wpn.wind, f.aa, f.fc), sx = P.neck.x, sy = P.neck.y + 3;
        const alpha = g.globalAlpha;
        g.globalAlpha = alpha * 0.5; g.fillStyle = '#fffaf0'; g.beginPath();
        g.arc(sx, sy, wpn.reach + 6, from, a, f.fc < 0); g.arc(sx, sy, wpn.reach * 0.62, a, NR.lerp(from, a, 0.3), f.fc > 0); g.fill();
        g.globalAlpha = alpha;
      }
      g.fillStyle = skin && skin.pattern === 'socks' && !rig.flash ? skin.accent : color; disc(g, hand.x, hand.y, 4.6); g.fill();
    }
  }

  /** Just a head, for the HUD and menus. */
  function portrait(g, skin, x, y, scale) {
    g.save(); g.translate(x, y); g.scale(scale, scale);
    g.fillStyle = INK; disc(g, 0, 0, 14); g.fill(); g.fillStyle = skin.body; disc(g, 0, 0, 11); g.fill();
    if (skin.hat === 'scarf') { g.strokeStyle = INK; g.lineWidth = 11; g.lineCap = 'round'; g.beginPath(); g.moveTo(-9, 13); g.lineTo(9, 13); g.stroke(); g.strokeStyle = skin.accent; g.lineWidth = 6; g.stroke(); }
    hat(g, skin, 1, 0.4);
    eyes(g, skin.eyes, 3.5, 1, false, false);
    g.restore();
  }

  // ==================================================================== logo

  // Letters as single strokes on a 10 x 14 grid, so the title is made of noodles too.
  const GLYPH = {
    N: [[[0, 14], [0, 0], [9, 14], [9, 0]]],
    O: [[[5, 0], [0.6, 2], [0, 7], [0.6, 12], [5, 14], [9.4, 12], [10, 7], [9.4, 2], [5, 0]]],
    D: [[[0, 0], [0, 14], [5, 13.6], [9, 10.5], [9.4, 7], [9, 3.5], [5, 0.4], [0, 0]]],
    L: [[[0, 0], [0, 14], [7.5, 14]]],
    E: [[[8, 0], [0, 0], [0, 14], [8, 14]], [[0, 7], [6.5, 7]]],
    R: [[[0, 14], [0, 0], [6, 0], [9, 2], [9, 5.5], [6, 7.5], [0, 7.5]], [[4.5, 7.5], [9.5, 14]]],
    I: [[[0, 0], [0, 14]]],
    T: [[[0, 0], [10, 0]], [[5, 0], [5, 14]]]
  };
  const WIDTH = { N: 9, O: 10, D: 9.4, L: 7.5, E: 8, R: 9.5, I: 0, T: 10 };

  function logoLine(g, word, x, y, u, color, time) {
    g.lineCap = g.lineJoin = 'round';
    const paths = []; let cx = x;
    for (const ch of word) {
      for (const stroke of GLYPH[ch]) paths.push(stroke.map(([px, py]) => {
        const X = cx + px * u, Y = y + py * u;
        return [X + Math.sin(time * 1.7 + Y * 0.03 + X * 0.011) * u * 0.32, Y + Math.cos(time * 1.4 + X * 0.021) * u * 0.4];
      }));
      cx += (WIDTH[ch] + 5.2) * u;
    }
    for (const [lw, c] of [[5.6, INK], [3.3, color]]) {
      g.strokeStyle = c; g.lineWidth = lw * u; g.beginPath();
      for (const p of paths) p.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
      g.stroke();
    }
    return cx - x;
  }

  NR.art = { INK, PAL, stageBackdrop, belts, plank, hazardBack, hazardFront, weapon, item, prop, shot, fighter, portrait, logoLine };
})(globalThis.NR);
