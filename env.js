/*
 * env.js: reads the server's settings from a .env file into process.env.
 *
 *   # a comment
 *   PORT=3000
 *   FORMBAR_SERVER=formbeta
 *   FREE_PLAYERS="142, 100, 130"
 *
 * One KEY=value per line; quotes around a value are optional. Anything already set in
 * the real environment wins, so `PORT=4000 ./start-host.sh` still works. See .env.example
 * for every setting.
 */
'use strict';
const fs = require('fs');

/** The KEY=value pairs in .env text, as an object. */
function parseEnv(text) {
  const out = {};
  for (const raw of String(text).replace(/^﻿/, '').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(raw);
    if (!m) continue; // blank lines, comments, anything else
    let v = m[2];
    const q = /^(["'])([\s\S]*)\1$/.exec(v);
    if (q) v = q[1] === '"' ? q[2].replace(/\\n/g, '\n').replace(/\\"/g, '"') : q[2];
    else v = v.replace(/\s+#.*$/, ''); // a comment after an unquoted value
    out[m[1]] = v;
  }
  return out;
}

/** Load `file` into process.env (without replacing what is already set). Returns the names it set. */
function loadEnv(file, env = process.env) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') console.error(`  Could not read ${file}:`, e.message);
    return [];
  }
  const set = [];
  for (const [k, v] of Object.entries(parseEnv(text))) if (env[k] === undefined) { env[k] = v; set.push(k); }
  return set;
}

module.exports = { parseEnv, loadEnv };
