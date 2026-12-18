/*
 * ui.js: menus and screens, built as plain DOM over the canvas.
 *
 * Each screen is a function returning an element. ui.show(name) swaps screens;
 * everything that actually starts or stops a game lives in main.js (NR.app).
 */
(function (NR) {
  'use strict';

  const root = document.getElementById('ui');
  const ui = {};

  /** Tiny element builder: h('button', { class: 'btn', onclick }, 'Label'). */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') { for (const [p, val] of Object.entries(v)) if (val !== null && val !== undefined) el.style.setProperty(p.startsWith('--') ? p : p.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), val); }
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  }

  const sound = (fn) => (e) => { NR.audio.play('ok'); fn(e); };
  const btn = (label, fn, cls = 'btn', extra = {}) => h('button', Object.assign({ class: cls, onclick: sound(fn) }, extra), label);
  const back = (to, args) => h('button', { class: 'back', onclick: sound(() => ui.show(to, args)), 'data-back': to }, '‹ Back');

  function portrait(skin, size = 66) {
    const c = h('canvas', { width: size * 2, height: size * 2 }), g = c.getContext('2d');
    g.scale(2, 2); NR.art.portrait(g, skin, size / 2, size / 2 + 8, size / 44);
    return c;
  }

  const thumbs = {};
  function stageThumb(id) {
    if (!thumbs[id]) {
      const c = document.createElement('canvas'); c.width = 320; c.height = 160;
      const g = c.getContext('2d'), s = 320 / 1600;
      g.scale(s, s); g.translate(0, -80);
      NR.art.stageBackdrop(g, id);
      for (const def of NR.STAGES[id].planks) NR.art.plank(g, id, { def, w: def.w, ...NR.plankAt(def, 0) }, 0);
      for (const hz of NR.STAGES[id].hazards) { NR.art.hazardBack(g, hz, 40); NR.art.hazardFront(g, hz, 40); }
      thumbs[id] = c.toDataURL();
    }
    return h('img', { src: thumbs[id], alt: '' });
  }

  function toast(msg, ms = 2600) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ===================================================================== screens

  const S = {};

  S.main = () => {
    const logo = h('canvas', { class: 'logo', width: 760, height: 316 });
    const menu = h('div', { class: 'menu' },
      btn(['Local brawl', h('small', {}, '2–8 fighters on one PC, or you against bots')], () => ui.show('local'), ''),
      btn(['Host online', h('small', {}, 'Open your own lobby and run it')], () => ui.show('host'), ''),
      btn(['Join online', h('small', {}, 'Pick a lobby on a server')], () => ui.show('join'), ''),
      btn(['Skins', h('small', {}, 'Dress up your fighters')], () => ui.show('skins', { from: 'main' }), ''),
      btn(['Shop', h('small', {}, NR.app.account ? `${coinText(NR.app.account.coins)} · ${NR.app.account.name}` : 'Coins; log in with Formbar')], () => ui.show('shop'), ''),
      btn(['Settings', h('small', {}, 'Themes, controllers, keys, sound')], () => ui.show('settings'), ''),
      btn(['How to play', h('small', {}, 'Moves, weapons, stages')], () => ui.show('help'), ''),
      NR.isOwner() ? btn(['Admin', h('small', {}, 'Owner only: cheats, kicks and bans')], () => ui.show('admin', { from: 'main' }), '') : null);
    ui.animateLogo(logo);
    const touch = NR.touch.wanted();
    const full = touch && NR.touch.canFullscreen() ? btn(document.fullscreenElement ? 'Leave full screen' : 'Full screen', () => { NR.touch.toggleFullscreen(); setTimeout(() => ui.current === 'main' && ui.refresh(), 300); }, 'btn small') : null;
    return h('section', { class: 'screen mainmenu', style: { '--w': '520px' } }, logo, menu,
      touch ? h('p', { class: 'foot row' }, full, h('span', {}, 'In a fight, the ❚❚ button pauses.'))
        : h('p', { class: 'foot' }, 'Fullscreen: F11. Esc pauses.'));
  };

  const coinText = (n) => `${n.toLocaleString()} ${n === 1 ? 'coin' : 'coins'}`;

  // ---- coins and the shop (accounts.js on the server; prices and rates in shared/shop.js)

  S.shop = () => {
    const A = NR.app, acc = A.account, offer = A.offer;
    const top = [back('main'), h('h2', {}, 'Shop')];
    const wrap = (...kids) => h('section', { class: 'screen', style: { '--w': 'min(680px, 100vw)' } }, top, kids);
    const E = NR.EARN;
    const earn = [h('h3', {}, 'Earning coins'),
      h('p', {}, `Play online matches with at least one other person while logged in: ${E.match} for playing to the end, ${E.ko} for each KO, ${E.round} for each round you win, ${E.win} for winning the match. Up to ${E.most} a match. Matches where you used the owner’s cheats do not count.`)];
    if (!A.servedBy) {
      return wrap(h('div', { class: 'note' }, h('p', {}, 'Coins are kept by the game’s server. Open the game from its server’s address (like http://192.168.1.20:3000) to log in with Formbar.')), earn);
    }
    if (!acc) {
      return wrap(h('p', { class: 'lead' }, 'Log in with your Formbar account to keep coins and spend them here.'),
        h('div', { class: 'row' }, btn('Log in with Formbar', () => { location.href = '/login'; }, 'btn go')),
        h('p', { class: 'note' }, 'You can still play without logging in; you just do not earn coins.'), earn);
    }

    // Buying coins with digipogs.
    const status = h('div', {});
    let pick = offer && offer.packs[0];
    const say = (ok, msg) => status.replaceChildren(h('div', { class: ok ? 'note' : 'note bad' }, h('p', {}, msg)));
    const pin = h('input', { type: 'password', inputmode: 'numeric', maxlength: 6, autocomplete: 'off', placeholder: '4–6 digits', 'aria-label': 'Digipog PIN',
      onkeydown: (e) => { if (e.key === 'Enter') buy(); } });
    const buyBtn = btn('Buy', () => buy(), 'btn go');
    const buy = async () => {
      if (buyBtn.disabled) return;
      if (!/^\d{4,6}$/.test(pin.value)) { say(false, 'Type your digipog PIN: 4 to 6 digits.'); return; }
      buyBtn.disabled = true;
      status.replaceChildren(h('p', { class: 'lead' }, 'Paying through Formbar…'));
      const d = await A.buyCoins(pick.digipogs, pin.value);
      pin.value = '';
      buyBtn.disabled = false;
      if (d.ok) { toast(d.msg, 4000); ui.refresh(); return; }
      say(false, d.msg);
      if (d.login) status.append(h('div', { class: 'row' }, btn('Log in again', () => { location.href = '/login'; }, 'btn')));
    };
    const packs = offer && offer.ready ? h('div', { class: 'chips' }, offer.packs.map((p) => {
      const chip = h('button', { class: 'chip' + (p === pick ? ' on' : ''), onclick: sound(() => { pick = p; for (const c of packs.children) c.classList.toggle('on', c === chip); }) },
        `${p.coins} coins · ${p.digipogs} digipogs`);
      return chip;
    })) : null;
    const buying = !offer ? [] : !offer.ready ? [h('div', { class: 'note' }, h('p', {}, offer.why))]
      : [h('p', {}, `${offer.rate} coins for each digipog. The digipogs go to the game’s owner on Formbar, and cannot be refunded.`),
        packs,
        h('label', { class: 'field', style: { maxWidth: '240px', marginTop: '14px' } }, h('span', {}, 'Your digipog PIN'), pin),
        h('div', { class: 'row' }, buyBtn), status,
        h('p', { class: 'foot' }, 'Your PIN goes to this game’s server, which passes it to Formbar to make the payment. It is never saved.')];

    const items = NR.SHOP.length ? h('div', { class: 'rooms' }, NR.SHOP.map((it) => {
      const have = acc.items.includes(it.id);
      return h('div', { class: 'room' }, h('b', { class: 'given' }, it.name), h('span', {}, `${coinText(it.price)}${it.about ? ' · ' + it.about : ''}`),
        h('div', { class: 'row' }, have ? h('span', {}, 'Yours') : btn('Buy', async () => { const d = await A.buyItem(it.id); toast(d.msg, 4000); if (d.ok) ui.refresh(); }, 'btn', { disabled: acc.coins < it.price })));
    })) : h('p', {}, 'Nothing for sale yet. Check back later.');

    return wrap(
      h('div', { class: 'row spread' }, h('p', { class: 'lead', style: { margin: 0 } }, `You have ${coinText(acc.coins)}`),
        h('span', {}, `Logged in as ${acc.name} · `, h('a', { href: '/logout' }, 'Log out'))),
      h('h3', {}, 'For sale'), items,
      h('h3', {}, 'Buy coins with digipogs'), buying,
      earn);
  };

  /** While trying to get back into the lobby after the connection dropped. */
  S.rejoin = ({ until }) => {
    const left = h('b', {}, '');
    const tick = () => { left.textContent = String(Math.max(0, Math.ceil((until - Date.now()) / 1000))); };
    tick();
    const timer = setInterval(tick, 250);
    ui.stopListening = () => { clearInterval(timer); ui.stopListening = null; };
    return h('section', { class: 'screen center', style: { '--w': '520px' } },
      h('h2', {}, 'Getting you back in…'),
      h('p', { class: 'lead' }, 'Your place in the lobby is kept for ', left, ' more seconds. After that a bot takes over.'),
      h('div', { class: 'row' }, btn('Stop trying', () => NR.app.stopRejoin())));
  };

  /** A button for something hard to take back: it only acts on a second press. */
  function twice(label, ask, act, title) {
    let sure = false;
    const b = btn(label, () => {
      if (sure) { act(); return; }
      sure = true; b.textContent = ask;
      setTimeout(() => { sure = false; b.textContent = label; }, 3000);
    }, 'btn small', { title });
    return b;
  }

  // ---- player slots, shared by the local setup and the online lobby

  function slotCard(i, s, o) {
    const skin = s && NR.skinOf(s), style = { '--c': skin ? skin.body : null };
    if (!s) {
      return h('div', { class: 'slot empty', style },
        h('div', { class: 'grow' }),
        o.emptyHint ? h('div', { class: 'hint' }, o.emptyHint) : null,
        o.touchJoin ? btn('+ Touch', () => o.touchJoin(i), 'btn small', { title: 'Play here with the on-screen controls' }) : null,
        o.canEdit ? btn('+ Bot', () => o.setBot(i, 'normal'), 'btn small') : null);
    }
    const kids = [portrait(skin), h('div', { class: 'name' }, s.name)];
    if (s.bot) {
      kids.push(h('div', { class: 'sub' }, 'Computer'));
      kids.push(h('div', { class: 'grow' }));
      const order = Object.keys(NR.SKILLS), next = order[(order.indexOf(s.bot) + 1) % order.length];
      kids.push(o.canEdit ? btn(`${NR.SKILLS[s.bot].label} ▸`, () => o.setBot(i, next), 'btn small', { title: 'Change difficulty' }) : h('div', { class: 'sub' }, NR.SKILLS[s.bot].label));
      if (o.canEdit) kids.push(h('button', { class: 'x', title: 'Remove', onclick: sound(() => o.setBot(i, null)) }, '×'));
    } else {
      for (const t of s.tags || []) kids.push(h('span', { class: 'tag' }, t));
      kids.push(h('div', { class: 'sub', 'data-ping': s.pingId }, s.sub || ''));
      kids.push(h('div', { class: 'grow' }));
      if (s.skinBtn) kids.push(s.skinBtn);
      if (s.extra) kids.push(s.extra);
      if (s.promote) kids.push(twice('Make host', 'Really?', s.promote, 'Hands the lobby over: they pick the settings and start matches, and you no longer can.'));
      if (s.remove) kids.push(h('button', { class: 'x', title: 'Remove', onclick: sound(s.remove) }, '×'));
    }
    return h('div', { class: 'slot', style }, kids);
  }

  /** Cards in one row up to four, two rows beyond that. */
  const slotGrid = (cards) => h('div', { class: 'slots' + (cards.length > 4 ? ' many' : ''), style: { '--cols': cards.length > 4 ? Math.ceil(cards.length / 2) : 4 } }, cards);

  /** How many slots: 2 to 8, but never fewer than there are people. */
  function sizePicker(size, onPick, canEdit = true, people = 0) {
    const sizes = []; for (let n = NR.MIN_SLOTS; n <= NR.MAX_SLOTS; n++) sizes.push(n);
    return h('div', { class: 'row sizes' }, h('span', {}, 'Player slots'), h('div', { class: 'chips' }, sizes.map((n) => h('button', {
      class: 'chip' + (size === n ? ' on' : ''), 'aria-pressed': String(size === n), disabled: !canEdit || n < people || null,
      onclick: sound(() => onPick(n))
    }, String(n)))));
  }

  function stagePicker(current, onPick, canEdit) {
    return h('div', { class: 'stages' },
      // Owner-only stages (the Test Lab) are listed only for the owner.
      ['random', ...NR.STAGE_IDS.filter((id) => !NR.STAGES[id].owner || id === current || NR.app.canCheat())].map((id) => h('button', {
        class: 'stage' + (current === id ? ' on' : ''), disabled: !canEdit && current !== id ? true : null, 'aria-pressed': current === id ? 'true' : 'false',
        onclick: canEdit ? sound(() => onPick(id)) : null
      }, id === 'random' ? h('div', { class: 'random' }, '?') : stageThumb(id), h('span', {}, id === 'random' ? 'Shuffle' : NR.STAGES[id].name))));
  }

  function rulesPicker(rules, onChange, canEdit) {
    const R = NR.RULES[rules.mode];
    return h('div', { class: 'row', style: { gap: '22px' } },
      h('div', { class: 'chips' }, Object.entries(NR.RULES).map(([mode, r]) => h('button', {
        class: 'chip' + (rules.mode === mode ? ' on' : ''), disabled: !canEdit || null,
        onclick: sound(() => onChange({ mode, target: NR.RULES[mode].def }))
      }, r.label))),
      h('div', { class: 'chips' }, R.options.map((n) => h('button', {
        class: 'chip' + (rules.target === n ? ' on' : ''), disabled: !canEdit || null,
        onclick: sound(() => onChange({ mode: rules.mode, target: n }))
      }, String(n)))),
      h('span', { style: { color: 'var(--dim)' } }, rules.mode === 'rounds' ? `First to ${rules.target} round wins` : `${rules.target} ${rules.target === 1 ? 'life' : 'lives'} each, last one left wins`));
  }

  // ---- local setup

  S.local = () => {
    const L = NR.app.localSetup, skins = NR.app.localSkins();
    const keyHint = (d) => `${NR.input.deviceLabel(d)}: ${NR.input.keyName(NR.input.binds[d].attack)}`;
    const free = NR.input.KEYBOARDS.filter((d) => !L.slots.some((s) => s && s.device === d));
    const touch = NR.touch.available(), touchFree = touch && !L.slots.some((s) => s && s.device === 'touch');
    const cards = L.slots.map((s, i) => {
      if (!s) return slotCard(i, null, {
        canEdit: true, setBot: (j, skill) => { L.slots[j] = { bot: skill }; ui.show('local'); },
        touchJoin: touchFree ? (j) => { L.slots[j] = { device: 'touch' }; NR.audio.play('pickup'); ui.show('local'); } : null,
        emptyHint: NR.touch.wanted() ? h('span', {}, touchFree ? 'Play here by touch,' : 'Join by pressing', h('br'), `${touchFree ? 'or press ' : ''}${NR.pads.buttonName(0)} on a controller`)
          : h('span', {}, 'Press attack to join', h('br'), free.slice(0, 2).map(keyHint).join(' · ') || '', h('br'), `or ${NR.pads.buttonName(0)} on a controller`)
      });
      if (s.bot) return slotCard(i, { bot: s.bot, slot: i, skin: skins[i], name: NR.LOOKS[i].name }, { canEdit: true, setBot: (j, skill) => { L.slots[j] = skill ? { bot: skill } : null; ui.show('local'); } });
      const wasd = s.device === 'wasd';
      return slotCard(i, {
        slot: i, skin: skins[i], name: NR.LOOKS[i].name, tags: ['Player ' + (i + 1)],
        sub: NR.input.deviceLabel(s.device) + (wasd && s.mouse ? ' + mouse' : '') + (s.device.startsWith('pad') && !NR.pads.get(s.device) ? ' (not connected)' : ''),
        skinBtn: btn('Skin', () => ui.show('skins', { from: 'local', player: i }), 'btn small'),
        extra: wasd ? btn(s.mouse ? 'Mouse aim: on' : 'Mouse aim: off', () => { s.mouse = !s.mouse; ui.show('local'); }, 'btn small') : null,
        remove: () => { L.slots[i] = null; ui.show('local'); }
      }, {});
    });
    const count = L.slots.filter(Boolean).length, people = L.slots.filter((s) => s && !s.bot).length;
    return h('section', { class: 'screen wide' },
      back('main'),
      h('h2', {}, 'Local brawl'),
      h('p', {}, (touch ? 'One player can use the on-screen touch controls. Others press their attack key, or a button on their controller, to join. ' : 'Each player presses their attack key, or a button on their controller, to join. ') + 'Fill gaps with bots, or play against bots alone.'),
      sizePicker(L.slots.length, (n) => { L.slots = NR.resizeSlots(L.slots, n); ui.show('local'); }, true, people),
      slotGrid(cards),
      h('h3', {}, 'Stage'),
      stagePicker(L.stage, (id) => { L.stage = id; NR.app.previewStage(id); ui.show('local'); }, true),
      h('h3', {}, 'Rules'),
      rulesPicker(L.rules, (r) => { L.rules = r; ui.show('local'); }, true),
      h('div', { class: 'row start' },
        btn('Fight!', () => NR.app.startLocal(), 'btn go', { disabled: count < 2 || null }),
        count < 2 ? h('span', { style: { color: 'var(--dim)' } }, 'Needs at least two fighters.') : null));
  };

  /** A device asks to join the local game. Returns false if it is already in. */
  ui.join = (device) => {
    const L = NR.app.localSetup;
    if (L.slots.some((s) => s && s.device === device)) return false;
    let i = L.slots.findIndex((s) => !s);
    if (i < 0) i = L.slots.findIndex((s) => s.bot);
    if (i < 0 && L.slots.length < NR.MAX_SLOTS) i = L.slots.length; // make room
    if (i < 0) { toast('All eight slots are taken by players.'); return true; }
    L.slots[i] = { device, mouse: device === 'wasd' && !L.slots.some((s) => s && s.mouse) };
    NR.audio.play('pickup'); NR.pads.rumble(device, 0.3, 0.6, 120);
    toast(`${NR.LOOKS[i].name} joined on ${NR.input.deviceLabel(device)}`);
    ui.refresh();
    return true;
  };

  // ---- hosting

  /** Name and size of a new lobby. The returned element has .read(), giving the message to send. */
  function lobbyForm() {
    const st = NR.settings, sizes = h('div', {});
    const input = h('input', { type: 'text', maxlength: 24, value: st.lobbyName || '', placeholder: 'Named after you', spellcheck: 'false', oninput: (e) => { st.lobbyName = e.target.value; NR.saveSettings(); } });
    const draw = () => sizes.replaceChildren(sizePicker(st.lobbySize, (n) => { st.lobbySize = n; NR.saveSettings(); draw(); sizes.querySelector('.on').focus(); }));
    draw();
    const el = h('div', {}, h('label', { class: 'field', style: { maxWidth: '420px' } }, h('span', {}, 'Lobby name'), input), sizes);
    el.read = () => ({ t: 'create', name: input.value, size: st.lobbySize });
    return el;
  }

  S.host = () => {
    const el = h('section', { class: 'screen wide', style: { '--w': 'min(820px, 100vw)' } }, back('main'), h('h2', {}, 'Host online'), h('p', { class: 'lead' }, 'Looking for the server…'));
    NR.app.serverInfo().then((info) => {
      if (ui.current !== 'host' || !el.isConnected) return;
      el.replaceChildren(back('main'), h('h2', {}, 'Host online'));
      if (info) {
        const name = nameField(), form = lobbyForm(), open = (create) => NR.app.connect(location.host, name.querySelector('input').value, create);
        el.append(h('p', { class: 'lead' }, info.host ? 'The server is running on this PC. Open a lobby here, and others can open theirs.' : 'Open your own lobby. You run it; the game itself runs on the PC you opened this page from.'),
          name, form,
          h('div', { class: 'row', style: { marginTop: '22px' } }, btn('Open lobby', () => open(form.read()), 'btn go'), btn('See all lobbies', () => open())),
          h('h3', { style: { marginTop: '30px' } }, 'Invite people'));
        const row = (a, note) => h('div', { class: 'addr' }, h('code', {}, a), note ? h('span', { style: { color: 'var(--dim)' } }, note) : null);
        if (!info.host) el.append(h('p', {}, 'Others open the same address as you, then pick your lobby:'), row(`http://${location.host}`));
        else if (!info.ips.length) el.append(h('p', {}, 'No network found. Only this computer can join.'));
        else el.append(h('p', {}, 'On the same network, they open this address in a browser:'), ...info.ips.map((ip, i) => row(`http://${ip}:${info.port}`, i === 0 && info.ips.length > 1 ? 'most likely' : null)),
          h('p', {}, `Over the internet, they use your public IP instead, after you forward TCP port ${info.port} on your router (README.md explains).`));
      } else {
        const port = 3000;
        el.append(
          h('p', { class: 'lead' }, 'Is a friend’s PC already running the server? Choose Join online, connect to it, and open your own lobby there.'),
          h('p', {}, 'To run the server on this PC instead (takes a minute the first time):'),
          h('ol', { class: 'steps' },
            h('li', {}, 'Install Node.js (version 18 or newer) from ', h('a', { href: 'https://nodejs.org', target: '_blank', rel: 'noopener' }, 'nodejs.org'), ', if you have not already.'),
            h('li', {}, 'Open the game folder and double-click ', h('code', {}, 'start-host.bat'), ' (Windows) or run ', h('code', {}, './start-host.sh'), '. Or in a terminal: ', h('code', {}, 'npm install'), ' then ', h('code', {}, 'node server.js')),
            h('li', {}, 'If Windows Firewall asks, allow Node.js on private networks.'),
            h('li', {}, 'Open ', h('a', { href: `http://localhost:${port}/#host` }, `http://localhost:${port}`), ' and choose Host online again.')),
          h('div', { class: 'row' }, btn('Join online', () => ui.show('join'), 'btn go'), h('a', { class: 'btn', href: `http://localhost:${port}/#host`, style: { textDecoration: 'none' } }, 'Open localhost:3000'), btn('Check again', () => ui.show('host'))));
      }
      ui.focusFirst();
    });
    return el;
  };

  // ---- choosing a lobby

  S.rooms = () => {
    const A = NR.app;
    const closer = (r) => twice('Close', 'Really close?', () => A.conn.send({ t: 'close', id: r.id }), 'Sends everyone in it back to this list. Only you can, because the server is on this PC.');
    const row = (r) => h('div', { class: 'room' },
      h('b', { class: 'given' }, r.name),
      h('span', {}, r.id === A.held ? 'Your place here is kept for a few more seconds.' : `Host: ${r.host} · ${r.people} of ${r.size} players · ${r.playing ? 'fighting now' : 'in the lobby'}`),
      h('div', { class: 'row' },
        A.owner ? closer(r) : null,
        btn(r.id === A.held ? 'Go back' : r.playing || r.people >= r.size ? 'Watch' : 'Join', () => A.conn.send({ t: 'enter', id: r.id }), r.id === A.held ? 'btn go' : 'btn')));
    return h('section', { class: 'screen wide', style: { '--w': 'min(820px, 100vw)' } },
      h('button', { class: 'back', onclick: sound(() => A.leaveOnline()), 'data-back': 'leave' }, '‹ Disconnect'),
      h('div', { class: 'row spread' }, h('h2', {}, 'Lobbies'), h('div', { class: 'row' }, A.shareText ? h('code', {}, A.shareText) : null, A.admin ? btn('Admin', () => ui.show('admin', { from: 'rooms' }), 'btn small') : null)),
      h('p', {}, A.rooms.length ? 'Join one, or open your own and run it. If a match is on, you watch until the next one.' : 'Nobody has opened a lobby yet. Open one and it shows up here for everyone connected.'),
      h('div', { class: 'rooms' }, A.rooms.map(row)),
      h('div', { class: 'row', style: { marginTop: '22px' } }, btn('Open a lobby', () => ui.show('newroom'), 'btn go')));
  };

  S.newroom = () => {
    const form = lobbyForm();
    return h('section', { class: 'screen', style: { '--w': 'min(640px, 100vw)' } }, back('rooms'), h('h2', {}, 'Open a lobby'),
      h('p', {}, 'You are its host: you choose the stage, rules and bots, and start the matches.'), form,
      h('div', { class: 'row', style: { marginTop: '22px' } }, btn('Open lobby', () => NR.app.createLobby(form.read()), 'btn go')));
  };

  function nameField() {
    const input = h('input', { type: 'text', maxlength: 14, value: NR.settings.name || '', placeholder: 'Your name', spellcheck: 'false',
      oninput: (e) => { NR.settings.name = e.target.value; NR.saveSettings(); } });
    return h('label', { class: 'field', style: { maxWidth: '320px' } }, h('span', {}, 'Your name'), input);
  }

  // ---- joining

  S.join = (opts = {}) => {
    const name = nameField();
    const served = NR.app.servedBy && !NR.app.servedBy.host;
    const addr = h('input', { type: 'text', value: served ? location.host : NR.settings.lastAddr || '', placeholder: '192.168.1.20:3000', spellcheck: 'false', inputmode: 'url', autocapitalize: 'off', autocorrect: 'off', autocomplete: 'off', enterkeyhint: 'go',
      onkeydown: (e) => { if (e.key === 'Enter') go(); } });
    const status = h('div', {});
    const go = () => {
      const url = NR.serverUrl(addr.value, 3000);
      if (!url) { status.replaceChildren(h('div', { class: 'note bad' }, h('p', {}, 'Type the host’s address, like 192.168.1.20:3000'))); return; }
      NR.settings.lastAddr = addr.value.trim(); NR.saveSettings();
      status.replaceChildren(h('p', { class: 'lead' }, 'Connecting…'));
      NR.app.connect(addr.value, name.querySelector('input').value);
    };
    return h('section', { class: 'screen', style: { '--w': 'min(640px, 100vw)' } },
      back('main'), h('h2', {}, 'Join online'),
      h('p', {}, served ? 'Connect to see the open lobbies. Join one, or open your own.' : 'Ask for the address of the PC running the server. It is shown there on the Host online screen and in the server window.'),
      opts.error ? h('div', { class: 'note bad' }, h('p', {}, opts.error)) : null,
      name,
      h('label', { class: 'field' }, h('span', {}, 'Server address (port 3000 unless they said otherwise)'), addr),
      h('div', { class: 'row' }, btn('Connect', go, 'btn go')),
      status,
      h('h3', {}, 'Not connecting?'),
      h('p', {}, 'On the same network: check the address and that the PC running the server allows Node.js through its firewall. Over the internet: its owner must forward the port on their router and give you their public IP.'));
  };

  // ---- online lobby

  const pingText = (s) => (s.rtt ? `${s.rtt} ms` : '');

  /** Refresh the ping labels without touching the rest of the lobby screen. */
  ui.updatePings = (lobby) => {
    for (const s of lobby.slots) {
      const el = s && !s.bot && root.querySelector(`[data-ping="${s.id}"]`);
      if (el && el.textContent !== pingText(s)) el.textContent = pingText(s);
    }
  };

  S.lobby = () => {
    const L = NR.app.lobby, me = NR.app.conn && NR.app.conn.id;
    if (!L) return h('section', { class: 'screen' }, h('p', { class: 'lead' }, 'Waiting for the server…'));
    const isHost = L.hostId === me, boss = NR.app.admin && !isHost; // the owner runs any lobby
    const runs = isHost || boss;
    const send = (o) => NR.app.conn.send(o);
    const cards = L.slots.map((s, i) => {
      const o = { canEdit: runs && !L.playing, setBot: (slot, bot) => send({ t: 'setup', slot, bot }), emptyHint: 'Open slot' };
      if (!s || s.bot) return slotCard(i, s && { ...s, slot: i }, o);
      return slotCard(i, {
        slot: i, skin: s.skin, name: s.name,
        skinBtn: s.id === me ? btn('Change skin', () => ui.show('skins', { from: 'lobby', player: 0, slot: i }), 'btn small') : null,
        tags: [s.id === me ? 'You' : null, s.id === L.hostId ? 'Host' : null].filter(Boolean),
        sub: s.away ? 'Away: coming back?' : s.id === me ? '' : pingText(s), pingId: s.id === me || s.away ? null : s.id,
        promote: runs && s.id !== me && s.id !== L.hostId && !L.playing ? () => send({ t: 'promote', id: s.id }) : null,
        remove: runs && s.id !== me && !L.playing ? () => send({ t: 'kick', id: s.id }) : null
      }, o);
    });
    const seated = L.slots.some((s) => s && s.id === me), n = L.slots.filter(Boolean).length;
    return h('section', { class: 'screen wide' },
      h('button', { class: 'back', onclick: sound(() => NR.app.leaveLobby()), 'data-back': 'leave' }, '‹ All lobbies'),
      h('div', { class: 'row spread' }, h('h2', { class: 'given' }, L.name), h('div', { class: 'row' }, NR.app.shareText ? h('code', {}, NR.app.shareText) : null, NR.app.admin ? btn('Admin', () => ui.show('admin', { from: 'lobby' }), 'btn small') : null)),
      isHost ? h('p', {}, 'You are the host: pick the slots, stage and rules, add bots, then start.')
        : boss ? h('div', { class: 'row' }, h('p', { style: { margin: 0 } }, 'You own the game, so you can run this lobby like its host.'), btn('Make me host', () => send({ t: 'promote', id: me }), 'btn small'))
          : h('p', {}, 'The host picks the slots, stage and rules, and starts the match.'),
      !seated ? h('div', { class: 'note' }, h('p', {}, 'The lobby is full, so you are watching. You get a slot when one frees up.')) : null,
      L.watching.length ? h('p', {}, `Watching: ${L.watching.join(', ')}`) : null,
      sizePicker(L.slots.length, (size) => send({ t: 'setup', size }), runs && !L.playing, L.slots.filter((s) => s && !s.bot).length),
      slotGrid(cards),
      h('h3', {}, 'Stage'),
      stagePicker(L.stage, (id) => send({ t: 'setup', stage: id }), runs && !L.playing),
      h('h3', {}, 'Rules'),
      rulesPicker(L.rules, (rules) => send({ t: 'setup', rules }), runs && !L.playing),
      h('div', { class: 'row start' },
        L.playing ? h('p', { class: 'lead' }, 'A match is in progress. You will see it shortly.')
          : runs ? [btn('Start match', () => send({ t: 'start' }), 'btn go', { disabled: n < 2 || null }), n < 2 ? h('span', { style: { color: 'var(--dim)' } }, 'Needs two fighters: wait for a friend or add a bot.') : null]
            : h('p', { class: 'lead' }, 'Waiting for the host to start…')));
  };

  // ---- settings & controls

  function toggle(label, key, after) {
    const b = h('button', { class: 'toggle' + (NR.settings[key] ? ' on' : ''), role: 'switch', 'aria-checked': String(!!NR.settings[key]), 'aria-label': label,
      onclick: sound(() => { NR.settings[key] = !NR.settings[key]; NR.saveSettings(); b.classList.toggle('on'); b.setAttribute('aria-checked', String(NR.settings[key])); if (after) after(); }) });
    return h('div', { class: 'set' }, h('span', {}, label), b);
  }

  S.settings = (opts = {}) => h('section', { class: opts.inGame ? 'screen center' : 'screen', style: { '--w': '560px' } },
    back(opts.inGame ? 'pause' : 'main'), h('h2', {}, 'Settings'),
    h('div', { class: 'set' }, h('span', {}, 'Volume'), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: NR.settings.volume, 'aria-label': 'Volume',
      oninput: (e) => { NR.settings.volume = Number(e.target.value); NR.audio.setVolume(NR.settings.volume); NR.saveSettings(); }, onchange: () => NR.audio.play('hit', 800, 0.5) })),
    toggle('Screen shake', 'shake'),
    toggle('Damage numbers', 'numbers'),
    toggle('Show frame rate and ping', 'fps'),
    h('div', { class: 'set' }, h('span', {}, 'Theme'), btn(themeName(), () => ui.show('themes', opts))),
    h('div', { class: 'set' }, h('span', {}, 'Touch controls'), btn(NR.touch.MODES[NR.settings.touch], () => ui.show('touch', opts))),
    h('div', { class: 'set' }, h('span', {}, 'Controllers'), btn('Set up', () => ui.show('pads', opts))),
    h('div', { class: 'set' }, h('span', {}, 'Keyboard'), btn('Change keys', () => ui.show('controls', opts))),
    h('div', { class: 'set' }, h('span', {}, 'Owner key'), btn(NR.isOwner() ? 'Signed in' : 'Enter key', () => ui.show('ownerkey', opts))));

  // ---- themes

  const themeName = () => (Object.hasOwn(NR.THEMES, NR.settings.theme) ? NR.THEMES[NR.settings.theme].name : 'Custom');

  S.themes = (opts = {}) => {
    const st = NR.settings, cur = NR.currentTheme();
    const use = (id) => { st.theme = id; NR.saveSettings(); NR.applyTheme(); ui.refresh(); };
    // Touching any colour turns the current theme into your own.
    const tweak = (k, v) => { st.customTheme = { ...NR.currentTheme(), [k]: v }; st.theme = 'custom'; NR.saveSettings(); NR.applyTheme(); };
    const card = (id, t, name) => h('button', { class: 'theme' + (st.theme === id ? ' on' : ''), 'aria-pressed': String(st.theme === id), style: { background: t.panel, color: t.text }, onclick: sound(() => use(id)) },
      h('b', {}, name), h('i', { style: { background: t.accent } }), h('i', { style: { background: t.accent2 } }));
    const color = (k, label) => h('label', { class: 'set' }, h('span', {}, label), h('input', { type: 'color', value: cur[k], oninput: (e) => tweak(k, e.target.value), onchange: () => ui.refresh() }));
    return h('section', { class: opts.inGame ? 'screen center' : 'screen', style: { '--w': 'min(680px, 100vw)', width: opts.inGame ? 'min(640px, 94vw)' : null } },
      back('settings', opts), h('h2', {}, 'Themes'),
      h('p', {}, 'Changes the menus, the health bars and the arenas on your own screen.'),
      h('div', { class: 'themes' }, Object.entries(NR.THEMES).map(([id, t]) => card(id, t, t.name)), st.customTheme ? card('custom', NR.cleanTheme(st.customTheme), 'Custom') : null),
      h('h3', {}, 'Make it yours'),
      color('panel', 'Background'), color('text', 'Text'), color('accent', 'Highlights and buttons'), color('accent2', 'Second colour'),
      NR.theme.text !== cur.text ? h('p', { style: { marginTop: '10px' } }, 'That text colour is hard to read on this background, so a clearer one is used.') : null,
      h('h3', {}, 'Arenas'),
      h('div', { class: 'chips' }, Object.entries(NR.ARENAS).map(([id, a]) => h('button', { class: 'chip' + (cur.arena === id ? ' on' : ''), onclick: sound(() => { tweak('arena', id); ui.refresh(); }) }, a.name))));
  };

  // ---- skins

  let model = null; // the figure in the skin editor; kept between redraws so that it keeps running
  function skinModel(getSkin) {
    const c = h('canvas', { class: 'model', width: 520, height: 640 }), g = c.getContext('2d');
    if (!model) {
      const f = { x: 0, y: 0, a: 0, vx: 0, vy: 0, gx: 0, g: 1, st: NR.ST.ACTIVE, aim: 0, fc: 1, w: null, am: 0, ak: null, at: 0, aa: 0, cb: 0, kk: 0, wl: 0, fu: 0, inv: 0, skin: getSkin() };
      model = { f, rig: new NR.Rig(f), t: 0 };
    }
    let last = performance.now(), acc = 0;
    const draw = (now) => {
      if (!c.isConnected) return;
      requestAnimationFrame(draw);
      const { f, rig } = model;
      f.skin = getSkin();
      acc = NR.clamp(acc + now - last, 0, 100); last = now;
      for (; acc >= NR.C.DT; acc -= NR.C.DT) {
        const beat = ++model.t % 420, hop = ((beat - 350) / 44) * Math.PI, air = beat > 350 && beat < 394; // stand, run, hop
        f.vx = beat > 120 && beat < 330 ? Math.min(6, f.vx + 0.4) : f.vx * 0.85;
        f.vy = air ? -Math.cos(hop) * 9 : 0; f.y = air ? -Math.sin(hop) * 40 : 0; f.g = air ? 0 : 1;
        f.aim = Math.sin(model.t * 0.02) * 0.35;
        rig.step(f, null);
      }
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
      g.setTransform(4.6, 0, 0, 4.6, 260, 420);
      g.fillStyle = NR.theme.line; g.beginPath(); g.ellipse(0, 38, 30 + f.y * 0.25, 4.5, 0, 0, 7); g.fill();
      NR.art.fighter(g, f, rig, model.t);
    };
    requestAnimationFrame(draw);
    return c;
  }

  /** o: { from: 'main' | 'local' | 'lobby', player: 0..3, slot: lobby slot, whose default applies } */
  S.skins = (o = {}) => {
    const player = o.player || 0, slot = o.from === 'lobby' ? o.slot : player;
    const skin = () => NR.cleanSkin(NR.settings.skins[player], slot), cur = skin();
    const set = (part) => NR.app.setSkin(player, part && { ...skin(), ...part });
    const pick = (part) => sound(() => { set(part); ui.refresh(); });
    const colors = (key, label) => [h('h3', {}, label), h('div', { class: 'swatches' },
      NR.SKINS.colors.map((c) => h('button', { class: 'swatch' + (cur[key] === c ? ' on' : ''), style: { background: c }, 'aria-label': `${label} ${c}`, 'aria-pressed': String(cur[key] === c), onclick: pick({ [key]: c }) })),
      h('input', { type: 'color', value: cur[key], title: 'Any colour', 'aria-label': `${label}: any colour`, oninput: (e) => set({ [key]: e.target.value }), onchange: () => ui.refresh() }))];
    const chips = (key, label, list) => [h('h3', {}, label), h('div', { class: 'chips' },
      Object.entries(list).map(([id, name]) => h('button', { class: 'chip' + (cur[key] === id ? ' on' : ''), 'aria-pressed': String(cur[key] === id), onclick: pick({ [key]: id }) }, name)))];
    return h('section', { class: 'screen wide' },
      back(o.from || 'main'), h('h2', {}, o.from === 'lobby' ? 'Your skin' : 'Skins'),
      o.from === 'lobby' ? h('p', {}, 'Everyone in the lobby sees your changes straight away.')
        : [h('div', { class: 'chips' }, NR.LOOKS.map((_, i) => h('button', { class: 'chip' + (i === player ? ' on' : ''), onclick: sound(() => ui.show('skins', { ...o, player: i })) }, `Player ${i + 1}`))),
          h('p', { style: { marginTop: '10px' } }, player === 0 ? 'This is also the skin you wear online, where everyone sees it.' : `For player ${player + 1} in local games.`)],
      h('div', { class: 'dresser' },
        h('div', { class: 'stand' }, skinModel(skin),
          h('div', { class: 'row' }, btn('Surprise me', () => { set(NR.randomSkin()); ui.refresh(); }), btn('Default', () => { set(null); ui.refresh(); }))),
        h('div', {}, colors('body', 'Body'), colors('accent', 'Second colour'), chips('hat', 'Headgear', NR.SKINS.hats), chips('eyes', 'Eyes', NR.SKINS.eyes), chips('pattern', 'Outfit', NR.SKINS.patterns),
          h('p', { style: { marginTop: '14px' } }, 'Very dark body colours are lightened, so nobody can hide in the shadows.'))));
  };

  // ---- the owner

  S.ownerkey = (opts = {}) => {
    const st = NR.settings, status = h('div', {});
    const input = h('input', { type: 'password', value: '', placeholder: 'nr-…', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', 'aria-label': 'Owner key',
      onkeydown: (e) => { if (e.key === 'Enter') save(); } });
    const save = () => {
      if (!NR.isOwnerKey(input.value)) {
        status.replaceChildren(h('div', { class: 'note bad' }, h('p', {}, 'That is not this copy’s owner key. If it is yours, this copy of the game was set up with a different key: its host needs the latest version of the game, with your current owner.js.')));
        return;
      }
      st.ownerKey = input.value.trim(); NR.saveSettings();
      NR.app.signIn();
      toast('You are signed in as the owner.');
      ui.refresh();
    };
    const out = () => { st.ownerKey = ''; NR.saveSettings(); NR.app.setCheats(0); toast('Signed out. This browser is no longer the owner’s.'); ui.refresh(); };
    return h('section', { class: opts.inGame ? 'screen center' : 'screen', style: { '--w': 'min(640px, 100vw)', width: opts.inGame ? 'min(600px, 94vw)' : null } },
      back('settings', opts), h('h2', {}, 'Owner key'),
      !NR.OWNER_HASH ? h('div', { class: 'note' }, h('p', {}, 'This copy of the game has no owner yet. Its owner runs  node admin-setup.js  in the game’s folder, which makes the key.'))
        : NR.isOwner() ? [h('p', { class: 'lead' }, 'This browser is signed in as the owner of the game.'),
          h('p', {}, 'You get the Admin panel: cheats in your own matches, and on any server running this game, removing, renaming and banning people.'),
          h('div', { class: 'row' }, btn('Open Admin', () => ui.show('admin', opts.inGame ? { inGame: true } : { from: 'main' }), 'btn go'), twice('Sign out', 'Really sign out?', out))]
          : [h('p', {}, 'Only for the owner of the game. Paste the key from owner-key.txt; this browser remembers it.'),
            h('label', { class: 'field' }, h('span', {}, 'Key'), input), status,
            h('div', { class: 'row' }, btn('Sign in', save, 'btn go'))]);
  };

  /** The owner's panel: cheats, tricks in the match, the server, and everyone on it. */
  S.admin = (opts = {}) => {
    const A = NR.app, D = A.adminData, server = !!(A.conn && A.admin), target = A.cheatTarget();
    const inMatch = target !== null && target !== undefined && A.canCheat();
    if (server && !ui.adminPoll) { // keep the lists fresh while this is open
      A.adminSend({ op: 'list' });
      ui.adminPoll = setInterval(() => { if (ui.current !== 'admin' || !A.conn) { clearInterval(ui.adminPoll); ui.adminPoll = null; return; } A.adminSend({ op: 'list' }); }, 2000);
    }
    const act = (what, who, said) => () => { A.ownerAct(what, who); if (said) toast(said); };

    const cheats = A.canCheat() ? [
      h('h3', {}, 'Cheats'),
      h('p', {}, A.mode === 'local' ? 'For the first person in this match. Nobody else can switch them on.' : 'For your own fighter. They stay on from match to match until you switch them off.'),
      NR.CHEATS.map((c) => {
        const on = !!(A.cheats & c.bit);
        return h('div', { class: 'set' }, h('span', {}, c.label, h('small', { class: 'about' }, c.about)),
          h('button', { class: 'toggle' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(on), 'aria-label': c.label, onclick: sound(() => { A.setCheats(A.cheats ^ c.bit); ui.refresh(); }) }));
      })
    ] : null;

    let match = null;
    if (inMatch) {
      const info = A.game.info, lives = info.rules && info.rules.mode === 'lives';
      const others = info.roster.filter((r) => r.id !== target);
      match = [
        h('h3', {}, 'In this match'),
        h('div', { class: 'row' },
          btn('Heal me', act('heal', target, 'Healed.'), 'btn small'),
          btn('Heal everyone', act('healall', target, 'Everyone is healed.'), 'btn small'),
          btn('Weapon rain', act('rain', target, 'Weapons incoming.'), 'btn small'),
          twice(lives ? 'Win the match' : 'Win this round', 'Really?', act('win', target), lives ? 'Ends the match with you as the winner' : 'Ends this round with you taking it'),
          twice('Skip round', 'Really skip?', act('skip', target), 'Ends this round with nobody winning it')),
        h('h3', {}, 'Tung Tung Tung Sahur'),
        h('p', {}, 'Three bat pieces turn anyone into him for 15 seconds. You can skip the pieces and stay him until the round ends.'),
        h('div', { class: 'row' },
          btn('Become Tung Tung Tung Sahur', act('sahur', target, 'Tung tung tung…'), 'btn small go'),
          btn('Change back', act('unsahur', target), 'btn small'),
          btn('Give me a bat piece', act('piece', target), 'btn small')),
        h('h3', {}, 'Give me a weapon'),
        h('div', { class: 'chips' }, NR.SPAWNABLE.map((k) => h('button', { class: 'chip', onclick: sound(() => { A.ownerAct('give', target, k); toast(`${NR.WEAPONS[k].name} on its way.`); }) }, NR.WEAPONS[k].name))),
        h('h3', {}, 'Everyone else'),
        others.length ? h('div', { class: 'admin-list' }, others.map((r) => h('div', { class: 'admin-row' },
          h('div', {}, h('b', { class: 'given' }, r.name), r.bot ? h('small', {}, 'Bot') : null),
          h('div', { class: 'row' },
            btn('Launch', act('launch', r.id), 'btn small', { title: 'Throw them high into the air' }),
            btn('Freeze', act('freeze', r.id, `${r.name} is frozen for 3 seconds.`), 'btn small', { title: 'No moving, jumping or attacking for 3 seconds' }),
            btn('Heal', act('heal', r.id), 'btn small'),
            btn('Sahur', act('sahur', r.id), 'btn small', { title: 'Turn them into Tung Tung Tung Sahur until the round ends' }),
            btn('Knock out', act('smite', r.id), 'btn small'))))) : h('p', {}, 'Nobody.')
      ];
    } else if (A.canCheat()) match = h('p', { class: 'note' }, 'Weapons, healing, launching and freezing people: open Admin from the pause menu during one of your matches.');

    let people = null;
    if (A.conn && !A.admin) {
      const why = !NR.isOwner() ? [h('p', {}, 'This browser does not have the owner key. Enter it in Settings, then come back.'), btn('Enter key', () => ui.show('ownerkey', opts), 'btn small')]
        : A.serverHash !== null && A.serverHash !== NR.OWNER_HASH ? [h('p', {}, 'This server runs a different copy of the game, set up with a different owner key, so it cannot tell that it is you.'),
          h('p', {}, 'Its host needs the latest version of the game with your current owner.js: push it to GitHub, and have them download it again and restart their server.')]
          : [h('p', {}, 'This server has not accepted your key yet.'), btn('Try again', () => A.signIn(), 'btn small')];
      people = h('div', { class: 'note' }, why);
    } else if (!A.conn) people = [h('h3', {}, 'People'), h('p', {}, 'Removing, renaming and banning people works on a server: connect with Host online or Join online, then open Admin from the lobby list or any lobby.')];
    else if (!D) people = h('p', { class: 'lead' }, 'Asking the server…');
    else {
      const when = (t) => (t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'for good');
      const mins = Math.floor(D.up / 6e4), up = mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
      const say = h('input', { type: 'text', maxlength: 160, placeholder: 'A message for everyone on this server', 'aria-label': 'Message for everyone', onkeydown: (e) => { if (e.key === 'Enter') announce(); } });
      const announce = () => { const msg = say.value.trim(); if (!msg) return; A.adminSend({ op: 'say', msg }); say.value = ''; toast('Sent to everyone.'); };
      const lock = h('button', { class: 'toggle' + (D.locked ? ' on' : ''), role: 'switch', 'aria-checked': String(D.locked), 'aria-label': 'Lock the server',
        onclick: sound(() => { A.adminSend({ op: 'lock', on: !D.locked }); toast(D.locked ? 'Anyone can join again.' : 'Locked: nobody new gets in.'); }) });
      const joinBtn = (id) => (id !== D.lobby ? btn('Join', () => A.joinAsOwner(id), 'btn small', { title: 'Go into that lobby, even if it is full' }) : null);
      people = [
        h('h3', {}, 'Server'),
        h('p', {}, `Up for ${up} · ${D.players.length} ${D.players.length === 1 ? 'person' : 'people'} · ${D.lobbies.length} ${D.lobbies.length === 1 ? 'lobby' : 'lobbies'} · ${D.lobbies.filter((l) => l.playing).length} fighting`),
        h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, say, btn('Send', announce, 'btn small')),
        h('div', { class: 'set' }, h('span', {}, 'Lock the server', h('small', { class: 'about' }, 'Nobody new can connect. People already here stay, and you can always get in.')), lock),
        h('h3', {}, `People on this server (${D.players.length})`),
        h('div', { class: 'admin-list' }, D.players.map((p) => {
          const hours = h('select', { 'aria-label': `Ban ${p.name} for` }, [['1', '1 hour'], ['24', '24 hours'], ['168', '1 week'], ['0', 'For good']].map(([v, t]) => h('option', { value: v, selected: v === '24' || null }, t)));
          return h('div', { class: 'admin-row' },
            h('div', {}, h('b', { class: 'given' }, p.name), p.me ? h('span', { class: 'tag-you' }, 'You') : null, p.warned ? h('span', { class: 'tag-you tag-warn' }, 'Warned') : null,
              h('small', {}, [p.lobby ? `${p.playing ? 'Fighting in' : 'In'} “${p.lobby}”` : 'Choosing a lobby', p.ip].filter(Boolean).join(' · '))),
            p.me || p.admin ? null : h('div', { class: 'row' },
              p.lobbyId ? joinBtn(p.lobbyId) : null,
              p.lobby ? btn('Kick', () => A.adminSend({ op: 'kick', id: p.id }), 'btn small', { title: 'Back to the lobby list; they cannot rejoin that lobby' }) : null,
              twice('Disconnect', 'Really?', () => A.adminSend({ op: 'drop', id: p.id }), 'Off the server, but they can come back'),
              btn('Rename', () => ui.show('rename', { id: p.id, name: p.name, back: opts }), 'btn small', { title: 'Give them a name you choose' }),
              p.warned ? btn('Clear warning', () => { A.adminSend({ op: 'forgive', id: p.id }); toast(`${p.name}’s warning is gone.`); }, 'btn small', { title: 'Their next inappropriate name only gets a warning, not a ban' }) : null,
              hours, twice('Ban', 'Really ban?', () => A.adminSend({ op: 'ban', id: p.id, hours: Number(hours.value) }), 'Disconnects them and keeps them out')));
        })),
        h('h3', {}, `Lobbies (${D.lobbies.length})`),
        D.lobbies.length ? h('div', { class: 'admin-list' }, D.lobbies.map((l) => h('div', { class: 'admin-row' },
          h('div', {}, h('b', { class: 'given' }, l.name), l.id === D.lobby ? h('span', { class: 'tag-you' }, 'You are here') : null,
            h('small', {}, `Host: ${l.host} · ${l.people} ${l.people === 1 ? 'person' : 'people'} · ${l.size} slots · ${l.playing ? 'fighting' : 'in the lobby'}`)),
          h('div', { class: 'row' },
            joinBtn(l.id),
            btn('Rename', () => ui.show('rename', { lobby: l.id, name: l.name, back: opts }), 'btn small'),
            l.playing ? twice('End match', 'End it?', () => A.adminSend({ op: 'stop', lobby: l.id })) : null,
            twice('Close', 'Really close?', () => A.adminSend({ op: 'close', lobby: l.id }), 'Sends everyone in it back to the list'))))) : h('p', {}, 'None open.'),
        h('div', { class: 'row spread' }, h('h3', {}, `Banned (${D.bans.length})`), D.bans.length > 1 ? twice('Unban everyone', 'Really unban all?', () => A.adminSend({ op: 'unbanall' })) : null),
        D.bans.length ? h('div', { class: 'admin-list' }, D.bans.map((b) => h('div', { class: 'admin-row' },
          h('div', {}, h('b', { class: 'given' }, b.name), h('small', {}, [b.reason, b.until ? `until ${when(b.until)}` : 'for good', b.ip].filter(Boolean).join(' · '))),
          btn('Unban', () => A.adminSend({ op: 'unban', ban: b.id }), 'btn small')))) : h('p', {}, 'Nobody.')
      ];
    }
    return h('section', { class: opts.inGame ? 'screen center' : 'screen wide', style: { '--w': 'min(820px, 100vw)', width: opts.inGame ? 'min(760px, 96vw)' : null } },
      back(opts.inGame ? 'pause' : opts.from || 'main'), h('h2', {}, 'Admin'),
      !A.canCheat() && !A.conn ? h('div', { class: 'note' }, h('p', {}, 'Only the owner of the game can use this. Enter the owner key in Settings.')) : null,
      match, cheats, people);
  };

  /** The owner renames someone, o = { id, name, back: the admin screen's args }, or a lobby, o = { lobby, name, back } */
  S.rename = (o) => {
    const A = NR.app, opts = o.back || {}, isLobby = o.lobby !== undefined;
    let warn = true;
    const input = h('input', { type: 'text', maxlength: isLobby ? 24 : 14, value: '', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'New name',
      placeholder: isLobby ? 'Its host’s name, as in “Yuzu’s lobby”' : 'A fighter’s name, picked for you', onkeydown: (e) => { if (e.key === 'Enter') go(); } });
    const go = () => {
      const name = input.value.trim();
      if (isLobby) A.adminSend({ op: 'lname', lobby: o.lobby, name });
      else A.adminSend({ op: 'rename', id: o.id, name, warn });
      toast(name ? `${o.name} is now ${name}.` : isLobby ? `${o.name} is named after its host.` : `${o.name} gets a fighter’s name.`);
      ui.show('admin', opts);
    };
    const warnBtn = h('button', { class: 'toggle on', role: 'switch', 'aria-checked': 'true', 'aria-label': 'Count as a warning',
      onclick: sound(() => { warn = !warn; warnBtn.classList.toggle('on', warn); warnBtn.setAttribute('aria-checked', String(warn)); }) });
    return h('section', { class: opts.inGame ? 'screen center' : 'screen', style: { '--w': 'min(640px, 100vw)', width: opts.inGame ? 'min(600px, 94vw)' : null } },
      back('admin', opts), h('h2', {}, isLobby ? 'Rename lobby' : 'Rename'),
      h('p', { class: 'lead' }, h('span', {}, 'Now called '), h('b', { class: 'given' }, o.name)),
      h('label', { class: 'field' }, h('span', {}, `New name (up to ${isLobby ? 24 : 14} characters)`), input),
      isLobby ? null : [
        h('div', { class: 'chips' }, NR.LOOKS.map((l) => h('button', { class: 'chip', onclick: sound(() => { input.value = l.name; input.focus(); }) }, l.name))),
        h('div', { class: 'set', style: { marginTop: '14px' } },
          h('span', {}, 'Count as a warning', h('small', { class: 'about' }, `For an inappropriate name: if they pick another one within a week, they are banned for 24 hours. Renaming never bans by itself.`)),
          warnBtn)],
      h('div', { class: 'row', style: { marginTop: '18px' } }, btn('Rename', go, 'btn go')));
  };

  // ---- touch controls

  S.touch = (opts = {}) => {
    const st = NR.settings;
    const mode = (m) => sound(() => { st.touch = m; NR.saveSettings(); ui.refresh(); });
    return h('section', { class: opts.inGame ? 'screen center' : 'screen', style: { '--w': 'min(640px, 100vw)', width: opts.inGame ? 'min(600px, 94vw)' : null } },
      back('settings', opts), h('h2', {}, 'Touch controls'),
      h('p', {}, 'On-screen controls for phones and tablets. Automatic shows them when the screen is the main way to play.'),
      h('div', { class: 'set' }, h('span', {}, 'Show them'), h('div', { class: 'chips' }, Object.entries(NR.touch.MODES).map(([m, label]) => h('button', { class: 'chip' + (st.touch === m ? ' on' : ''), 'aria-pressed': String(st.touch === m), onclick: mode(m) }, label)))),
      h('div', { class: 'set' }, h('span', {}, 'Button size'), h('input', { type: 'range', min: 0.7, max: 1.5, step: 0.05, value: st.touchSize, 'aria-label': 'Button size',
        oninput: (e) => { st.touchSize = Number(e.target.value); NR.saveSettings(); NR.touch.applySettings(); } })),
      typeof navigator.vibrate === 'function' ? toggle('Vibrate on hits', 'rumble') : null,
      h('h3', {}, 'How they work'),
      h('dl', { class: 'moves' },
        h('dt', {}, 'Left thumb'), h('dd', {}, 'Put it down anywhere on the left and drag: move, and aim the way you push. Pull down to drop through platforms or fall faster.'),
        h('dt', {}, 'Right thumb'), h('dd', {}, 'Attack, Jump, Grab and Limp. Slide between them without lifting.'),
        h('dt', {}, 'Pause'), h('dd', {}, 'The ❚❚ button at the top left.')),
      NR.touch.canFullscreen() ? h('div', { class: 'row', style: { marginTop: '18px' } }, btn(document.fullscreenElement ? 'Leave full screen' : 'Full screen', () => { NR.touch.toggleFullscreen(); setTimeout(() => ui.current === 'touch' && ui.refresh(), 300); })) : null);
  };

  // ---- controllers

  S.pads = (opts = {}) => {
    const P = NR.pads, list = P.list(), why = P.reason();
    const row = (a) => h('div', { class: 'set' }, h('span', {}, P.ACTIONS[a]), h('button', { class: 'btn bind', onclick: sound((e) => {
      if (!P.list().length) { toast('Connect a controller and press a button on it first.'); return; }
      if (ui.capture) { ui.refresh(); return; }
      e.currentTarget.textContent = 'Press a button…'; e.currentTarget.classList.add('listening');
      ui.capture = (i) => { P.bind(a, i); NR.audio.play('ok'); ui.refresh(); };
    }) }, P.bindName(a)));
    const test = (device) => {
      if (!NR.settings.rumble) toast('Rumble is switched off below.');
      else if (!P.rumble(device, 0.8, 0.8, 350)) toast('This controller or browser has no rumble.');
    };
    return h('section', { class: opts.inGame ? 'screen center' : 'screen', style: { '--w': 'min(640px, 100vw)', width: opts.inGame ? 'min(600px, 94vw)' : null } },
      back('settings', opts), h('h2', {}, 'Controllers'),
      why ? h('div', { class: 'note bad' }, h('p', {}, why))
        : list.length ? list.map(({ device, pad }) => h('div', { class: 'padrow' }, h('b', {}, NR.input.deviceLabel(device)), h('span', {}, P.padName(pad)), btn('Test rumble', () => test(device), 'btn small'), h('em', { 'data-pad': device })))
          : h('div', { class: 'note' }, h('p', {}, 'Plug in or pair up to four controllers, then press any button on each so the browser notices it.')),
      h('h3', {}, 'Buttons'),
      Object.keys(P.ACTIONS).map(row),
      h('p', { style: { marginTop: '12px' } }, 'Left stick or d-pad moves, d-pad up also jumps, and the right stick aims freely.'),
      h('div', { class: 'set' }, h('span', {}, 'Stick dead zone'), h('input', { type: 'range', min: 0.05, max: 0.6, step: 0.05, value: NR.settings.deadzone, 'aria-label': 'Stick dead zone', oninput: (e) => { NR.settings.deadzone = Number(e.target.value); NR.saveSettings(); } })),
      h('p', { style: { marginTop: '8px' } }, 'Raise it if your fighter moves or aims by itself.'),
      toggle('Rumble', 'rumble'),
      h('div', { class: 'row', style: { marginTop: '18px' } }, btn('Reset buttons', () => { P.reset(); ui.refresh(); })));
  };

  /** Live read-out of what each controller is doing, on the controller screen. */
  ui.showPads = (pads) => {
    if (ui.current !== 'pads') return;
    for (const { device, pad } of pads) {
      const el = root.querySelector(`[data-pad="${device}"]`);
      if (!el) continue;
      const L = NR.pads.stick(pad, 0), R = NR.pads.stick(pad, 2);
      const text = [...pad.buttons.map((b, i) => (NR.pads.held(pad, i) ? NR.pads.buttonName(i, device) : null)), L.d ? 'Left stick' : null, R.d ? 'Right stick' : null].filter(Boolean).join(', ') || 'Ready';
      if (el.textContent !== text) el.textContent = text;
    }
  };

  S.controls = (opts = {}) => {
    let listening = null;
    const table = h('table', { class: 'keys' },
      h('tr', {}, h('th', {}, ''), NR.input.KEYBOARDS.map((d) => h('th', {}, NR.input.deviceLabel(d)))),
      NR.input.ACTIONS.map((a) => h('tr', {}, h('td', {}, NR.input.ACTION_LABELS[a]),
        NR.input.KEYBOARDS.map((d) => h('td', {}, h('button', {
          onclick: (e) => {
            if (listening) listening.classList.remove('listening');
            listening = e.currentTarget; listening.classList.add('listening'); listening.textContent = 'press…';
            const capture = (k) => {
              k.preventDefault(); k.stopPropagation();
              ui.stopListening();
              if (k.code !== 'Escape') NR.input.bind(d, a, k.code);
              ui.show('controls', opts);
            };
            if (ui.stopListening) ui.stopListening();
            ui.stopListening = () => { removeEventListener('keydown', capture, true); ui.stopListening = null; };
            addEventListener('keydown', capture, true);
          }
        }, NR.input.keyName(NR.input.binds[d][a])))))));
    return h('section', { class: opts.inGame ? 'screen center' : 'screen', style: { '--w': '680px', width: opts.inGame ? 'min(680px, 94vw)' : null } },
      back('settings', opts), h('h2', {}, 'Keyboard'),
      h('p', {}, 'Click a key to change it. Mouse aim (on WASD) adds: aim with the mouse, left click attacks, right click grabs, Space jumps.'),
      table,
      h('div', { class: 'row', style: { marginTop: '16px' } }, btn('Reset to defaults', () => { NR.input.resetBinds(); ui.show('controls', opts); })));
  };

  S.help = () => h('section', { class: 'screen', style: { '--w': 'min(700px, 100vw)' } },
    back('main'), h('h2', {}, 'How to play'),
    h('p', { class: 'lead' }, 'Knock everyone else out: drain their health, or send them off the edge, into the lava, the saws or the lasers.'),
    h('h3', {}, 'Moves'),
    h('dl', { class: 'moves' },
      h('dt', {}, 'Jump'), h('dd', {}, 'Hold for higher. Jump off walls, too.'),
      h('dt', {}, 'Second jump'), h('dd', {}, 'Jump again in mid-air, not quite as high. You get it back when you land.'),
      h('dt', {}, 'Perfect jump'), h('dd', {}, 'Make that second jump just before someone hits you: it still hurts, but you are only nudged instead of knocked over.'),
      h('dt', {}, 'Down'), h('dd', {}, 'Drop through thin platforms; fall faster; land softly on a bouncy awning.'),
      h('dt', {}, 'Attack'), h('dd', {}, 'Punch (the third punch in a row hits hard), swing or fire what you hold. An empty gun gets thrown.'),
      h('dt', {}, 'Grab'), h('dd', {}, 'Pick up a weapon. Holding one: throw it. Down + grab: drop it. Empty-handed with nothing nearby: kick, which knocks people flat.'),
      h('dt', {}, 'Go limp'), h('dd', {}, `Flop on purpose, and hold to stay down. WASD: ${NR.input.keyName(NR.input.binds.wasd.limp)}. Arrow keys: ${NR.input.keyName(NR.input.binds.arrows.limp)}. Controller: ${NR.pads.bindName('limp')}.`),
      h('dt', {}, 'Aim'), h('dd', {}, 'Keyboard players aim with the direction keys and snap toward nearby enemies. Mouse and right stick aim freely.'),
      NR.touch.available() ? [h('dt', {}, 'Touch'), h('dd', {}, 'Drag anywhere on the left to move and aim; the buttons on the right attack, jump, grab and go limp. ❚❚ pauses.')] : null),
    h('h3', {}, 'Tips'),
    h('dl', { class: 'moves' },
      h('dt', {}, 'Hurt = light'), h('dd', {}, 'The less health you have, the further hits send you.'),
      h('dt', {}, 'Bat it back'), h('dd', {}, 'Swing a melee weapon at a bullet, disc or rocket to send it back. A Frying Pan does it just by being pointed at them.'),
      h('dt', {}, 'Breakables'), h('dd', {}, 'Crates can be knocked into people. Red barrels explode.'),
      h('dt', {}, 'Steel balls'), h('dd', {}, 'Rare. You carry two. A thrown ball ricochets, drills into whoever it hits, whirls them off their feet and spins back to your hand. Grab calls it back early. With both away, you fight with your fists. Each time a hit knocks you over you drop one; grab it again before someone else does.'),
      h('dt', {}, 'Bombs'), h('dd', {}, 'A thrown bomb can be picked up and thrown back, if you are quick.')),
    h('h3', {}, 'Weapons'),
    h('p', {}, NR.SPAWNABLE.map((k) => NR.WEAPONS[k].name).join(' · ')),
    h('h3', {}, 'Tung Tung Tung Sahur'),
    h('p', {}, 'Glowing bat pieces parachute in now and then: run into one to collect it. Three of them turn you into Tung Tung Tung Sahur for 15 seconds: a wooden log with a huge bat that hits very hard, who takes half the damage and knockback. Get knocked out and your pieces fly off for anyone to take.'));

  // ---- in game

  S.pause = () => {
    const online = NR.app.mode === 'online', isHost = online && ((NR.app.lobby && NR.app.lobby.hostId === NR.app.conn.id) || NR.app.admin);
    return h('section', { class: 'screen center' },
      h('h2', {}, online ? 'Menu' : 'Paused'),
      online ? h('p', {}, 'The match keeps going while this is open.') : null,
      h('div', { class: 'menu', style: { marginTop: '14px' } },
        btn('Resume', () => NR.app.resume(), ''),
        !online ? btn('Restart match', () => NR.app.startLocal(), '') : null,
        btn('Settings', () => ui.show('settings', { inGame: true }), ''),
        NR.app.canCheat() ? btn('Admin', () => ui.show('admin', { inGame: true }), '') : null,
        isHost ? btn('End match for everyone', () => NR.app.conn.send({ t: 'stop' }), '') : null,
        btn(online ? 'Leave lobby' : 'Quit to menu', () => (online ? NR.app.leaveLobby() : NR.app.quit()), '')));
  };

  S.results = ({ result, info, online }) => {
    const win = info.roster.find((r) => r.id === result.winner), tint = (r) => NR.legible(NR.skinOf(r).body, 3);
    const rows = [...info.roster].sort((a, b) => (b.id === result.winner) - (a.id === result.winner) || result.stats[b.id].wins - result.stats[a.id].wins || result.stats[b.id].kos - result.stats[a.id].kos);
    return h('section', { class: 'screen center', style: { borderTopColor: win ? tint(win) : null } },
      h('div', { class: 'podium' }, win ? portrait(NR.skinOf(win), 96) : null,
        h('div', {}, h('h2', { style: { color: win ? tint(win) : null } }, win ? `${win.name} wins!` : 'No winner'),
          h('p', {}, `${result.rounds} ${result.rounds === 1 ? 'round' : 'rounds'} · ${info.rules.mode === 'lives' ? `${info.rules.target} lives` : `first to ${info.rules.target}`}`))),
      h('table', { class: 'results' },
        h('tr', {}, h('th', {}, ''), h('th', {}, info.rules.mode === 'rounds' ? 'Rounds' : ''), h('th', {}, 'KOs'), h('th', {}, 'Damage'), h('th', {}, 'Self-KOs')),
        rows.map((r) => {
          const s = result.stats[r.id];
          return h('tr', { style: { '--c': tint(r) } }, h('td', {}, h('span', {}), r.name + (r.bot ? ' (bot)' : '')),
            h('td', {}, info.rules.mode === 'rounds' ? String(s.wins) : ''), h('td', {}, String(s.kos)), h('td', {}, String(s.dealt)), h('td', {}, String(s.falls)));
        })),
      online && NR.app.earned ? h('p', { class: 'lead' }, `You earned ${coinText(NR.app.earned)}.`) : null,
      h('div', { class: 'row' }, online
        ? [btn('Back to lobby', () => NR.app.toLobby(), 'btn go'), btn('Leave lobby', () => NR.app.leaveLobby())]
        : [btn('Rematch', () => NR.app.startLocal(), 'btn go'), btn('Change setup', () => NR.app.quit('local')), btn('Main menu', () => NR.app.quit())]));
  };

  // ==================================================================== driver

  ui.current = null;
  ui.args = null;

  /** Replace the visible screen. `keepFocus` keeps focus on the same control. */
  ui.show = (name, args, keepFocus) => {
    const redraw = !!root.firstChild && name === ui.current;
    const focusIndex = keepFocus || redraw ? [...root.querySelectorAll('button, input')].indexOf(document.activeElement) : -1;
    const scroll = redraw ? root.firstChild.scrollTop : 0;
    ui.current = name; ui.args = args; ui.capture = null;
    if (ui.stopListening) ui.stopListening();
    if (ui.logoTimer) cancelAnimationFrame(ui.logoTimer);
    root.replaceChildren(S[name](args || undefined));
    document.body.classList.add('inmenu'); // hides the touch controls
    if (!redraw && NR.touch) NR.touch.reset();
    if (redraw) root.firstChild.classList.add('still'); // only slide in when first opened
    root.firstChild.scrollTop = scroll;
    const all = [...root.querySelectorAll('button, input')];
    if (focusIndex >= 0 && all[focusIndex] && !all[focusIndex].disabled) all[focusIndex].focus({ preventScroll: true });
    else ui.focusFirst();
  };

  /** Redraw the current screen, e.g. after a setting changed. */
  ui.refresh = () => ui.show(ui.current, ui.args, true);

  ui.hide = () => { ui.current = ui.args = ui.capture = null; root.replaceChildren(); document.body.classList.remove('inmenu'); if (ui.logoTimer) cancelAnimationFrame(ui.logoTimer); };

  ui.focusFirst = () => {
    // Do not pop up on-screen keyboards or steal typing; focus the first real choice.
    const first = root.querySelector('.menu button, .btn.go:not(:disabled), button.btn, button.stage, .slot button');
    if (first && !matchMedia('(pointer: coarse)').matches) first.focus({ preventScroll: true });
  };

  ui.back = () => {
    const b = root.querySelector('[data-back]');
    if (b) b.click();
    else if (ui.current === 'pause') NR.app.resume();
  };

  /** Width of the left panel, so the live fight behind can be centred in what remains. */
  ui.panelWidth = () => {
    const s = root.firstChild;
    if (!s || s.classList.contains('center') || innerWidth < 900) return 0;
    return s.offsetWidth - 40;
  };

  /** Move focus with arrow keys or a controller, to the nearest control in that direction. */
  ui.nav = (dx, dy) => {
    const all = [...root.querySelectorAll('button:not(:disabled), input, a.btn')].filter((e) => e.offsetParent);
    if (!all.length) return;
    const cur = document.activeElement;
    if (dx && cur.type === 'range') { if (dx > 0) cur.stepUp(); else cur.stepDown(); cur.dispatchEvent(new Event('input')); NR.audio.play('move'); return; }
    if (!all.includes(cur)) { all[0].focus(); return; }
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bd = Infinity;
    for (const e of all) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const along = (bx - ax) * dx + (by - ay) * dy, across = Math.abs((bx - ax) * dy) + Math.abs((by - ay) * dx);
      if (along <= 4) continue;
      const d = along + across * 2.5;
      if (d < bd) { bd = d; best = e; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); NR.audio.play('move'); }
  };

  /** The title, drawn in wobbling noodle strokes. */
  ui.animateLogo = (c) => {
    const g = c.getContext('2d');
    const draw = (t) => {
      if (!c.isConnected) { ui.logoTimer = requestAnimationFrame(draw); if (ui.current !== 'main') cancelAnimationFrame(ui.logoTimer); return; }
      g.clearRect(0, 0, c.width, c.height);
      const s = t / 1000;
      NR.art.logoLine(g, 'NOODLE', 24, 26, 8.4, NR.theme.accent, s);
      NR.art.logoLine(g, 'RIOT', 24, 178, 8.4, NR.theme.accent2, s + 2);
      NR.art.weapon(g, 'bat', 560, 236, -0.6 + Math.sin(s * 2.1) * 0.12, { scale: 2.1, center: true });
      ui.logoTimer = requestAnimationFrame(draw);
    };
    ui.logoTimer = requestAnimationFrame(draw);
  };

  ui.toast = toast;
  NR.ui = ui;
})(globalThis.NR);
