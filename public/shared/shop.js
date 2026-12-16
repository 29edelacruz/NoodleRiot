/*
 * shop.js: coins. What the shop sells, and what playing online earns.
 *
 * The server keeps everyone's coins (accounts.js). This file is shared so that the
 * menus show the same prices and rates the server uses.
 *
 * The shop is empty for now. To sell something, add a row:
 *     { id: 'gold-hat', name: 'Gold hat', price: 200, about: 'Shiny.' }
 * The server takes the coins and remembers who owns it (account.items); making the
 * item do something in the game is up to you.
 */
(function (NR) {
  'use strict';

  NR.SHOP = [];

  /** Coins for a finished online match, for players logged in with Formbar. */
  NR.EARN = { match: 5, ko: 2, round: 3, win: 10, most: 50 };

  /**
   * What fighter `id` earned in a finished match. `people` is how many different
   * people played in it: only matches with at least two pay, so nobody can farm bots.
   */
  NR.coinsFor = (result, id, people) => {
    const s = result && result.stats[id];
    if (!s || people < 2) return 0;
    const E = NR.EARN;
    const n = E.match + E.ko * s.kos + (result.rules.mode === 'rounds' ? E.round * s.wins : 0) + (result.winner === id ? E.win : 0);
    return Math.min(E.most, n);
  };
})(globalThis.NR);
