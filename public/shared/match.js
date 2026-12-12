/*
 * match.js: a whole match, i.e. a series of rounds with a score.
 *
 * Used by the browser for local play and by the server for online play, so both
 * follow exactly the same rules.
 *
 *   rounds mode: last fighter standing takes the round, first to `target` rounds wins
 *   lives mode:  one long round, everyone has `target` lives, last one left wins
 */
(function (NR) {
  'use strict';

  const C = NR.C;

  NR.RULES = {
    rounds: { label: 'Rounds', unit: 'round wins', options: [2, 3, 5, 10], def: 3 },
    lives: { label: 'Lives', unit: 'lives each', options: [1, 3, 5, 10], def: 3 }
  };

  /** Make any rules object (possibly from the network) safe to use. */
  NR.cleanRules = (r) => {
    const mode = r && r.mode === 'lives' ? 'lives' : 'rounds';
    const target = Math.round(Number(r && r.target));
    return { mode, target: target >= 1 && target <= 20 ? target : NR.RULES[mode].def };
  };

  class Match {
    /**
     * @param {Array}  o.roster  [{ id, slot, name, bot }]  bot is a skill name or null
     * @param {object} o.rules   { mode, target }
     * @param {string} o.stage   a stage id, or 'random' for a new one each round
     */
    constructor({ roster, rules, stage, seed }) {
      this.roster = roster;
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
        this.bag = NR.STAGE_IDS.slice();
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

    /** The owner's buttons, in the round being played. `target` is a fighter id. */
    ownerAction(op, target, weapon) {
      if (this.done) return;
      const sim = this.sim, f = sim.fighter(target);
      switch (op) {
        case 'give': sim.give(f, weapon); break;
        case 'heal': sim.heal(f); break;
        case 'healall': for (const o of sim.fighters) sim.heal(o); break;
        case 'smite': sim.smite(f); break;
        case 'launch': sim.launch(f); break;
        case 'freeze': sim.freeze(f); break;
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
      for (const id in this.bots) all[id] = this.bots[id].think(this.sim);
      this.sim.step(all);
      if (!this.sim.over || this.sim.tick - this.sim.overTick < C.ROUND_END_HOLD) return null;

      for (const f of this.sim.fighters) {
        const s = this.stats[f.id];
        s.kos += f.kos; s.falls += f.falls; s.dealt += Math.round(f.dealt);
      }
      const w = this.sim.winner;
      if (w !== null) this.stats[w].wins++;
      const finished = w !== null && (this.rules.mode === 'lives' || this.stats[w].wins >= this.rules.target);
      if (finished) { this.done = { winner: w, stats: this.stats, rules: this.rules, rounds: this.round }; return 'end'; }
      this.newRound();
      return 'round';
    }

    /** Everything a renderer needs to know that does not change during a round. */
    info() {
      return {
        round: this.round, stage: this.sim.stageId, rules: this.rules,
        roster: this.roster.map((r) => ({ id: r.id, slot: r.slot, name: r.name, bot: r.bot || null, skin: NR.skinOf(r) })),
        wins: Object.fromEntries(Object.entries(this.stats).map(([id, s]) => [id, s.wins]))
      };
    }
  }

  NR.Match = Match;
})(globalThis.NR);
