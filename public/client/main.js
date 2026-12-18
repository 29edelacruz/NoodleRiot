/*
 * main.js: the app. Owns the frame loop and switches between three modes:
 *   menu    bots fight behind the menus (and preview the chosen stage)
 *   local   a LocalGame: everything runs in this tab
 *   online  an OnlineGame: the server runs the match
 */
(function (NR) {
  'use strict';

  const { C, ui } = NR;

  // ---- settings, kept in localStorage
  const DEFAULTS = { volume: 0.7, shake: true, numbers: true, fps: false, name: '', lastAddr: '', rumble: true, deadzone: 0.2, theme: 'broth', customTheme: null, skins: [], lobbyName: '', lobbySize: 4, touch: 'auto', touchSize: 1, ownerKey: '' };
  NR.settings = Object.assign({}, DEFAULTS);
  try { Object.assign(NR.settings, JSON.parse(localStorage.getItem('nr-settings') || '{}')); } catch (e) { /* defaults */ }
  // One skin per local player; null means the slot's default. Player 1's is also worn online.
  NR.settings.skins = NR.LOOKS.map((_, i) => { const s = (NR.settings.skins || [])[i]; return s ? NR.cleanSkin(s, i) : null; });
  NR.settings.lobbySize = NR.cleanSize(NR.settings.lobbySize);
  NR.settings.deadzone = NR.clamp(Number(NR.settings.deadzone) || 0.2, 0.05, 0.6);
  if (!Object.hasOwn(NR.touch.MODES, NR.settings.touch)) NR.settings.touch = 'auto';
  NR.settings.touchSize = NR.clamp(Number(NR.settings.touchSize) || 1, 0.7, 1.5);
  /** Does this browser have the owner's key? (See shared/owner.js.) */
  NR.hasOwnerKey = () => NR.isOwnerKey(NR.settings.ownerKey);
  /** Is this the game's owner, by key, or logged in with Formbar as one of the server's admins? */
  NR.isOwner = () => NR.hasOwnerKey() || !!(NR.app && NR.app.account && NR.app.account.admin);

  /** A random id for this browser, so a ban sticks to it as well as to its address. */
  NR.clientId = (() => {
    try {
      let id = localStorage.getItem('nr-id');
      if (!id || !/^[\w-]{8,64}$/.test(id)) { id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('nr-id', id); }
      return id;
    } catch (e) { return undefined; }
  })();
  NR.saveSettings = () => { try { localStorage.setItem('nr-settings', JSON.stringify(NR.settings)); } catch (e) { /* ignore */ } };

  NR.applyTheme();
  NR.touch.applySettings();

  const renderer = new NR.Renderer(document.getElementById('game'));
  const statsEl = document.getElementById('stats');

  const app = NR.app = {
    mode: 'menu', game: null, attract: null, servedBy: null, shareText: '',
    // online: the connection, whether this is the server's own PC, the list of lobbies, and the one we are in
    conn: null, owner: false, rooms: [], inLobby: false, creating: false, lobby: null,
    // the game's owner: admin on the server we are connected to, what the admin panel shows, and cheats
    // serverHash: whose key the server takes (not ours: it runs a different copy of the game)
    admin: false, adminData: null, cheats: 0, serverHash: null,
    localSetup: { slots: [NR.touch.wanted() ? { device: 'touch' } : { device: 'wasd', mouse: true }, { bot: 'normal' }, null, null], stage: 'random', rules: { mode: 'rounds', target: 3 } }
  };

  /** Screen position of a fighter's shoulder, for mouse aiming. */
  const aimFrom = (f) => renderer.toScreen(f.x, f.y + C.SHOULDER_Y);

  // ------------------------------------------------------------- menu backdrop

  app.previewStage = (stage) => {
    if (app.attract && app.attract.stagePick === stage) return;
    const roster = NR.LOOKS.slice(0, 4).map((l, i) => ({ id: i, slot: i, name: l.name, bot: ['hard', 'normal', 'hard', 'normal'][i] }));
    app.attract = new NR.LocalGame({ roster, rules: { mode: 'rounds', target: 20 }, stage, onRound: () => renderer.reset(), onEnd: () => { app.attract = null; app.previewStage(stage); } });
    app.attract.stagePick = stage;
    if (app.mode === 'menu') renderer.reset();
  };

  // ------------------------------------------------------------------- skins

  /** What each slot of the local setup will wear. */
  app.localSkins = () => NR.assignSkins(app.localSetup.slots.map((s, i) => s && (s.bot ? s : { skin: NR.settings.skins[i] })));

  let skinTimer = 0;
  /** Change a player's skin (null = default). Player 1's goes to the server too, if connected. */
  app.setSkin = (player, skin) => {
    NR.settings.skins[player] = skin && NR.cleanSkin(skin, player);
    NR.saveSettings();
    if (player !== 0 || !app.conn) return;
    clearTimeout(skinTimer);
    skinTimer = setTimeout(() => { if (app.conn) app.conn.send({ t: 'skin', skin: NR.settings.skins[0] }); }, 80);
  };

  // ------------------------------------------------------------------- local

  app.startLocal = () => {
    const S = app.localSetup;
    const roster = [], skins = app.localSkins();
    S.slots.forEach((s, i) => { if (s) roster.push({ id: i, slot: i, name: NR.LOOKS[i].name, bot: s.bot || null, device: s.device, mouse: !!s.mouse, skin: skins[i] }); });
    if (roster.length < 2) return;
    app.stopGame();
    app.mode = 'local';
    app.game = new NR.LocalGame({
      roster, rules: S.rules, stage: S.stage, aimFrom,
      onRound: () => renderer.reset(),
      onEnd: (result) => setTimeout(() => { if (app.game && app.game.match.done === result) ui.show('results', { result, info: app.game.match.info(), online: false }); }, 1400)
    });
    if (app.cheats && NR.isOwner()) app.game.match.setCheats(app.cheatTarget(), app.cheats);
    renderer.reset();
    ui.hide();
    setPlaying(true);
  };

  // ------------------------------------------------------------------- owner

  /** Who the owner's cheats are for: their own fighter online, the first person locally. */
  app.cheatTarget = () => {
    const g = app.game;
    if (!g || app.mode === 'menu') return null;
    if (app.mode === 'online') return g.me;
    const r = g.roster.find((q) => !q.bot);
    return r ? r.id : null;
  };

  /** Can the owner's cheats be used right now? */
  app.canCheat = () => (app.conn ? app.admin : NR.isOwner());

  app.adminSend = (o) => { if (app.conn && app.admin) app.conn.send(Object.assign({ t: 'adm' }, o)); };

  app.setCheats = (bits) => {
    app.cheats = NR.cleanCheats(bits);
    if (app.conn && app.admin) app.adminSend({ op: 'cheats', bits: app.cheats });
    if (app.mode === 'local' && NR.isOwner() && app.cheatTarget() !== null) app.game.match.setCheats(app.cheatTarget(), app.cheats);
  };

  /** give / heal / smite / skip, in the match being played. */
  app.ownerAct = (what, target, weapon) => {
    if (app.mode === 'online') app.adminSend({ op: 'act', what, target, weapon });
    else if (app.mode === 'local' && NR.isOwner()) app.game.match.ownerAction(what, target, weapon);
  };

  /** The owner joins any lobby on the server, even a full one, from the admin panel. */
  app.joinAsOwner = (id) => {
    if (!app.conn || !app.admin) return;
    app.stopGame(); setPlaying(false);
    app.mode = 'menu'; renderer.reset();
    app.inLobby = false; app.lobby = null; app.creating = true; // ignore the old lobby until 'entered'
    app.adminSend({ op: 'join', lobby: id });
    ui.show('lobby');
  };

  /** Open the admin panel from the main menu, connecting to the server this page came from. */
  app.openAdmin = () => {
    if (!app.conn && app.servedBy) {
      app.connect(location.origin, NR.settings.name || (app.account ? app.account.name.slice(0, 14) : ''));
      app.forAdmin = true;
    }
    ui.show('admin', { from: 'main' });
  };

  /** The owner typed their key in while connected: tell the server. */
  app.signIn = () => { if (app.conn && !app.admin && NR.hasOwnerKey()) app.conn.send({ t: 'owner', key: NR.settings.ownerKey }); };

  app.pause = () => {
    if (app.mode === 'menu' || ui.current) return;
    if (app.mode === 'local') { if (app.game.match.done) return; app.game.paused = true; }
    if (app.mode === 'online') app.game.paused = true;
    setPlaying(false);
    ui.show('pause');
  };

  app.resume = () => {
    if (!app.game) return;
    app.game.paused = false;
    ui.hide();
    setPlaying(true);
  };

  app.quit = (to = 'main') => {
    app.stopGame();
    app.mode = 'menu';
    renderer.reset();
    app.previewStage(app.localSetup.stage);
    ui.show(to);
  };

  app.stopGame = () => { if (app.game) app.game.stop(); app.game = null; setPlaying(false); };

  function setPlaying(on) {
    NR.input.playing = on;
    if (on) NR.pads.mute(); // the button that chose "Fight!" should not also jump
    document.body.classList.toggle('playing', on);
    // On-screen controls for whoever plays by touch; a pause button for any touch screen.
    const g = app.game;
    const controls = on && !!g && (app.mode === 'local' ? g.roster.some((r) => r.device === 'touch') : g.me !== null && NR.touch.wanted());
    NR.touch.show(controls, on && (controls || NR.touch.available()));
  }

  // ------------------------------------------------------------------ online

  /** Ask the server that served this page (if any) about itself. */
  app.serverInfo = async () => {
    if (!/^https?:$/.test(location.protocol)) return null;
    try {
      const r = await fetch('/api/info', { cache: 'no-store' });
      const info = await r.json();
      return info.game === 'noodle-riot' ? info : null;
    } catch (e) { return null; }
  };

  // ---- Formbar account, coins and the shop (accounts.js on the server)

  app.account = null;  // { id, name, coins, earned, items } when logged in with Formbar
  app.offer = null;    // what digipogs buy here: { ready, rate, packs, why }
  app.earned = 0;      // coins from the match just finished

  /** Ask the server that served this page who we are logged in as. */
  app.loadAccount = async () => {
    if (!/^https?:$/.test(location.protocol)) return;
    try {
      const r = await fetch('/api/me', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      app.account = d.account; app.offer = d.offer;
    } catch (e) { return; }
    if (ui.current === 'main' || ui.current === 'shop' || (ui.current === 'join' && NR.isOwner())) ui.refresh();
  };

  async function post(path, body) {
    try {
      const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (d.account) app.account = d.account;
      return d;
    } catch (e) { return { ok: false, msg: 'Could not reach the server.' }; }
  }

  /** Pay `digipogs` with the player's own digipog PIN, for coins. */
  app.buyCoins = (digipogs, pin) => post('/api/buy-coins', { digipogs, pin });
  /** Pay for `count` online matches at the price shown: p = { fee, hours, per }. */
  app.payMatches = (p, count, pin) => post('/api/pay-entry', { fee: p.fee, hours: p.hours, per: p.per, count, pin });
  /** Done paying: back to the lobby, or to the match being watched. */
  app.closePay = () => {
    if (app.mode === 'online' && app.lobby && app.lobby.playing) { ui.hide(); setPlaying(true); }
    else if (app.inLobby) app.toLobby();
    else ui.show(app.conn ? 'rooms' : 'main');
  };
  app.buyItem = (item) => post('/api/shop/buy', { item });

  // ---- coming back to a lobby

  // Someone who leaves a lobby keeps their place there for 30 seconds (server.js). If this
  // page is reloaded or closed and opened again in time, or the connection drops, it goes back.
  const REJOIN = 'nr-rejoin';
  const forget = () => { try { localStorage.removeItem(REJOIN); } catch (e) { /* private mode */ } };
  addEventListener('pagehide', () => {
    if (!app.inLobby || !app.address) return;
    try { localStorage.setItem(REJOIN, JSON.stringify({ addr: app.address, until: Date.now() + 28000 })); } catch (e) { /* private mode */ }
  });
  addEventListener('pageshow', forget); // back on this page (also from the back/forward cache)

  app.stopRejoin = () => {
    clearTimeout(app.retry); app.retry = null;
    if (app.conn) { const c = app.conn; app.conn = null; c.close(); }
    ui.show('join');
  };

  /** Everything the lobby screen shows apart from pings, for spotting real changes. */
  const lobbyKey = (d) => JSON.stringify(d, (k, v) => (k === 'rtt' ? undefined : v));

  /**
   * Connect to a server. `create`, if given, is the lobby to open there straight away.
   * `again`: { until } when trying to get back into the lobby this player left.
   */
  app.connect = (address, name, create, again = null) => {
    const url = NR.serverUrl(address, 3000);
    if (!url) { ui.show('join', { error: 'That address does not look right.' }); return; }
    NR.settings.name = (name || '').trim(); NR.saveSettings();
    clearTimeout(app.retry); app.retry = null;
    if (app.conn) app.conn.close();
    app.address = address; app.held = null; app.forAdmin = false;
    let late = !!again; // say so if the place was not kept
    app.lobby = null; app.inLobby = false; app.rooms = []; app.creating = !!create;
    app.shareText = ''; app.admin = false; app.adminData = null; app.serverHash = null; app.pass = null;
    const conn = app.conn = new NR.Connection(url, NR.settings.name || 'Player', {
      welcome: (d) => {
        app.owner = d.owner;
        app.admin = !!d.admin;
        app.serverHash = typeof d.ownerHash === 'string' ? d.ownerHash : null;
        app.held = d.held; // a lobby with this player's place still kept in it
        if (d.account) app.account = d.account;
        if (app.admin) app.adminSend({ op: 'cheats', bits: app.cheats });
        if (create) conn.send(create);
        if (app.forAdmin) { // connected only for the admin panel: its way back is now the lobby list
          app.forAdmin = false;
          if (ui.current === 'admin') ui.show('admin', { from: 'rooms' });
          else { const at = ui.current, args = ui.args; app.conn = null; conn.close(); app.admin = false; if (at) ui.show(at, args); return; }
        }
        app.serverInfo().then((info) => {
          if (!info) return;
          app.shareText = !info.host ? (location.protocol === 'https:' ? location.origin : location.host) : info.ips[0] ? `${info.ips[0]}:${info.port}` : '';
          if (ui.current === 'lobby' || ui.current === 'rooms') ui.refresh();
        });
      },
      rooms: (d) => {
        const same = JSON.stringify(app.rooms) === JSON.stringify(d.list);
        app.rooms = d.list;
        if (app.inLobby || app.creating) return;
        if (late) { late = false; ui.toast('Too late to get back in: a bot took your place.', 5000); }
        if (ui.current === 'join' || ui.current === 'host' || ui.current === 'rejoin') ui.show('rooms');
        else if (ui.current === 'rooms' && !same) ui.refresh();
      },
      // Between leaving one lobby and entering another, messages about the old one may
      // still arrive; everything about a lobby is ignored until 'entered'.
      entered: (d) => {
        app.inLobby = true; app.creating = false; app.lobby = null; app.held = null; late = false;
        if (d.back) ui.toast('You are back in.');
      },
      coins: (d) => {
        if (app.account) app.account.coins = d.coins;
        if (d.why === 'match' && d.gained > 0) { app.earned = d.gained; if (ui.current === 'results') ui.refresh(); }
        if (ui.current === 'shop') ui.refresh();
      },
      pass: (d) => { app.pass = d; if (ui.current === 'lobby') ui.refresh(); },
      left: (d) => {
        if (d.msg) ui.toast(d.msg, 4000);
        if (app.inLobby || app.creating) app.toRooms();
      },
      lobby: (d) => {
        if (!app.inLobby) return;
        const before = app.lobby;
        app.lobby = d;
        if (before && before.hostId !== d.hostId && d.hostId === conn.id) ui.toast('You are now the host of this lobby.', 4000);
        if (app.mode === 'online' || ui.current === 'results' || ui.current === 'skins' || ui.current === 'admin' || ui.current === 'rename' || ui.current === 'pay') return;
        // The server repeats the lobby every second to refresh pings. Rebuilding the
        // screen each time would flicker and swallow clicks, so only do it for real changes.
        if (ui.current === 'lobby' && before && lobbyKey(before) === lobbyKey(d)) ui.updatePings(d);
        else ui.show('lobby');
      },
      round: (d) => {
        if (!app.inLobby) return;
        if (app.mode !== 'online' || !app.game) {
          app.stopGame();
          app.mode = 'online';
          app.game = new NR.OnlineGame({ conn, aimFrom, onRound: () => renderer.reset() });
        }
        app.game.startRound(d);
        app.earned = 0;
        if (ui.current !== 'pause' && ui.current !== 'pay' && !(ui.args && ui.args.inGame)) { ui.hide(); setPlaying(true); }
      },
      snap: (d) => { if (app.game && app.mode === 'online') app.game.onSnap(d); },
      owner: (d) => {
        app.admin = !!d.ok;
        ui.toast(d.ok ? 'Signed in as the owner on this server.' : 'This server does not accept that key.', 4000);
        if (d.ok) app.adminSend({ op: 'cheats', bits: app.cheats });
        if (ui.current) ui.refresh();
      },
      // The server would not have our name: use the one it gave, so it is not sent again.
      renamed: (d) => { NR.settings.name = d.name; NR.saveSettings(); ui.toast(d.msg, 7000); },
      notice: (d) => ui.toast(d.from === 'owner' ? `From the owner${d.to ? ', to you' : ''}: ${d.msg}` : d.msg, d.from === 'owner' ? 9000 : 6000),
      adm: (d) => {
        app.adminData = d; app.cheats = d.cheats;
        if (ui.current === 'admin') ui.adminNews();
      },
      end: (d) => {
        if (!app.inLobby) return;
        const game = app.game;
        if (!d.result) { if (ui.current === 'pay') return; app.toLobby(); ui.toast('The host ended the match.'); return; }
        setTimeout(() => { if (app.mode === 'online' && app.game === game && ui.current !== 'pay') { setPlaying(false); ui.show('results', { result: d.result, info: d.info, online: true }); } }, 1400);
      },
      closed: (msg, why) => {
        if (app.conn !== conn) return;
        const wasIn = app.inLobby;
        app.conn = null; app.lobby = null; app.inLobby = app.creating = false; app.admin = false; app.adminData = null;
        app.stopGame();
        app.mode = 'menu'; renderer.reset();
        // Lost the connection in a lobby: keep trying to get back to the place the server keeps.
        const until = again ? again.until : wasIn && why === 'lost' ? Date.now() + 28000 : 0;
        if (why !== 'refused' && until > Date.now() + 1500) {
          ui.show('rejoin', { until });
          app.retry = setTimeout(() => app.connect(address, NR.settings.name, null, { until }), again ? 3000 : 500);
          return;
        }
        ui.show('join', { error: again && why !== 'refused' ? 'Could not get back in: the server did not answer in time.' : msg });
      }
    }, NR.settings.skins[0], { cid: NR.clientId, key: NR.hasOwnerKey() ? NR.settings.ownerKey.trim() : undefined, rejoin: !!again });
  };

  app.toLobby = () => {
    app.earned = 0;
    app.stopGame();
    app.mode = 'menu';
    renderer.reset();
    ui.show('lobby');
  };

  /** Back to the list of lobbies, still connected. */
  app.toRooms = () => {
    app.inLobby = app.creating = false; app.lobby = null; app.earned = 0;
    forget();
    app.stopGame();
    app.mode = 'menu';
    renderer.reset();
    ui.show('rooms');
  };

  /** Leave the lobby (the server keeps the place for 30 seconds, in case of a mistake). */
  app.leaveLobby = () => { app.conn.send({ t: 'exit' }); app.toRooms(); };

  /** Open a lobby on the server we are connected to. */
  app.createLobby = (create) => { app.creating = true; app.conn.send(create); };

  app.leaveOnline = () => {
    forget();
    if (app.conn) { const c = app.conn; app.conn = null; c.close(); }
    app.admin = false; app.adminData = null;
    app.lobby = null; app.inLobby = app.creating = false;
    app.quit();
  };

  // ----------------------------------------------------------------- the loop

  let last = performance.now(), frames = 0, fpsAt = last, fps = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(now - last, 100);
    last = now;
    const pads = NR.pads.poll(now);
    padMenus(pads);
    if (ui.current) { for (const d of NR.input.joinPresses()) if (ui.current === 'local') ui.join(d); ui.showPads(pads); }

    const live = app.game && app.mode !== 'menu' ? app.game : null;
    if (live) {
      live.update(dt);
      const view = live.view();
      if (view && live.info) {
        const events = live.takeEvents();
        renderer.handleEvents(events, live.info);
        NR.pads.feel(events, padOf);
        renderer.draw(view, live.info, { dt, hud: true, me: app.mode === 'online' ? live.me : null, shift: -ui.panelWidth() / 2, frozen: live.paused && app.mode === 'local' });
      } else drawAttract(dt);
    } else drawAttract(dt);

    frames++;
    if (now - fpsAt > 500) { fps = Math.round((frames * 1000) / (now - fpsAt)); frames = 0; fpsAt = now; }
    statsEl.textContent = NR.settings.fps ? `${fps} fps` + (app.conn ? ` · ${Math.round(app.conn.ping)} ms` : '') : '';
  }

  /** The controller a fighter is played with, for rumble. */
  const padOf = (id) => {
    if (app.mode === 'online') return id === app.game.me ? NR.input.usingPad || (NR.touch.inUse ? 'touch' : null) : null;
    const r = app.game.roster.find((q) => q.id === id);
    return r && !r.bot ? r.device : null;
  };

  function drawAttract(dt) {
    if (!app.attract) app.previewStage(app.localSetup.stage);
    app.attract.update(dt);
    app.attract.takeEvents(); // silent: no sound effects from the menu fight
    renderer.fx.clear();
    renderer.draw(app.attract.view(), app.attract.info, { dt, hud: false, shift: -ui.panelWidth() / 2 });
  }

  // ------------------------------------------------- keyboard & controller menus

  addEventListener('keydown', (e) => {
    NR.audio.start();
    const typing = e.target.matches && e.target.matches('input');
    if (e.code === 'Escape' && ui.capture) { ui.refresh(); return; }
    if (e.code === 'Escape') {
      if (!ui.current && app.game) app.pause();
      else if (ui.current && !typing) ui.back();
      else if (typing) e.target.blur();
      return;
    }
    if (!ui.current || typing) return;
    const dirs = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (dirs[e.code]) { e.preventDefault(); ui.nav(...dirs[e.code]); }
  });
  addEventListener('pointerdown', () => { NR.audio.start(); document.body.classList.remove('pad'); });
  // Phones only let sound start when a finger lifts.
  addEventListener('pointerup', () => NR.audio.start());
  addEventListener('touchend', () => NR.audio.start());
  addEventListener('blur', () => { if (app.mode === 'local' && app.game && !ui.current) app.pause(); });
  // Switching apps on a phone does not always blur the page.
  document.addEventListener('visibilitychange', () => { if (document.hidden && app.mode === 'local' && app.game && !ui.current) app.pause(); });

  const root = document.getElementById('ui');

  /** Controllers in menus: stick or d-pad moves, bottom button picks, right button goes back. */
  function padMenus(pads) {
    for (const p of pads) {
      if (!p.pressed.length && !p.dx && !p.dy) continue;
      if (p.pressed.length) NR.audio.start();
      if (ui.capture) { // the controller screen is waiting for a button; the d-pad always moves
        const i = p.pressed.find((b) => b < 12 || b > 16);
        if (i !== undefined) { ui.capture(i); return; }
        continue;
      }
      if (!ui.current) { if (p.pause && app.game) { app.pause(); return; } continue; }
      document.body.classList.add('pad'); // always show where the focus is
      if (p.pause && ui.current === 'pause') { app.resume(); return; }
      if (ui.current === 'local') {
        if (p.join && ui.join(p.device)) return;
        if (p.pause) { app.startLocal(); return; }
      }
      if (p.ok) {
        const el = document.activeElement;
        if (el && root.contains(el)) el.click(); else ui.focusFirst();
        return;
      }
      if (p.back) { ui.back(); return; }
      if (p.dx || p.dy) ui.nav(p.dx, p.dy);
    }
  }

  addEventListener('gamepadconnected', (e) => {
    if (e.gamepad.index > 3) return;
    ui.toast(`${NR.pads.padName(e.gamepad)} connected` + (ui.current === 'local' ? `. Press ${NR.pads.buttonName(0, 'pad' + e.gamepad.index)} to join.` : ''));
    if (ui.current === 'local' || ui.current === 'pads') ui.refresh();
  });
  addEventListener('gamepaddisconnected', (e) => {
    const device = 'pad' + e.gamepad.index;
    const playing = app.mode === 'local' && app.game && app.game.roster.some((r) => !r.bot && r.device === device);
    if (playing) app.pause();
    ui.toast(`${NR.input.deviceLabel(device)} disconnected.` + (playing ? ' Reconnect it, then resume.' : ''), 4000);
    if (ui.current === 'local' || ui.current === 'pads') ui.refresh();
  });

  // ------------------------------------------------------------------- start

  app.previewStage(app.localSetup.stage);
  // The page was left in a lobby moments ago (reloaded, or closed and opened again): go back.
  let comeback = null;
  try { comeback = JSON.parse(localStorage.getItem(REJOIN) || 'null'); } catch (e) { /* none */ }
  forget();
  const rejoining = !!(comeback && typeof comeback.addr === 'string' && comeback.until > Date.now() + 1500);
  app.serverInfo().then((info) => {
    app.servedBy = info;
    if (info) app.loadAccount().then(() => {
      if (location.hash === '#shop' && !rejoining) { history.replaceState(null, '', location.pathname + location.search); ui.show('shop'); }
    });
    if (rejoining) return;
    // Arriving from the host's "open localhost" link, or a friend opening the host's address.
    if (location.hash === '#host' && info && info.host) ui.show('host');
    else if (info && !info.host && ui.current === 'main' && location.hash !== '#shop') ui.show('join');
  });
  ui.show('main');
  if (rejoining) { ui.show('rejoin', { until: comeback.until }); app.connect(comeback.addr, NR.settings.name, null, { until: comeback.until }); }
  if (document.fonts) document.fonts.ready.then(() => renderer.resize());
  requestAnimationFrame(frame);
  if (!window.nrRetrying) try { sessionStorage.removeItem('nr-retry'); } catch (e) { /* private mode */ } // everything loaded (index.html)
})(globalThis.NR);
