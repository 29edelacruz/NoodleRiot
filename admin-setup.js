/*
 * admin-setup.js: make the owner's secret key.
 *
 *     node admin-setup.js          make a key, if there is none yet
 *     node admin-setup.js --new    replace it (the old key stops working)
 *
 * The key goes in owner-key.txt, which git ignores: keep it to yourself. Only a
 * hash of it goes in public/shared/owner.js, which is meant to be committed, so
 * that every server running this code knows who the owner is.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const NR = require('./load-shared.js');

const KEY_FILE = path.join(__dirname, 'owner-key.txt');
const OWNER_FILE = path.join(__dirname, 'public', 'shared', 'owner.js');
const LINE = /NR\.OWNER_HASH = '[0-9a-f]*';/;

const source = fs.readFileSync(OWNER_FILE, 'utf8');
if (!LINE.test(source)) { console.error('Could not find the OWNER_HASH line in public/shared/owner.js.'); process.exit(1); }

if (NR.OWNER_HASH && !process.argv.includes('--new')) {
  console.log(`\n  This game already has an owner key${fs.existsSync(KEY_FILE) ? ', in owner-key.txt' : ''}.\n  To replace it (the old one stops working): node admin-setup.js --new\n`);
  process.exit(0);
}

const key = 'nr-' + crypto.randomBytes(24).toString('hex');
fs.writeFileSync(KEY_FILE, key + '\n', { mode: 0o600 });
fs.writeFileSync(OWNER_FILE, source.replace(LINE, `NR.OWNER_HASH = '${NR.ownerHash(key)}';`));

console.log(`
  Your owner key is in owner-key.txt. Keep it secret: anyone with it is admin.

  1. In the game: Settings -> Owner key, paste it in. That browser is now the owner's.
  2. Commit public/shared/owner.js (it holds only a hash of the key), so that every
     copy of the game, and every server running it, knows you are the owner.
  3. Restart any server that is running, and refresh the game page.
`);
