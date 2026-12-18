/*
 * match.js: a whole match, i.e. a series of rounds with a score.
 *
 * Used by the browser for local play and by the server for online play, so both
 * follow exactly the same rules.
 *
 *   rounds mode: last fighter (or team) standing takes the round, first to `target` rounds wins
 *   lives mode:  one long round, everyone has `target` lives, last one (or team) left wins
 *   waves mode:  the players against waves of enemy bots, until `target` waves are beaten
 *                (0: no end) or everyone is out of lives. Solo, together, or every one for themselves.
 *
 * Any mode can be played in teams (2v2, 3v3, 4v4: the first half of the slots against
 * the second), with power-ups, and with each weapon's share of the drops set.
 */
(function (NR) {
  'use strict';

  const C = NR.C;

  NR.RULES = {
    rounds: { label: 'Rounds', unit: 'round wins', options: [2, 3, 5, 10], def: 3 },
    lives: { label: 'Lives', unit: 'lives each', options: [1, 3, 5, 10], def: 3 },
    waves: { label: 'Wave survival', unit: 'waves', options: [5, 10, 20, 0], def: 10 } // 0: endless
  };
  NR.WAVE_LIVES = 3;   // each player's lives in wave survival
  NR.ENEMY_TEAM = 9;   // the waves' side

  /** How often weapons drop, as a multiple of the usual. */
  NR.DROP_RATES = { off: { label: 'Off', k: 0 }, few: { label: 'Few', k: 0.5 }, normal: { label: 'Normal', k: 1 }, lots: { label: 'Lots', k: 2 } };

  /** Each weapon's usual share of the drops, in percent. */
  NR.defaultOdds = () => {
    const sum = NR.SPAWNABLE.reduce((n, id) => n + NR.WEAPONS[id].odds, 0);
    return Object.fromEntries(NR.SPAWNABLE.map((id) => [id, Math.max(1, Math.round((NR.WEAPONS[id].odds * 100) / sum))]));
  };

  /** The two sides in team play. */
  NR.TEAMS = [{ name: 'Red team', color: '#ff4b3e' }, { name: 'Blue team', color: '#3f7cff' }];

  /**
   * Make any rules object (possibly from the network) safe to use.
   *   teams     true: two teams (the first half of the slots against the second). In wave
   *             survival: the players together against the waves; false, also hitting each other.
   *   powerups  power-ups drop in
   *   pieces    bat pieces (Tung Tung Tung Sahur) drop in
   *   drops     a key of NR.DROP_RATES
   *   odds      weapon id -> 0..100, each one's chance of being the next drop (0: never)
   */
  NR.cleanRules = (r) => {
    r = r && typeof r === 'object' ? r : {};
    const mode = Object.hasOwn(NR.RULES, r.mode) ? r.mode : 'rounds';
    const target = Math.round(Number(r.target));
    const odds = NR.defaultOdds();
    if (r.odds && typeof r.odds === 'object') for (const id in odds) {
      const n = Math.round(Number(r.odds[id]));
      if (Number.isFinite(n)) odds[id] = NR.clamp(n, 0, 100);
    }
    return {
      mode,
      target: (target >= 1 && target <= 50) || (mode === 'waves' && target === 0) ? target : NR.RULES[mode].def,
      teams: mode === 'waves' ? r.teams !== false : r.teams === true,
      powerups: r.powerups === true,
      pieces: r.pieces !== false,
      drops: Object.hasOwn(NR.DROP_RATES, r.drops) ? r.drops : 'normal',
      odds
    };
  };

  /** Which team a slot plays for (null: on its own), out of `size` slots. */
  NR.teamOf = (slot, size, rules) => {
    if (rules.mode === 'waves') return rules.teams ? 0 : null;
    return rules.teams ? (slot < size / 2 ? 0 : 1) : null;
  };

  /** How many fighters a match needs to start. */
  NR.minFighters = (rules) => (rules.mode === 'waves' ? 1 : 2);

  /** Wave survival's enemies are not in the roster: this stands in for them. */
  NR.ENEMY = { name: 'Goon', skin: { body: '#6b6577', accent: '#ff4b3e', hat: 'ninja', eyes: 'angry', pattern: 'socks' } };
  NR.rosterOf = (info, id) => info.roster.find((r) => r.id === id) || Object.assign({ id, slot: 0, bot: 'normal', enemy: true }, NR.ENEMY);

  class Match {
    /**
     * @param {Array}  o.roster  [{ id, slot, name, bot }]  bot is a skill name or null
     * @param {object} o.rules   { mode, target }
     * @param {string} o.stage   a stage id, or 'random' for a new one each round
     */
    constructor({ roster, rules, stage, seed }) {
      this.roster = roster;
      this.teamWins = [0, 0];
      this.rules = NR.cleanRules(rules);
      this.stagePick = stage;
      this.rand = NR.rng(seed === undefined ? Math.floor(Math.random() * 1e9) : seed);
      this.round = 0;
      this.stats = {};
      for (const r of roster) this.stats[r.id] = { wins: 0, kos: 0, falls: 0, dealt: 0 };
      this.done = null; // becomes the final result
      this.cheats = {}; // the owner's cheats, by fighter id; kept from round to round
      this.bag = [];
      this.newRound();
    }

    pickStage() {
      if (NR.STAGES[this.stagePick]) return this.stagePick;
      // Shuffle-bag: see every stage once before any repeats.
      if (!this.bag.length) {
        this.bag = NR.STAGE_IDS.filter((id) => !NR.STAGES[id].owner);
        for (let i = this.bag.length - 1; i > 0; i--) {
          const j = Math.floor(this.rand() * (i + 1));
          [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
        }
        if (this.sim && this.bag[0] === this.sim.stageId) this.bag.reverse();
      }
      return this.bag.shift();
    }

    newRound() {
      this.round++;
      const stage = this.pickStage();
      this.sim = new NR.Sim({ stage, roster: this.roster, rules: this.rules, seed: Math.floor(this.rand() * 1e9) });
      this.bots = {};
      for (const r of this.roster) if (r.bot) this.addBot(r);
      for (const f of this.sim.fighters) f.ch = this.cheats[f.id] || 0;
    }

    /** Turn the owner's cheats on or off (NR.CHEAT bits). Only ever called for the owner. */
    setCheats(id, bits) {
      if (!this.roster.some((r) => r.id === id)) return;
      this.cheats[id] = NR.cleanCheats(bits);
      const f = this.sim.fighter(id);
      if (f) f.ch = this.cheats[id];
    }

    /**
     * The owner's buttons, in the round being played. `target` is a fighter id; `me` is the
     * owner's own, whom the buttons for everyone else leave alone.
     */
    ownerAction(op, target, weapon, me = null) {
      if (this.done) return;
      const sim = this.sim, f = sim.fighter(target), others = sim.fighters.filter((o) => o.id !== me);
      switch (op) {
        case 'give': sim.give(f, weapon); break;
        case 'heal': sim.heal(f); break;
        case 'healall': for (const o of sim.fighters) sim.heal(o); break;
        case 'smite': sim.smite(f); break;
        case 'launch': sim.launch(f); break;
        case 'freeze': sim.freeze(f); break;
        case 'disarm': sim.disarm(f); break;
        case 'arm': sim.arm(f); break;
        case 'protect': sim.protect(f); break;
        case 'bring': sim.bring(f, sim.fighter(me)); break;
        case 'launchall': for (const o of others) sim.launch(o); break;
        case 'freezeall': for (const o of others) sim.freeze(o); break;
        case 'disarmall': for (const o of others) sim.disarm(o); break;
        case 'armall': for (const o of sim.fighters) sim.arm(o); break;
        case 'rain': sim.rain(); break;
        case 'win': sim.winRound(f); break;
        case 'sahur': if (f && !f.sahur) sim.becomeSahur(f, NR.SAHUR.FOREVER); break; // until the round ends
        case 'unsahur': sim.endSahur(f); break;
        case 'piece': sim.givePiece(f); break;
        case 'skip': sim.skipRound(); break;
      }
    }

    addBot(r) { this.bots[r.id] = new NR.Bot(r.id, r.bot, Math.floor(this.rand() * 1e9)); }

    /** Hand a fighter over to the computer, e.g. when someone disconnects. */
    makeBot(id, skill) {
      const r = this.roster.find((o) => o.id === id);
      if (r && !r.bot) { r.bot = skill || 'normal'; this.addBot(r); }
    }

    /**
     * Advance one tick.
     * @param {object} inputs  human inputs by fighter id; bots fill in their own
     * @returns {?string} 'round' when a new round has just begun, 'end' when the match is over
     */
    step(inputs) {
      if (this.done) return null;
      const all = Object.assign({}, inputs);
      for (const bot of Object.values(this.bots)) { // by bot.id: object keys are text, ids are numbers
        if (this.sim.fighter(bot.id)) all[bot.id] = bot.think(this.sim);
        else delete this.bots[bot.id]; // an enemy that has been cleared away
      }
      this.sim.step(all);
      for (const r of this.sim.takeSpawned()) this.addBot(r); // wave survival's enemies
      if (!this.sim.over || this.sim.tick - this.sim.overTick < C.ROUND_END_HOLD) return null;

      for (const f of this.sim.fighters) {
        const s = this.stats[f.id];
        if (!s) continue; // enemies
        s.kos += f.kos; s.falls += f.falls; s.dealt += Math.round(f.dealt);
      }
      const w = this.sim.winner, team = this.sim.winTeam;
      if (this.rules.mode === 'waves') {
        const wv = this.sim.wave;
        this.done = { winner: w, team, stats: this.stats, rules: this.rules, rounds: 1, waves: wv.cleared, cleared: !!this.sim.cleared };
        return 'end';
      }
      if (team !== null) { // the whole team takes the round
        this.teamWins[team]++;
        for (const r of this.roster) if (r.team === team) this.stats[r.id].wins++;
      } else if (w !== null) this.stats[w].wins++;
      const score = team !== null ? this.teamWins[team] : w !== null ? this.stats[w].wins : 0;
      const finished = w !== null && (this.rules.mode === 'lives' || score >= this.rules.target);
      if (finished) { this.done = { winner: w, team, stats: this.stats, rules: this.rules, rounds: this.round }; return 'end'; }
      this.newRound();
      return 'round';
    }

    /** Everything a renderer needs to know that does not change during a round. */
    info() {
      return {
        round: this.round, stage: this.sim.stageId, rules: this.rules,
        roster: this.roster.map((r) => ({ id: r.id, slot: r.slot, name: r.name, bot: r.bot || null, skin: NR.skinOf(r), team: r.team === undefined ? null : r.team })),
        wins: Object.fromEntries(Object.entries(this.stats).map(([id, s]) => [id, s.wins]))
      };
    }
  }

  NR.Match = Match;
})(globalThis.NR);
