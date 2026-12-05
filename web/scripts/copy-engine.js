#!/usr/bin/env node
'use strict';

/**
 * Copy the engine into `web/engine/` for deployments where the Vercel root
 * directory is `web`.
 *
 * Vercel traces the function's dependencies, but keeping a build-time copy
 * inside the web project makes the function self-contained instead of relying
 * on a path outside the project root. The repository copy remains the source
 * of truth; this directory is generated and ignored by git.
 */

const fs = require('fs');
const path = require('path');

const WEB_ROOT = path.join(__dirname, '..');
const REPO_ROOT = path.resolve(WEB_ROOT, '..');
const SOURCE_SRC = path.join(REPO_ROOT, 'src');
const SOURCE_CLI = path.join(REPO_ROOT, 'cli.js');
const TARGET = path.join(WEB_ROOT, 'engine');

function copyTree(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyTree(source, target);
    } else if (entry.isFile()) {
      fs.copyFileSync(source, target);
    }
  }
}

if (!fs.existsSync(SOURCE_SRC) || !fs.existsSync(SOURCE_CLI)) {
  process.stderr.write('engine sources are not available; skipping web/engine\n');
  process.exit(0);
}

fs.rmSync(TARGET, { recursive: true, force: true });
fs.mkdirSync(TARGET, { recursive: true });
fs.copyFileSync(SOURCE_CLI, path.join(TARGET, 'cli.js'));
copyTree(SOURCE_SRC, path.join(TARGET, 'src'));
process.stdout.write('copied the engine to web/engine\n');