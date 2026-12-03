#!/usr/bin/env node
'use strict';

/**
 * `studfuscator.js` - compatibility alias for the CLI entry point.
 *
 * The real implementation lives in `cli.js`; this file exists so that the
 * original invocation and the npm `start` script keep working:
 *
 *   node studfuscator.js sample.lua
 *   npm start sample.lua
 *   node cli.js sample.lua
 *
 * All three run exactly the same code and produce exactly the same output.
 */

const cli = require('./cli.js');

module.exports = cli;

if (require.main === module) cli.main(process.argv);
