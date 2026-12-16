/*
 * Loads the browser's /shared scripts into Node, so that the host server and the
 * tests run exactly the same game code as the client.
 */
'use strict';
globalThis.Matter = require('./public/vendor/matter.min.js');
for (const name of ['core', 'owner', 'skins', 'weapons', 'stages', 'levels', 'sim', 'ai', 'match', 'codec', 'shop']) require(`./public/shared/${name}.js`);
module.exports = globalThis.NR;
