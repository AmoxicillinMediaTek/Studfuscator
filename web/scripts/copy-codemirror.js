#!/usr/bin/env node
'use strict';

/**
 * Copy the CodeMirror runtime files the page loads into `public/vendor/`.
 *
 * Vercel serves `public/` as static assets and has no route that can read
 * `node_modules` at request time, so the files have to be part of the output.
 * Local development can keep serving them from `node_modules`; running this
 * script is harmless either way.
 */

const fs = require('fs');
const path = require('path');

const WEB_ROOT = path.join(__dirname, '..');
const SOURCE = path.join(WEB_ROOT, 'node_modules', 'codemirror');
const TARGET = path.join(WEB_ROOT, 'public', 'vendor', 'codemirror');

const FILES = [
  'lib/codemirror.js',
  'lib/codemirror.css',
  'mode/lua/lua.js',
  'addon/display/placeholder.js',
];

function copy(relativePath) {
  const from = path.join(SOURCE, relativePath);
  const to = path.join(TARGET, relativePath);
  if (!fs.existsSync(from)) {
    throw new Error(`missing CodeMirror file: ${relativePath}`);
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

if (!fs.existsSync(SOURCE)) {
  process.stderr.write('codemirror is not installed; the page will use plain textareas\n');
  process.exit(0);
}

for (const file of FILES) copy(file);
process.stdout.write(`copied ${FILES.length} CodeMirror files to public/vendor\n`);