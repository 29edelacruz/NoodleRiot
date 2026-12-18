/*
 * build.js: makes the obfuscated copy of the game in dist/, which is what the host runs.
 *
 *     npm run build              (or: node build.js [folder], dist by default)
 *
 * Every JavaScript file, server and page alike and the Matter.js library too, is run
 * through javascript-obfuscator: names renamed, every string encoded, control flow
 * scrambled (not in the physics, which must stay fast; see HOT). Matter.js keeps its licence line, which its MIT licence asks for. HTML
 * and CSS lose their comments and spacing. Fonts and licence texts are copied as they are.
 * The readable source stays where it is: change that, then build again.
 *
 * dist/ holds code only. Its server.js finds the marker file .obfuscated and so reads
 * .env and formbar.json and keeps accounts.json and bans.json in the project folder, one up.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const JavaScriptObfuscator = require('javascript-obfuscator');

const ROOT = __dirname;
const OUT = path.resolve(ROOT, process.argv[2] || 'dist');
const SERVER_FILES = ['server.js', 'accounts.js', 'formbar.js', 'env.js', 'moderation.js', 'load-shared.js'];
const AS_IS = [/\.woff2$/, /\.txt$/];
// The physics engine and the fight itself run 60 times a second for every match: there,
// names are renamed and strings encoded, but the flow is left alone, which would slow it many times over.
const HOT = [/^public[\\/]vendor[\\/]matter/, /^public[\\/]shared[\\/](sim|ai|core)\.js$/];

// Strong, but light enough on the physics (sim.js runs 60 times a second on server and page).
const OPTIONS = {
  compact: true,
  simplify: true,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: true,                  // safe: each page script is wrapped, and they share only NR
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.3,
  deadCodeInjection: true,
  deadCodeInjectionThreshold: 0.1,
  numbersToExpressions: true,
  splitStrings: true,
  splitStringsChunkLength: 8,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 1,              // every string, none left in plain sight
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayIndexShift: true,
  stringArrayWrappersCount: 2,
  stringArrayWrappersType: 'function',
  stringArrayCallsTransform: true,
  stringArrayCallsTransformThreshold: 0.5,
  selfDefending: false,                 // it can break strict-mode code
  unicodeEscapeSequence: false,
  sourceMap: false
};
const LIGHT = {
  ...OPTIONS,
  controlFlowFlattening: false, deadCodeInjection: false, numbersToExpressions: false, splitStrings: false,
  stringArrayCallsTransform: false, stringArrayWrappersCount: 1, stringArrayWrappersType: 'variable'
};

/** Every file under `dir`, as paths relative to the project. */
function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(rel)); else out.push(rel);
  }
  return out;
}

function build() {
  // Never over the source: not the project folder, a folder above it, or public/.
  if (OUT === ROOT || ROOT.startsWith(OUT + path.sep) || (OUT + path.sep).startsWith(path.join(ROOT, 'public') + path.sep)) throw new Error(`Will not build into ${OUT}`);
  // Empty the folder rather than delete it: Windows will not delete a folder a terminal is open in.
  fs.mkdirSync(OUT, { recursive: true });
  for (const e of fs.readdirSync(OUT)) fs.rmSync(path.join(OUT, e), { recursive: true, force: true });
  const files = [...SERVER_FILES, ...walk('public')];
  let n = 0, before = 0, after = 0;
  const t0 = Date.now();
  for (const rel of files) {
    const from = path.join(ROOT, rel), to = path.join(OUT, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (AS_IS.some((re) => re.test(rel))) { fs.copyFileSync(from, to); continue; }
    const src = fs.readFileSync(from, 'utf8');
    let code = src;
    const ext = path.extname(rel);
    if (ext === '.js') {
      // A prefix per file, so the helpers the obfuscator adds never clash on the page.
      const opts = HOT.some((re) => re.test(rel)) ? LIGHT : OPTIONS;
      code = JavaScriptObfuscator.obfuscate(src, { ...opts, target: rel.startsWith('public') ? 'browser' : 'node', identifiersPrefix: `n${(n++).toString(36)}` }).getObfuscatedCode();
      const notice = /^\/\*![\s\S]*?\*\//.exec(src); // a library's licence notice stays
      if (notice) code = notice[0] + '\n' + code;
    } else if (ext === '.html') {
      code = src.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
    } else if (ext === '.css') {
      code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').replace(/:\s+/g, ':').trim();
    }
    before += src.length; after += code.length;
    fs.writeFileSync(to, code);
  }
  fs.writeFileSync(path.join(OUT, '.obfuscated'), 'Built by build.js. Settings and saved files are in the folder above.\n');
  console.log(`  Obfuscated ${n} scripts into ${path.relative(ROOT, OUT) || OUT} in ${((Date.now() - t0) / 1000).toFixed(1)} s (${Math.round(before / 1024)} KB -> ${Math.round(after / 1024)} KB).`);
}

build();
