/*
 * pay.js: the pay-to-play page (pay.html), which the server shows in place of the game
 * until this browser's Formbar login has paid the entry fee (accounts.js, payEntry).
 */
'use strict';
(() => {
  const box = document.getElementById('pay');

  /** A small element maker: h('p', { class: 'lead' }, 'text', child...). */
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null) el.append(k);
    return el;
  }
  const show = (...kids) => box.replaceChildren(h('h2', {}, 'Noodle Riot'), ...kids);
  const note = (msg, bad) => h('div', { class: bad ? 'note bad' : 'note' }, h('p', {}, msg));
  const loginBtn = (label) => h('div', { class: 'row' }, h('button', { class: 'btn go', onclick: () => { location.href = '/login'; } }, label));
  const enter = () => location.replace('/');

  async function load() {
    let d;
    try {
      const r = await fetch('/api/me', { cache: 'no-store' });
      d = await r.json();
    } catch (e) { show(note('Could not reach the game’s server. Refresh to try again.', true)); return; }
    const e = d.entry || {};
    if (!e.fee || e.paid) { enter(); return; }
    const price = [h('div', { class: 'price' }, `${e.fee} digipogs`),
      h('p', { class: 'lead' }, e.hours ? `to play for ${e.hours} hour${e.hours === 1 ? '' : 's'}.` : 'to play. Pay once, play as much as you like.')];

    if (!e.ready) { show(...price, note(e.why, true)); return; }
    if (!d.account) {
      show(...price, h('p', {}, 'Log in with your Formbar account to pay.'), loginBtn('Log in with Formbar'));
      return;
    }

    const status = h('div', {});
    const pin = h('input', { type: 'password', inputmode: 'numeric', maxlength: '6', autocomplete: 'off', placeholder: '4–6 digits', 'aria-label': 'Digipog PIN',
      onkeydown: (ev) => { if (ev.key === 'Enter') pay(); } });
    const btn = h('button', { class: 'btn go', onclick: () => pay() }, `Pay ${e.fee} digipogs`);
    const say = (msg, bad) => status.replaceChildren(note(msg, bad));

    async function pay() {
      if (btn.disabled) return;
      if (!/^\d{4,6}$/.test(pin.value)) { say('Type your digipog PIN: 4 to 6 digits.', true); return; }
      btn.disabled = true;
      say('Paying through Formbar…');
      let r;
      try {
        const res = await fetch('/api/pay-entry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: pin.value }) });
        r = await res.json();
      } catch (err) { r = { ok: false, msg: 'Could not reach the server.' }; }
      pin.value = '';
      btn.disabled = false;
      if (r.ok) { say(r.msg); setTimeout(enter, 900); return; }
      say(r.msg, true);
      if (r.login) status.append(loginBtn('Log in again'));
    }

    show(...price,
      h('p', {}, `Logged in as ${d.account.name}. The digipogs go to the game’s owner on Formbar and cannot be refunded.`),
      h('label', { class: 'field' }, h('span', {}, 'Your digipog PIN'), pin),
      h('div', { class: 'row' }, btn),
      status,
      h('p', { class: 'foot' }, 'Your PIN goes to this game’s server, which passes it to Formbar to make the payment. It is never saved. ',
        h('a', { href: '/logout' }, 'Not you?')));
    pin.focus();
  }
  load();
})();
