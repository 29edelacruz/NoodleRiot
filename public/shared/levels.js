/*
 * levels.js: community levels, made in the level editor.
 *
 * A level is kept as a small plain object (a "draft"), the same in the editor, on
 * the wire and in the server's levels.json:
 *
 *     { name, theme, ice, solids: [[x, y, w, h]], planks: [{ x, y, w, bounce?, crumble? }],
 *       saws: [{ x, y, r }], props: [['crate' | 'barrel', x, y]], spawns: [[x, y]] }
 *
 * cleanDraft() checks one (anything from a player or the network goes through it) and
 * levelStage() turns it into a stage like those in stages.js. The server keeps the
 * levels and sends them to everyone (levelstore.js); setLevels() adds them to NR.STAGES.
 */
(function (NR) {
  'use strict';

  const C = NR.C;

  NR.LEVEL = {
    GRID: 20,
    MAX: { solids: 40, planks: 40, saws: 6, props: 14, spawns: 8 },
    NAME: 24,
    // Built-in stages whose look (sky, scenery, colours) a level can borrow.
    THEMES: ['yard', 'slag', 'ripcut', 'thinice', 'orbit', 'market', 'metro', 'springs', 'gale', 'clock']
  };

  /** Ids of the community levels, newest first. */
  NR.CUSTOM_IDS = [];

  const num = (v, lo, hi) => NR.clamp(Math.round(Number(v) || 0), lo, hi);
  const list = (a, max) => (Array.isArray(a) ? a.slice(0, max) : []);

  /** A checked copy of a draft. Throws an Error, with a message for the player, if it cannot be played. */
  NR.cleanDraft = (d) => {
    if (!d || typeof d !== 'object') throw new Error('That is not a level.');
    const M = NR.LEVEL.MAX;
    const out = {
      name: String(d.name || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, NR.LEVEL.NAME),
      theme: NR.LEVEL.THEMES.includes(d.theme) ? d.theme : 'yard',
      ice: d.ice === true,
      solids: list(d.solids, M.solids).filter(Array.isArray).map(([x, y, w, h]) => [num(x, -200, 1780), num(y, 40, 1000), num(w, 20, 2000), num(h, 20, 1000)]),
      planks: list(d.planks, M.planks).filter((p) => p && typeof p === 'object').map((p) => {
        const q = { x: num(p.x, -100, 1680), y: num(p.y, 60, 980), w: num(p.w, 40, 700) };
        if (p.bounce) q.bounce = true; else if (p.crumble) q.crumble = true;
        return q;
      }),
      saws: list(d.saws, M.saws).filter((s) => s && typeof s === 'object').map((s) => ({ x: num(s.x, 0, 1600), y: num(s.y, 60, 1000), r: num(s.r || 40, 24, 70) })),
      props: list(d.props, M.props).filter((p) => Array.isArray(p) && (p[0] === 'crate' || p[0] === 'barrel')).map(([k, x, y]) => [k, num(x, 40, 1560), num(y, 40, 980)]),
      spawns: list(d.spawns, M.spawns).filter(Array.isArray).map(([x, y]) => [num(x, 40, 1560), num(y, 60, 940)])
    };
    if (!out.name) throw new Error('Give the level a name.');
    if (!out.spawns.length) throw new Error('Put at least one spawn point (where fighters start).');
    if (!out.solids.length && !out.planks.length) throw new Error('Add something to stand on: a block or a plank.');
    return out;
  };

  /** A checked draft as a stage for the simulation and the renderer. */
  NR.levelStage = (d, meta = {}) => {
    const spawns = [];
    for (let i = 0; i < 8; i++) spawns.push(d.spawns[i % d.spawns.length].slice()); // eight, repeating if fewer were placed
    return {
      name: d.name, blurb: meta.by ? `A community level by ${meta.by}.` : 'A community level.',
      custom: true, by: meta.by || null, byId: meta.byId === undefined ? null : meta.byId, v: meta.at || 0,
      theme: d.theme, gravity: 1, ice: d.ice,
      solids: d.solids.map((s) => s.slice()),
      planks: d.planks.map((p) => ({ x: p.x, y: p.y, w: p.w, ...(p.bounce ? { bounce: 16.5 } : p.crumble ? { crumble: true } : {}) })),
      hazards: d.saws.map((s) => ({ type: 'saw', x: s.x, y: s.y, r: s.r, ax: 0, ay: 0, period: 300 })),
      props: d.props.map((p) => p.slice()),
      spawns
    };
  };

  /**
   * The community levels a server has: [{ id, name, by, byId, at, level }], newest first.
   * A level that goes away stays in NR.STAGES, in case a match on it is still being played.
   */
  NR.setLevels = (levels) => {
    const ids = [];
    for (const l of Array.isArray(levels) ? levels : []) {
      if (!l || !/^c\d{1,9}$/.test(l.id)) continue;
      try { NR.STAGES[l.id] = NR.levelStage(NR.cleanDraft(l.level), l); ids.push(l.id); } catch (e) { /* skip a broken one */ }
    }
    NR.CUSTOM_IDS = ids;
  };

  /** Can this stage be picked here? Owner-only stages need the owner; community levels must still exist. */
  NR.canPickStage = (id, owner) => {
    if (id === 'random') return true;
    const s = Object.hasOwn(NR.STAGES, id) && NR.STAGES[id];
    if (!s) return false;
    if (s.custom) return NR.CUSTOM_IDS.includes(id);
    return !s.owner || !!owner;
  };

  /** An empty draft for the editor: a floor and two spawn points. */
  NR.newDraft = () => ({
    name: '', theme: 'yard', ice: false,
    solids: [[200, 700, 1200, 260]], planks: [], saws: [], props: [],
    spawns: [[500, 640], [1100, 640]]
  });

  NR.STAGE_W = C.W;
})(globalThis.NR);
