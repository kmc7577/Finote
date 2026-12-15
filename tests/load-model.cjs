const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

// Use the same classic scripts in the same order as index.html. No DOM required.
const context = vm.createContext({});
for (const file of ['shared/engine.js', 'finance.js', 'estimate.js']) {
  const path = join(__dirname, '..', 'dist', file);
  vm.runInContext(readFileSync(path, 'utf8'), context, { filename: file });
}
module.exports = vm.runInContext(
  '({ effects, judge, validateRows, makeReference, newEstimate, projection, readAssumptions, readSentence, justified, normalizedEps, traits, recommend, companies })',
  context,
);
