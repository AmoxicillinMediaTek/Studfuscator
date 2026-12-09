'use strict';

/**
 * Load the engine.
 *
 * Local development and root-directory deployments use the live `src/api.js`
 * so a source change is picked up without a build. When the web directory is
 * the Vercel project root, that file is outside the deployed tree; the build
 * then copies the engine into `web/engine/`, which is the fallback.
 */

let api;
try {
  api = require('../../src/api');
} catch (err) {
  api = require('../engine/src/api');
}

module.exports = api;
