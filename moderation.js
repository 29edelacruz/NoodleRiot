/*
 * moderation.js: spotting inappropriate player and lobby names. Used by server.js.
 *
 * Names are short, so this looks for a list of words after undoing the usual
 * disguises: capitals, accents, l33t-speak, dots or spaces between letters, and
 * stretched letters ("fuuuuck"). Words that hide inside ordinary names ("ass" in
 * "Cassie", "cum" in "Cumberland") only count when they stand on their own.
 * Nothing catches everything; the owner can still rename anyone by hand.
 */
'use strict';

// Found anywhere in a name, even run together with other letters.
const ANYWHERE = [
  'fuck', 'fck', 'shit', 'cunt', 'bitch', 'whore', 'slut', 'bastard', 'asshole', 'arsehole', 'dickhead', 'motherf', 'wanker',
  'nigger', 'nigga', 'niggr', 'faggot', 'fagot', 'retard', 'kike', 'chink', 'tranny', 'beaner', 'wetback', 'raghead', 'towelhead',
  'raping', 'molest', 'pedophil', 'paedophil', 'incest',
  'penis', 'vagina', 'pussy', 'blowjob', 'handjob', 'boner', 'dildo', 'porn', 'hentai', 'cumshot', 'jizz', 'orgasm', 'masturb', 'twat', 'clit', 'testicle', 'scrotum', 'milf', 'nude', 'naked',
  'nazi', 'hitler', 'heilhit', 'siegheil', 'kkk', 'swastika', 'killyourself'
];

// Only as a whole word: these letters also turn up inside harmless names.
const WHOLE = [
  'ass', 'arse', 'dick', 'cock', 'cum', 'sex', 'sexy', 'anal', 'anus', 'tit', 'tits', 'titty', 'boob', 'boobs', 'fag', 'fags', 'spic', 'gook', 'dyke', 'coon',
  'homo', 'rape', 'raped', 'rapes', 'rapist', 'pedo', 'paedo', 'nig', 'nigs', 'hoe', 'hoes', 'piss', 'butthole', 'semen', 'horny', 'wank', 'fuk', 'puta', 'puto', 'kys'
];

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't', '€': 'e', '£': 'l' };

/** Lower case, without accents, with look-alike digits and symbols turned into letters. */
function plain(text, one = 'i') {
  return String(text).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[0-9@$!|+€£]/g, (c) => (c === '1' ? one : LEET[c] || c));
}

/** "fuuuck" -> "fuck" (runs of three or more become one) and -> "fuuck" (become two). */
const squeeze = (s) => [s, s.replace(/(.)\1{2,}/g, '$1'), s.replace(/(.)\1{2,}/g, '$1$1')];

/** Is this name inappropriate? */
function isBadName(name) {
  const text = String(name || '');
  if (!text.trim()) return false;
  // Split "BigDick" into words before the capitals are lost.
  const spaced = text.replace(/([a-z])([A-Z])/g, '$1 $2');
  for (const one of ['i', 'l']) {
    const letters = plain(text, one).replace(/[^a-z]/g, '');
    for (const s of squeeze(letters)) if (ANYWHERE.some((w) => s.includes(w))) return true;
    const words = plain(spaced, one).split(/[^a-z]+/).filter(Boolean);
    // "S E X": letters on their own are read as one word.
    words.push(...(plain(spaced, one).match(/\b[a-z](?:[^a-z]+[a-z]\b)+/g) || []).map((w) => w.replace(/[^a-z]/g, '')));
    for (const word of words) for (const s of squeeze(word)) if (WHOLE.includes(s) || ANYWHERE.includes(s)) return true;
  }
  return false;
}

module.exports = { isBadName };
