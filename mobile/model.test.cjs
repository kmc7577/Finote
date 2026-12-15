const assert = require('node:assert/strict');
const { firms, summary, value } = require('./model.cjs');
assert.equal(value('1200', '9.6'), 11520);
assert.equal(value('8000', '12'), 96000);
for (const bad of ['8천원', '', '1e3', '-20', '0', '1,000']) assert.equal(value(bad, '10'), null);
assert.equal(value('100', '501'), null);
assert.equal(summary(firms[1]).change, 30);
for (const f of firms) {
  const { sales, margin, change } = summary(f);
  assert.ok(Math.abs(sales + margin - change) < 1e-8);
}
console.log('model checks passed');
const { engine, scenario, defaults, preview, encode, decode, readDraft } = require('./model.cjs');
const f = firms[2],
  d = { ...defaults(f), mode: 'sales', note: 'example' };
assert.equal(engine.projection(f, scenario(f, d)).p, 16500);
assert.equal(engine.projection(f, scenario(f, { ...d, margin: '12' })).p, 19800);
assert.equal(preview(f, d, '예상 EPS 8천원, PER 12배').price, 96000);
assert.throws(() => preview(f, d, '영업이익 20% 성장'));
assert.equal(preview(f, d, 'EPS 10% 축소').patch.g, '-10');
assert.deepEqual(decode(f, encode(f, d)), d);
assert.throws(() => decode(firms[0], encode(f, d)));
assert.throws(() => decode(f, '{"version":1}'));
assert.equal(readDraft(f, { eps: '1100', pe: '11', note: 'old' }).note, 'old');
assert.equal(require('../dist/shared/lessons.js').length, 24);
