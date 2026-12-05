'use strict';

/**
 * Root Vercel entry point. The implementation lives with the web app so the
 * same handler serves both a `web` root directory and a repository root
 * deployment.
 */

module.exports = require('../web/api/obfuscate.js');