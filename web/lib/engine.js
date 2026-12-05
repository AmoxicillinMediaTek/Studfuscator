'use strict';

/**
 * Load the engine from the build-time copy inside `web/` when it exists.
 * Root-directory deployments can fall back to the repository `src/api.js`
 * directly, and local development keeps using the live source tree.
 */

let api;
try {
  api = require('../engine/src/api');
} catch (err) {
  api = require('../../src/api');
}

module.exports = api;
