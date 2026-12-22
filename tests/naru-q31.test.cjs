'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const catalog = require('../landing/q31/catalog.json');
const root = path.join(__dirname, '../landing/q31');

test('Q3.1 ships 200 distinct issuers and 970 active questions with seven choices', () => {
  const codes = Object.keys(catalog).sort();
  assert.equal(codes.length, 200);
  assert.deepEqual(fs.readdirSync(root).filter(f => f.endsWith('.json')).sort(),
    [...codes.map(code => code+'.json'), 'catalog.json']);
  const ids = new Set();
  const counts = {};
  for (const code of codes) {
    assert.match(code, /^\d{6}$/);
    const bytes = fs.readFileSync(path.join(root, code+'.json'));
    const row = JSON.parse(bytes);
    const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    assert.equal(row.code, code);
    assert.deepEqual(catalog[code], {name:row.name, digest, questions:row.questions.length});
    const n = row.questions.length;
    counts[n] = (counts[n] || 0) + 1;
    assert.ok(row.period && row.target_period && row.recommended && row.recommendationReason, code);
    const drivers = new Set();
    for (const q of row.questions) {
      assert.ok(q.active && q.id && q.question && q.lead && q.scope && q.product && q.driver, code);
      assert.ok(!ids.has(q.id), q.id);
      ids.add(q.id);
      const key = JSON.stringify([q.group, q.driver_key]);
      assert.ok(q.group && q.driver_key && q.base_won > 0 && !drivers.has(key), q.id);
      drivers.add(key);
      assert.equal(q.choices.length, 7);
      assert.equal(new Set(q.choices).size, 7);
      assert.deepEqual(q.choices.slice(5), ['잘 모르겠어요', '건너뛰기']);
    }
  }
  assert.equal(ids.size, 970);
  assert.deepEqual(counts, {4:69, 5:102, 6:24, 7:1, 8:3, 9:1});
});
